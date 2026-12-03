import assert from "node:assert/strict";
import test from "node:test";
import worker, { isSameOriginMutation, normalizeUsername } from "../worker/src/index.mjs";

class FakeD1 {
  users = new Map();
  sessions = new Map();
  failures = [];
  rows = new Map();

  prepare(query) {
    let args = [];
    const db = this;
    return {
      bind(...values) {
        args = values;
        return this;
      },
      async first() {
        if (query.includes("FROM users WHERE username")) return db.users.get(args[0]) || null;
        if (query.includes("FROM users WHERE id")) {
          const user = [...db.users.values()].find((value) => value.id === args[0]);
          return user ? { id: user.id, username: user.username } : null;
        }
        if (query.includes("FROM sessions WHERE token_hash")) {
          return db.sessions.get(args[0]) || null;
        }
        if (query.includes("FROM login_failures")) {
          const recent = db.failures.filter(
            (failure) => failure.username === args[0] && failure.failed_at > args[1],
          );
          return {
            count: recent.length,
            oldest: recent.length ? Math.min(...recent.map((failure) => failure.failed_at)) : null,
          };
        }
        const table = query.match(/FROM "([a-z_]+)"/)?.[1];
        if (table) return db.rows.get(`${table}:${args[1]}`) || null;
        return null;
      },
      async all() {
        const table = query.match(/FROM "([a-z_]+)"/)?.[1];
        const userId = args[0];
        const since = args[1];
        const results = [...db.rows.values()]
          .filter((row) => row.table === table && row.user_id === userId && row.updated_at >= since)
          .map(({ table: tableName, id, updated_at, deleted_at, data_json, tone }) => ({
            table_name: tableName,
            table: tableName,
            id,
            updated_at,
            deleted_at,
            data_json,
            tone,
          }));
        return { results };
      },
      async run() {
        if (query.includes("INSERT INTO users")) {
          if (db.users.has(args[1])) throw new Error("UNIQUE constraint failed");
          db.users.set(args[1], {
            id: args[0],
            username: args[1],
            password_salt: args[2],
            password_hash: args[3],
          });
        } else if (query.includes("INSERT INTO sessions")) {
          db.sessions.set(args[0], { user_id: args[1], expires_at: args[2] });
        } else if (query.includes("DELETE FROM sessions")) {
          db.sessions.delete(args[0]);
        } else if (query.includes("INSERT INTO login_failures")) {
          db.failures.push({ username: args[0], failed_at: args[1] });
        } else if (query.includes("DELETE FROM login_failures")) {
          if (query.includes("failed_at <= ?1")) {
            db.failures = db.failures.filter((failure) => failure.failed_at > args[0]);
          } else {
            db.failures = db.failures.filter((failure) => failure.username !== args[0]);
          }
        } else {
          const table = query.match(/INTO "([a-z_]+)"/)?.[1];
          if (table) {
            db.rows.set(`${table}:${args[1]}`, {
              table,
              user_id: args[0],
              id: args[1],
              updated_at: args[2],
              deleted_at: args[3],
              data_json: args[4],
              tone: args[5] ?? null,
            });
          }
        }
        return { success: true };
      },
    };
  }
}

function request(path, method, body, cookie) {
  const headers = { origin: "https://compass.test" };
  if (body !== undefined) headers["content-type"] = "application/json";
  if (cookie) headers.cookie = cookie;
  return new Request(`https://compass.test${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

test("normalizes usernames and validates same-origin mutations", () => {
  assert.equal(normalizeUsername(" Alice_1 "), "alice_1");
  assert.equal(normalizeUsername("x"), null);
  assert.equal(
    isSameOriginMutation(new Request("https://compass.test/api/login", { method: "POST" })),
    false,
  );
  assert.equal(
    isSameOriginMutation(
      new Request("https://compass.test/api/login", {
        method: "POST",
        headers: { origin: "https://elsewhere.test" },
      }),
    ),
    false,
  );
});

test("registration, session lookup, and sync preserve newer rows and tombstones", async () => {
  const env = { DB: new FakeD1() };
  const registered = await worker.fetch(
    request("/api/register", "POST", { id: "550e8400-e29b-41d4-a716-446655440010", username: "Alice", password: "correct horse" }),
    env,
  );
  assert.equal(registered.status, 201);
  const cookie = registered.headers.get("set-cookie").split(";")[0];
  const account = await registered.json();
  assert.equal(account.user.username, "alice");
  assert.ok(env.DB.users.get("alice").password_hash);
  assert.notEqual(env.DB.users.get("alice").password_hash, "correct horse");

  const me = await worker.fetch(request("/api/me", "GET", undefined, cookie), env);
  assert.deepEqual((await me.json()).user, account.user);

  const id = "550e8400-e29b-41d4-a716-446655440000";
  const sync = (change, since = 0) =>
    worker.fetch(request("/api/sync", "POST", { since, changes: [change] }, cookie), env);
  const original = {
    table: "tasks",
    id,
    updated_at: 100,
    deleted_at: null,
    data: { title: "first" },
  };
  assert.equal((await sync(original)).status, 200);
  await sync({ ...original, data: { title: "stale tie" } });
  const tombstone = {
    ...original,
    updated_at: 101,
    deleted_at: 101,
    data: { title: "first" },
  };
  const result = await (await sync(tombstone, 100)).json();
  assert.deepEqual(result.changes, [{ ...tombstone, id }]);

  const message = {
    table: "messages",
    id: "550e8400-e29b-41d4-a716-446655440001",
    updated_at: 150,
    deleted_at: null,
    data: { text: "Ready when you are." },
    tone: "coach",
  };
  const messages = await (await sync(message, 101)).json();
  assert.deepEqual(messages.changes.find((row) => row.table === "messages"), message);

  const invalidTone = await sync({ ...message, id: "550e8400-e29b-41d4-a716-446655440002", tone: "angry" });
  assert.equal(invalidTone.status, 400);
});

test("sync requires a valid session and rejects unsupported rows", async () => {
  const env = { DB: new FakeD1() };
  const unauthenticated = await worker.fetch(
    request("/api/sync", "POST", { since: 0, changes: [] }),
    env,
  );
  assert.equal(unauthenticated.status, 401);

  const registered = await worker.fetch(
    request("/api/register", "POST", { id: "550e8400-e29b-41d4-a716-446655440011", username: "bob", password: "long enough" }),
    env,
  );
  const cookie = registered.headers.get("set-cookie").split(";")[0];
  const invalid = await worker.fetch(
    request(
      "/api/sync",
      "POST",
      {
        since: 0,
        changes: [
          {
            table: "users",
            id: "550e8400-e29b-41d4-a716-446655440000",
            updated_at: 1,
            deleted_at: null,
            data: {},
          },
        ],
      },
      cookie,
    ),
    env,
  );
  assert.equal(invalid.status, 400);
});

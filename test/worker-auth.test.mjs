import assert from "node:assert/strict";
import test from "node:test";
import { loadWorker } from "./load-worker.mjs";

const { Store } = await loadWorker();
const PEPPER = "test-only-pepper-value-32-bytes-minimum";

class MemoryStorage {
  values = new Map();
  lock = Promise.resolve();

  async get(key) {
    const value = this.values.get(key);
    return value === undefined ? undefined : structuredClone(value);
  }

  async put(key, value) {
    this.values.set(key, structuredClone(value));
  }

  async delete(key) {
    return this.values.delete(key);
  }

  async list({ prefix = "" } = {}) {
    return new Map([...this.values.entries()]
      .filter(([key]) => key.startsWith(prefix))
      .map(([key, value]) => [key, structuredClone(value)]));
  }

  async transaction(callback) {
    const operation = this.lock.then(async () => {
      const values = new Map(this.values);
      const transaction = {
        get: async key => values.has(key) ? structuredClone(values.get(key)) : undefined,
        put: async (key, value) => values.set(key, structuredClone(value)),
        delete: async key => values.delete(key),
      };
      const result = await callback(transaction);
      this.values = values;
      return result;
    });
    this.lock = operation.then(() => undefined, () => undefined);
    return operation;
  }
}

const makeStore = (env = {}, storage = new MemoryStorage()) => new Store({ storage }, {
  PASSWORD_PEPPER: PEPPER,
  COMPASS_OWNER_EMAIL: "owner@example.com",
  ...env,
});
const post = (store, path, body, session, ip = "203.0.113.1") => store.fetch(new Request(`https://compass.test${path}`, {
  method: "POST",
  headers: {
    "content-type": "application/json",
    "cf-connecting-ip": ip,
    ...(session ? { cookie: `bc_session=${session}` } : {}),
  },
  body: JSON.stringify(body),
}));
const get = (store, path, session) => store.fetch(new Request(`https://compass.test${path}`, {
  headers: session ? { cookie: `bc_session=${session}` } : {},
}));
const sessionOf = response => response.headers.get("set-cookie").match(/bc_session=([^;]+)/)[1];
const encoder = new TextEncoder();
const toHex = bytes => [...new Uint8Array(bytes)].map(value => value.toString(16).padStart(2, "0")).join("");
const digest = async value => toHex(await crypto.subtle.digest("SHA-256", encoder.encode(value)));
const verifier = async (password, salt, pepper = PEPPER) => {
  const key = await crypto.subtle.importKey("raw", encoder.encode(pepper), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return toHex(await crypto.subtle.sign("HMAC", key, encoder.encode(`${salt}:${password}`)));
};

async function seedAccount(store, email, id, password, data = null) {
  const salt = id.padEnd(32, "0").slice(0, 32);
  const account = {
    id,
    email,
    salt,
    verifier: await verifier(password, salt),
    createdAt: Date.now(),
    revision: 3,
    data,
  };
  await store.st.put(`email:${email}`, id);
  await store.st.put(`account:${id}`, account);
  return account;
}

async function loginOwner(store) {
  await seedAccount(store, "owner@example.com", "owner-account", "a secure owner password");
  const response = await post(store, "/api/auth/login", {
    email: "owner@example.com",
    password: "a secure owner password",
  });
  assert.equal(response.status, 200);
  return sessionOf(response);
}

async function inviteFriend(store, ownerSession, email, ip = "203.0.113.1") {
  const response = await post(store, "/api/auth/invites", { email }, ownerSession, ip);
  assert.equal(response.status, 201);
  return response.json();
}

test("public registration is disabled and single-use email-bound invites create friend accounts", async () => {
  const store = makeStore();
  const ownerSession = await loginOwner(store);

  const noInvite = await post(store, "/api/auth/register", {
    email: "friend@example.com",
    password: "a secure friend password",
  });
  assert.equal(noInvite.status, 403);

  const invite = await inviteFriend(store, ownerSession, "Friend@example.com");
  const created = await post(store, "/api/auth/register", {
    email: "friend@example.com",
    password: "a secure friend password",
    inviteCode: invite.code,
  });
  assert.equal(created.status, 200);
  const friendSession = sessionOf(created);
  assert.equal((await (await get(store, "/api/auth/me", friendSession)).json()).role, "friend");

  const replay = await post(store, "/api/auth/register", {
    email: "friend@example.com",
    password: "a secure friend password",
    inviteCode: invite.code,
  }, undefined, "203.0.113.2");
  assert.equal(replay.status, 403);
  const mismatch = await post(store, "/api/auth/register", {
    email: "other@example.com",
    password: "a secure other password",
    inviteCode: invite.code,
  }, undefined, "203.0.113.3");
  assert.equal(mismatch.status, 403);
});

test("owner invitations reserve no more than five friend slots", async () => {
  const store = makeStore();
  const ownerSession = await loginOwner(store);
  for (let index = 1; index <= 5; index++) {
    const response = await post(store, "/api/auth/invites", {
      email: `friend${index}@example.com`,
    }, ownerSession);
    assert.equal(response.status, 201);
  }
  const sixth = await post(store, "/api/auth/invites", {
    email: "friend6@example.com",
  }, ownerSession);
  assert.equal(sixth.status, 409);

  const summary = await (await get(store, "/api/auth/invites", ownerSession)).json();
  assert.equal(summary.friendLimit, 5);
  assert.equal(summary.pendingInvites.length, 5);
});

test("an existing account can join with an owner invite without losing profile or session records", async () => {
  const store = makeStore();
  const ownerSession = await loginOwner(store);
  const legacyData = { goals: [{ title: "Keep my account data" }] };
  const legacy = await seedAccount(store, "legacy@example.com", "legacy-account", "a secure legacy password", legacyData);
  const token = "c".repeat(64);
  await store.st.put(`session:${await digest(token)}`, { id: legacy.id, expires: Date.now() + 86400000 });

  const blocked = await get(store, "/api/auth/me", token);
  assert.equal(blocked.status, 401);
  assert.ok(await store.st.get("account:legacy-account"));
  assert.ok(await store.st.get(`session:${await digest(token)}`));

  const invite = await inviteFriend(store, ownerSession, legacy.email);
  const joined = await post(store, "/api/auth/login", {
    email: legacy.email,
    password: "a secure legacy password",
    inviteCode: invite.code,
  });
  assert.equal(joined.status, 200);
  assert.deepEqual((await store.st.get("account:legacy-account")).data, legacyData);
  assert.equal((await (await get(store, "/api/auth/me", sessionOf(joined))).json()).role, "friend");
});

test("friend and owner profile data remain isolated", async () => {
  const store = makeStore();
  const ownerSession = await loginOwner(store);
  const invite = await inviteFriend(store, ownerSession, "friend@example.com");
  const friendResponse = await post(store, "/api/auth/register", {
    email: "friend@example.com",
    password: "a secure friend password",
    inviteCode: invite.code,
  });
  const friendSession = sessionOf(friendResponse);

  const save = async (session, data) => {
    const current = await (await get(store, "/api/sync", session)).json();
    return store.fetch(new Request("https://compass.test/api/sync", {
      method: "PUT",
      headers: { cookie: `bc_session=${session}`, "content-type": "application/json" },
      body: JSON.stringify({ rev: current.rev, data }),
    }));
  };
  assert.equal((await save(ownerSession, { goal: "Owner goal" })).status, 200);
  assert.equal((await save(friendSession, { goal: "Friend goal" })).status, 200);

  assert.equal((await (await get(store, "/api/sync", ownerSession)).json()).data.goal, "Owner goal");
  assert.equal((await (await get(store, "/api/sync", friendSession)).json()).data.goal, "Friend goal");
});

test("password policy, login verification, and missing pepper behavior preserve existing sessions", async () => {
  const store = makeStore();
  const ownerSession = await loginOwner(store);
  const ownerBefore = await store.st.get("account:owner-account");
  const shortPassword = await post(store, "/api/auth/register", {
    email: "short@example.com",
    password: "short",
    inviteCode: "a".repeat(32),
  });
  assert.equal(shortPassword.status, 400);

  const wrongPassword = await post(store, "/api/auth/login", {
    email: "owner@example.com",
    password: "wrong password",
  });
  assert.equal(wrongPassword.status, 401);

  store.env.PASSWORD_PEPPER = "too-short";
  assert.equal((await get(store, "/api/auth/me", ownerSession)).status, 200);
  const blockedLogin = await post(store, "/api/auth/login", {
    email: "owner@example.com",
    password: "a secure owner password",
  });
  assert.equal(blockedLogin.status, 503);
  assert.deepEqual(await store.st.get("account:owner-account"), ownerBefore);
});

test("private account setup fails closed without a valid pepper or owner email", async () => {
  const badPepper = makeStore({ PASSWORD_PEPPER: "too-short" });
  const response = await post(badPepper, "/api/auth/register", {
    email: "user@example.com",
    password: "a secure password",
  });
  assert.equal(response.status, 503);
  assert.match((await response.json()).error, /PASSWORD_PEPPER/);

  const noOwner = makeStore({ COMPASS_OWNER_EMAIL: "" });
  const unavailable = await post(noOwner, "/api/auth/register", {
    email: "user@example.com",
    password: "a secure password",
  });
  assert.equal(unavailable.status, 503);
  assert.match((await unavailable.json()).error, /COMPASS_OWNER_EMAIL/);
});

test("Gemini requires an approved signed-in account and a configured secret", async () => {
  const store = makeStore();
  const ownerSession = await loginOwner(store);
  const guestResponse = await post(store, "/api/gemini", { task: "today", prompt: "Choose one action." });
  assert.equal(guestResponse.status, 401);

  const response = await store.fetch(new Request("https://compass.test/api/gemini", {
    method: "POST",
    headers: { "content-type": "application/json", cookie: `bc_session=${ownerSession}` },
    body: JSON.stringify({ task: "today", prompt: "Choose one action." }),
  }));
  assert.equal(response.status, 503);
});

test("Gemini requests use the Worker secret and return only generated text", async () => {
  const store = makeStore({ GEMINI_API_KEY: "test-gemini-key" });
  const ownerSession = await loginOwner(store);
  const originalFetch = globalThis.fetch;
  let upstreamRequest;
  globalThis.fetch = async (url, options) => {
    upstreamRequest = { url: String(url), options };
    return new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: "Start with one 20-minute Revit practice task." }] } }],
    }), { status: 200, headers: { "content-type": "application/json" } });
  };
  try {
    const response = await store.fetch(new Request("https://compass.test/api/gemini", {
      method: "POST",
      headers: { "content-type": "application/json", cookie: `bc_session=${ownerSession}`, "cf-connecting-ip": "203.0.113.8" },
      body: JSON.stringify({
        task: "today",
        prompt: "Help me pick one action.",
        context: '{"goal":"Build a civil engineering portfolio"}',
      }),
    }));
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { text: "Start with one 20-minute Revit practice task." });
    assert.equal(upstreamRequest.url, "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent");
    assert.equal(upstreamRequest.options.headers["x-goog-api-key"], "test-gemini-key");
    const requestBody = JSON.parse(upstreamRequest.options.body);
    assert.match(requestBody.systemInstruction.parts[0].text, /Compass/);
    assert.match(requestBody.contents[0].parts[0].text, /Build a civil engineering portfolio/);
    assert.doesNotMatch(upstreamRequest.options.body, /test-gemini-key/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

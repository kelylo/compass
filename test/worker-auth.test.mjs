import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const source = await readFile(new URL("../worker.js", import.meta.url), "utf8");
const { Store } = await import(`data:text/javascript;base64,${Buffer.from(source).toString("base64")}`);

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

const makeStore = (env = {}) => new Store({ storage: new MemoryStorage() }, {
  PASSWORD_PEPPER: "test-only-pepper-value-32-bytes-minimum",
  ...env,
});
const post = (store, path, body, headers = {}) => store.fetch(new Request(`https://compass.test${path}`, {
  method: "POST",
  headers: { "content-type": "application/json", "cf-connecting-ip": "203.0.113.1", ...headers },
  body: JSON.stringify(body),
}));
const sessionOf = response => response.headers.get("set-cookie").match(/bc_session=([^;]+)/)[1];
const getSync = (store, session) => store.fetch(new Request("https://compass.test/api/sync", {
  headers: { cookie: `bc_session=${session}` },
}));

test("accounts keep profile data isolated and reject stale revisions", async () => {
  const store = makeStore();
  const alice = await post(store, "/api/auth/register", { email: "Alice@example.com", password: "a secure password" });
  assert.equal(alice.status, 200);
  const aliceSession = sessionOf(alice);
  const profile = await getSync(store, aliceSession);
  const initial = await profile.json();
  assert.equal(initial.data, null);

  const writes = await Promise.all(["Build a portfolio", "Overwrite"].map(goal => store.fetch(new Request("https://compass.test/api/sync", {
    method: "PUT",
    headers: { cookie: `bc_session=${aliceSession}`, "content-type": "application/json" },
    body: JSON.stringify({ rev: initial.rev, data: { goal } }),
  }))));
  assert.deepEqual(writes.map(r => r.status).sort(), [200, 409]);
  const aliceProfile = await (await getSync(store, aliceSession)).json();
  assert.equal(aliceProfile.rev, 1);
  assert.ok(["Build a portfolio", "Overwrite"].includes(aliceProfile.data.goal));

  const bob = await post(store, "/api/auth/register", { email: "bob@example.com", password: "another secure password" });
  assert.equal(bob.status, 200);
  const bobProfile = await (await getSync(store, sessionOf(bob))).json();
  assert.equal(bobProfile.data, null);
});

test("registration enforces password length and login checks the password", async () => {
  const store = makeStore();
  const weak = await post(store, "/api/auth/register", { email: "user@example.com", password: "short" });
  assert.equal(weak.status, 400);

  const created = await post(store, "/api/auth/register", { email: "user@example.com", password: "a secure password" });
  assert.equal(created.status, 200);
  const duplicate = await post(store, "/api/auth/register", { email: "USER@example.com", password: "another secure password" });
  assert.equal(duplicate.status, 409);

  const wrongPassword = await post(store, "/api/auth/login", { email: "user@example.com", password: "wrong password" });
  assert.equal(wrongPassword.status, 401);
  const login = await post(store, "/api/auth/login", { email: "USER@example.com", password: "a secure password" });
  assert.equal(login.status, 200);
  assert.equal(sessionOf(login).length, 64);
});

test("account authentication fails closed without a sufficiently long pepper", async () => {
  const store = new Store({ storage: new MemoryStorage() }, { PASSWORD_PEPPER: "too-short" });
  const response = await post(store, "/api/auth/register", { email: "user@example.com", password: "a secure password" });
  assert.equal(response.status, 503);
  assert.match((await response.json()).error, /PASSWORD_PEPPER/);
});

test("Gemini requires a signed-in account and a configured secret", async () => {
  const store = makeStore();
  const body = { task: "today", prompt: "Help me choose one study action." };
  const guestResponse = await post(store, "/api/gemini", body);
  assert.equal(guestResponse.status, 401);

  const registered = await post(store, "/api/auth/register", { email: "gemini@example.com", password: "a secure password" });
  const signedInResponse = await store.fetch(new Request("https://compass.test/api/gemini", {
    method: "POST",
    headers: { "content-type": "application/json", cookie: `bc_session=${sessionOf(registered)}` },
    body: JSON.stringify(body),
  }));
  assert.equal(signedInResponse.status, 503);
});

test("Gemini requests use the Worker secret and return only generated text", async () => {
  const store = makeStore({ GEMINI_API_KEY: "test-gemini-key" });
  const registered = await post(store, "/api/auth/register", { email: "assistant@example.com", password: "a secure password" });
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
      headers: { "content-type": "application/json", cookie: `bc_session=${sessionOf(registered)}`, "cf-connecting-ip": "203.0.113.8" },
      body: JSON.stringify({ task: "today", prompt: "Help me pick one action.", context: '{"goal":"Build a civil engineering portfolio"}' }),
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

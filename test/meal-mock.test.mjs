import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const source = await readFile(new URL("../worker.js", import.meta.url), "utf8");
const mealClientSource = await readFile(new URL("../public/assets/js/meals.js", import.meta.url), "utf8");
const { Store, default: worker } = await import(`data:text/javascript;base64,${Buffer.from(source).toString("base64")}`);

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

const sessionId = "a".repeat(32);
const makeStore = () => new Store({ storage: new MemoryStorage() }, {});
const get = (store, path) => store.fetch(new Request(`https://compass.test${path}`));
const post = (store, path, body) => store.fetch(new Request(`https://compass.test${path}`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
}));
const futureDate = () => {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
};
const makeSlot = (menuTypeId = "mock-menu-lunch", depotId = "mock-depot-central") => ({
  serviceDate: futureDate(),
  menuTypeId,
  depotId,
});
const createPlan = async (store, slots = [makeSlot()]) => {
  const response = await post(store, "/api/mock-meals/plans", { sessionId, slots });
  return { response, body: await response.json() };
};
const getState = async store => (await (await get(
  store,
  `/api/mock-meals/state?sessionId=${sessionId}`,
)).json());

test("meal workflow contains no live university adapter or activation flag", () => {
  const mockRoute = source.slice(source.indexOf("async mockMeals(req, url)"), source.indexOf("async sync(req)"));
  const universityHosts = /gs-api\.onou\.dz|api-webetu\.mesrs\.dz/i;

  assert.doesNotMatch(mockRoute, universityHosts);
  assert.doesNotMatch(mockRoute, /\bfetch\s*\(/);
  assert.doesNotMatch(mealClientSource, universityHosts);
  assert.doesNotMatch(source, /LIVE_BOOKING_ENABLED/);
});

test("mock catalog only exposes clearly marked sample IDs", async () => {
  const response = await get(makeStore(), "/api/mock-meals/catalog");
  const body = await response.json();

  assert.equal(body.mode, "mock");
  assert.ok(body.menus.every(item => item.id.startsWith("mock-")));
  assert.ok(body.restaurants.every(item => item.id.startsWith("mock-")));
});

test("the public Worker routes meal mock state to its isolated Durable Object", async () => {
  const instances = new Map();
  const env = {
    STORE: {
      idFromName: name => name,
      get: name => {
        if (!instances.has(name)) instances.set(name, new Store({ storage: new MemoryStorage() }, {}));
        return instances.get(name);
      },
    },
  };
  const response = await worker.fetch(new Request("https://compass.test/api/mock-meals/catalog"), env);

  assert.equal(response.status, 200);
  assert.deepEqual([...instances.keys()], ["mock-meals"]);
});

test("plan creation rejects repeated and non-catalog slots", async () => {
  const store = makeStore();
  const slot = makeSlot();
  const duplicate = await post(store, "/api/mock-meals/plans", { sessionId, slots: [slot, slot] });
  assert.equal(duplicate.status, 409);

  const unknown = await post(store, "/api/mock-meals/plans", {
    sessionId,
    slots: [{ ...makeSlot(), depotId: "real-looking-id" }],
  });
  assert.equal(unknown.status, 400);
});

test("mock confirmation requires explicit consent, binds the preview, and writes locks before verified results", async () => {
  const store = makeStore();
  const slots = [makeSlot(), makeSlot("mock-menu-dinner", "mock-depot-campus")];
  const { response, body } = await createPlan(store, slots);
  assert.equal(response.status, 201);
  assert.equal(body.plan.status, "AWAITING_CONFIRMATION");

  const noConsent = await post(store, `/api/mock-meals/plans/${body.plan.id}/confirm`, {
    sessionId, planHash: body.plan.hash, explicit: false,
  });
  assert.equal(noConsent.status, 400);

  const wrongHash = await post(store, `/api/mock-meals/plans/${body.plan.id}/confirm`, {
    sessionId, planHash: "wrong", explicit: true,
  });
  assert.equal(wrongHash.status, 409);
  assert.equal((await getState(store)).reservations.length, 0);

  const { body: nextPlan } = await createPlan(store, slots);
  const confirmed = await post(store, `/api/mock-meals/plans/${nextPlan.plan.id}/confirm`, {
    sessionId, planHash: nextPlan.plan.hash, explicit: true,
  });
  const result = await confirmed.json();
  assert.equal(confirmed.status, 200);
  assert.equal(result.plan.status, "CONFIRMED");
  assert.deepEqual(result.plan.lifecycle.map(item => item.status), [
    "SUBMITTING", "LOCKS_WRITTEN", "MOCK_SUBMISSION", "BOOKED_VERIFIED",
  ]);
  assert.equal(result.reservations.length, 2);
  assert.ok(result.reservations.every(item => item.status === "BOOKED_VERIFIED"));
  const state = await getState(store);
  assert.equal(state.locks.length, 2);
  assert.ok(state.locks.every(lock => lock.status === "BOOKED_VERIFIED"));
  assert.equal(state.notifications.filter(event => event.type === "reservation.confirmed").length, 1);
});

test("confirmed slots cannot be duplicated and a confirmation cannot be replayed", async () => {
  const store = makeStore();
  const { body } = await createPlan(store);
  const path = `/api/mock-meals/plans/${body.plan.id}/confirm`;
  const confirmation = { sessionId, planHash: body.plan.hash, explicit: true };
  assert.equal((await post(store, path, confirmation)).status, 200);
  assert.equal((await post(store, path, confirmation)).status, 409);
  assert.equal((await createPlan(store)).response.status, 409);
  assert.equal((await getState(store)).reservations.length, 1);
});

test("concurrent confirmations for the same mock slot are serialized by the lock", async () => {
  const store = makeStore();
  const slot = makeSlot();
  const first = await createPlan(store, [slot]);
  const second = await createPlan(store, [slot]);
  const confirm = item => post(store, `/api/mock-meals/plans/${item.body.plan.id}/confirm`, {
    sessionId, planHash: item.body.plan.hash, explicit: true,
  });

  const responses = await Promise.all([confirm(first), confirm(second)]);
  assert.deepEqual(responses.map(response => response.status).sort(), [200, 409]);
  const state = await getState(store);
  assert.equal(state.reservations.length, 1);
  assert.equal(state.locks.length, 1);
});

test("Telegram mock test events are recorded once without a real delivery", async () => {
  const store = makeStore();
  const path = "/api/mock-meals/telegram/test";
  const first = await (await post(store, path, { sessionId })).json();
  const repeated = await (await post(store, path, { sessionId })).json();
  const state = await getState(store);

  assert.equal(first.event.eventKey, `telegram.test:${sessionId}`);
  assert.equal(first.event.status, "MOCK_SENT");
  assert.match(first.event.message, /No Telegram message was sent/);
  assert.equal(repeated.event.id, first.event.id);
  assert.equal(state.notifications.filter(event => event.type === "telegram.test").length, 1);
});

test("mock cancellation moves a reservation to history and records a deduplicated notification", async () => {
  const store = makeStore();
  const { body } = await createPlan(store);
  const confirmed = await post(store, `/api/mock-meals/plans/${body.plan.id}/confirm`, {
    sessionId, planHash: body.plan.hash, explicit: true,
  });
  const reservation = (await confirmed.json()).reservations[0];
  const path = `/api/mock-meals/reservations/${reservation.id}/cancel`;

  assert.equal((await post(store, path, { sessionId })).status, 200);
  assert.equal((await post(store, path, { sessionId })).status, 404);
  const state = await getState(store);
  assert.equal(state.reservations[0].status, "CANCELLED");
  assert.equal(state.locks[0].status, "CANCELLED");
  assert.equal(state.notifications.filter(event => event.type === "reservation.cancelled").length, 1);
});

test("mock meal sessions are isolated and do not accept malformed IDs", async () => {
  const store = makeStore();
  const created = await createPlan(store);
  assert.equal(created.response.status, 201);

  const isolated = await get(store, `/api/mock-meals/state?sessionId=${"b".repeat(32)}`);
  assert.deepEqual(await isolated.json(), { plans: [], reservations: [], locks: [], notifications: [] });
  const invalid = await get(store, "/api/mock-meals/state?sessionId=not-a-session");
  assert.equal(invalid.status, 400);
});

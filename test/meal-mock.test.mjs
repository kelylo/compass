import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  addLocalCalendarDays,
  createDefaultRoutine,
  localDateAt,
  localDateTimeToEpoch,
  weekdayForDate,
} from "../meal_automation.js";
import { loadWorker } from "./load-worker.mjs";

const { Store, default: worker } = await loadWorker();
const zone = "Africa/Algiers";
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

const makeStore = (storage = new MemoryStorage()) => new Store({ storage }, {
  PASSWORD_PEPPER: PEPPER,
  COMPASS_OWNER_EMAIL: "owner@example.com",
  MEALS_TIME_ZONE: zone,
  MEALS_RUN_TIME: "07:00",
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
const put = (store, path, body, session) => store.fetch(new Request(`https://compass.test${path}`, {
  method: "PUT",
  headers: { "content-type": "application/json", cookie: `bc_session=${session}` },
  body: JSON.stringify(body),
}));
const get = (store, path, session) => store.fetch(new Request(`https://compass.test${path}`, {
  headers: session ? { cookie: `bc_session=${session}` } : {},
}));
const sessionOf = response => response.headers.get("set-cookie").match(/bc_session=([^;]+)/)[1];
const encoder = new TextEncoder();
const toHex = bytes => [...new Uint8Array(bytes)].map(value => value.toString(16).padStart(2, "0")).join("");
const digest = async value => toHex(await crypto.subtle.digest("SHA-256", encoder.encode(value)));
const verifier = async (password, salt) => {
  const key = await crypto.subtle.importKey("raw", encoder.encode(PEPPER), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return toHex(await crypto.subtle.sign("HMAC", key, encoder.encode(`${salt}:${password}`)));
};

async function loginOwner(store) {
  const id = "owner-meals-account";
  const salt = id.padEnd(32, "0").slice(0, 32);
  await store.st.put("email:owner@example.com", id);
  await store.st.put(`account:${id}`, {
    id,
    email: "owner@example.com",
    salt,
    verifier: await verifier("a secure owner password", salt),
    createdAt: Date.now(),
    revision: 0,
    data: null,
  });
  const response = await post(store, "/api/auth/login", {
    email: "owner@example.com",
    password: "a secure owner password",
  });
  assert.equal(response.status, 200);
  return sessionOf(response);
}

test("the retired anonymous API is closed and private meal routes require authentication", async () => {
  const store = makeStore();
  assert.equal((await get(store, "/api/mock-meals/catalog")).status, 410);
  assert.equal((await get(store, "/api/meals/catalog")).status, 401);

  const response = await worker.fetch(new Request("https://compass.test/api/internal/meals/run", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ scheduledTime: Date.now() }),
  }), { STORE: { get: () => store } });
  assert.equal(response.status, 404);
});

test("authenticated catalog only exposes clearly marked mock meals and restaurants", async () => {
  const store = makeStore();
  const session = await loginOwner(store);
  const response = await get(store, "/api/meals/catalog", session);
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.mode, "MOCK");
  assert.ok(body.meals.every(item => item.id.startsWith("mock-")));
  assert.ok(body.restaurants.every(item => item.id.startsWith("mock-")));
});

test("routine and date overrides survive Store recreation without leaking between accounts", async () => {
  const storage = new MemoryStorage();
  const store = makeStore(storage);
  const ownerSession = await loginOwner(store);
  const inviteResponse = await post(store, "/api/auth/invites", { email: "friend@example.com" }, ownerSession);
  const invite = await inviteResponse.json();
  assert.equal(inviteResponse.status, 201);
  const friendResponse = await post(store, "/api/auth/register", {
    email: "friend@example.com",
    password: "a secure friend password",
    inviteCode: invite.code,
  }, undefined, "203.0.113.8");
  assert.equal(friendResponse.status, 200);
  const friendSession = sessionOf(friendResponse);
  const routine = createDefaultRoutine();
  routine.monday.breakfast = { enabled: true, restaurantId: "mock-depot-campus" };
  assert.equal((await put(store, "/api/meals/routine", { routine }, ownerSession)).status, 200);

  const overrideDate = addLocalCalendarDays(localDateAt(Date.now(), zone), 10);
  const overrides = { lunch: { action: "add", restaurantId: "mock-depot-central" } };
  assert.equal((await put(store, "/api/meals/overrides", { date: overrideDate, overrides }, ownerSession)).status, 200);

  const secondStore = makeStore(storage);
  const ownerDashboard = await (await get(secondStore, "/api/meals/dashboard", ownerSession)).json();
  const friendDashboard = await (await get(secondStore, "/api/meals/dashboard", friendSession)).json();
  assert.deepEqual(ownerDashboard.routine, routine);
  assert.deepEqual(ownerDashboard.overrides[overrideDate], overrides);
  assert.deepEqual(friendDashboard.overrides, {});
  assert.ok(Object.values(friendDashboard.routine).every(day => Object.values(day).every(meal => !meal.enabled)));
  assert.equal(ownerDashboard.mode, "MOCK");
});

test("routine validation rejects invented restaurant IDs and past date overrides", async () => {
  const store = makeStore();
  const session = await loginOwner(store);
  const routine = createDefaultRoutine();
  routine.monday.lunch = { enabled: true, restaurantId: "real-looking-id" };
  assert.equal((await put(store, "/api/meals/routine", { routine }, session)).status, 400);

  const pastDate = addLocalCalendarDays(localDateAt(Date.now(), zone), -1);
  const response = await put(store, "/api/meals/overrides", {
    date: pastDate,
    overrides: { dinner: { action: "skip" } },
  }, session);
  assert.equal(response.status, 400);
});

test("Cloudflare scheduled handler runs a persistent rolling mock cycle idempotently", async () => {
  const storage = new MemoryStorage();
  const store = makeStore(storage);
  const session = await loginOwner(store);
  const today = localDateAt(Date.now(), zone);
  const tomorrow = addLocalCalendarDays(today, 1);
  const dayAfterTomorrow = addLocalCalendarDays(today, 2);
  const routine = createDefaultRoutine();
  routine[weekdayForDate(tomorrow)].breakfast = { enabled: true, restaurantId: "mock-depot-campus" };
  routine[weekdayForDate(dayAfterTomorrow)].lunch = { enabled: true, restaurantId: "mock-depot-central" };
  assert.equal((await put(store, "/api/meals/routine", { routine }, session)).status, 200);

  const scheduledTime = localDateTimeToEpoch(today, "07:00", zone);
  const env = { STORE: { idFromName: name => name, get: () => store } };
  await worker.scheduled({ scheduledTime }, env);
  await worker.scheduled({ scheduledTime }, env);

  const state = await storage.get("account-meals:owner-meals-account");
  assert.equal(state.reservations.length, 2);
  assert.ok(state.reservations.every(item => item.status === "CONFIRMED_MOCK" && item.source === "COMPASS_MOCK"));
  assert.equal(state.attemptHistory.filter(item => item.status === "CONFIRMED").length, 2);
  assert.equal(state.notifications.filter(event => event.type === "meal.confirmed").length, 2);
  assert.equal(state.notifications.filter(event => event.type === "meal.reminder").length, 1);
  assert.ok(state.lastSyncAt);
  assert.ok(state.lastScheduledRunAt);
});

test("mock notification test events are deduplicated and never claim real delivery", async () => {
  const store = makeStore();
  const session = await loginOwner(store);
  const first = await (await post(store, "/api/meals/notifications/test", {}, session)).json();
  const second = await (await post(store, "/api/meals/notifications/test", {}, session)).json();
  const dashboard = await (await get(store, "/api/meals/dashboard", session)).json();

  assert.equal(first.event.id, second.event.id);
  assert.equal(first.event.status, "MOCK_SENT");
  assert.equal(first.event.channel, "Telegram mock");
  assert.match(first.event.message, /No Telegram message was sent/);
  assert.equal(dashboard.notifications.filter(event => event.type === "telegram.test").length, 1);
});

test("expired sessions create a durable mock authentication-expiry event", async () => {
  const store = makeStore();
  const id = "expired-meals-account";
  await store.st.put(`account:${id}`, { id, email: "expired@example.com", revision: 0, data: null });
  const token = "d".repeat(64);
  await store.st.put(`session:${await digest(token)}`, { id, expires: Date.now() - 1 });

  assert.equal((await get(store, "/api/auth/me", token)).status, 401);
  const state = await store.st.get(`account-meals:${id}`);
  assert.equal(state.notifications[0].type, "auth.expired");
  assert.equal(state.notifications[0].status, "MOCK_SENT");
  assert.match(state.notifications[0].message, /no real Telegram message was sent/);
});

test("scheduled adapter and PWA contain no live university or Telegram delivery path", async () => {
  const workerSource = await readFile(new URL("../worker.js", import.meta.url), "utf8");
  const mealClientSource = await readFile(new URL("../public/assets/js/meals.js", import.meta.url), "utf8");
  const start = workerSource.indexOf("async runScheduledMeals(req)");
  const end = workerSource.indexOf("async sync(req)");
  const scheduledAdapter = workerSource.slice(start, end);

  assert.ok(start >= 0 && end > start);
  assert.doesNotMatch(scheduledAdapter, /gs-api\.onou\.dz|api-webetu\.mesrs\.dz/i);
  assert.doesNotMatch(scheduledAdapter, /\bfetch\s*\(/);
  assert.doesNotMatch(workerSource, /LIVE_BOOKING_ENABLED/);
  assert.doesNotMatch(mealClientSource, /gs-api\.onou\.dz|api-webetu\.mesrs\.dz|api\.telegram\.org/i);
});

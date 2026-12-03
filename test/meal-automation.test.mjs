import assert from "node:assert/strict";
import test from "node:test";
import {
  MEALS,
  addLocalCalendarDays,
  buildPlanForDate,
  buildRollingPlan,
  createDefaultRoutine,
  createMealState,
  getDashboardSlots,
  localDateAt,
  localDateTimeToEpoch,
  nextScheduledRunAt,
  runAutomationCycle,
  slotKey,
  validateOverrides,
  validateRoutine,
} from "../meal_automation.js";

const zone = "Africa/Algiers";
const restaurantA = "mock-depot-central";
const restaurantB = "mock-depot-campus";
const local = (date, time) => localDateTimeToEpoch(date, time, zone);

function routineWith(items) {
  const routine = createDefaultRoutine();
  for (const [day, meal, restaurantId = restaurantA] of items) {
    routine[day][meal] = { enabled: true, restaurantId };
  }
  return routine;
}

function adapterFor(state, submit) {
  return {
    listReservations: async () => structuredClone(state.reservations),
    submit: async (slot, attemptId) => submit(slot, attemptId, state),
  };
}

test("validates complete Monday-Sunday routines and rejects invalid meals or restaurants", () => {
  const routine = createDefaultRoutine();
  routine.monday.breakfast.enabled = true;
  assert.equal(validateRoutine(routine).ok, true);
  assert.equal(Object.keys(validateRoutine(routine).routine).length, 7);
  assert.equal(validateRoutine({ monday: {} }).ok, false);

  routine.monday.breakfast.restaurantId = "real-looking-id";
  assert.equal(validateRoutine(routine).ok, false);
});

test("empty days produce no slots and different restaurants remain independent", () => {
  const routine = routineWith([
    ["monday", "breakfast", restaurantA],
    ["tuesday", "lunch", restaurantB],
  ]);
  const monday = buildPlanForDate(routine, {}, "2026-12-07", zone);
  const tuesday = buildPlanForDate(routine, {}, "2026-12-08", zone);
  const wednesday = buildPlanForDate(routine, {}, "2026-12-09", zone);

  assert.deepEqual(monday.map(slot => [slot.mealKey, slot.restaurantId]), [["breakfast", restaurantA]]);
  assert.deepEqual(tuesday.map(slot => [slot.mealKey, slot.restaurantId]), [["lunch", restaurantB]]);
  assert.deepEqual(wednesday, []);
});

test("date overrides skip a routine meal, add an off-day meal, and change a restaurant", () => {
  const routine = routineWith([
    ["thursday", "breakfast", restaurantA],
    ["thursday", "lunch", restaurantA],
  ]);
  const overrides = {
    "2026-12-03": {
      breakfast: { action: "skip" },
      lunch: { action: "change", restaurantId: restaurantB },
      dinner: { action: "add", restaurantId: restaurantB },
    },
  };
  const result = buildPlanForDate(routine, overrides, "2026-12-03", zone);

  assert.deepEqual(result.map(slot => [slot.mealKey, slot.restaurantId]), [
    ["lunch", restaurantB],
    ["dinner", restaurantB],
  ]);
  assert.deepEqual(validateOverrides(overrides["2026-12-03"]).overrides, overrides["2026-12-03"]);
  assert.equal(validateOverrides({ breakfast: { action: "add", restaurantId: "unknown" } }).ok, false);
});

test("rolling window advances by local calendar date and scheduled time is timezone-aware", () => {
  const now = Date.parse("2026-12-03T05:30:00.000Z");
  const routine = routineWith([["thursday", "lunch"]]);

  assert.equal(localDateAt(now, zone), "2026-12-03");
  assert.deepEqual(buildRollingPlan(routine, {}, now, zone).map(slot => slot.serviceDate), ["2026-12-03"]);
  assert.equal(addLocalCalendarDays("2026-12-03", 2), "2026-12-05");
  assert.equal(nextScheduledRunAt(now, "07:00", zone), Date.parse("2026-12-03T06:00:00.000Z"));
  assert.equal(nextScheduledRunAt(Date.parse("2026-12-03T06:00:00.000Z"), "07:00", zone), Date.parse("2026-12-04T06:00:00.000Z"));
});

test("existing mock reservations are verified and missing eligible slots are submitted once", async () => {
  const state = createMealState();
  state.routine = routineWith([
    ["friday", "breakfast", restaurantA],
    ["friday", "lunch", restaurantB],
  ]);
  state.reservations.push({
    id: "existing",
    serviceDate: "2026-12-04",
    mealId: MEALS[0].id,
    restaurantId: restaurantA,
    status: "CONFIRMED_MOCK",
  });
  const submitted = [];
  const nowMs = Date.parse("2026-12-03T05:00:00.000Z");

  const result = await runAutomationCycle(state, {
    nowMs,
    timeZone: zone,
    runId: "scheduled-1",
    adapter: adapterFor(state, async (slot, attemptId, current) => {
      submitted.push(slotKey(slot));
      current.reservations.push({
        id: attemptId,
        serviceDate: slot.serviceDate,
        mealId: slot.mealId,
        restaurantId: slot.restaurantId,
        status: "CONFIRMED_MOCK",
      });
      return { kind: "accepted" };
    }),
  });

  assert.equal(result.confirmed, 2);
  assert.equal(submitted.length, 1);
  assert.equal(state.reservations.length, 2);
  assert.equal(state.latestAttempts[submitted[0]].status, "CONFIRMED");
  assert.equal(state.lastSyncAt, new Date(nowMs).toISOString());
  assert.equal(state.notifications.filter(event => event.type === "meal.reminder").length, 1);
});

test("24-hour cutoff is inclusive at the boundary and blocks submissions after it", async () => {
  const routine = routineWith([["friday", "breakfast"]]);
  const serviceDate = "2026-12-04";
  const cutoff = local(serviceDate, "07:00") - 24 * 60 * 60 * 1000;
  const boundaryState = createMealState();
  boundaryState.routine = routine;
  let boundarySubmissions = 0;
  await runAutomationCycle(boundaryState, {
    nowMs: cutoff,
    timeZone: zone,
    runId: "boundary",
    adapter: adapterFor(boundaryState, async slot => {
      boundarySubmissions++;
      boundaryState.reservations.push({
        id: "boundary-confirmed",
        serviceDate: slot.serviceDate,
        mealId: slot.mealId,
        restaurantId: slot.restaurantId,
        status: "CONFIRMED_MOCK",
      });
      return { kind: "accepted" };
    }),
  });

  const lateState = createMealState();
  lateState.routine = routine;
  let lateSubmissions = 0;
  await runAutomationCycle(lateState, {
    nowMs: cutoff + 1,
    timeZone: zone,
    runId: "late",
    adapter: adapterFor(lateState, async () => {
      lateSubmissions++;
      return { kind: "accepted" };
    }),
  });

  assert.equal(boundarySubmissions, 1);
  assert.equal(lateSubmissions, 0);
  assert.equal(getDashboardSlots(lateState, cutoff + 1, zone)[0].status, "MISSING");
  assert.match(getDashboardSlots(lateState, cutoff + 1, zone)[0].reason, /cutoff has passed/);
});

test("known definitive failures can retry on a later run, while uncertain attempts never retry", async () => {
  const routine = routineWith([["friday", "lunch"]]);
  const failedState = createMealState();
  failedState.routine = routine;
  let failureCalls = 0;
  const nowMs = Date.parse("2026-12-03T05:00:00.000Z");
  const failedAdapter = adapterFor(failedState, async (slot, attemptId, current) => {
    failureCalls++;
    if (failureCalls === 1) return { kind: "failed", definitive: true, reason: "Sample rejection." };
    current.reservations.push({
      id: attemptId,
      serviceDate: slot.serviceDate,
      mealId: slot.mealId,
      restaurantId: slot.restaurantId,
      status: "CONFIRMED_MOCK",
    });
    return { kind: "accepted" };
  });

  await runAutomationCycle(failedState, { nowMs, timeZone: zone, runId: "failure-1", adapter: failedAdapter });
  assert.equal(getDashboardSlots(failedState, nowMs, zone)[0].status, "FAILED");
  assert.equal(failedState.notifications.filter(event => event.type === "meal.failed").length, 1);
  await runAutomationCycle(failedState, { nowMs: nowMs + 1000, timeZone: zone, runId: "failure-2", adapter: failedAdapter });
  assert.equal(failureCalls, 2);
  assert.equal(getDashboardSlots(failedState, nowMs, zone)[0].status, "CONFIRMED");

  const uncertainState = createMealState();
  uncertainState.routine = routine;
  let uncertainCalls = 0;
  const uncertainAdapter = adapterFor(uncertainState, async () => {
    uncertainCalls++;
    return { kind: "uncertain", reason: "Simulated timeout after submission." };
  });
  await runAutomationCycle(uncertainState, { nowMs, timeZone: zone, runId: "uncertain-1", adapter: uncertainAdapter });
  await runAutomationCycle(uncertainState, { nowMs: nowMs + 1000, timeZone: zone, runId: "uncertain-2", adapter: uncertainAdapter });

  assert.equal(uncertainCalls, 1);
  assert.equal(getDashboardSlots(uncertainState, nowMs, zone)[0].status, "UNCERTAIN");
  assert.equal(uncertainState.notifications.filter(event => event.type === "meal.uncertain").length, 1);
});

test("recovery reconciles a committed reservation and quarantines an unverified submission", async () => {
  const state = createMealState();
  state.routine = routineWith([["friday", "dinner"]]);
  const slot = buildRollingPlan(state.routine, {}, Date.parse("2026-12-03T05:00:00.000Z"), zone)[0];
  state.latestAttempts[slot.slotKey] = {
    id: "crashed-after-write",
    slotKey: slot.slotKey,
    status: "SUBMITTING",
    createdAt: "2026-12-03T05:00:00.000Z",
  };
  assert.equal(getDashboardSlots(state, Date.parse("2026-12-03T05:00:00.000Z"), zone)[0].status, "PENDING");
  let submits = 0;
  const adapter = adapterFor(state, async () => {
    submits++;
    return { kind: "accepted" };
  });

  await runAutomationCycle(state, {
    nowMs: Date.parse("2026-12-03T05:01:00.000Z"),
    timeZone: zone,
    runId: "recovery",
    adapter,
  });
  assert.equal(submits, 0);
  assert.equal(state.latestAttempts[slot.slotKey].status, "UNCERTAIN");

  const confirmedState = createMealState();
  confirmedState.routine = state.routine;
  const confirmedSlot = buildRollingPlan(confirmedState.routine, {}, Date.parse("2026-12-03T05:00:00.000Z"), zone)[0];
  confirmedState.latestAttempts[confirmedSlot.slotKey] = {
    id: "crashed-after-submit",
    slotKey: confirmedSlot.slotKey,
    status: "SUBMITTING",
  };
  confirmedState.reservations.push({
    id: "mock-already-booked",
    serviceDate: confirmedSlot.serviceDate,
    mealId: confirmedSlot.mealId,
    restaurantId: confirmedSlot.restaurantId,
    status: "CONFIRMED_MOCK",
  });
  await runAutomationCycle(confirmedState, {
    nowMs: Date.parse("2026-12-03T05:02:00.000Z"),
    timeZone: zone,
    runId: "recovery-verified",
    adapter: adapterFor(confirmedState, async () => {
      submits++;
      return { kind: "accepted" };
    }),
  });
  assert.equal(submits, 0);
  assert.equal(confirmedState.latestAttempts[confirmedSlot.slotKey].status, "CONFIRMED");
});

test("recovery reconciles unfinished attempts even after their dates leave the rolling window", async () => {
  const nowMs = Date.parse("2026-12-03T05:00:00.000Z");
  const expiredDate = addLocalCalendarDays(localDateAt(nowMs, zone), -1);
  const slot = { serviceDate: expiredDate, mealKey: "breakfast", mealId: MEALS[0].id };
  const key = slotKey(slot);
  const uncertainState = createMealState();
  uncertainState.latestAttempts[key] = {
    id: "expired-unfinished",
    slotKey: key,
    serviceDate: slot.serviceDate,
    mealKey: slot.mealKey,
    mealId: slot.mealId,
    status: "SUBMITTING",
  };
  let submissions = 0;
  await runAutomationCycle(uncertainState, {
    nowMs,
    timeZone: zone,
    runId: "after-downtime",
    adapter: adapterFor(uncertainState, async () => {
      submissions++;
      return { kind: "accepted" };
    }),
  });
  assert.equal(submissions, 0);
  assert.equal(uncertainState.latestAttempts[key].status, "UNCERTAIN");

  const confirmedState = createMealState();
  confirmedState.latestAttempts[key] = { ...uncertainState.latestAttempts[key], status: "SUBMITTING" };
  confirmedState.reservations.push({
    id: "expired-reservation",
    serviceDate: expiredDate,
    mealId: MEALS[0].id,
    status: "CONFIRMED_MOCK",
  });
  await runAutomationCycle(confirmedState, {
    nowMs,
    timeZone: zone,
    runId: "reconcile-expired",
    adapter: adapterFor(confirmedState, async () => {
      submissions++;
      return { kind: "accepted" };
    }),
  });
  assert.equal(submissions, 0);
  assert.equal(confirmedState.latestAttempts[key].status, "CONFIRMED");
});

test("a later reservation-list match resolves uncertainty without a second submission", async () => {
  const state = createMealState();
  state.routine = routineWith([["friday", "dinner"]]);
  const nowMs = Date.parse("2026-12-03T05:00:00.000Z");
  const slot = buildRollingPlan(state.routine, {}, nowMs, zone)[0];
  state.latestAttempts[slot.slotKey] = { id: "uncertain-id", slotKey: slot.slotKey, status: "UNCERTAIN" };
  state.reservations.push({
    id: "late-list-entry",
    serviceDate: slot.serviceDate,
    mealId: slot.mealId,
    restaurantId: slot.restaurantId,
    status: "CONFIRMED_MOCK",
  });
  let submits = 0;

  await runAutomationCycle(state, {
    nowMs: nowMs + 1000,
    timeZone: zone,
    runId: "reconcile",
    adapter: adapterFor(state, async () => {
      submits++;
      return { kind: "accepted" };
    }),
  });

  assert.equal(submits, 0);
  assert.equal(state.latestAttempts[slot.slotKey].status, "CONFIRMED");
});

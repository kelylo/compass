export const WEEKDAYS = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
];

export const MEALS = [
  { key: "breakfast", id: "mock-menu-breakfast", name: "Breakfast", startTime: "07:00" },
  { key: "lunch", id: "mock-menu-lunch", name: "Lunch", startTime: "11:00" },
  { key: "dinner", id: "mock-menu-dinner", name: "Dinner", startTime: "18:00" },
];

export const RESTAURANTS = [
  { id: "mock-depot-central", name: "Sample Restaurant · Central" },
  { id: "mock-depot-campus", name: "Sample Restaurant · Campus" },
];

const DAY_MS = 864e5;
const CUTOFF_MS = 24 * 60 * 60 * 1000;
const mealByKey = new Map(MEALS.map(meal => [meal.key, meal]));
const validRestaurants = new Set(RESTAURANTS.map(restaurant => restaurant.id));

export const createDefaultRoutine = () => Object.fromEntries(
  WEEKDAYS.map(day => [day, Object.fromEntries(
    MEALS.map(meal => [meal.key, { enabled: false, restaurantId: RESTAURANTS[0].id }]),
  )]),
);

export const createMealState = () => ({
  version: 1,
  routine: createDefaultRoutine(),
  overrides: {},
  latestAttempts: {},
  attemptHistory: [],
  reservations: [],
  notifications: [],
  lastSyncAt: null,
  lastScheduledRunAt: null,
});

export function validateRoutine(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { ok: false, error: "Weekly routine must be an object." };
  }
  const routine = {};
  for (const day of WEEKDAYS) {
    const sourceDay = value[day];
    if (!sourceDay || typeof sourceDay !== "object" || Array.isArray(sourceDay)) {
      return { ok: false, error: `Routine is missing ${day}.` };
    }
    routine[day] = {};
    for (const meal of MEALS) {
      const source = sourceDay[meal.key];
      if (!source || typeof source !== "object" || Array.isArray(source) ||
          typeof source.enabled !== "boolean" || !validRestaurants.has(source.restaurantId)) {
        return { ok: false, error: `Invalid ${meal.name.toLowerCase()} setting for ${day}.` };
      }
      routine[day][meal.key] = {
        enabled: source.enabled,
        restaurantId: source.restaurantId,
      };
    }
  }
  return { ok: true, routine };
}

export function validateDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function validateOverrides(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { ok: false, error: "Date overrides must be an object." };
  }
  const overrides = {};
  for (const [mealKey, item] of Object.entries(value)) {
    if (!mealByKey.has(mealKey) || !item || typeof item !== "object" || Array.isArray(item)) {
      return { ok: false, error: "A date override contains an unknown meal." };
    }
    if (item.action === "skip") {
      overrides[mealKey] = { action: "skip" };
    } else if (item.action === "add" || item.action === "change") {
      if (!validRestaurants.has(item.restaurantId)) {
        return { ok: false, error: "Choose a sample restaurant for this override." };
      }
      overrides[mealKey] = { action: item.action, restaurantId: item.restaurantId };
    } else {
      return { ok: false, error: "Choose skip, add, or change for a date override." };
    }
  }
  return { ok: true, overrides };
}

function localParts(instant, timeZone) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(instant));
  return Object.fromEntries(parts.filter(part => part.type !== "literal").map(part => [part.type, Number(part.value)]));
}

export function localDateAt(instant, timeZone) {
  const parts = localParts(instant, timeZone);
  return `${parts.year}-${String(parts.month).padStart(2, "0")}-${String(parts.day).padStart(2, "0")}`;
}

export function localTimeAt(instant, timeZone) {
  const parts = localParts(instant, timeZone);
  return `${String(parts.hour).padStart(2, "0")}:${String(parts.minute).padStart(2, "0")}`;
}

export function localDateTimeToEpoch(date, time, timeZone) {
  if (!validateDate(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
    throw new Error("A valid local date and time are required.");
  }
  const [year, month, day] = date.split("-").map(Number);
  const [hour, minute] = time.split(":").map(Number);
  const desired = Date.UTC(year, month - 1, day, hour, minute);
  let candidate = desired;
  for (let attempt = 0; attempt < 4; attempt++) {
    const parts = localParts(candidate, timeZone);
    const represented = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute);
    const difference = desired - represented;
    if (!difference) return candidate;
    candidate += difference;
  }
  return candidate;
}

export function addLocalCalendarDays(date, amount) {
  if (!validateDate(date) || !Number.isInteger(amount)) throw new Error("Invalid calendar date offset.");
  const value = new Date(`${date}T00:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() + amount);
  return value.toISOString().slice(0, 10);
}

export function weekdayForDate(date) {
  if (!validateDate(date)) throw new Error("Invalid calendar date.");
  const day = new Date(`${date}T00:00:00.000Z`).getUTCDay();
  return WEEKDAYS[(day + 6) % 7];
}

export function nextScheduledRunAt(nowMs, runTime, timeZone) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(runTime)) throw new Error("Invalid daily run time.");
  const today = localDateAt(nowMs, timeZone);
  let next = localDateTimeToEpoch(today, runTime, timeZone);
  if (next <= nowMs) next = localDateTimeToEpoch(addLocalCalendarDays(today, 1), runTime, timeZone);
  return next;
}

export function slotKey(slot) {
  return `${slot.serviceDate}|${slot.mealId}`;
}

export function buildPlanForDate(routine, overrides, date, timeZone) {
  if (!validateDate(date)) throw new Error("Invalid plan date.");
  const dayRoutine = routine[weekdayForDate(date)];
  const dayOverrides = overrides[date] || {};
  const slots = [];
  for (const meal of MEALS) {
    const base = dayRoutine[meal.key];
    const override = dayOverrides[meal.key];
    if (override?.action === "skip") continue;
    if (override?.action === "add") {
      slots.push({
        serviceDate: date,
        mealKey: meal.key,
        mealId: meal.id,
        restaurantId: override.restaurantId,
        startAt: localDateTimeToEpoch(date, meal.startTime, timeZone),
      });
    } else if (base.enabled) {
      slots.push({
        serviceDate: date,
        mealKey: meal.key,
        mealId: meal.id,
        restaurantId: override?.action === "change" ? override.restaurantId : base.restaurantId,
        startAt: localDateTimeToEpoch(date, meal.startTime, timeZone),
      });
    }
  }
  return slots.map(slot => ({
    ...slot,
    slotKey: slotKey(slot),
    cutoffAt: slot.startAt - CUTOFF_MS,
  }));
}

export function buildRollingPlan(routine, overrides, nowMs, timeZone, days = 3) {
  const today = localDateAt(nowMs, timeZone);
  return Array.from({ length: days }, (_, offset) =>
    buildPlanForDate(routine, overrides, addLocalCalendarDays(today, offset), timeZone),
  ).flat();
}

function recordAttempt(state, attempt, nowMs, status, details = {}) {
  attempt.status = status;
  attempt.updatedAt = new Date(nowMs).toISOString();
  Object.assign(attempt, details);
  state.latestAttempts[attempt.slotKey] = { ...attempt };
  state.attemptHistory.push({
    attemptId: attempt.id,
    slotKey: attempt.slotKey,
    status,
    at: attempt.updatedAt,
    ...(details.reason ? { reason: details.reason } : {}),
  });
  if (state.attemptHistory.length > 1000) state.attemptHistory = state.attemptHistory.slice(-1000);
}

function recordNotification(state, eventKey, type, message, nowMs) {
  if (state.notifications.some(event => event.eventKey === eventKey)) return;
  state.notifications.unshift({
    id: eventKey,
    eventKey,
    type,
    message,
    channel: "Telegram mock",
    status: "MOCK_SENT",
    createdAt: new Date(nowMs).toISOString(),
  });
  state.notifications = state.notifications.slice(0, 100);
}

const hasReservation = (reservations, slot) => reservations.some(item =>
  item.serviceDate === slot.serviceDate && item.mealId === slot.mealId && item.status === "CONFIRMED_MOCK",
);

export async function runAutomationCycle(state, {
  nowMs,
  timeZone,
  runId,
  adapter,
  persist = async () => {},
}) {
  const slots = buildRollingPlan(state.routine, state.overrides, nowMs, timeZone);
  let existing = await adapter.listReservations();
  let confirmed = 0;
  let failed = 0;
  let uncertain = 0;

  for (const [key, pending] of Object.entries(state.latestAttempts)) {
    if (pending.status !== "SUBMITTING" && pending.status !== "UNCERTAIN") continue;
    const inWindow = slots.some(slot => slot.slotKey === key);
    const reservation = existing.find(item =>
      item.serviceDate === pending.serviceDate &&
      item.mealId === pending.mealId &&
      item.status === "CONFIRMED_MOCK",
    );
    if (reservation) {
      recordAttempt(state, pending, nowMs, "CONFIRMED");
      if (!inWindow) confirmed++;
      await persist(state);
    } else if (pending.status === "SUBMITTING") {
      recordAttempt(state, pending, nowMs, "UNCERTAIN", {
        reason: "Recovered an unfinished submission; no duplicate was attempted.",
      });
      recordNotification(state, `meal.uncertain:${pending.id}`, "meal.uncertain", `${pending.serviceDate} ${pending.mealKey} is uncertain after recovery; no retry was made.`, nowMs);
      if (!inWindow) uncertain++;
      await persist(state);
    }
    if (key !== pending.slotKey) throw new Error("Stored meal attempt key does not match its slot.");
  }

  for (const slot of slots) {
    let attempt = state.latestAttempts[slot.slotKey];
    if (hasReservation(existing, slot)) {
      if (attempt && attempt.status !== "CONFIRMED") {
        recordAttempt(state, attempt, nowMs, "CONFIRMED");
        await persist(state);
      }
      confirmed++;
      continue;
    }

    if (attempt?.status === "UNCERTAIN" || attempt?.status === "CONFIRMED") {
      if (attempt.status === "CONFIRMED") {
        recordAttempt(state, attempt, nowMs, "UNCERTAIN", { reason: "Previously verified reservation is absent from the mock list." });
        recordNotification(state, `meal.uncertain:${attempt.id}`, "meal.uncertain", `${slot.serviceDate} ${slot.mealKey} needs manual review; no retry was made.`, nowMs);
        uncertain++;
        await persist(state);
      } else {
        uncertain++;
      }
      continue;
    }

    if (attempt?.status === "SUBMITTING") {
      recordAttempt(state, attempt, nowMs, "UNCERTAIN", { reason: "Recovered an unfinished submission; no duplicate was attempted." });
      recordNotification(state, `meal.uncertain:${attempt.id}`, "meal.uncertain", `${slot.serviceDate} ${slot.mealKey} is uncertain after recovery; no retry was made.`, nowMs);
      uncertain++;
      await persist(state);
      continue;
    }

    if (nowMs > slot.cutoffAt) continue;
    if (attempt?.status === "FAILED" && !attempt.retryable) {
      failed++;
      continue;
    }

    attempt = {
      id: `${slot.slotKey}|${runId}|${state.attemptHistory.length}`,
      slotKey: slot.slotKey,
      serviceDate: slot.serviceDate,
      mealKey: slot.mealKey,
      mealId: slot.mealId,
      restaurantId: slot.restaurantId,
      createdAt: new Date(nowMs).toISOString(),
    };
    recordAttempt(state, attempt, nowMs, "SUBMITTING");
    await persist(state);

    let result;
    try {
      result = await adapter.submit(slot, attempt.id);
    } catch {
      result = { kind: "uncertain", reason: "Submission result could not be determined." };
    }

    if (result?.kind === "failed" && result.definitive === true) {
      recordAttempt(state, attempt, nowMs, "FAILED", {
        reason: result.reason || "The mock backend rejected the submission.",
        retryable: true,
      });
      recordNotification(state, `meal.failed:${attempt.id}`, "meal.failed", `${slot.serviceDate} ${slot.mealKey} failed in the mock; a later run may safely retry.`, nowMs);
      failed++;
      await persist(state);
      continue;
    }

    if (result?.kind === "uncertain") {
      recordAttempt(state, attempt, nowMs, "UNCERTAIN", {
        reason: result.reason || "Submission outcome could not be determined.",
      });
      recordNotification(state, `meal.uncertain:${attempt.id}`, "meal.uncertain", `${slot.serviceDate} ${slot.mealKey} is uncertain; no automatic retry will be made.`, nowMs);
      uncertain++;
      await persist(state);
      continue;
    }

    try {
      existing = await adapter.listReservations();
    } catch {
      existing = [];
    }
    if (hasReservation(existing, slot)) {
      recordAttempt(state, attempt, nowMs, "CONFIRMED");
      recordNotification(state, `meal.confirmed:${attempt.id}`, "meal.confirmed", `${slot.serviceDate} ${slot.mealKey} verified in the mock reservation list.`, nowMs);
      confirmed++;
    } else {
      recordAttempt(state, attempt, nowMs, "UNCERTAIN", {
        reason: "The mock reservation list did not verify the submission.",
      });
      recordNotification(state, `meal.uncertain:${attempt.id}`, "meal.uncertain", `${slot.serviceDate} ${slot.mealKey} could not be verified; no automatic retry will be made.`, nowMs);
      uncertain++;
    }
    await persist(state);
  }

  const syncedAt = new Date(nowMs).toISOString();
  state.lastSyncAt = syncedAt;
  state.lastScheduledRunAt = syncedAt;
  recordNotification(
    state,
    `meal.reminder:${localDateAt(nowMs, timeZone)}`,
    "meal.reminder",
    "The daily mock meal sync ran. Review missing, failed, or uncertain meals in Compass.",
    nowMs,
  );
  await persist(state);
  return { confirmed, failed, uncertain, slots: slots.length, syncedAt };
}

export function getDashboardSlots(state, nowMs, timeZone) {
  return buildRollingPlan(state.routine, state.overrides, nowMs, timeZone).map(slot => {
    const reservation = state.reservations.find(item =>
      item.serviceDate === slot.serviceDate && item.mealId === slot.mealId && item.status === "CONFIRMED_MOCK",
    );
    const attempt = state.latestAttempts[slot.slotKey];
    let status = "MISSING";
    let reason = nowMs > slot.cutoffAt ? "The 24-hour mock cutoff has passed." : "No mock reservation is recorded yet.";
    if (reservation) {
      status = "CONFIRMED";
      reason = "Verified against the mock reservation list.";
    } else if (attempt?.status === "SUBMITTING") {
      status = "PENDING";
      reason = "A mock submission is in progress.";
    } else if (attempt?.status === "FAILED") {
      status = "FAILED";
      reason = attempt.reason || "The mock submission failed.";
    } else if (attempt?.status === "UNCERTAIN" || attempt?.status === "CONFIRMED") {
      status = "UNCERTAIN";
      reason = attempt.reason || "Needs manual review; automatic retry is disabled.";
    }
    return {
      serviceDate: slot.serviceDate,
      mealKey: slot.mealKey,
      mealId: slot.mealId,
      restaurantId: slot.restaurantId,
      startAt: new Date(slot.startAt).toISOString(),
      cutoffAt: new Date(slot.cutoffAt).toISOString(),
      status,
      reason,
      reservationId: reservation?.id || null,
    };
  });
}

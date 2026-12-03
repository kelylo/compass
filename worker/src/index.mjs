const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILED_LOGINS = 5;
const PBKDF2_ITERATIONS = 210_000;
const MAX_REQUEST_BYTES = 1_048_576;
const MAX_SYNC_CHANGES = 500;
const MAX_ROW_BYTES = 262_144;
const SYNC_TABLES = new Set([
  "settings",
  "link_codes",
  "motivators",
  "exercises",
  "gym_plan",
  "gym_ticks",
  "tasks",
  "task_ticks",
  "messages",
  "notification_log",
  "library_state",
  "focus_sessions",
  "focus_tracks",
]);
const TELEGRAM_BOT_USERNAME = "BlueprintCompassbot";
const TELEGRAM_WEBHOOK_PREFIX = "/telegram-hook/";
const APP_ORIGIN = "https://raspy-wildflower-bc5c.kelylo.workers.dev";
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const encoder = new TextEncoder();

function jsonResponse(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      ...headers,
    },
  });
}

function fail(status, code, message, headers) {
  return jsonResponse({ error: { code, message } }, status, headers);
}

export function normalizeUsername(value) {
  if (typeof value !== "string") return null;
  const username = value.trim().toLowerCase();
  return /^[a-z0-9][a-z0-9._-]{2,31}$/.test(username) ? username : null;
}

export function isSameOriginMutation(request) {
  if (request.method === "GET" || request.method === "HEAD" || request.method === "OPTIONS") {
    return true;
  }
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

function base64(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function fromBase64(value) {
  return Uint8Array.from(atob(value), (char) => char.charCodeAt(0));
}

async function passwordHash(password, salt) {
  const key = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, [
    "deriveBits",
  ]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations: PBKDF2_ITERATIONS },
    key,
    256,
  );
  return new Uint8Array(bits);
}

async function hashToken(token) {
  return base64(new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(token))));
}

function randomBytes(length) {
  return crypto.getRandomValues(new Uint8Array(length));
}

async function readJson(request) {
  const declaredLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_REQUEST_BYTES) {
    return { error: "request_too_large" };
  }
  const reader = request.body?.getReader();
  if (!reader) return { error: "invalid_json" };
  const chunks = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_REQUEST_BYTES) {
      await reader.cancel();
      return { error: "request_too_large" };
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  const text = new TextDecoder().decode(bytes);
  try {
    return { value: JSON.parse(text) };
  } catch {
    return { error: "invalid_json" };
  }
}

function validTimestamp(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

function validateSyncRequest(value) {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    !validTimestamp(value.since) ||
    !Array.isArray(value.changes) ||
    value.changes.length > MAX_SYNC_CHANGES
  ) {
    return null;
  }

  const changes = [];
  for (const change of value.changes) {
    if (
      !change ||
      typeof change !== "object" ||
      Array.isArray(change) ||
      !SYNC_TABLES.has(change.table) ||
      typeof change.id !== "string" ||
      !UUID_PATTERN.test(change.id) ||
      !validTimestamp(change.updated_at) ||
      !(change.deleted_at === null || validTimestamp(change.deleted_at)) ||
      !change.data ||
      typeof change.data !== "object" ||
      Array.isArray(change.data)
    ) {
      return null;
    }
    if (change.table !== "messages" && change.tone !== undefined) return null;
    const tone = change.table === "messages" ? change.tone ?? change.data.tone ?? null : null;
    if (tone !== null && !["warm", "coach", "short"].includes(tone)) return null;
    if (change.table === "focus_sessions") {
      const session = change.data;
      if (
        !["bear", "panda"].includes(session.scene) ||
        !Number.isSafeInteger(session.planned_min) ||
        session.planned_min < 1 ||
        session.planned_min > 180 ||
        !Number.isSafeInteger(session.focused_ms) ||
        session.focused_ms < 0 ||
        typeof session.started_at !== "string" ||
        typeof session.ends_at !== "string" ||
        !(session.finished_at === null || typeof session.finished_at === "string") ||
        typeof session.completed !== "boolean" ||
        !(session.task_id === null || typeof session.task_id === "string") ||
        !(session.track_id === null || typeof session.track_id === "string")
      ) {
        return null;
      }
    }
    if (change.table === "focus_tracks") {
      const track = change.data;
      if (
        !["file", "audio_url", "youtube", "builtin"].includes(track.kind) ||
        typeof track.title !== "string" ||
        !(track.url === null || typeof track.url === "string") ||
        (track.kind === "file" && track.url !== null) ||
        Object.keys(track).some((key) => !["kind", "title", "url"].includes(key))
      ) {
        return null;
      }
    }
    const dataJson = JSON.stringify(change.data);
    if (encoder.encode(dataJson).byteLength > MAX_ROW_BYTES) return null;
    changes.push({
      table: change.table,
      id: change.id.toLowerCase(),
      updated_at: change.updated_at,
      deleted_at: change.deleted_at,
      data_json: dataJson,
      ...(change.table === "messages" ? { tone } : {}),
    });
  }
  return { since: value.since, changes };
}

function cookieValue(request, name) {
  const cookie = request.headers.get("cookie") || "";
  for (const part of cookie.split(";")) {
    const separator = part.indexOf("=");
    if (separator > 0 && part.slice(0, separator).trim() === name) {
      return part.slice(separator + 1).trim();
    }
  }
  return null;
}

function serializeRow(row) {
  const result = {
    table: row.table ?? row.table_name,
    id: row.id,
    updated_at: row.updated_at,
    deleted_at: row.deleted_at,
    data: JSON.parse(row.data_json),
  };
  if ((row.table ?? row.table_name) === "messages") result.tone = row.tone ?? null;
  return result;
}

async function getSession(request, env) {
  const token = cookieValue(request, "compass_session");
  if (!token || token.length > 200) return null;
  const tokenHash = await hashToken(token);
  const session = await env.DB.prepare(
    "SELECT user_id, expires_at FROM sessions WHERE token_hash = ?1",
  )
    .bind(tokenHash)
    .first();
  if (!session) return null;
  if (session.expires_at <= Date.now()) {
    await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?1").bind(tokenHash).run();
    return null;
  }
  return { userId: session.user_id, tokenHash };
}

async function createSession(user, env) {
  const token = base64(randomBytes(32)).replace(/=/g, "");
  const tokenHash = await hashToken(token);
  const expiresAt = Date.now() + SESSION_TTL_SECONDS * 1000;
  await env.DB.prepare(
    "INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?1, ?2, ?3, ?4)",
  )
    .bind(tokenHash, user.id, expiresAt, Date.now())
    .run();
  return {
    "set-cookie": `compass_session=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_TTL_SECONDS}`,
  };
}

async function handleRegister(request, env) {
  const parsed = await readJson(request);
  if (parsed.error) return fail(parsed.error === "invalid_json" ? 400 : 413, parsed.error, "Invalid request body.");
  const username = normalizeUsername(parsed.value?.username);
  const password = parsed.value?.password;
  const id = typeof parsed.value?.id === "string" ? parsed.value.id.toLowerCase() : "";
  if (!username || !UUID_PATTERN.test(id) || typeof password !== "string" || Array.from(password).length < 8 || encoder.encode(password).length > 1024) {
    return fail(400, "invalid_credentials", "Include a valid UUID and username; use a password of at least 8 characters.");
  }
  const salt = randomBytes(16);
  const hash = await passwordHash(password, salt);
  const now = Date.now();
  const user = { id, username };
  try {
    await env.DB.prepare(
      "INSERT INTO users (id, username, password_salt, password_hash, created_at, updated_at, deleted_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, NULL)",
    )
      .bind(user.id, user.username, base64(salt), base64(hash), now, now)
      .run();
  } catch (error) {
    if (String(error?.message || error).toLowerCase().includes("unique")) {
      return fail(409, "username_taken", "That username is already registered.");
    }
    throw error;
  }
  return jsonResponse({ user }, 201, await createSession(user, env));
}

async function handleLogin(request, env) {
  const parsed = await readJson(request);
  if (parsed.error) return fail(parsed.error === "invalid_json" ? 400 : 413, parsed.error, "Invalid request body.");
  const username = normalizeUsername(parsed.value?.username);
  const password = parsed.value?.password;
  if (!username || typeof password !== "string" || encoder.encode(password).length > 1024) {
    return fail(400, "invalid_credentials", "Enter a valid username and password.");
  }

  const now = Date.now();
  await env.DB.prepare("DELETE FROM login_failures WHERE failed_at <= ?1")
    .bind(now - LOGIN_WINDOW_MS)
    .run();
  const failures = await env.DB.prepare(
    "SELECT COUNT(*) AS count, MIN(failed_at) AS oldest FROM login_failures WHERE username = ?1 AND failed_at > ?2",
  )
    .bind(username, now - LOGIN_WINDOW_MS)
    .first();
  if (failures?.count >= MAX_FAILED_LOGINS) {
    const retrySeconds = Math.max(1, Math.ceil((failures.oldest + LOGIN_WINDOW_MS - now) / 1000));
    return fail(429, "login_rate_limited", "Too many failed sign-in attempts.", {
      "retry-after": String(retrySeconds),
    });
  }

  const user = await env.DB.prepare(
    "SELECT id, username, password_salt, password_hash FROM users WHERE username = ?1",
  )
    .bind(username)
    .first();
  const salt = user ? fromBase64(user.password_salt) : new Uint8Array(16);
  const actualHash = await passwordHash(password, salt);
  const expectedHash = user ? fromBase64(user.password_hash) : new Uint8Array(32);
  let difference = actualHash.length ^ expectedHash.length;
  for (let index = 0; index < actualHash.length; index += 1) {
    difference |= actualHash[index] ^ (expectedHash[index] || 0);
  }
  const matches = Boolean(user) && difference === 0;

  if (!matches) {
    await env.DB.prepare("INSERT INTO login_failures (username, failed_at) VALUES (?1, ?2)")
      .bind(username, now)
      .run();
    return fail(401, "invalid_credentials", "Invalid username or password.");
  }
  await env.DB.prepare("DELETE FROM login_failures WHERE username = ?1").bind(username).run();
  const publicUser = { id: user.id, username: user.username };
  return jsonResponse({ user: publicUser }, 200, await createSession(publicUser, env));
}

async function handleSync(request, env, userId) {
  const parsed = await readJson(request);
  if (parsed.error) return fail(parsed.error === "invalid_json" ? 400 : 413, parsed.error, "Invalid request body.");
  const input = validateSyncRequest(parsed.value);
  if (!input) return fail(400, "invalid_sync", "Sync payload or row is invalid.");

  const latest = new Map();
  for (const change of input.changes) {
    const key = `${change.table}:${change.id}`;
    const prior = latest.get(key);
    if (!prior || change.updated_at > prior.updated_at) latest.set(key, change);
  }

  for (const change of latest.values()) {
    const existing = await env.DB.prepare(
      `SELECT updated_at FROM "${change.table}" WHERE user_id = ?1 AND id = ?2`,
    )
      .bind(userId, change.id)
      .first();
    if (existing && existing.updated_at >= change.updated_at) continue;
    if (change.table === "messages") {
      await env.DB.prepare(
        'INSERT INTO "messages" (user_id, id, updated_at, deleted_at, data_json, tone) VALUES (?1, ?2, ?3, ?4, ?5, ?6) ON CONFLICT (user_id, id) DO UPDATE SET updated_at = excluded.updated_at, deleted_at = excluded.deleted_at, data_json = excluded.data_json, tone = excluded.tone',
      )
        .bind(userId, change.id, change.updated_at, change.deleted_at, change.data_json, change.tone)
        .run();
    } else if (change.table === "focus_sessions") {
      const row = change.data_json && JSON.parse(change.data_json);
      await env.DB.prepare(
        'INSERT INTO "focus_sessions" (user_id,id,updated_at,deleted_at,task_id,scene,planned_min,focused_ms,started_at,ends_at,finished_at,completed,track_id,data_json) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14) ON CONFLICT(user_id,id) DO UPDATE SET updated_at=excluded.updated_at,deleted_at=excluded.deleted_at,task_id=excluded.task_id,scene=excluded.scene,planned_min=excluded.planned_min,focused_ms=excluded.focused_ms,started_at=excluded.started_at,ends_at=excluded.ends_at,finished_at=excluded.finished_at,completed=excluded.completed,track_id=excluded.track_id,data_json=excluded.data_json',
      )
        .bind(
          userId, change.id, change.updated_at, change.deleted_at, row.task_id, row.scene,
          row.planned_min, row.focused_ms, row.started_at, row.ends_at, row.finished_at,
          row.completed ? 1 : 0, row.track_id, change.data_json,
        )
        .run();
    } else if (change.table === "focus_tracks") {
      const row = JSON.parse(change.data_json);
      await env.DB.prepare(
        'INSERT INTO "focus_tracks" (user_id,id,updated_at,deleted_at,kind,title,url,data_json) VALUES (?1,?2,?3,?4,?5,?6,?7,?8) ON CONFLICT(user_id,id) DO UPDATE SET updated_at=excluded.updated_at,deleted_at=excluded.deleted_at,kind=excluded.kind,title=excluded.title,url=excluded.url,data_json=excluded.data_json',
      )
        .bind(userId, change.id, change.updated_at, change.deleted_at, row.kind, row.title, row.url, change.data_json)
        .run();
    } else {
      await env.DB.prepare(
        `INSERT INTO "${change.table}" (user_id, id, updated_at, deleted_at, data_json) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT (user_id, id) DO UPDATE SET updated_at = excluded.updated_at, deleted_at = excluded.deleted_at, data_json = excluded.data_json`,
      )
        .bind(userId, change.id, change.updated_at, change.deleted_at, change.data_json)
        .run();
    }
  }

  const rows = [];
  await Promise.all(
    [...SYNC_TABLES].map(async (table) => {
      const result = await env.DB.prepare(
        `SELECT '${table}' AS table_name, id, updated_at, deleted_at, data_json${table === "messages" ? ", tone" : ""} FROM "${table}" WHERE user_id = ?1 AND updated_at >= ?2${table === "notification_log" ? " AND notification_kind IS NULL" : ""}`,
      )
        .bind(userId, input.since)
        .all();
      for (const row of result.results || []) rows.push(serializeRow(row));
    }),
  );
  rows.sort((a, b) => a.updated_at - b.updated_at || a.table.localeCompare(b.table) || a.id.localeCompare(b.id));
  const cursor = rows.reduce((value, row) => Math.max(value, row.updated_at), input.since);
  return jsonResponse({ changes: rows, cursor, server_time: Date.now() });
}

const DEFAULT_MESSAGES = {
  reminder_task: {
    warm: [
      "{minutes} minutes at {time}: {next_task}. Begin gently.",
      "A small start is waiting: {next_task} at {time} ({minutes} min).",
      "Your next step is ready: {next_task}, starting at {time}.",
      "Make room for {next_task} at {time}. Two minutes is enough to begin.",
    ],
    coach: [
      "{minutes} min block at {time}: {next_task}. Start with 2 minutes.",
      "Show up at {time}. Start {next_task} and build momentum.",
      "Your block starts at {time}: {next_task}. Begin now, keep it simple.",
      "Do the first two minutes of {next_task} at {time}.",
    ],
    short: [
      "{time} · {next_task} · {minutes} min.",
      "Next: {next_task} at {time}.",
      "{minutes} min. Start {next_task}.",
      "Time for {next_task}.",
    ],
  },
  reminder_gym: {
    warm: ["Your gym block begins at {time}. One line at a time.", "Gym time at {time}; take it at your pace.", "A steady gym session starts at {time}.", "Your Rep Dedications block is at {time}."],
    coach: ["Gym block at {time}. Show up and do the next rep.", "At {time}: train anyway, one set at a time.", "Your gym block starts at {time}. Get moving.", "Rep Dedications at {time}. Start strong."],
    short: ["Gym at {time}.", "Rep Dedications · {time}.", "Gym block starts {time}.", "Time to train: {time}."],
  },
  review_great: {
    warm: [
      "{name}, day done: {done}/{total}. {streak} days in a row. You are becoming who you practice.",
      "A lovely full day, {name}: {done}/{total}. Focus: {focus_minutes} minutes across {focus_sessions} sessions.",
      "{name}, you followed through today. {done}/{total}; your next step is {next_task}.",
      "Today was yours, {name}: {done}/{total}. Keep the calm momentum tomorrow.",
    ],
    coach: [
      "Day complete: {done}/{total}. Streak {streak}. Focus: {focus_minutes} min in {focus_sessions} sessions.",
      "You did the work, {name}: {done}/{total}. Set up tomorrow's first win: {next_task}.",
      "Full marks today. {done}/{total}. Protect the streak and repeat the basics.",
      "Strong execution: {done}/{total}. Take the win, then plan the next step.",
    ],
    short: [
      "Done: {done}/{total}. Focus {focus_minutes} min · {focus_sessions} sessions.",
      "Day complete. Streak: {streak}.",
      "{done}/{total}. Good work, {name}.",
      "Full day done. Next: {next_task}.",
    ],
  },
  review_good: {
    warm: [
      "Solid day, {name}: {done}/{total}. Tomorrow's first win: {next_task}.",
      "You made real progress: {percent}%. Focus: {focus_minutes} minutes in {focus_sessions} sessions.",
      "Good work today. Keep one promise tomorrow: {next_task}.",
      "{done}/{total} today. Notice what helped, and carry it forward.",
    ],
    coach: [
      "{done}/{total} today ({percent}%). Tomorrow, start with {next_task}.",
      "More than halfway there. Choose the next action now: {next_task}.",
      "Progress made: {percent}%. Focus logged: {focus_minutes} min / {focus_sessions} sessions.",
      "Good day. Keep the chain moving with {next_task}.",
    ],
    short: [
      "{done}/{total} · {percent}%. Focus {focus_minutes} min / {focus_sessions} sessions.",
      "Solid progress. Next: {next_task}.",
      "{percent}% done. Repeat tomorrow.",
      "Good work, {name}.",
    ],
  },
  review_low: {
    warm: [
      "{done}/{total} today. Not a failure. Make tomorrow's first step 2 minutes: {next_task}.",
      "A hard day is still a day. Choose one gentle start: {next_task}.",
      "You can begin again tomorrow. Keep the first step small.",
      "No judgment, {name}. Rest, then take one small step tomorrow.",
    ],
    coach: [
      "{done}/{total} today. Reset now: make {next_task} the first 2-minute action tomorrow.",
      "Today is data, not a verdict. Identify one obstacle and plan around it.",
      "Under halfway today. Protect tomorrow's first block: {next_task}.",
      "Review the weakest area, then make its next step small and specific.",
    ],
    short: [
      "{done}/{total}. Reset tomorrow with {next_task}.",
      "No judgment. Start small tomorrow.",
      "{percent}% today. One small step next.",
      "Reset. Pick the first action.",
    ],
  },
  review_zero: {
    warm: [
      "Nothing checked today; you still get a fresh start tomorrow.",
      "A quiet day is not your whole story. Begin again gently.",
      "Rest without judgment. Tomorrow, choose one tiny action.",
      "You are still here. That is enough to begin again.",
    ],
    coach: [
      "Zero today. Remove one obstacle and schedule a 2-minute start tomorrow.",
      "No ticks today. Reset the plan; start with {next_task}.",
      "Review what blocked you, then choose one concrete first action.",
      "Missed today. Build the smallest possible start for tomorrow.",
    ],
    short: ["Zero today. Reset tomorrow.", "Rest. Begin again.", "No ticks. One small step next.", "Tomorrow is a new start."],
  },
  streak: {
    warm: ["{streak} days of showing up. That is something to be proud of.", "Your {streak}-day streak is built one day at a time.", "Look at you: {streak} steady days.", "{streak} days in a row. Keep the rhythm kind."],
    coach: ["{streak}-day streak. Keep the next promise small and repeatable.", "Milestone reached: {streak} days. Protect the routine.", "{streak} days. Consistency is the advantage.", "You built {streak} days. Do the next one."],
    short: ["Streak: {streak} days.", "{streak} days. Keep going.", "Milestone: {streak}.", "Your streak is {streak}."],
  },
  comeback: {
    warm: ["Yesterday was a miss. Never miss twice: do the small version now.", "One quiet day does not define you. Take one kind step today.", "Welcome back. Begin with the easiest next action.", "The next small step is enough. Start again today."],
    coach: ["Yesterday was missed. Break the pattern now with one small action.", "Never miss twice. Do the first two minutes of {next_task}.", "Reset the system: choose a time and start the smallest version.", "One day off. Get back on track with {next_task}."],
    short: ["Never miss twice. Start small.", "Welcome back. One step now.", "Reset and begin.", "Small version. Today."],
  },
};

const TELEGRAM_COMMANDS = [
  { command: "start", description: "Connect your Compass account" },
  { command: "help", description: "Show available commands" },
  { command: "time", description: "Set your daily review time" },
  { command: "remind", description: "Set task reminder minutes" },
  { command: "today", description: "See today's progress" },
  { command: "week", description: "See this week's progress" },
  { command: "month", description: "See this month's progress" },
  { command: "streak", description: "See your current streak" },
  { command: "pause", description: "Pause reminders" },
  { command: "resume", description: "Resume reminders" },
  { command: "tone", description: "Set message tone" },
  { command: "timezone", description: "Set your timezone" },
  { command: "settings", description: "Show reminder settings" },
  { command: "unlink", description: "Disconnect Telegram" },
  { command: "link", description: "Connect with a one-time code" },
];

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char]);
}

function validTimezone(value) {
  if (typeof value !== "string" || value.length > 64 || !value.includes("/")) return false;
  try {
    new Intl.DateTimeFormat("en", { timeZone: value }).format();
    return true;
  } catch {
    return false;
  }
}

function localParts(timestamp, timezone) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(timestamp));
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return {
    date: `${values.year}-${values.month}-${values.day}`,
    hour: Number(values.hour),
    minute: Number(values.minute),
  };
}

function shiftDate(dateKey, days) {
  const date = new Date(`${dateKey}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

async function getOwnerSettings(env, userId) {
  const row = await env.DB.prepare(
    "SELECT id, updated_at, deleted_at, data_json FROM settings WHERE user_id = ?1 AND deleted_at IS NULL ORDER BY updated_at DESC LIMIT 1",
  ).bind(userId).first();
  return row ? { ...row, data: JSON.parse(row.data_json) } : null;
}

async function updateOwnerSettings(env, userId, changes) {
  const existing = await getOwnerSettings(env, userId);
  const id = existing?.id || crypto.randomUUID();
  const data = { ...(existing?.data || {}), ...changes };
  const now = Math.max(Date.now(), Number(existing?.updated_at || 0) + 1);
  await env.DB.prepare(
    "INSERT INTO settings (user_id,id,updated_at,deleted_at,data_json) VALUES (?1,?2,?3,NULL,?4) ON CONFLICT(user_id,id) DO UPDATE SET updated_at=excluded.updated_at,deleted_at=NULL,data_json=excluded.data_json",
  ).bind(userId, id, now, JSON.stringify(data)).run();
  return data;
}

async function selectRows(env, table, userId) {
  const result = await env.DB.prepare(
    `SELECT id, updated_at, deleted_at, data_json${table === "messages" ? ", tone" : ""} FROM "${table}" WHERE user_id = ?1 AND deleted_at IS NULL`,
  ).bind(userId).all();
  return (result.results || []).map((row) => ({
    id: row.id,
    updated_at: row.updated_at,
    ...JSON.parse(row.data_json),
    ...(table === "messages" ? { tone: row.tone ?? null } : {}),
  }));
}

function templateText(template, values) {
  return escapeHtml(template).replace(/\{([a-z_]+)\}/g, (_match, key) => escapeHtml(values[key] ?? ""));
}

async function pickMessage(env, userId, kind, tone, values) {
  const customRows = await selectRows(env, "messages", userId);
  const custom = customRows
    .filter((row) => row.kind === kind && row.active !== false && (!row.tone || row.tone === tone))
    .map((row) => ({ key: `custom:${row.id}`, text: row.text }));
  const defaults = (DEFAULT_MESSAGES[kind]?.[tone] || DEFAULT_MESSAGES[kind]?.warm || [])
    .map((text, index) => ({ key: `default:${tone}:${kind}:${index}`, text }));
  const choices = custom.length ? custom : defaults;
  if (!choices.length) return "";
  const previous = await env.DB.prepare(
    "SELECT template_key FROM notification_log WHERE user_id = ?1 AND template_kind = ?2 AND template_key IS NOT NULL ORDER BY sent_at DESC LIMIT 1",
  ).bind(userId, kind).first();
  const candidates = choices.filter((item) => item.key !== previous?.template_key);
  const pool = candidates.length ? candidates : choices;
  const index = crypto.getRandomValues(new Uint32Array(1))[0] % pool.length;
  const chosen = pool[index];
  return { text: templateText(chosen.text, values), key: chosen.key };
}

async function telegramApi(env, method, payload) {
  const token = env.TELEGRAM_BOT_TOKEN;
  if (!token) return { ok: false, status: 503, retryAfter: 60 };
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3500);
  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const body = await response.json().catch(() => ({}));
    if (response.status === 429) {
      return { ok: false, status: 429, retryAfter: Number(body?.parameters?.retry_after) || 60 };
    }
    return { ok: Boolean(response.ok && body?.ok), status: response.status };
  } catch {
    return { ok: false, status: 503, retryAfter: 60 };
  } finally {
    clearTimeout(timeout);
  }
}

async function registerTelegramCommands(env) {
  await telegramApi(env, "setMyCommands", { commands: TELEGRAM_COMMANDS });
}

async function sendTelegramText(env, chatId, text, options = {}) {
  return telegramApi(env, "sendMessage", {
    chat_id: chatId,
    text,
    parse_mode: "HTML",
    ...(options.reply_markup ? { reply_markup: options.reply_markup } : {}),
  });
}

async function queueTelegramText(env, userId, chatId, text, replyMarkup) {
  await env.DB.prepare(
    "INSERT INTO telegram_outbox (id,user_id,chat_id,text,reply_markup_json,send_at,attempts) VALUES (?1,?2,?3,?4,?5,?6,0)",
  ).bind(crypto.randomUUID(), userId, String(chatId), text, replyMarkup ? JSON.stringify(replyMarkup) : null, Date.now()).run();
}

async function deliverTelegramText(env, userId, chatId, text, replyMarkup) {
  const result = await sendTelegramText(env, chatId, text, replyMarkup ? { reply_markup: replyMarkup } : {});
  if (!result.ok) {
    await queueTelegramText(env, userId, chatId, text, replyMarkup);
    return { ...result, queued: true };
  }
  return result;
}

async function linkTelegramCode(env, code, chatId) {
  if (!/^[a-f0-9]{32,64}$/i.test(code)) return false;
  const codeHash = await hashToken(code.toLowerCase());
  const now = Date.now();
  const linkCode = await env.DB.prepare(
    "UPDATE telegram_link_codes SET used_at = ?1, linked_chat_id = ?2 WHERE code_hash = ?3 AND used_at IS NULL AND expires_at > ?1 RETURNING user_id",
  ).bind(now, String(chatId), codeHash).first();
  if (!linkCode) return false;
  try {
    await env.DB.prepare(
      "INSERT INTO telegram_links (user_id,chat_id,linked_at) VALUES (?1,?2,?3) ON CONFLICT(user_id) DO UPDATE SET chat_id=excluded.chat_id,linked_at=excluded.linked_at",
    ).bind(linkCode.user_id, String(chatId), now).run();
  } catch {
    return false;
  }
  return true;
}

async function telegramUserForChat(env, chatId) {
  return env.DB.prepare("SELECT user_id FROM telegram_links WHERE chat_id = ?1")
    .bind(String(chatId)).first();
}

function commandParts(text) {
  const parts = String(text || "").trim().split(/\s+/);
  const command = (parts.shift() || "").replace(/^\/|@.*$/g, "").toLowerCase();
  return { command, args: parts };
}

async function sendHelp(env, chatId) {
  const commands = [
    "/time HH:MM — daily review time",
    "/remind MIN — minutes before tasks (0 off)",
    "/today, /week, /month, /streak — progress",
    "/pause [days], /resume — reminders",
    "/tone warm|coach|short",
    "/timezone Area/City",
    "/settings, /unlink",
  ];
  await sendTelegramText(env, chatId, `Compass commands:\n${commands.map(escapeHtml).join("\n")}`);
}

async function progressStats(env, userId, timezone, date) {
  const [tasks, taskTicks, gymTicks, focusSessions] = await Promise.all([
    selectRows(env, "tasks", userId),
    selectRows(env, "task_ticks", userId),
    selectRows(env, "gym_ticks", userId),
    selectRows(env, "focus_sessions", userId),
  ]);
  const dueTasks = tasks.filter((task) => {
    const mask = Number(task.days_mask) || 0;
    const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
    return Boolean(mask & (1 << weekday));
  });
  const taskTickCount = taskTicks.filter((tick) => tick.date === date).length;
  const gymTickCount = gymTicks.filter((tick) => tick.date === date).length;
  const total = dueTasks.length + taskTickCount + gymTickCount;
  const done = taskTickCount + gymTickCount;
  const dateSet = new Set([
    ...taskTicks.map((tick) => tick.date),
    ...gymTicks.map((tick) => tick.date),
    ...focusSessions.map((session) => session.finished_at ? localParts(Date.parse(session.finished_at), timezone).date : null),
  ].filter(Boolean));
  let streak = 0;
  let cursor = dateSet.has(date) ? date : shiftDate(date, -1);
  while (dateSet.has(cursor) && streak < 3660) {
    streak += 1;
    cursor = shiftDate(cursor, -1);
  }
  const focusToday = focusSessions.filter((session) =>
    session.finished_at && Number.isFinite(Date.parse(session.finished_at)) &&
      localParts(Date.parse(session.finished_at), timezone).date === date,
  );
  const focusMinutes = Math.floor(focusToday.reduce((sum, session) => sum + (Number(session.focused_ms) || 0), 0) / 60000);
  return {
    done,
    total: Math.max(total, done),
    dueTasks,
    focusMinutes,
    focusSessions: focusToday.length,
    focusRows: focusSessions,
    streak,
    taskTicks,
    gymTicks,
  };
}

async function handleTelegramCommand(env, chatId, text) {
  const { command, args } = commandParts(text);
  if (command === "help") {
    await sendHelp(env, chatId);
    return;
  }
  if ((command === "start" && args[0]) || (command === "link" && args[0])) {
    const linked = await linkTelegramCode(env, args[0], chatId);
    await sendTelegramText(
      env,
      chatId,
      linked ? "Compass is connected. Use /help to see commands." : "That link code is invalid or expired. Create a new code in Compass.",
    );
    return;
  }
  if (command === "start") {
    await sendTelegramText(env, chatId, "Welcome to Compass. Connect it from Settings, then send /help.");
    return;
  }

  const account = await telegramUserForChat(env, chatId);
  if (!account) return;
  const userId = account.user_id;
  const settings = (await getOwnerSettings(env, userId))?.data || {};
  const timezone = validTimezone(settings.timezone) ? settings.timezone : "Africa/Algiers";
  const now = Date.now();
  const today = localParts(now, timezone).date;
  const reply = async (message) => deliverTelegramText(env, userId, chatId, escapeHtml(message));

  if (command === "time") {
    if (!args[0] || !/^([01]\d|2[0-3]):[0-5]\d$/.test(args[0])) {
      await reply("Use /time HH:MM, for example /time 21:30.");
      return;
    }
    await updateOwnerSettings(env, userId, { daily_review_time: args[0] });
    await reply(`Daily review time set to ${args[0]}.`);
  } else if (command === "remind") {
    const minutes = Number(args[0]);
    if (!Number.isInteger(minutes) || minutes < 0 || minutes > 180) {
      await reply("Use /remind 0 to turn reminders off, or choose 1–180 minutes.");
      return;
    }
    await updateOwnerSettings(env, userId, { remind_before_min: minutes });
    await reply(minutes ? `Task reminders set for ${minutes} minutes before.` : "Task reminders are off.");
  } else if (["today", "week", "month", "streak"].includes(command)) {
    const stats = await progressStats(env, userId, timezone, today);
    if (command === "streak") {
      await reply(`Your current streak is ${stats.streak} day${stats.streak === 1 ? "" : "s"}.`);
    } else if (command === "today") {
      await reply(`Today: ${stats.done} progress marks. Focus: ${stats.focusMinutes} minutes in ${stats.focusSessions} sessions.`);
    } else {
      const start = command === "week" ? shiftDate(today, -((new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7)) : `${today.slice(0, 7)}-01`;
      const ticks = [...stats.taskTicks, ...stats.gymTicks].filter((tick) => tick.date >= start && tick.date <= today).length;
      await reply(`${command === "week" ? "This week" : "This month"}: ${ticks} progress marks.`);
    }
  } else if (command === "pause") {
    const days = args[0] === undefined ? 1 : Number(args[0]);
    if (!Number.isInteger(days) || days < 1 || days > 365) {
      await reply("Use /pause followed by 1–365 days.");
      return;
    }
    const until = shiftDate(today, days);
    await updateOwnerSettings(env, userId, { paused_until: until });
    await reply(`Reminders paused through ${until}.`);
  } else if (command === "resume") {
    await updateOwnerSettings(env, userId, { paused_until: null });
    await reply("Reminders resumed.");
  } else if (command === "tone") {
    const tone = args[0];
    if (!["warm", "coach", "short"].includes(tone)) {
      await reply("Choose /tone warm, /tone coach, or /tone short.");
      return;
    }
    await updateOwnerSettings(env, userId, { tone });
    await reply(`Message tone set to ${tone}.`);
  } else if (command === "timezone") {
    const timezoneValue = args[0];
    if (!validTimezone(timezoneValue)) {
      await reply("Use a valid IANA timezone such as Africa/Algiers.");
      return;
    }
    await updateOwnerSettings(env, userId, { timezone: timezoneValue });
    await reply(`Timezone set to ${timezoneValue}.`);
  } else if (command === "settings") {
    await reply(`Review ${settings.daily_review_time || "21:00"} · task reminders ${Number(settings.remind_before_min ?? 10)} min · tone ${settings.tone || "warm"} · timezone ${timezone}.`);
  } else if (command === "unlink") {
    await sendTelegramText(env, chatId, "Compass Telegram connection removed.");
    await env.DB.prepare("DELETE FROM telegram_links WHERE user_id = ?1").bind(userId).run();
  }
}

async function handleTelegramCallback(env, callback) {
  const chatId = callback.message?.chat?.id;
  const linked = chatId === undefined ? null : await telegramUserForChat(env, chatId);
  if (!linked) return;
  const match = /^snooze:(task|gym):(gym|[0-9a-f-]{36}):(\d{4}-\d{2}-\d{2})$/.exec(callback.data || "");
  if (match) {
    await env.DB.prepare(
      "INSERT INTO telegram_snoozes (user_id,kind,ref,local_date,send_at) VALUES (?1,?2,?3,?4,?5) ON CONFLICT(user_id,kind,ref,local_date) DO UPDATE SET send_at=excluded.send_at",
    ).bind(linked.user_id, match[1], match[2], match[3], Date.now() + 10 * 60 * 1000).run();
  }
  if (callback.id) await telegramApi(env, "answerCallbackQuery", { callback_query_id: callback.id, text: match ? "Snoozed for 10 minutes." : "" });
}

async function handleTelegramUpdate(env, update) {
  if (update.callback_query) {
    await handleTelegramCallback(env, update.callback_query);
    return;
  }
  const message = update.message;
  const chatId = message?.chat?.id;
  if (chatId === undefined || typeof message.text !== "string") return;
  await handleTelegramCommand(env, chatId, message.text.slice(0, 2048));
}

function sameSecret(left, right) {
  if (typeof left !== "string" || typeof right !== "string" || left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  return difference === 0;
}

async function handleTelegramWebhook(request, env) {
  const secret = env.TELEGRAM_WEBHOOK_SECRET;
  const path = new URL(request.url).pathname;
  if (!secret || path !== `${TELEGRAM_WEBHOOK_PREFIX}${secret}` ||
      !sameSecret(request.headers.get("x-telegram-bot-api-secret-token"), secret)) {
    return fail(403, "invalid_webhook", "Webhook validation failed.");
  }
  if (request.method !== "POST") return fail(405, "method_not_allowed", "POST required.");
  const parsed = await readJson(request);
  if (parsed.error || !Number.isSafeInteger(parsed.value?.update_id)) {
    return fail(400, "invalid_update", "Invalid Telegram update.");
  }
  const now = Date.now();
  await env.DB.prepare(
    "INSERT OR IGNORE INTO telegram_updates (update_id,received_at) VALUES (?1,?2)",
  ).bind(parsed.value.update_id, now).run();
  const claim = await env.DB.prepare(
    "UPDATE telegram_updates SET claimed_at=?1 WHERE update_id=?2 AND processed_at IS NULL AND (claimed_at IS NULL OR claimed_at<?3) RETURNING update_id",
  ).bind(now, parsed.value.update_id, now - 30_000).first();
  if (!claim) return jsonResponse({ ok: true });
  try {
    await handleTelegramUpdate(env, parsed.value);
    await env.DB.prepare("UPDATE telegram_updates SET processed_at=?1 WHERE update_id=?2")
      .bind(Date.now(), parsed.value.update_id).run();
  } catch {
    return fail(503, "webhook_retry", "Update could not be processed.");
  }
  return jsonResponse({ ok: true });
}

async function handleTelegramApi(request, env, userId, context) {
  const { pathname } = new URL(request.url);
  if (request.method === "GET" && pathname === "/api/telegram/status") {
    const link = await env.DB.prepare("SELECT linked_at FROM telegram_links WHERE user_id=?1")
      .bind(userId).first();
    return jsonResponse({ connected: Boolean(link), linked_at: link?.linked_at ?? null });
  }
  if (request.method === "POST" && pathname === "/api/telegram/link-code") {
    const code = crypto.randomUUID().replace(/-/g, "").toLowerCase();
    const expiresAt = Date.now() + 10 * 60 * 1000;
    await env.DB.prepare(
      "INSERT INTO telegram_link_codes (code_hash,user_id,created_at,expires_at) VALUES (?1,?2,?3,?4)",
    ).bind(await hashToken(code), userId, Date.now(), expiresAt).run();
    if (context?.waitUntil) context.waitUntil(registerTelegramCommands(env));
    return jsonResponse({
      code,
      expires_at: expiresAt,
      deep_link: `https://t.me/${TELEGRAM_BOT_USERNAME}?start=${code}`,
      command: `/link ${code}`,
    }, 201);
  }
  if (request.method === "POST" && pathname === "/api/telegram/test") {
    const link = await env.DB.prepare("SELECT chat_id FROM telegram_links WHERE user_id=?1")
      .bind(userId).first();
    if (!link) return fail(409, "telegram_not_connected", "Connect Telegram first.");
    const sent = await sendTelegramText(env, link.chat_id, "Compass test message. Your reminders are connected.");
    if (!sent.ok) return fail(sent.status === 429 ? 429 : 502, "telegram_send_failed", "The test message could not be sent.", {
      ...(sent.retryAfter ? { "retry-after": String(sent.retryAfter) } : {}),
    });
    return jsonResponse({ sent: true });
  }
  if (request.method === "POST" && pathname === "/api/telegram/disconnect") {
    await env.DB.prepare("DELETE FROM telegram_links WHERE user_id=?1").bind(userId).run();
    await env.DB.prepare("UPDATE telegram_link_codes SET used_at=?1 WHERE user_id=?2 AND used_at IS NULL")
      .bind(Date.now(), userId).run();
    return jsonResponse({ disconnected: true });
  }
  return fail(404, "not_found", "Endpoint not found.");
}

function reminderMarkup(kind, ref, date) {
  const page = kind === "gym" ? "reps" : "life";
  const keyboard = [[{ text: "Open app", url: `${APP_ORIGIN}/?p=${page}` }]];
  if (kind === "gym" || UUID_PATTERN.test(ref)) {
    keyboard.push([{ text: "Snooze 10 min", callback_data: `snooze:${kind}:${ref}:${date}` }]);
  }
  return { inline_keyboard: keyboard };
}

async function sendOnce(env, input) {
  const unique = await env.DB.prepare(
    "SELECT id,data_json,send_state,retry_at FROM notification_log WHERE user_id=?1 AND notification_kind=?2 AND ref=?3 AND local_date=?4",
  ).bind(input.userId, input.kind, input.ref, input.date).first();
  let log = unique;
  if (!log) {
    const message = input.fixedText
      ? { key: "system:focus_end", text: input.fixedText }
      : await pickMessage(env, input.userId, input.templateKind, input.tone, input.values);
    if (!message) return false;
    const id = crypto.randomUUID();
    const payload = {
      notification_kind: input.kind,
      ref: input.ref,
      local_date: input.date,
      text: message.text,
    };
    await env.DB.prepare(
      "INSERT OR IGNORE INTO notification_log (user_id,id,updated_at,deleted_at,data_json,notification_kind,ref,local_date,send_state,retry_at,template_kind,template_key) VALUES (?1,?2,?3,NULL,?4,?5,?6,?7,'pending',NULL,?8,?9)",
    ).bind(
      input.userId, id, Date.now(), JSON.stringify(payload), input.kind, input.ref, input.date,
      input.templateKind, message.key,
    ).run();
    log = await env.DB.prepare(
      "SELECT id,data_json,send_state,retry_at FROM notification_log WHERE user_id=?1 AND notification_kind=?2 AND ref=?3 AND local_date=?4",
    ).bind(input.userId, input.kind, input.ref, input.date).first();
  }
  if (!log || log.send_state === "sent" || log.send_state === "sending" ||
      (log.retry_at && log.retry_at > Date.now())) return false;
  const claim = await env.DB.prepare(
    "UPDATE notification_log SET send_state='sending',sent_at=?1,updated_at=?1 WHERE id=?2 AND send_state='pending' AND (retry_at IS NULL OR retry_at<=?1) RETURNING id",
  ).bind(Date.now(), log.id).first();
  if (!claim) return false;
  const payload = JSON.parse(log.data_json);
  const result = await sendTelegramText(
    env,
    input.chatId,
    payload.text,
    input.markup ? { reply_markup: input.markup } : {},
  );
  const now = Date.now();
  if (result.ok) {
    await env.DB.prepare(
      "UPDATE notification_log SET send_state='sent',retry_at=NULL,sent_at=?1,updated_at=?1 WHERE id=?2",
    ).bind(now, log.id).run();
    return true;
  }
  const retryAt = now + Math.max(1, Number(result.retryAfter) || 60) * 1000;
  await env.DB.prepare(
    "UPDATE notification_log SET send_state='pending',retry_at=?1,updated_at=?2 WHERE id=?3",
  ).bind(retryAt, now, log.id).run();
  return false;
}

async function drainTelegramOutbox(env, now) {
  const batch = await env.DB.prepare(
    "SELECT id,user_id,chat_id,text,reply_markup_json,attempts FROM telegram_outbox WHERE send_at<=?1 ORDER BY send_at LIMIT 50",
  ).bind(now).all();
  for (const row of batch.results || []) {
    const claim = await env.DB.prepare(
      "UPDATE telegram_outbox SET send_at=?1,attempts=attempts+1 WHERE id=?2 AND send_at<=?3 RETURNING id",
    ).bind(now + 60_000, row.id, now).first();
    if (!claim) continue;
    const markup = row.reply_markup_json ? JSON.parse(row.reply_markup_json) : null;
    const sent = await sendTelegramText(env, row.chat_id, row.text, markup ? { reply_markup: markup } : {});
    if (sent.ok) {
      await env.DB.prepare("DELETE FROM telegram_outbox WHERE id=?1").bind(row.id).run();
    } else {
      const delay = Math.max(1, Number(sent.retryAfter) || Math.min(3600, 60 * (Number(row.attempts) + 1)));
      await env.DB.prepare("UPDATE telegram_outbox SET send_at=?1 WHERE id=?2")
        .bind(Date.now() + delay * 1000, row.id).run();
    }
  }
}

function activityDates(stats, timezone) {
  return new Set([
    ...stats.taskTicks.map((tick) => tick.date),
    ...stats.gymTicks.map((tick) => tick.date),
    ...stats.focusRows.map((session) => session.finished_at && Number.isFinite(Date.parse(session.finished_at))
      ? localParts(Date.parse(session.finished_at), timezone).date
      : null),
  ].filter(Boolean));
}

async function scheduledTelegram(env, now) {
  const links = await env.DB.prepare("SELECT user_id,chat_id FROM telegram_links").all();
  const recipients = links.results || [];
  if (!recipients.length) return;
  await drainTelegramOutbox(env, now);
  for (const recipient of recipients) {
    const userId = recipient.user_id;
    const chatId = recipient.chat_id;
    const settings = (await getOwnerSettings(env, userId))?.data || {};
    const timezone = validTimezone(settings.timezone) ? settings.timezone : "Africa/Algiers";
    const localNow = localParts(now, timezone);
    const today = localNow.date;
    if (settings.paused_until && String(settings.paused_until).slice(0, 10) >= today) continue;
    const nowMinute = localNow.hour * 60 + localNow.minute;
    const reminderMinutes = Number.isInteger(settings.remind_before_min)
      ? Math.min(180, Math.max(0, settings.remind_before_min))
      : 10;
    const [tasks, plans, stats] = await Promise.all([
      selectRows(env, "tasks", userId),
      selectRows(env, "gym_plan", userId),
      progressStats(env, userId, timezone, today),
    ]);
    const values = {
      name: "Friend",
      done: stats.done,
      total: stats.total,
      percent: stats.total ? Math.min(100, Math.round(stats.done * 100 / stats.total)) : 0,
      streak: stats.streak,
      best_streak: stats.streak,
      next_task: tasks.find((task) => task.deleted_at === null)?.title || "your next action",
      time: "",
      minutes: 0,
      total_minutes: 0,
      weakest_area: "your next action",
      missed: 1,
      focus_minutes: stats.focusMinutes,
      focus_sessions: stats.focusSessions,
    };
    const tone = ["warm", "coach", "short"].includes(settings.tone) ? settings.tone : "warm";
    const scheduledDates = [today, shiftDate(today, 1)];
    if (reminderMinutes > 0) {
      for (const task of tasks) {
        if (!task.remind || !/^([01]\d|2[0-3]):[0-5]\d$/.test(task.start_time || "")) continue;
        const [hour, minute] = task.start_time.split(":").map(Number);
        const startMinute = hour * 60 + minute;
        for (const scheduledDate of scheduledDates) {
          const weekday = new Date(`${scheduledDate}T12:00:00Z`).getUTCDay();
          if (!(Number(task.days_mask) & (1 << weekday))) continue;
          const target = startMinute - reminderMinutes;
          const targetDate = shiftDate(scheduledDate, Math.floor(target / 1440));
          const targetMinute = (target % 1440 + 1440) % 1440;
          if (targetDate !== today || targetMinute !== nowMinute) continue;
          const taskValues = { ...values, next_task: task.title || "your next task", time: task.start_time, minutes: Number(task.minutes) || 0 };
          await sendOnce(env, {
            userId, chatId, kind: "reminder_task", templateKind: "reminder_task", ref: task.id,
            date: scheduledDate, tone, values: taskValues,
            markup: reminderMarkup("task", task.id, scheduledDate),
          });
        }
      }
      const gymTime = settings.gym_time || "18:00";
      if (/^([01]\d|2[0-3]):[0-5]\d$/.test(gymTime)) {
        const [hour, minute] = gymTime.split(":").map(Number);
        const gymMinute = hour * 60 + minute;
        const target = gymMinute - reminderMinutes;
        const targetDate = shiftDate(today, Math.floor(target / 1440));
        if (targetDate === today && (target % 1440 + 1440) % 1440 === nowMinute) {
          await sendOnce(env, {
            userId, chatId, kind: "reminder_gym", templateKind: "reminder_gym", ref: "gym",
            date: today, tone, values: { ...values, time: gymTime },
            markup: reminderMarkup("gym", "gym", today),
          });
        }
      }
    }

    const reviewTime = settings.daily_review_time || "21:00";
    const reviewMinute = /^([01]\d|2[0-3]):[0-5]\d$/.test(reviewTime)
      ? reviewTime.split(":").reduce((total, part, index) => total + Number(part) * (index ? 1 : 60), 0)
      : 21 * 60;
    if (nowMinute === reviewMinute) {
      const ratio = stats.total ? stats.done / stats.total : 0;
      const reviewKind = stats.done === 0 ? "review_zero" :
        ratio >= 1 ? "review_great" : ratio >= 0.5 ? "review_good" : "review_low";
      await sendOnce(env, {
        userId, chatId, kind: reviewKind, templateKind: reviewKind, ref: "daily",
        date: today, tone, values,
      });
      if ([3, 7, 14, 30, 60, 100].includes(stats.streak)) {
        await sendOnce(env, {
          userId, chatId, kind: "streak", templateKind: "streak", ref: String(stats.streak),
          date: today, tone, values,
        });
      }
      const dates = activityDates(stats, timezone);
      if (dates.has(shiftDate(today, -2)) && !dates.has(shiftDate(today, -1))) {
        await sendOnce(env, {
          userId, chatId, kind: "comeback", templateKind: "comeback", ref: "after_miss",
          date: today, tone, values,
        });
      }
    }

    const snoozes = await env.DB.prepare(
      "SELECT kind,ref,local_date FROM telegram_snoozes WHERE user_id=?1 AND send_at<=?2",
    ).bind(userId, now).all();
    for (const snooze of snoozes.results || []) {
      const sourceKind = snooze.kind === "gym" ? "reminder_gym" : "reminder_task";
      const source = snooze.kind === "gym" ? "gym" : tasks.find((task) => task.id === snooze.ref)?.title || "your next task";
      const sent = await sendOnce(env, {
        userId, chatId, kind: `snooze_${snooze.kind}`, templateKind: sourceKind,
        ref: snooze.ref, date: snooze.local_date, tone,
        values: { ...values, next_task: source },
      });
      if (sent) {
        await env.DB.prepare("DELETE FROM telegram_snoozes WHERE user_id=?1 AND kind=?2 AND ref=?3 AND local_date=?4")
          .bind(userId, snooze.kind, snooze.ref, snooze.local_date).run();
      }
    }

    if (settings.focus_end_ping === true || settings.focus_end_ping === 1) {
      const sessions = await selectRows(env, "focus_sessions", userId);
      for (const session of sessions) {
        if (session.finished_at || !session.ends_at || Date.parse(session.ends_at) + 60_000 > now) continue;
        const endDate = localParts(Date.parse(session.ends_at), timezone).date;
        await sendOnce(env, {
          userId, chatId, kind: "focus_end", templateKind: "focus_end", ref: session.id,
          date: endDate, tone: "short", values, fixedText: "Focus session finished.",
          markup: { inline_keyboard: [[{ text: "Open focus", url: `${APP_ORIGIN}/focus.html` }]] },
        });
      }
    }
  }
}

// REST contract: POST /api/register and /api/login accept { username, password } and return
// { user: { id, username } }; POST /api/logout clears the session and GET /api/me returns user.
// Sync requires a session: POST /api/sync accepts { since: epoch_ms, changes: [{ table,
// id: UUID, updated_at: epoch_ms, deleted_at: epoch_ms|null, data: object, tone?: warm|coach|short
// for messages }] }. It returns { changes: [...], cursor, server_time }, including tombstones.
// Import/export clients can pass their rows through sync unchanged; newest updated_at per
// owner/table/id wins.
async function handleApi(request, env, context) {
  const { pathname } = new URL(request.url);
  if (!pathname.startsWith("/api/")) return fail(404, "not_found", "Endpoint not found.");
  if (!isSameOriginMutation(request)) {
    return fail(403, "cross_origin_request", "Mutations must come from this origin.");
  }

  if (pathname.startsWith("/api/telegram/")) {
    const session = await getSession(request, env);
    if (!session) return fail(401, "unauthenticated", "Sign in to manage Telegram.");
    return handleTelegramApi(request, env, session.userId, context);
  }

  if (request.method === "POST" && pathname === "/api/register") return handleRegister(request, env);
  if (request.method === "POST" && pathname === "/api/login") return handleLogin(request, env);
  if (request.method === "POST" && pathname === "/api/logout") {
    const session = await getSession(request, env);
    if (session) await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?1").bind(session.tokenHash).run();
    return jsonResponse({ ok: true }, 200, {
      "set-cookie": "compass_session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0",
    });
  }

  if (request.method === "GET" && pathname === "/api/me") {
    const session = await getSession(request, env);
    if (!session) return fail(401, "unauthenticated", "Sign in to continue.");
    const user = await env.DB.prepare("SELECT id, username FROM users WHERE id = ?1")
      .bind(session.userId)
      .first();
    return user ? jsonResponse({ user }) : fail(401, "unauthenticated", "Sign in to continue.");
  }

  if (request.method === "POST" && pathname === "/api/sync") {
    const session = await getSession(request, env);
    if (!session) return fail(401, "unauthenticated", "Sign in to sync.");
    return handleSync(request, env, session.userId);
  }
  return fail(404, "not_found", "Endpoint not found.");
}

export default {
  async fetch(request, env, context) {
    try {
      if (new URL(request.url).pathname.startsWith(TELEGRAM_WEBHOOK_PREFIX)) {
        return await handleTelegramWebhook(request, env);
      }
      if (new URL(request.url).pathname.startsWith("/api/")) return await handleApi(request, env);
      return env.ASSETS.fetch(request);
    } catch {
      return fail(500, "internal_error", "The request could not be completed.");
    }
  },
  async scheduled(controller, env) {
    const now = Number(controller?.scheduledTime) || Date.now();
    await env.DB.prepare("DELETE FROM telegram_updates WHERE received_at < ?1")
      .bind(now - 7 * 24 * 60 * 60 * 1000).run();
    await env.DB.prepare("DELETE FROM telegram_link_codes WHERE expires_at <= ?1 OR used_at IS NOT NULL")
      .bind(now - 24 * 60 * 60 * 1000).run();
    await scheduledTelegram(env, now);
  },
};

BEGIN IMMEDIATE;

CREATE TABLE confirmations (
    confirmation_id TEXT PRIMARY KEY,
    plan_id TEXT NOT NULL,
    plan_version INTEGER NOT NULL CHECK (plan_version > 0),
    plan_hash TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    channel TEXT NOT NULL CHECK (channel IN ('pwa', 'telegram')),
    used_at TEXT
);

CREATE TABLE submission_locks (
    slot_key TEXT PRIMARY KEY,
    plan_id TEXT NOT NULL,
    plan_version INTEGER NOT NULL CHECK (plan_version > 0),
    confirmation_id TEXT NOT NULL,
    service_date TEXT NOT NULL,
    menu_type_id TEXT NOT NULL,
    depot_id TEXT NOT NULL,
    state TEXT NOT NULL CHECK (state IN ('SUBMITTING', 'BOOKED_VERIFIED', 'FAILED', 'UNCERTAIN')),
    updated_at TEXT NOT NULL
);

CREATE TABLE run_log (
    id INTEGER PRIMARY KEY,
    event TEXT NOT NULL,
    occurred_at TEXT NOT NULL
);

CREATE TABLE pending_results (
    id INTEGER PRIMARY KEY,
    plan_id TEXT NOT NULL,
    plan_version INTEGER NOT NULL,
    slot_key TEXT NOT NULL,
    state TEXT NOT NULL,
    error_code TEXT,
    created_at TEXT NOT NULL,
    synced_at TEXT
);

PRAGMA user_version = 1;
COMMIT;

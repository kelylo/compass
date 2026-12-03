PRAGMA foreign_keys = ON;

CREATE TABLE telegram_link_codes (
  code_hash TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  used_at INTEGER,
  linked_chat_id TEXT
);
CREATE INDEX telegram_link_codes_user_idx ON telegram_link_codes(user_id, expires_at);

CREATE TABLE telegram_links (
  user_id TEXT PRIMARY KEY NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  chat_id TEXT NOT NULL UNIQUE,
  linked_at INTEGER NOT NULL
);

CREATE TABLE telegram_updates (
  update_id INTEGER PRIMARY KEY NOT NULL,
  received_at INTEGER NOT NULL,
  claimed_at INTEGER,
  processed_at INTEGER
);
CREATE INDEX telegram_updates_received_idx ON telegram_updates(received_at);

CREATE TABLE telegram_outbox (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  chat_id TEXT NOT NULL,
  text TEXT NOT NULL,
  reply_markup_json TEXT,
  send_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX telegram_outbox_due_idx ON telegram_outbox(send_at);

CREATE TABLE telegram_snoozes (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  ref TEXT NOT NULL,
  local_date TEXT NOT NULL,
  send_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, kind, ref, local_date)
);
CREATE INDEX telegram_snoozes_due_idx ON telegram_snoozes(send_at);

ALTER TABLE notification_log ADD COLUMN notification_kind TEXT;
ALTER TABLE notification_log ADD COLUMN ref TEXT;
ALTER TABLE notification_log ADD COLUMN local_date TEXT;
ALTER TABLE notification_log ADD COLUMN send_state TEXT;
ALTER TABLE notification_log ADD COLUMN retry_at INTEGER;
ALTER TABLE notification_log ADD COLUMN sent_at INTEGER;
ALTER TABLE notification_log ADD COLUMN template_kind TEXT;
ALTER TABLE notification_log ADD COLUMN template_key TEXT;
CREATE UNIQUE INDEX notification_log_once_idx
  ON notification_log(user_id, notification_kind, ref, local_date)
  WHERE notification_kind IS NOT NULL;
CREATE INDEX notification_log_template_idx
  ON notification_log(user_id, template_kind, sent_at);

CREATE TABLE focus_sessions (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  task_id TEXT,
  scene TEXT NOT NULL CHECK (scene IN ('bear', 'panda')),
  planned_min INTEGER NOT NULL CHECK (planned_min BETWEEN 1 AND 180),
  focused_ms INTEGER NOT NULL CHECK (focused_ms >= 0),
  started_at TEXT NOT NULL,
  ends_at TEXT NOT NULL,
  finished_at TEXT,
  completed INTEGER NOT NULL CHECK (completed IN (0, 1)),
  track_id TEXT,
  data_json TEXT NOT NULL CHECK (json_valid(data_json)),
  PRIMARY KEY (user_id, id)
);
CREATE INDEX focus_sessions_sync_idx ON focus_sessions(user_id, updated_at);
CREATE INDEX focus_sessions_end_idx ON focus_sessions(user_id, ends_at, finished_at);

CREATE TABLE focus_tracks (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  kind TEXT NOT NULL CHECK (kind IN ('file', 'audio_url', 'youtube', 'builtin')),
  title TEXT NOT NULL,
  url TEXT,
  data_json TEXT NOT NULL CHECK (json_valid(data_json)),
  PRIMARY KEY (user_id, id),
  CHECK (kind != 'file' OR url IS NULL)
);
CREATE INDEX focus_tracks_sync_idx ON focus_tracks(user_id, updated_at);

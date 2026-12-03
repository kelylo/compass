PRAGMA foreign_keys = ON;

CREATE TABLE users (
  id TEXT PRIMARY KEY NOT NULL,
  username TEXT NOT NULL UNIQUE,
  password_salt TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER
);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX sessions_expiry_idx ON sessions(expires_at);

CREATE TABLE login_failures (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL,
  failed_at INTEGER NOT NULL
);
CREATE INDEX login_failures_window_idx ON login_failures(username, failed_at);

CREATE TABLE settings (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  data_json TEXT NOT NULL CHECK (json_valid(data_json)),
  PRIMARY KEY (user_id, id)
);
CREATE INDEX settings_sync_idx ON settings(user_id, updated_at);

CREATE TABLE link_codes (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  data_json TEXT NOT NULL CHECK (json_valid(data_json)),
  PRIMARY KEY (user_id, id)
);
CREATE INDEX link_codes_sync_idx ON link_codes(user_id, updated_at);

CREATE TABLE motivators (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  data_json TEXT NOT NULL CHECK (json_valid(data_json)),
  PRIMARY KEY (user_id, id)
);
CREATE INDEX motivators_sync_idx ON motivators(user_id, updated_at);

CREATE TABLE exercises (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  data_json TEXT NOT NULL CHECK (json_valid(data_json)),
  PRIMARY KEY (user_id, id)
);
CREATE INDEX exercises_sync_idx ON exercises(user_id, updated_at);

CREATE TABLE gym_plan (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  data_json TEXT NOT NULL CHECK (json_valid(data_json)),
  PRIMARY KEY (user_id, id)
);
CREATE INDEX gym_plan_sync_idx ON gym_plan(user_id, updated_at);

CREATE TABLE gym_ticks (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  data_json TEXT NOT NULL CHECK (json_valid(data_json)),
  PRIMARY KEY (user_id, id)
);
CREATE INDEX gym_ticks_sync_idx ON gym_ticks(user_id, updated_at);

CREATE TABLE tasks (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  data_json TEXT NOT NULL CHECK (json_valid(data_json)),
  PRIMARY KEY (user_id, id)
);
CREATE INDEX tasks_sync_idx ON tasks(user_id, updated_at);

CREATE TABLE task_ticks (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  data_json TEXT NOT NULL CHECK (json_valid(data_json)),
  PRIMARY KEY (user_id, id)
);
CREATE INDEX task_ticks_sync_idx ON task_ticks(user_id, updated_at);

CREATE TABLE messages (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  data_json TEXT NOT NULL CHECK (json_valid(data_json)),
  tone TEXT CHECK (tone IS NULL OR tone IN ('warm', 'coach', 'short')),
  PRIMARY KEY (user_id, id)
);
CREATE INDEX messages_sync_idx ON messages(user_id, updated_at);

CREATE TABLE notification_log (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  data_json TEXT NOT NULL CHECK (json_valid(data_json)),
  PRIMARY KEY (user_id, id)
);
CREATE INDEX notification_log_sync_idx ON notification_log(user_id, updated_at);

CREATE TABLE library_state (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  data_json TEXT NOT NULL CHECK (json_valid(data_json)),
  PRIMARY KEY (user_id, id)
);
CREATE INDEX library_state_sync_idx ON library_state(user_id, updated_at);

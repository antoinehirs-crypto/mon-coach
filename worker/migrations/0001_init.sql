-- Mon Coach sur Cloudflare D1 (SQLite). Les règles d'accès par utilisateur sont appliquées par le Worker (src/db.js).
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  pass TEXT NOT NULL,              -- pbkdf2$iterations$sel$hash (base64)
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,     -- SHA-256 du jeton (le jeton lui-même n'est jamais stocké)
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
CREATE TABLE IF NOT EXISTS profiles (
  id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  email TEXT,
  prenom TEXT DEFAULT '',
  sports TEXT DEFAULT '[]',
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('member','admin')),
  status TEXT NOT NULL DEFAULT 'actif' CHECK (status IN ('actif','suspendu')),
  motif TEXT DEFAULT '',
  note TEXT DEFAULT '',
  summary TEXT NOT NULL DEFAULT '{}',
  ingest_token TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  last_seen TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE UNIQUE INDEX IF NOT EXISTS profiles_ingest ON profiles(ingest_token);
CREATE TABLE IF NOT EXISTS kv (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  key TEXT NOT NULL,
  value TEXT,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (user_id, key)
);
CREATE TABLE IF NOT EXISTS strava_tokens (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  athlete_id INTEGER,
  athlete TEXT,
  access_token TEXT NOT NULL,
  refresh_token TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  last_sync TEXT
);
CREATE TABLE IF NOT EXISTS activities (
  id INTEGER PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  start_local TEXT, start_date TEXT, sport_type TEXT, name TEXT,
  distance REAL, moving_time INTEGER, elevation REAL, avg_speed REAL, avg_hr REAL, max_hr REAL,
  avg_watts REAL, suffer_score REAL, pr_count INTEGER DEFAULT 0
);
CREATE INDEX IF NOT EXISTS activities_user_date ON activities(user_id, start_date DESC);
CREATE TABLE IF NOT EXISTS health_daily (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  sleep_min INTEGER, deep_min INTEGER, rem_min INTEGER, hrv_ms REAL, resting_hr REAL, source TEXT,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (user_id, date)
);
CREATE TABLE IF NOT EXISTS client_errors (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  lieu TEXT NOT NULL DEFAULT '', message TEXT NOT NULL DEFAULT '', stack TEXT DEFAULT '', version TEXT DEFAULT '', appareil TEXT DEFAULT ''
);
CREATE INDEX IF NOT EXISTS client_errors_at ON client_errors(at DESC);
CREATE TABLE IF NOT EXISTS ai_usage (
  month TEXT NOT NULL, provider TEXT NOT NULL, calls INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (month, provider)
);

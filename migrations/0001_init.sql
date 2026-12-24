-- AlertLark initial schema
-- Timestamps are Unix epoch milliseconds in UTC.
-- Phase 0: only the waitlist table is used by the landing. The remaining tables
-- are the Phase 1 skeleton and will be completed before Phase 1 implementation.

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  github_id TEXT NOT NULL UNIQUE,
  github_login TEXT NOT NULL,
  email TEXT UNIQUE,
  plan TEXT NOT NULL DEFAULT 'free' CHECK (plan IN ('free', 'starter', 'pro')),
  plan_expires_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER
);

CREATE INDEX idx_users_email ON users (email);

CREATE TABLE sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  revoked_at INTEGER
);

CREATE INDEX idx_sessions_user ON sessions (user_id);
CREATE INDEX idx_sessions_expires ON sessions (expires_at);

CREATE TABLE api_keys (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  prefix TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  label TEXT,
  created_at INTEGER NOT NULL,
  last_used_at INTEGER,
  revoked_at INTEGER
);

CREATE INDEX idx_api_keys_user ON api_keys (user_id);

CREATE TABLE monitors (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  url TEXT NOT NULL,
  selector TEXT,
  interval_minutes INTEGER NOT NULL CHECK (interval_minutes > 0),
  webhook_url TEXT NOT NULL,
  webhook_secret TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  last_checked_at INTEGER,
  last_hash TEXT,
  last_error TEXT,
  next_check_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX idx_monitors_user ON monitors (user_id);
CREATE INDEX idx_monitors_due ON monitors (active, next_check_at);

CREATE TABLE snapshots (
  id TEXT PRIMARY KEY,
  monitor_id TEXT NOT NULL REFERENCES monitors (id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  http_status INTEGER,
  error TEXT,
  captured_at INTEGER NOT NULL
);

CREATE INDEX idx_snapshots_monitor_time ON snapshots (monitor_id, captured_at);

CREATE TABLE events (
  id TEXT PRIMARY KEY,
  monitor_id TEXT NOT NULL REFERENCES monitors (id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('change.detected')),
  diff TEXT NOT NULL,
  previous_hash TEXT,
  current_hash TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'delivered', 'failed')),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 3),
  next_attempt_at INTEGER,
  last_error TEXT,
  created_at INTEGER NOT NULL,
  delivered_at INTEGER
);

CREATE INDEX idx_events_monitor_time ON events (monitor_id, created_at);
CREATE INDEX idx_events_delivery ON events (status, next_attempt_at);

CREATE TABLE orders (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id),
  plan TEXT NOT NULL CHECK (plan IN ('starter', 'pro')),
  amount_usd_cents INTEGER NOT NULL CHECK (amount_usd_cents > 0),
  provider TEXT NOT NULL,
  provider_order_id TEXT UNIQUE,
  checkout_url TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'callback_received', 'paid', 'expired', 'refunded')),
  tx_hash TEXT,
  created_at INTEGER NOT NULL,
  paid_at INTEGER,
  expires_at INTEGER
);

CREATE INDEX idx_orders_user ON orders (user_id);
CREATE INDEX idx_orders_status ON orders (status);

CREATE TABLE audit_logs (
  id TEXT PRIMARY KEY,
  actor_user_id TEXT,
  actor_type TEXT NOT NULL CHECK (actor_type IN ('user', 'admin', 'system')),
  action TEXT NOT NULL,
  target_type TEXT,
  target_id TEXT,
  metadata TEXT,
  created_at INTEGER NOT NULL
);

CREATE INDEX idx_audit_logs_created ON audit_logs (created_at);

CREATE TABLE waitlist (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL CHECK (role IN ('agency', 'freelancer', 'developer', 'other')),
  client_count INTEGER CHECK (client_count IS NULL OR client_count >= 0),
  current_tool TEXT,
  main_pain TEXT NOT NULL,
  willingness_to_pay TEXT NOT NULL,
  source TEXT,
  consent_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE INDEX idx_waitlist_created ON waitlist (created_at);

-- E2: Agent reader schema (additive). Timestamps are Unix epoch milliseconds UTC.
-- Applies after 0020. Backup D1 before applying remotely; CI does not migrate.

CREATE TABLE IF NOT EXISTS agent_devices (
  id TEXT PRIMARY KEY CHECK (id GLOB 'dev_*'),
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  platform TEXT NOT NULL CHECK (platform IN ('windows', 'macos', 'linux', 'android')),
  label TEXT CHECK (label IS NULL OR (length(label) BETWEEN 1 AND 120)),
  last_seen_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  revoked_at INTEGER,
  CHECK (revoked_at IS NULL OR revoked_at >= created_at)
);
CREATE INDEX IF NOT EXISTS idx_agent_devices_user ON agent_devices (user_id, revoked_at);

CREATE TABLE IF NOT EXISTS agent_jobs (
  id TEXT PRIMARY KEY CHECK (id GLOB 'job_*'),
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  monitor_id TEXT REFERENCES monitors (id) ON DELETE CASCADE,
  device_id TEXT REFERENCES agent_devices (id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'leased', 'done', 'failed', 'paused')),
  scheduled_for INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  last_error TEXT CHECK (last_error IS NULL OR length(last_error) <= 500),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  completed_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_agent_jobs_status ON agent_jobs (status, scheduled_for);
CREATE INDEX IF NOT EXISTS idx_agent_jobs_user ON agent_jobs (user_id, status);

CREATE TABLE IF NOT EXISTS agent_leases (
  id TEXT PRIMARY KEY CHECK (id GLOB 'lease_*'),
  device_id TEXT NOT NULL REFERENCES agent_devices (id) ON DELETE CASCADE,
  job_id TEXT NOT NULL REFERENCES agent_jobs (id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  released_at INTEGER,
  CHECK (expires_at > created_at)
);
CREATE INDEX IF NOT EXISTS idx_agent_leases_device ON agent_leases (device_id, expires_at);
CREATE INDEX IF NOT EXISTS idx_agent_leases_job ON agent_leases (job_id);

CREATE TABLE IF NOT EXISTS agent_snapshots (
  id TEXT PRIMARY KEY CHECK (id GLOB 'asnap_*'),
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  monitor_id TEXT NOT NULL REFERENCES monitors (id) ON DELETE CASCADE,
  job_id TEXT REFERENCES agent_jobs (id) ON DELETE SET NULL,
  structured_json TEXT CHECK (structured_json IS NULL OR json_valid(structured_json) = 1),
  structured_ref TEXT CHECK (structured_ref IS NULL OR length(structured_ref) BETWEEN 1 AND 500),
  content_hash TEXT NOT NULL CHECK (
    length(content_hash) = 64 AND content_hash NOT GLOB '*[^0-9a-f]*'
  ),
  is_baseline INTEGER NOT NULL DEFAULT 0 CHECK (is_baseline IN (0, 1)),
  captured_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  CHECK (structured_json IS NOT NULL OR structured_ref IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS idx_agent_snapshots_user_captured
  ON agent_snapshots (user_id, captured_at);
CREATE INDEX IF NOT EXISTS idx_agent_snapshots_monitor ON agent_snapshots (monitor_id);

CREATE TABLE IF NOT EXISTS agent_vault_metadata (
  id TEXT PRIMARY KEY CHECK (id GLOB 'vault_*'),
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  device_id TEXT REFERENCES agent_devices (id) ON DELETE SET NULL,
  kdf TEXT NOT NULL CHECK (kdf IN ('keychain', 'argon2id')),
  kdf_params_json TEXT CHECK (kdf_params_json IS NULL OR json_valid(kdf_params_json) = 1),
  backup_ref TEXT CHECK (backup_ref IS NULL OR length(backup_ref) BETWEEN 1 AND 500),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_agent_vault_metadata_user ON agent_vault_metadata (user_id);

CREATE TABLE IF NOT EXISTS agent_push_subscriptions (
  id TEXT PRIMARY KEY CHECK (id GLOB 'push_*'),
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  device_id TEXT REFERENCES agent_devices (id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL CHECK (length(endpoint) BETWEEN 1 AND 1000),
  p256dh TEXT NOT NULL CHECK (length(p256dh) BETWEEN 1 AND 500),
  auth_secret TEXT NOT NULL CHECK (length(auth_secret) BETWEEN 1 AND 500),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_agent_push_user ON agent_push_subscriptions (user_id, active);

-- Operator-level Web Bot Auth keys (E12/C13, deferred). Private keys never live in D1.
CREATE TABLE IF NOT EXISTS agent_keys (
  id TEXT PRIMARY KEY CHECK (id GLOB 'akey_*'),
  key_id TEXT NOT NULL UNIQUE CHECK (length(key_id) BETWEEN 1 AND 200),
  public_key TEXT NOT NULL CHECK (length(public_key) BETWEEN 1 AND 2000),
  algorithm TEXT NOT NULL DEFAULT 'ed25519' CHECK (algorithm = 'ed25519'),
  scope TEXT NOT NULL DEFAULT 'operator' CHECK (scope = 'operator'),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'retired', 'revoked')),
  created_at INTEGER NOT NULL,
  expires_at INTEGER,
  revoked_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_agent_keys_status ON agent_keys (status);

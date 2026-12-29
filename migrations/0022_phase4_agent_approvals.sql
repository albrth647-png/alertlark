-- E10: Agent number-matching approvals and ntfy opt-in settings (additive).
-- Applies after 0021. Backup D1 before applying remotely; CI does not migrate.

CREATE TABLE IF NOT EXISTS agent_approvals (
  id TEXT PRIMARY KEY CHECK (id GLOB 'appr_*'),
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  job_id TEXT NOT NULL REFERENCES agent_jobs (id) ON DELETE CASCADE,
  device_id TEXT REFERENCES agent_devices (id) ON DELETE SET NULL,
  direction TEXT NOT NULL CHECK (direction IN ('desktop_to_mobile', 'mobile_to_desktop')),
  code_hash TEXT NOT NULL CHECK (
    length(code_hash) = 64 AND code_hash NOT GLOB '*[^0-9a-f]*'
  ),
  expires_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
  max_attempts INTEGER NOT NULL DEFAULT 5 CHECK (max_attempts BETWEEN 1 AND 5),
  used_at INTEGER,
  created_at INTEGER NOT NULL,
  CHECK (expires_at > created_at),
  CHECK (used_at IS NULL OR used_at >= created_at)
);
CREATE INDEX IF NOT EXISTS idx_agent_approvals_user_created
  ON agent_approvals (user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_agent_approvals_job ON agent_approvals (job_id);

CREATE TABLE IF NOT EXISTS agent_ntfy_settings (
  user_id TEXT PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  enabled INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0, 1)),
  topic TEXT CHECK (topic IS NULL OR (length(topic) BETWEEN 16 AND 64)),
  consent_at INTEGER,
  fallback_to_ntfy INTEGER NOT NULL DEFAULT 0 CHECK (fallback_to_ntfy IN (0, 1)),
  updated_at INTEGER NOT NULL,
  CHECK (
    enabled = 0 OR (topic IS NOT NULL AND consent_at IS NOT NULL)
  )
);

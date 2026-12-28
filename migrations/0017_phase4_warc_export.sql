-- C15: optional WARC/WACZ export tokens.
CREATE TABLE IF NOT EXISTS export_tokens (
  id TEXT PRIMARY KEY CHECK (id GLOB 'export_*'),
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  monitor_id TEXT NOT NULL REFERENCES monitors (id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE CHECK (length(token_hash) = 64),
  expires_at INTEGER,
  revoked_at INTEGER,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_export_tokens_user ON export_tokens (user_id);
CREATE INDEX IF NOT EXISTS idx_export_tokens_token ON export_tokens (token_hash);
CREATE INDEX IF NOT EXISTS idx_export_tokens_monitor ON export_tokens (monitor_id);
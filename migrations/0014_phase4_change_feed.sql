-- C6: Change Feed tokens (Atom/RSS/JSON) per workspace or client label.
CREATE TABLE IF NOT EXISTS change_feed_tokens (
  id TEXT PRIMARY KEY CHECK (id GLOB 'feed_*'),
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  label TEXT CHECK (label IS NULL OR length(label) BETWEEN 1 AND 100),
  client_label TEXT CHECK (client_label IS NULL OR length(client_label) BETWEEN 1 AND 100),
  token_hash TEXT NOT NULL UNIQUE CHECK (length(token_hash) = 64),
  expires_at INTEGER,
  revoked_at INTEGER,
  created_at INTEGER NOT NULL,
  last_access_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_change_feed_tokens_user ON change_feed_tokens (user_id);
CREATE INDEX IF NOT EXISTS idx_change_feed_tokens_token ON change_feed_tokens (token_hash);

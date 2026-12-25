-- Distributed rate limiting buckets (fixed window per scope + client key).
-- Rows are safe to delete once expires_at <= now.

CREATE TABLE rate_limits (
  bucket_key TEXT NOT NULL,
  window_start INTEGER NOT NULL,
  count INTEGER NOT NULL CHECK (count >= 0),
  expires_at INTEGER NOT NULL,
  PRIMARY KEY (bucket_key, window_start)
);

CREATE INDEX idx_rate_limits_expires ON rate_limits (expires_at);

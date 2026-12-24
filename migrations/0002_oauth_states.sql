-- Short-lived, single-use OAuth state records (Phase 1 auth).
CREATE TABLE oauth_states (
  state_hash TEXT PRIMARY KEY,
  expires_at INTEGER NOT NULL,
  used_at INTEGER,
  created_at INTEGER NOT NULL
);

CREATE INDEX idx_oauth_states_expires ON oauth_states (expires_at);

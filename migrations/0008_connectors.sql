-- AlertLark connectors schema (additive)
-- Timestamps are Unix epoch milliseconds in UTC.
-- Applies after 0007_webhook_retry_settings.sql. Backup D1 before applying remotely.

-- Monitor source columns (default keeps existing web_html monitors working).
ALTER TABLE monitors ADD COLUMN source_type TEXT NOT NULL DEFAULT 'web_html'
  CHECK (source_type IN ('web_html', 'connected_app'));
ALTER TABLE monitors ADD COLUMN connection_id TEXT REFERENCES connections (id) ON DELETE SET NULL;
ALTER TABLE monitors ADD COLUMN source_config TEXT;
ALTER TABLE monitors ADD COLUMN source_label TEXT;

CREATE INDEX idx_monitors_source_type ON monitors (source_type);
CREATE INDEX idx_monitors_connection ON monitors (connection_id);

CREATE TABLE connections (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  auth_type TEXT NOT NULL CHECK (auth_type IN ('oauth', 'api_key', 'custom_oauth', 'custom_api', 'mcp')),
  external_account_id TEXT,
  display_name TEXT NOT NULL,
  scopes TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'needs_reauth', 'revoked', 'error')),
  access_token_enc TEXT,
  refresh_token_enc TEXT,
  token_key_version INTEGER NOT NULL DEFAULT 1 CHECK (token_key_version >= 1),
  client_id TEXT,
  client_secret_enc TEXT,
  config_json TEXT,
  access_expires_at INTEGER,
  refresh_expires_at INTEGER,
  last_refreshed_at INTEGER,
  last_used_at INTEGER,
  last_error_code TEXT,
  last_error_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX idx_connections_user ON connections (user_id);
CREATE INDEX idx_connections_provider ON connections (provider);
CREATE INDEX idx_connections_status ON connections (status);

CREATE TABLE oauth_connection_states (
  state_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  code_verifier TEXT,
  redirect_uri TEXT NOT NULL,
  connection_id TEXT REFERENCES connections (id) ON DELETE SET NULL,
  expires_at INTEGER NOT NULL,
  used_at INTEGER,
  created_at INTEGER NOT NULL
);

CREATE INDEX idx_oauth_conn_states_user ON oauth_connection_states (user_id);
CREATE INDEX idx_oauth_conn_states_expires ON oauth_connection_states (expires_at);

CREATE TABLE connector_usage_daily (
  connection_id TEXT NOT NULL REFERENCES connections (id) ON DELETE CASCADE,
  day_start_at INTEGER NOT NULL,
  checks_total INTEGER NOT NULL DEFAULT 0,
  checks_success INTEGER NOT NULL DEFAULT 0,
  checks_failed INTEGER NOT NULL DEFAULT 0,
  provider_calls INTEGER NOT NULL DEFAULT 0,
  provider_429 INTEGER NOT NULL DEFAULT 0,
  bytes_read INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (connection_id, day_start_at)
);

CREATE INDEX idx_connector_usage_day ON connector_usage_daily (day_start_at);
-- AlertLark connectors schema (additive)
-- Timestamps are Unix epoch milliseconds in UTC.
-- Applies after 0007_webhook_retry_settings.sql. Backup D1 before applying remotely.

CREATE TABLE connections (
  id TEXT PRIMARY KEY CHECK (id GLOB 'conn_*'),
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  provider TEXT NOT NULL CHECK (length(provider) BETWEEN 1 AND 100),
  auth_type TEXT NOT NULL CHECK (auth_type IN ('oauth', 'api_key', 'custom_oauth', 'custom_api', 'mcp', 'webmcp', 'session_agent')),
  external_account_id TEXT CHECK (
    external_account_id IS NULL OR length(external_account_id) BETWEEN 1 AND 200
  ),
  display_name TEXT NOT NULL CHECK (length(trim(display_name)) BETWEEN 1 AND 120),
  scopes TEXT CHECK (scopes IS NULL OR length(scopes) <= 2000),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'needs_reauth', 'revoked', 'error')),
  access_token_enc TEXT CHECK (
    access_token_enc IS NULL OR access_token_enc GLOB 'v[0-9]*:*'
  ),
  refresh_token_enc TEXT CHECK (
    refresh_token_enc IS NULL OR refresh_token_enc GLOB 'v[0-9]*:*'
  ),
  token_key_version INTEGER NOT NULL DEFAULT 1 CHECK (token_key_version >= 1),
  client_id TEXT CHECK (client_id IS NULL OR length(client_id) <= 200),
  client_secret_enc TEXT CHECK (
    client_secret_enc IS NULL OR client_secret_enc GLOB 'v[0-9]*:*'
  ),
  config_json TEXT CHECK (
    config_json IS NULL
    OR (length(CAST(config_json AS BLOB)) <= 8192 AND json_valid(config_json) = 1)
  ),
  access_expires_at INTEGER,
  refresh_expires_at INTEGER,
  last_refreshed_at INTEGER,
  last_used_at INTEGER,
  last_error_code TEXT CHECK (last_error_code IS NULL OR length(last_error_code) <= 120),
  last_error_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  revoked_at INTEGER,
  -- Revoked rows keep the revocation timestamp; every other state keeps it NULL.
  CHECK (
    (status = 'revoked' AND revoked_at IS NOT NULL)
    OR (status <> 'revoked' AND revoked_at IS NULL)
  ),
  -- Disconnecting clears all encrypted credentials before the row becomes revoked.
  CHECK (
    status <> 'revoked'
    OR (access_token_enc IS NULL AND refresh_token_enc IS NULL AND client_secret_enc IS NULL)
  ),
  -- OAuth connections must keep an access or refresh token while not revoked.
  -- Custom OAuth app registrations may be stored before the first token exchange.
  CHECK (
    status = 'revoked'
    OR auth_type NOT IN ('oauth')
    OR access_token_enc IS NOT NULL
    OR refresh_token_enc IS NOT NULL
  ),
  -- API key/token connections require a sealed access token or client credentials while not revoked.
  -- The fake provider is exempt so tests and local development can run without a token.
  CHECK (
    status = 'revoked'
    OR auth_type NOT IN ('api_key', 'custom_api')
    OR provider = 'fake'
    OR access_token_enc IS NOT NULL
    OR client_secret_enc IS NOT NULL
  ),
  -- Only custom OAuth and API-key providers (e.g. WooCommerce) store app client credentials in D1.
  CHECK (auth_type IN ('custom_oauth', 'api_key') OR (client_id IS NULL AND client_secret_enc IS NULL)),
  CHECK (
    status = 'revoked'
    OR auth_type <> 'custom_oauth'
    OR (client_id IS NULL AND client_secret_enc IS NULL)
    OR (client_id IS NOT NULL AND client_secret_enc IS NOT NULL)
  )
);

CREATE UNIQUE INDEX idx_connections_user_provider_account
  ON connections (user_id, provider, external_account_id)
  WHERE revoked_at IS NULL AND external_account_id IS NOT NULL;
CREATE INDEX idx_connections_user_status ON connections (user_id, status);
CREATE INDEX idx_connections_provider ON connections (provider);

-- Monitor source columns (default keeps existing web_html monitors working).
ALTER TABLE monitors ADD COLUMN source_type TEXT NOT NULL DEFAULT 'web_html'
  CHECK (source_type IN ('web_html', 'connected_app', 'mcp', 'webmcp', 'session_agent'));
ALTER TABLE monitors ADD COLUMN connection_id TEXT REFERENCES connections (id) ON DELETE RESTRICT;
ALTER TABLE monitors ADD COLUMN source_config TEXT;
ALTER TABLE monitors ADD COLUMN source_label TEXT;
ALTER TABLE monitors ADD COLUMN source_config_hash TEXT;

CREATE INDEX idx_monitors_source_type ON monitors (source_type);
CREATE INDEX idx_monitors_connection ON monitors (connection_id);

CREATE TRIGGER monitors_source_invariants_insert
BEFORE INSERT ON monitors
BEGIN
  SELECT CASE
    WHEN NEW.source_type = 'web_html'
      AND (
        NEW.connection_id IS NOT NULL
        OR NEW.source_config IS NOT NULL
        OR NEW.source_config_hash IS NOT NULL
      )
      THEN RAISE(ABORT, 'web_html monitors cannot set connection_id or source config')
    WHEN NEW.source_type = 'connected_app'
      AND (
        NEW.connection_id IS NULL
        OR NEW.source_config IS NULL
        OR NEW.source_config_hash IS NULL
        OR json_valid(NEW.source_config) <> 1
      )
      THEN RAISE(ABORT, 'connected_app monitors require connection_id, valid source_config and source_config_hash')
  END;
  SELECT CASE
    WHEN NEW.source_label IS NOT NULL
      AND (length(NEW.source_label) < 1 OR length(NEW.source_label) > 160)
      THEN RAISE(ABORT, 'source_label must be between 1 and 160 characters')
    WHEN NEW.source_config IS NOT NULL
      AND length(CAST(NEW.source_config AS BLOB)) > 8192
      THEN RAISE(ABORT, 'source_config must be at most 8192 bytes')
    WHEN NEW.source_config_hash IS NOT NULL
      AND (
        length(NEW.source_config_hash) <> 64
        OR NEW.source_config_hash GLOB '*[^0-9a-f]*'
      )
      THEN RAISE(ABORT, 'source_config_hash must be a lowercase SHA-256 hex digest')
  END;
END;

CREATE TRIGGER monitors_source_immutable_update
BEFORE UPDATE OF source_type, connection_id ON monitors
WHEN NEW.source_type IS NOT OLD.source_type OR NEW.connection_id IS NOT OLD.connection_id
BEGIN
  SELECT RAISE(ABORT, 'monitor source_type and connection_id are immutable');
END;

CREATE TRIGGER monitors_source_invariants_update
BEFORE UPDATE OF source_config, source_config_hash, source_label ON monitors
BEGIN
  SELECT CASE
    WHEN NEW.source_type = 'web_html'
      AND (
        NEW.connection_id IS NOT NULL
        OR NEW.source_config IS NOT NULL
        OR NEW.source_config_hash IS NOT NULL
      )
      THEN RAISE(ABORT, 'web_html monitors cannot set connection_id or source config')
    WHEN NEW.source_type = 'connected_app'
      AND (
        NEW.connection_id IS NULL
        OR NEW.source_config IS NULL
        OR NEW.source_config_hash IS NULL
        OR json_valid(NEW.source_config) <> 1
      )
      THEN RAISE(ABORT, 'connected_app monitors require connection_id, valid source_config and source_config_hash')
  END;
  SELECT CASE
    WHEN NEW.source_label IS NOT NULL
      AND (length(NEW.source_label) < 1 OR length(NEW.source_label) > 160)
      THEN RAISE(ABORT, 'source_label must be between 1 and 160 characters')
    WHEN NEW.source_config IS NOT NULL
      AND length(CAST(NEW.source_config AS BLOB)) > 8192
      THEN RAISE(ABORT, 'source_config must be at most 8192 bytes')
    WHEN NEW.source_config_hash IS NOT NULL
      AND (
        length(NEW.source_config_hash) <> 64
        OR NEW.source_config_hash GLOB '*[^0-9a-f]*'
      )
      THEN RAISE(ABORT, 'source_config_hash must be a lowercase SHA-256 hex digest')
  END;
  SELECT CASE
    WHEN NEW.source_config IS NOT OLD.source_config
      AND (
        NEW.source_config_hash IS OLD.source_config_hash
        OR NEW.source_config_hash IS NULL
      )
      THEN RAISE(ABORT, 'source_config changes must update source_config_hash')
    WHEN NEW.source_config IS OLD.source_config
      AND NEW.source_config_hash IS NOT OLD.source_config_hash
      THEN RAISE(ABORT, 'source_config_hash must match source_config')
  END;
END;

CREATE TABLE oauth_connection_states (
  state_hash TEXT PRIMARY KEY CHECK (length(state_hash) = 64),
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  provider TEXT NOT NULL CHECK (length(provider) BETWEEN 1 AND 100),
  auth_type TEXT NOT NULL CHECK (auth_type IN ('oauth', 'custom_oauth', 'mcp', 'webmcp', 'session_agent')),
  connection_id TEXT CHECK (
    connection_id IS NULL OR (length(connection_id) <= 64 AND connection_id GLOB 'conn_*')
  ),
  pkce_verifier_enc TEXT CHECK (
    pkce_verifier_enc IS NULL OR pkce_verifier_enc GLOB 'v[0-9]*:*'
  ),
  return_to TEXT NOT NULL CHECK (return_to IN ('/app/connections', '/app/monitors/new')),
  expires_at INTEGER NOT NULL,
  used_at INTEGER,
  created_at INTEGER NOT NULL,
  CHECK (expires_at > created_at)
);

CREATE INDEX idx_oauth_conn_states_user ON oauth_connection_states (user_id);
CREATE INDEX idx_oauth_conn_states_expires ON oauth_connection_states (expires_at);

CREATE TABLE connector_usage_daily (
  connection_id TEXT NOT NULL REFERENCES connections (id) ON DELETE CASCADE,
  day_start_at INTEGER NOT NULL CHECK (day_start_at >= 0 AND day_start_at % 86400000 = 0),
  provider TEXT NOT NULL CHECK (length(provider) BETWEEN 1 AND 100),
  api_calls INTEGER NOT NULL DEFAULT 0 CHECK (api_calls >= 0),
  api_errors INTEGER NOT NULL DEFAULT 0 CHECK (api_errors >= 0),
  api_rate_limited INTEGER NOT NULL DEFAULT 0 CHECK (api_rate_limited >= 0),
  snapshot_bytes INTEGER NOT NULL DEFAULT 0 CHECK (snapshot_bytes >= 0),
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (connection_id, day_start_at)
);

CREATE INDEX idx_connector_usage_day ON connector_usage_daily (day_start_at);
CREATE INDEX idx_connector_usage_provider_day ON connector_usage_daily (provider, day_start_at);

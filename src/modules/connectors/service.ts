import { writeAuditLog } from '../shared/audit';
import type { Env } from '../shared/env';
import type { Fetcher } from '../checker/fetch';
import { DomainError } from '../shared/errors';
import type { Keyring } from './crypto';
import { sealSecret, openSecret, buildTokenAad } from './crypto';
import { findProvider, connectorsEnabled } from './registry';
import { planLimitsForPlan } from '../monitors/service';
import { getOAuthConfig, getMcpOAuthConfig } from './oauth-config';
import { refreshAccessToken } from './oauth';
import { validatePublicUrl } from '../shared/url';

function validateConnectionConfigUrl(provider: string, configJson?: string | null): void {
  if (!configJson) return;
  if (!['mcp', 'webmcp', 'custom_api', 'custom_oauth'].includes(provider)) return;
  let parsed: unknown;
  try {
    parsed = JSON.parse(configJson);
  } catch {
    throw new DomainError(400, 'invalid_input', 'config_json must be valid JSON.');
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return;
  const url = (parsed as Record<string, unknown>).url;
  if (url === undefined) return;
  if (typeof url !== 'string' || !validatePublicUrl(url).ok) {
    throw new DomainError(400, 'invalid_input', 'config_json.url is invalid.');
  }
}

export interface ConnectionRow {
  id: string;
  user_id: string;
  provider: string;
  auth_type: string;
  external_account_id: string | null;
  display_name: string;
  scopes: string | null;
  status: string;
  access_token_enc: string | null;
  refresh_token_enc: string | null;
  token_key_version: number;
  client_id: string | null;
  client_secret_enc: string | null;
  config_json: string | null;
  access_expires_at: number | null;
  refresh_expires_at: number | null;
  last_refreshed_at: number | null;
  last_used_at: number | null;
  last_error_code: string | null;
  last_error_at: number | null;
  created_at: number;
  updated_at: number;
  revoked_at: number | null;
}

const CONNECTION_COLUMNS = `id, user_id, provider, auth_type, external_account_id, display_name, scopes,
  status, access_token_enc, refresh_token_enc, token_key_version, client_id, client_secret_enc,
  config_json, access_expires_at, refresh_expires_at, last_refreshed_at, last_used_at,
  last_error_code, last_error_at, created_at, updated_at, revoked_at`;

export interface CreateConnectionInput {
  provider: string;
  authType: string;
  displayName: string;
  externalAccountId?: string | null;
  scopes?: string | null;
  accessToken?: string | null;
  refreshToken?: string | null;
  accessExpiresAt?: number | null;
  refreshExpiresAt?: number | null;
  clientId?: string | null;
  clientSecret?: string | null;
  configJson?: string | null;
  tokenKeyVersion?: number;
  now?: number;
}

function validateProvider(provider: string): void {
  if (
    !findProvider(provider) &&
    provider !== 'custom_api' &&
    provider !== 'custom_oauth' &&
    provider !== 'mcp' &&
    provider !== 'webmcp'
  ) {
    throw new DomainError(400, 'invalid_input', `Unknown provider: ${provider}`);
  }
}

export async function listConnections(
  db: D1Database,
  userId: string,
  env?: Env,
): Promise<ConnectionRow[]> {
  if (env && !connectorsEnabled(env)) return [];
  const result = await db
    .prepare(
      `SELECT ${CONNECTION_COLUMNS} FROM connections WHERE user_id = ? ORDER BY created_at ASC`,
    )
    .bind(userId)
    .all<ConnectionRow>();
  return result.results;
}

export async function getConnection(
  db: D1Database,
  userId: string,
  connectionId: string,
  env?: Env,
): Promise<ConnectionRow | null> {
  if (env && !connectorsEnabled(env)) return null;
  const row = await db
    .prepare(`SELECT ${CONNECTION_COLUMNS} FROM connections WHERE id = ? AND user_id = ?`)
    .bind(connectionId, userId)
    .first<ConnectionRow>();
  return row ?? null;
}

export async function createConnection(
  db: D1Database,
  userId: string,
  input: CreateConnectionInput,
  keyring: Keyring,
  plan?: string,
  now = Date.now(),
  env?: Env,
): Promise<ConnectionRow> {
  if (env && !connectorsEnabled(env)) {
    throw new DomainError(403, 'connectors_disabled', 'Connectors are disabled.');
  }
  validateProvider(input.provider);
  validateConnectionConfigUrl(input.provider, input.configJson);
  if (plan) {
    const limits = planLimitsForPlan(plan);
    const count = await db
      .prepare("SELECT COUNT(*) AS c FROM connections WHERE user_id = ? AND status <> 'revoked'")
      .bind(userId)
      .first<{ c: number }>();
    if ((count?.c ?? 0) >= limits.maxConnections) {
      throw new DomainError(
        403,
        'plan_limit',
        `Your plan allows ${limits.maxConnections} connections.`,
      );
    }
  }
  const version =
    input.tokenKeyVersion ??
    Object.keys(keyring)
      .map(Number)
      .sort((a, b) => b - a)[0] ??
    1;
  const id = `conn_${crypto.randomUUID()}`;

  let accessEnc: string | null = null;
  if (input.accessToken) {
    accessEnc = await sealSecret(
      input.accessToken,
      keyring,
      version,
      buildTokenAad(id, input.provider, 'access'),
    );
  }
  let refreshEnc: string | null = null;
  if (input.refreshToken) {
    refreshEnc = await sealSecret(
      input.refreshToken,
      keyring,
      version,
      buildTokenAad(id, input.provider, 'refresh'),
    );
  }
  let clientSecretEnc: string | null = null;
  if (input.clientSecret) {
    clientSecretEnc = await sealSecret(
      input.clientSecret,
      keyring,
      version,
      buildTokenAad(id, input.provider, 'client_secret'),
    );
  }

  await db
    .prepare(
      `INSERT INTO connections (
         id, user_id, provider, auth_type, external_account_id, display_name, scopes, status,
         access_token_enc, refresh_token_enc, token_key_version, client_id, client_secret_enc,
         config_json, access_expires_at, refresh_expires_at, created_at, updated_at, revoked_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
    )
    .bind(
      id,
      userId,
      input.provider,
      input.authType,
      input.externalAccountId ?? null,
      input.displayName,
      input.scopes ?? null,
      accessEnc,
      refreshEnc,
      version,
      input.clientId ?? null,
      clientSecretEnc,
      input.configJson ?? null,
      input.accessExpiresAt ?? null,
      input.refreshExpiresAt ?? null,
      now,
      now,
    )
    .run();

  await writeAuditLog(db, {
    actorUserId: userId,
    actorType: 'user',
    action: 'connection.create',
    targetType: 'connection',
    targetId: id,
    metadata: { provider: input.provider, auth_type: input.authType },
    now,
  });

  const created = await getConnection(db, userId, id);
  if (!created) throw new Error('Connection was not stored');
  return created;
}

export async function deleteConnection(
  db: D1Database,
  userId: string,
  connectionId: string,
  now = Date.now(),
  env?: Env,
): Promise<boolean> {
  if (env && !connectorsEnabled(env)) return false;
  const dependent = await db
    .prepare('SELECT COUNT(*) AS c FROM monitors WHERE connection_id = ? AND user_id = ?')
    .bind(connectionId, userId)
    .first<{ c: number }>();
  if ((dependent?.c ?? 0) > 0) {
    throw new DomainError(
      409,
      'invalid_input',
      'Connection has dependent monitors; remove or rebind them first.',
    );
  }
  const result = await db
    .prepare('DELETE FROM connections WHERE id = ? AND user_id = ?')
    .bind(connectionId, userId)
    .run();
  if ((result.meta?.changes ?? 0) === 0) return false;
  await writeAuditLog(db, {
    actorUserId: userId,
    actorType: 'user',
    action: 'connection.delete',
    targetType: 'connection',
    targetId: connectionId,
    metadata: {},
    now,
  });
  return true;
}

export async function updateConnectionStatus(
  db: D1Database,
  userId: string,
  connectionId: string,
  status: string,
  errorCode: string | null = null,
  now = Date.now(),
  env?: Env,
): Promise<void> {
  if (env && !connectorsEnabled(env)) return;
  await db
    .prepare(
      'UPDATE connections SET status = ?, last_error_code = ?, last_error_at = ?, updated_at = ? WHERE id = ? AND user_id = ?',
    )
    .bind(status, errorCode, now, now, connectionId, userId)
    .run();
}

export async function updateConnectionTokens(
  db: D1Database,
  userId: string,
  connectionId: string,
  input: {
    accessToken?: string | null;
    refreshToken?: string | null;
    scopes?: string | null;
    externalAccountId?: string | null;
    displayName?: string;
    accessExpiresAt?: number | null;
    refreshExpiresAt?: number | null;
    status?: string;
    lastRefreshedAt?: number | null;
  },
  keyring: Keyring,
  now = Date.now(),
  env?: Env,
): Promise<ConnectionRow | null> {
  if (env && !connectorsEnabled(env)) return null;
  const existing = await getConnection(db, userId, connectionId, env);
  if (!existing) return null;
  if (existing.status === 'revoked') return null;
  const version =
    Object.keys(keyring)
      .map(Number)
      .sort((a, b) => b - a)[0] ?? existing.token_key_version;
  let accessEnc: string | null = existing.access_token_enc;
  if (input.accessToken !== undefined) {
    accessEnc = input.accessToken
      ? await sealSecret(
          input.accessToken,
          keyring,
          version,
          buildTokenAad(connectionId, existing.provider, 'access'),
        )
      : null;
  }
  let refreshEnc: string | null = existing.refresh_token_enc;
  if (input.refreshToken !== undefined) {
    refreshEnc = input.refreshToken
      ? await sealSecret(
          input.refreshToken,
          keyring,
          version,
          buildTokenAad(connectionId, existing.provider, 'refresh'),
        )
      : null;
  }
  await db
    .prepare(
      `UPDATE connections SET
         access_token_enc = ?, refresh_token_enc = ?, scopes = COALESCE(?, scopes),
         external_account_id = COALESCE(?, external_account_id),
         display_name = COALESCE(?, display_name),
         access_expires_at = COALESCE(?, access_expires_at),
         refresh_expires_at = COALESCE(?, refresh_expires_at),
         last_refreshed_at = COALESCE(?, last_refreshed_at),
         status = ?, token_key_version = ?, updated_at = ?
       WHERE id = ? AND user_id = ?`,
    )
    .bind(
      accessEnc,
      refreshEnc,
      input.scopes ?? null,
      input.externalAccountId ?? null,
      input.displayName ?? null,
      input.accessExpiresAt ?? null,
      input.refreshExpiresAt ?? null,
      input.lastRefreshedAt ?? null,
      input.status ?? 'active',
      version,
      now,
      connectionId,
      userId,
    )
    .run();
  return getConnection(db, userId, connectionId);
}

export async function readAccessToken(
  connection: ConnectionRow,
  keyring: Keyring,
): Promise<string | null> {
  if (!connection.access_token_enc) return null;
  return openSecret(
    connection.access_token_enc,
    keyring,
    buildTokenAad(connection.id, connection.provider, 'access'),
  );
}

const refreshInFlight = new Map<string, Promise<ConnectionRow | null>>();

export async function ensureFreshAccessToken(
  db: D1Database,
  userId: string,
  connection: ConnectionRow,
  keyring: Keyring,
  fetcher: Fetcher,
  env: Env,
  now = Date.now(),
): Promise<ConnectionRow> {
  const meta = findProvider(connection.provider);
  if (!meta?.supportsRefresh) return connection;
  const expiresAt = connection.access_expires_at;
  const needsRefresh = expiresAt !== null && expiresAt - now < 5 * 60 * 1000;
  if (!needsRefresh) return connection;

  const existingPromise = refreshInFlight.get(connection.id);
  if (existingPromise) {
    const result = await existingPromise;
    return result ?? connection;
  }

  const promise = (async (): Promise<ConnectionRow | null> => {
    try {
      if (!connection.refresh_token_enc) return connection;
      const refreshToken = await openSecret(
        connection.refresh_token_enc,
        keyring,
        buildTokenAad(connection.id, connection.provider, 'refresh'),
      );
      let config = getOAuthConfig(connection.provider, env);
      if (!config && connection.provider === 'mcp') {
        let serverUrl: string | null = null;
        try {
          const parsed = JSON.parse(connection.config_json ?? '{}') as Record<string, unknown>;
          if (typeof parsed.url === 'string' && validatePublicUrl(parsed.url).ok) {
            serverUrl = parsed.url;
          }
        } catch {
          // ignore malformed config
        }
        const clientId = env.CONNECTOR_MCP_CLIENT_ID;
        if (serverUrl && clientId) {
          config = await getMcpOAuthConfig(serverUrl, clientId, fetcher);
        }
      }
      if (!config) return connection;
      const tokenResponse = await refreshAccessToken({
        tokenUrl: config.tokenEndpoint,
        clientId: config.clientId,
        clientSecret: config.clientSecret,
        refreshToken,
        resource: config.extraAuthorizeParams?.resource,
        fetcher,
      });
      const accessExpiresAt = tokenResponse.expires_in
        ? now + tokenResponse.expires_in * 1000
        : connection.access_expires_at;
      const updated = await updateConnectionTokens(
        db,
        userId,
        connection.id,
        {
          accessToken: tokenResponse.access_token,
          refreshToken: tokenResponse.refresh_token ?? refreshToken,
          scopes: tokenResponse.scope ?? connection.scopes ?? undefined,
          accessExpiresAt,
          status: 'active',
          lastRefreshedAt: now,
        },
        keyring,
        now,
      );
      return updated ?? connection;
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (/oauth_http_401|invalid_grant|invalid_token/i.test(message)) {
        await updateConnectionStatus(
          db,
          userId,
          connection.id,
          'needs_reauth',
          'connection_needs_reauth',
          now,
        ).catch(() => {});
      }
      return connection;
    } finally {
      refreshInFlight.delete(connection.id);
    }
  })();

  refreshInFlight.set(connection.id, promise);
  const result = await promise;
  return result ?? connection;
}

export async function revokeConnection(
  db: D1Database,
  userId: string,
  connectionId: string,
  now = Date.now(),
  env?: Env,
): Promise<boolean> {
  if (env && !connectorsEnabled(env)) return false;
  const result = await db
    .prepare(
      "UPDATE connections SET status = 'revoked', access_token_enc = NULL, refresh_token_enc = NULL, client_secret_enc = NULL, revoked_at = ?, updated_at = ? WHERE id = ? AND user_id = ?",
    )
    .bind(now, now, connectionId, userId)
    .run();
  if ((result.meta?.changes ?? 0) === 0) return false;
  await db
    .prepare(
      "UPDATE monitors SET active = 0, health_status = 'degraded', health_reason = 'connection_revoked', last_error = 'connection_revoked', updated_at = ? WHERE connection_id = ? AND user_id = ?",
    )
    .bind(now, connectionId, userId)
    .run();
  await writeAuditLog(db, {
    actorUserId: userId,
    actorType: 'user',
    action: 'connection.revoke',
    targetType: 'connection',
    targetId: connectionId,
    metadata: {},
    now,
  });
  return true;
}

// OAuth state helpers
export interface OAuthStateRow {
  state_hash: string;
  user_id: string;
  provider: string;
  auth_type: string;
  connection_id: string | null;
  pkce_verifier_enc: string | null;
  server_url: string | null;
  return_to: string;
  expires_at: number;
  used_at: number | null;
  created_at: number;
}

export async function createOAuthState(
  db: D1Database,
  input: {
    stateHash: string;
    userId: string;
    provider: string;
    authType?: string;
    codeVerifier?: string | null;
    pkceVerifierEnc?: string | null;
    keyring?: Keyring;
    connectionId?: string | null;
    serverUrl?: string | null;
    returnTo?: string;
    expiresAt: number;
    now?: number;
  },
): Promise<void> {
  const now = input.now ?? Date.now();
  let pkceEnc: string | null = input.pkceVerifierEnc ?? null;
  if (input.codeVerifier && input.keyring) {
    const version =
      Object.keys(input.keyring)
        .map(Number)
        .sort((a, b) => b - a)[0] ?? 1;
    pkceEnc = await sealSecret(
      input.codeVerifier,
      input.keyring,
      version,
      buildTokenAad(input.stateHash, input.provider, 'pkce_verifier'),
    );
  }
  const authType = input.authType ?? 'oauth';
  const returnTo = input.returnTo ?? '/app/connections';
  await db
    .prepare(
      `INSERT INTO oauth_connection_states (state_hash, user_id, provider, auth_type, connection_id, pkce_verifier_enc, server_url, return_to, expires_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      input.stateHash,
      input.userId,
      input.provider,
      authType,
      input.connectionId ?? null,
      pkceEnc,
      input.serverUrl ?? null,
      returnTo,
      input.expiresAt,
      now,
    )
    .run();
}

export async function consumeOAuthState(
  db: D1Database,
  stateHash: string,
  now = Date.now(),
): Promise<OAuthStateRow | null> {
  const row = await db
    .prepare('SELECT * FROM oauth_connection_states WHERE state_hash = ?')
    .bind(stateHash)
    .first<OAuthStateRow>();
  if (!row) return null;
  if (row.used_at !== null) return null;
  if (row.expires_at < now) return null;
  const updated = await db
    .prepare(
      'UPDATE oauth_connection_states SET used_at = ? WHERE state_hash = ? AND used_at IS NULL',
    )
    .bind(now, stateHash)
    .run();
  if ((updated.meta?.changes ?? 0) === 0) return null;
  return row;
}

export async function clearOAuthStateVerifier(db: D1Database, stateHash: string): Promise<void> {
  await db
    .prepare('UPDATE oauth_connection_states SET pkce_verifier_enc = NULL WHERE state_hash = ?')
    .bind(stateHash)
    .run();
}

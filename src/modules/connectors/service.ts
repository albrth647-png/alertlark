import { writeAuditLog } from '../shared/audit';
import { DomainError } from '../shared/errors';
import type { Keyring } from './crypto';
import { sealSecret, openSecret, isSealedSecret } from './crypto';
import { findProvider } from './registry';
import { planLimitsForPlan } from '../monitors/service';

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
}

const CONNECTION_COLUMNS = `id, user_id, provider, auth_type, external_account_id, display_name, scopes,
  status, access_token_enc, refresh_token_enc, token_key_version, client_id, client_secret_enc,
  config_json, access_expires_at, refresh_expires_at, last_refreshed_at, last_used_at,
  last_error_code, last_error_at, created_at, updated_at`;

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
    provider !== 'mcp'
  ) {
    throw new DomainError(400, 'invalid_input', `Unknown provider: ${provider}`);
  }
}

export async function listConnections(db: D1Database, userId: string): Promise<ConnectionRow[]> {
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
): Promise<ConnectionRow | null> {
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
): Promise<ConnectionRow> {
  validateProvider(input.provider);
  if (plan) {
    const limits = planLimitsForPlan(plan);
    const count = await db
      .prepare('SELECT COUNT(*) AS c FROM connections WHERE user_id = ?')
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
    accessEnc = await sealSecret(input.accessToken, keyring, version, id);
  }
  let refreshEnc: string | null = null;
  if (input.refreshToken) {
    refreshEnc = await sealSecret(input.refreshToken, keyring, version, id);
  }
  let clientSecretEnc: string | null = null;
  if (input.clientSecret) {
    clientSecretEnc = await sealSecret(input.clientSecret, keyring, version, id);
  }

  await db
    .prepare(
      `INSERT INTO connections (
         id, user_id, provider, auth_type, external_account_id, display_name, scopes, status,
         access_token_enc, refresh_token_enc, token_key_version, client_id, client_secret_enc,
         config_json, access_expires_at, refresh_expires_at, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
): Promise<boolean> {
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
): Promise<void> {
  await db
    .prepare(
      'UPDATE connections SET status = ?, last_error_code = ?, last_error_at = ?, updated_at = ? WHERE id = ? AND user_id = ?',
    )
    .bind(status, errorCode, now, now, connectionId, userId)
    .run();
}

export async function touchConnectionUsed(
  db: D1Database,
  connectionId: string,
  now = Date.now(),
): Promise<void> {
  await db
    .prepare('UPDATE connections SET last_used_at = ?, updated_at = ? WHERE id = ?')
    .bind(now, now, connectionId)
    .run();
}

export async function readAccessToken(
  connection: ConnectionRow,
  keyring: Keyring,
): Promise<string | null> {
  if (!connection.access_token_enc) return null;
  return openSecret(connection.access_token_enc, keyring, connection.id);
}

export async function readRefreshToken(
  connection: ConnectionRow,
  keyring: Keyring,
): Promise<string | null> {
  if (!connection.refresh_token_enc) return null;
  return openSecret(connection.refresh_token_enc, keyring, connection.id);
}

export async function revokeConnection(
  db: D1Database,
  userId: string,
  connectionId: string,
  now = Date.now(),
): Promise<boolean> {
  const result = await db
    .prepare(
      "UPDATE connections SET status = 'revoked', access_token_enc = NULL, refresh_token_enc = NULL, client_secret_enc = NULL, updated_at = ? WHERE id = ? AND user_id = ?",
    )
    .bind(now, connectionId, userId)
    .run();
  if ((result.meta?.changes ?? 0) === 0) return false;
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
  code_verifier: string | null;
  redirect_uri: string;
  connection_id: string | null;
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
    codeVerifier: string | null;
    redirectUri: string;
    connectionId?: string | null;
    expiresAt: number;
    now?: number;
  },
): Promise<void> {
  const now = input.now ?? Date.now();
  await db
    .prepare(
      `INSERT INTO oauth_connection_states (state_hash, user_id, provider, code_verifier, redirect_uri, connection_id, expires_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      input.stateHash,
      input.userId,
      input.provider,
      input.codeVerifier,
      input.redirectUri,
      input.connectionId ?? null,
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
  await db
    .prepare(
      'UPDATE oauth_connection_states SET used_at = ? WHERE state_hash = ? AND used_at IS NULL',
    )
    .bind(now, stateHash)
    .run();
  return row;
}

export function isSealed(value: string | null): boolean {
  return value !== null && isSealedSecret(value);
}

// Re-export for convenience.
export { isSealedSecret } from './crypto';

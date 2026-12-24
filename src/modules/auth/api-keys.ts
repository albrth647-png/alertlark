import { DomainError } from '../shared/errors';
import { sha256Hex } from '../shared/tokens';

export interface ApiKeyRecord {
  id: string;
  prefix: string;
  label: string | null;
  created_at: number;
  last_used_at: number | null;
  revoked_at: number | null;
}

export interface CreatedApiKey extends ApiKeyRecord {
  key: string;
}

export async function createApiKey(
  db: D1Database,
  userId: string,
  label: string | null,
  now = Date.now(),
): Promise<CreatedApiKey> {
  const id = `key_${crypto.randomUUID()}`;
  const secret = crypto.randomUUID().replace(/-/g, '') + crypto.randomUUID().replace(/-/g, '');
  const key = `al_live_${secret}`;
  const keyHash = await sha256Hex(key);
  await db
    .prepare(
      'INSERT INTO api_keys (id, user_id, prefix, key_hash, label, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    )
    .bind(id, userId, 'al_live_', keyHash, label, now)
    .run();
  return {
    id,
    prefix: 'al_live_',
    label,
    created_at: now,
    last_used_at: null,
    revoked_at: null,
    key,
  };
}

export async function listApiKeys(db: D1Database, userId: string): Promise<ApiKeyRecord[]> {
  const result = await db
    .prepare(
      'SELECT id, prefix, label, created_at, last_used_at, revoked_at FROM api_keys WHERE user_id = ? ORDER BY created_at DESC',
    )
    .bind(userId)
    .all<ApiKeyRecord>();
  return result.results;
}

export async function revokeApiKey(
  db: D1Database,
  userId: string,
  keyId: string,
  now = Date.now(),
): Promise<boolean> {
  const existing = await db
    .prepare('SELECT id, revoked_at FROM api_keys WHERE id = ? AND user_id = ?')
    .bind(keyId, userId)
    .first<{ id: string; revoked_at: number | null }>();
  if (!existing) return false;
  if (existing.revoked_at === null) {
    await db
      .prepare('UPDATE api_keys SET revoked_at = ? WHERE id = ? AND user_id = ?')
      .bind(now, keyId, userId)
      .run();
  }
  return true;
}

export async function authenticateApiKey(
  db: D1Database,
  rawKey: string,
  now = Date.now(),
): Promise<{ userId: string; keyId: string } | null> {
  if (!rawKey.startsWith('al_live_') && !rawKey.startsWith('al_test_')) {
    return null;
  }
  const keyHash = await sha256Hex(rawKey);
  const row = await db
    .prepare('SELECT id, user_id, revoked_at FROM api_keys WHERE key_hash = ?')
    .bind(keyHash)
    .first<{ id: string; user_id: string; revoked_at: number | null }>();
  if (!row || row.revoked_at !== null) return null;
  await db.prepare('UPDATE api_keys SET last_used_at = ? WHERE id = ?').bind(now, row.id).run();
  return { userId: row.user_id, keyId: row.id };
}

export async function getUserPlan(db: D1Database, userId: string): Promise<string> {
  const row = await db
    .prepare('SELECT plan FROM users WHERE id = ? AND deleted_at IS NULL')
    .bind(userId)
    .first<{ plan: string }>();
  return row?.plan ?? 'free';
}

export { DomainError };

import { DomainError } from '../shared/errors';
import { generateToken, sha256Hex } from '../shared/tokens';

export const MAX_ACTIVE_FEED_TOKENS = 20;
export const DEFAULT_FEED_EXPIRY_DAYS = 90;
export const FEED_ITEM_LIMIT = 50;
const DAY_MS = 24 * 60 * 60 * 1000;

export type FeedTokenStatus = 'active' | 'expired' | 'revoked';

export interface FeedTokenRow {
  id: string;
  user_id: string;
  label: string | null;
  client_label: string | null;
  expires_at: number | null;
  revoked_at: number | null;
  created_at: number;
  last_access_at: number | null;
}

export interface FeedTokenView extends FeedTokenRow {
  status: FeedTokenStatus;
}

export interface CreateFeedTokenInput {
  label?: string | null;
  client_label?: string | null;
  expires_in_days?: number | null;
}

export interface CreatedFeedToken {
  token: string;
  feedToken: FeedTokenRow;
}

export interface ResolvedFeedToken {
  id: string;
  user_id: string;
  label: string | null;
  client_label: string | null;
  expires_at: number | null;
  created_at: number;
}

export interface FeedItem {
  id: string;
  monitor_id: string;
  monitor_name: string;
  monitor_url: string;
  client_label: string | null;
  diff: string | null;
  previous_hash: string | null;
  current_hash: string | null;
  expected: boolean;
  created_at: number;
}

export function isPaidFeedPlan(plan: string): boolean {
  return plan === 'starter' || plan === 'pro';
}

export function feedTokenStatus(row: FeedTokenRow, now = Date.now()): FeedTokenStatus {
  if (row.revoked_at !== null) return 'revoked';
  if (row.expires_at !== null && row.expires_at <= now) return 'expired';
  return 'active';
}

export async function listFeedTokens(
  db: D1Database,
  userId: string,
  now = Date.now(),
): Promise<FeedTokenView[]> {
  const result = await db
    .prepare(
      `SELECT id, user_id, label, client_label, expires_at, revoked_at, created_at, last_access_at
         FROM change_feed_tokens
        WHERE user_id = ?
        ORDER BY created_at DESC`,
    )
    .bind(userId)
    .all<FeedTokenRow>();
  return result.results.map((row) => ({ ...row, status: feedTokenStatus(row, now) }));
}

export async function createFeedToken(
  db: D1Database,
  userId: string,
  plan: string,
  input: CreateFeedTokenInput,
  now = Date.now(),
): Promise<CreatedFeedToken> {
  if (!isPaidFeedPlan(plan)) {
    throw new DomainError(403, 'plan_limit', 'Change Feed requires a Starter or Pro plan.');
  }
  const label = (input.label ?? '').trim() || null;
  const clientLabel = (input.client_label ?? '').trim() || null;
  if (
    (label !== null && label.length > 100) ||
    (clientLabel !== null && clientLabel.length > 100)
  ) {
    throw new DomainError(
      400,
      'invalid_feed',
      'label and client_label must be at most 100 characters.',
    );
  }
  const days =
    input.expires_in_days === undefined ? DEFAULT_FEED_EXPIRY_DAYS : input.expires_in_days;
  if (days !== null && days !== 30 && days !== 90) {
    throw new DomainError(400, 'invalid_feed', 'expires_in_days must be 30, 90 or null.');
  }
  const active = await db
    .prepare(
      `SELECT COUNT(*) AS total
         FROM change_feed_tokens
        WHERE user_id = ? AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at > ?)`,
    )
    .bind(userId, now)
    .first<{ total: number }>();
  if ((active?.total ?? 0) >= MAX_ACTIVE_FEED_TOKENS) {
    throw new DomainError(
      400,
      'feed_limit',
      `Maximum of ${MAX_ACTIVE_FEED_TOKENS} active feed tokens reached.`,
    );
  }
  const token = generateToken(32);
  const tokenHash = await sha256Hex(token);
  const id = `feed_${crypto.randomUUID()}`;
  const expiresAt = days === null ? null : now + days * DAY_MS;
  await db
    .prepare(
      `INSERT INTO change_feed_tokens (id, user_id, label, client_label, token_hash, expires_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(id, userId, label, clientLabel, tokenHash, expiresAt, now)
    .run();
  return {
    token,
    feedToken: {
      id,
      user_id: userId,
      label,
      client_label: clientLabel,
      expires_at: expiresAt,
      revoked_at: null,
      created_at: now,
      last_access_at: null,
    },
  };
}

export async function revokeFeedToken(
  db: D1Database,
  userId: string,
  tokenId: string,
  now = Date.now(),
): Promise<boolean> {
  const result = await db
    .prepare(
      'UPDATE change_feed_tokens SET revoked_at = ? WHERE id = ? AND user_id = ? AND revoked_at IS NULL',
    )
    .bind(now, tokenId, userId)
    .run();
  return (result.meta?.changes ?? 0) > 0;
}

export async function resolveFeedToken(
  db: D1Database,
  rawToken: string,
  now = Date.now(),
): Promise<ResolvedFeedToken | null> {
  if (!rawToken || rawToken.length < 20 || rawToken.length > 200) return null;
  const tokenHash = await sha256Hex(rawToken);
  const row = await db
    .prepare(
      `SELECT t.id, t.user_id, t.label, t.client_label, t.expires_at, t.created_at, u.plan
         FROM change_feed_tokens t
         JOIN users u ON u.id = t.user_id
        WHERE t.token_hash = ?
          AND t.revoked_at IS NULL
          AND (t.expires_at IS NULL OR t.expires_at > ?)
          AND u.deleted_at IS NULL`,
    )
    .bind(tokenHash, now)
    .first<{
      id: string;
      user_id: string;
      label: string | null;
      client_label: string | null;
      expires_at: number | null;
      created_at: number;
      plan: string;
    }>();
  if (!row || !isPaidFeedPlan(row.plan)) return null;
  return {
    id: row.id,
    user_id: row.user_id,
    label: row.label,
    client_label: row.client_label,
    expires_at: row.expires_at,
    created_at: row.created_at,
  };
}

export async function touchFeedToken(
  db: D1Database,
  tokenId: string,
  now = Date.now(),
): Promise<void> {
  await db
    .prepare('UPDATE change_feed_tokens SET last_access_at = ? WHERE id = ?')
    .bind(now, tokenId)
    .run();
}

export async function listFeedItems(
  db: D1Database,
  userId: string,
  clientLabel: string | null,
  limit = FEED_ITEM_LIMIT,
): Promise<FeedItem[]> {
  const labelClause = clientLabel === null ? '' : 'AND m.client_label = ?';
  const statement = db.prepare(
    `SELECT e.id AS id, m.id AS monitor_id, m.name AS monitor_name, m.url AS monitor_url,
            m.client_label AS client_label, e.diff AS diff, e.previous_hash AS previous_hash,
            e.current_hash AS current_hash, e.expected AS expected, e.created_at AS created_at
       FROM events e
       JOIN monitors m ON m.id = e.monitor_id
      WHERE m.user_id = ?
        AND e.type = 'change.detected'
        AND e.suppressed = 0
        ${labelClause}
      ORDER BY e.created_at DESC, e.rowid DESC
      LIMIT ?`,
  );
  const bound =
    clientLabel === null
      ? statement.bind(userId, limit)
      : statement.bind(userId, clientLabel, limit);
  const result = await bound.all<{
    id: string;
    monitor_id: string;
    monitor_name: string;
    monitor_url: string;
    client_label: string | null;
    diff: string | null;
    previous_hash: string | null;
    current_hash: string | null;
    expected: number;
    created_at: number;
  }>();
  return result.results.map((row) => ({
    ...row,
    expected: row.expected === 1,
  }));
}

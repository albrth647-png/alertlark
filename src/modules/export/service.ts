import { writeAuditLog } from '../shared/audit';
import { DomainError } from '../shared/errors';
import { generateToken, sha256Hex } from '../shared/tokens';
import { getPlanLimits, type PlanId } from '../shared/plans';

export const MAX_ACTIVE_EXPORT_TOKENS = 20;
export const DEFAULT_EXPORT_EXPIRY_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_EXPORT_BYTES = 5 * 1024 * 1024;

export type ExportTokenStatus = 'active' | 'expired' | 'revoked';

export interface ExportTokenRow {
  id: string;
  user_id: string;
  monitor_id: string;
  expires_at: number | null;
  revoked_at: number | null;
  created_at: number;
}

export interface ExportTokenView extends ExportTokenRow {
  status: ExportTokenStatus;
}

export interface CreateExportTokenInput {
  monitor_id: string;
  expires_in_days?: number | null;
}

export interface CreatedExportToken {
  token: string;
  exportToken: ExportTokenRow;
}

export interface ResolvedExportToken {
  id: string;
  user_id: string;
  monitor_id: string;
  plan: string;
  expires_at: number | null;
  created_at: number;
}

export function isPaidExportPlan(plan: string): boolean {
  return plan === 'starter' || plan === 'pro';
}

export function exportTokenStatus(row: ExportTokenRow, now = Date.now()): ExportTokenStatus {
  if (row.revoked_at !== null) return 'revoked';
  if (row.expires_at !== null && row.expires_at <= now) return 'expired';
  return 'active';
}

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc ^= bytes[i]!;
    for (let j = 0; j < 8; j += 1) {
      if (crc & 1) crc = (crc >>> 1) ^ 0xedb88320;
      else crc >>>= 1;
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function concatBytes(chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const result = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.length;
  }
  return result;
}

function createZip(files: { name: string; data: Uint8Array }[]): Uint8Array {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;
  const entries: { name: Uint8Array; crc: number; size: number; offset: number }[] = [];

  for (const file of files) {
    const nameBytes = encoder.encode(file.name);
    const crc = crc32(file.data);
    const size = file.data.length;
    const localHeader = new Uint8Array(30 + nameBytes.length);
    const view = new DataView(localHeader.buffer);
    view.setUint32(0, 0x04034b50, true);
    view.setUint16(4, 20, true);
    view.setUint16(6, 0, true);
    view.setUint16(8, 0, true);
    view.setUint16(10, 0, true);
    view.setUint16(12, 0, true);
    view.setUint32(14, crc, true);
    view.setUint32(18, size, true);
    view.setUint32(22, size, true);
    view.setUint16(26, nameBytes.length, true);
    view.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    entries.push({ name: nameBytes, crc, size, offset });
    localParts.push(localHeader, file.data);
    offset += localHeader.length + file.data.length;
  }

  const centralOffset = offset;
  for (const entry of entries) {
    const centralHeader = new Uint8Array(46 + entry.name.length);
    const view = new DataView(centralHeader.buffer);
    view.setUint32(0, 0x02014b50, true);
    view.setUint16(4, 20, true);
    view.setUint16(6, 20, true);
    view.setUint16(8, 0, true);
    view.setUint16(10, 0, true);
    view.setUint16(12, 0, true);
    view.setUint16(14, 0, true);
    view.setUint32(16, entry.crc, true);
    view.setUint32(20, entry.size, true);
    view.setUint32(24, entry.size, true);
    view.setUint16(28, entry.name.length, true);
    view.setUint16(30, 0, true);
    view.setUint16(32, 0, true);
    view.setUint16(34, 0, true);
    view.setUint16(36, 0, true);
    view.setUint32(38, 0, true);
    view.setUint32(42, entry.offset, true);
    centralHeader.set(entry.name, 46);
    centralParts.push(centralHeader);
  }

  const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0);
  const eocd = new Uint8Array(22);
  const eocdView = new DataView(eocd.buffer);
  eocdView.setUint32(0, 0x06054b50, true);
  eocdView.setUint16(4, 0, true);
  eocdView.setUint16(6, 0, true);
  eocdView.setUint16(8, files.length, true);
  eocdView.setUint16(10, files.length, true);
  eocdView.setUint32(12, centralSize, true);
  eocdView.setUint32(16, centralOffset, true);
  eocdView.setUint16(20, 0, true);

  return concatBytes([...localParts, ...centralParts, eocd]);
}

export async function listExportTokens(
  db: D1Database,
  userId: string,
  now = Date.now(),
): Promise<ExportTokenView[]> {
  const result = await db
    .prepare(
      `SELECT id, user_id, monitor_id, expires_at, revoked_at, created_at
         FROM export_tokens
        WHERE user_id = ?
        ORDER BY created_at DESC`,
    )
    .bind(userId)
    .all<ExportTokenRow>();
  return result.results.map((row) => ({ ...row, status: exportTokenStatus(row, now) }));
}

export async function createExportToken(
  db: D1Database,
  userId: string,
  plan: string,
  input: CreateExportTokenInput,
  now = Date.now(),
): Promise<CreatedExportToken> {
  if (!isPaidExportPlan(plan)) {
    throw new DomainError(403, 'plan_limit', 'WACZ export requires a Starter or Pro plan.');
  }
  const monitorId = (input.monitor_id ?? '').trim();
  if (!monitorId) {
    throw new DomainError(400, 'invalid_export', 'monitor_id is required.');
  }
  const monitor = await db
    .prepare('SELECT id FROM monitors WHERE id = ? AND user_id = ?')
    .bind(monitorId, userId)
    .first<{ id: string }>();
  if (!monitor) {
    throw new DomainError(404, 'not_found', 'Monitor not found.');
  }

  const daysRaw = input.expires_in_days;
  const days =
    daysRaw === undefined ? DEFAULT_EXPORT_EXPIRY_DAYS : daysRaw === null ? null : daysRaw;
  if (days !== null && days !== 30 && days !== 90) {
    throw new DomainError(400, 'invalid_export', 'expires_in_days must be 30, 90 or null.');
  }

  const active = await db
    .prepare(
      `SELECT COUNT(*) AS total
         FROM export_tokens
        WHERE user_id = ? AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at > ?)`,
    )
    .bind(userId, now)
    .first<{ total: number }>();
  if ((active?.total ?? 0) >= MAX_ACTIVE_EXPORT_TOKENS) {
    throw new DomainError(
      400,
      'export_limit',
      `Maximum of ${MAX_ACTIVE_EXPORT_TOKENS} active export tokens reached.`,
    );
  }

  const token = generateToken(32);
  const tokenHash = await sha256Hex(token);
  const id = `export_${crypto.randomUUID()}`;
  const expiresAt = days === null ? null : now + days * DAY_MS;

  await db
    .prepare(
      `INSERT INTO export_tokens (id, user_id, monitor_id, token_hash, expires_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .bind(id, userId, monitorId, tokenHash, expiresAt, now)
    .run();

  await writeAuditLog(db, {
    actorUserId: userId,
    actorType: 'user',
    action: 'export.create',
    targetType: 'export_token',
    targetId: id,
    metadata: {
      monitor_id: monitorId,
      plan,
      expires_at: expiresAt,
    },
    now,
  });

  return {
    token,
    exportToken: {
      id,
      user_id: userId,
      monitor_id: monitorId,
      expires_at: expiresAt,
      revoked_at: null,
      created_at: now,
    },
  };
}

export async function revokeExportToken(
  db: D1Database,
  userId: string,
  tokenId: string,
  now = Date.now(),
): Promise<boolean> {
  const result = await db
    .prepare(
      'UPDATE export_tokens SET revoked_at = ? WHERE id = ? AND user_id = ? AND revoked_at IS NULL',
    )
    .bind(now, tokenId, userId)
    .run();
  const revoked = (result.meta?.changes ?? 0) > 0;
  if (revoked) {
    await writeAuditLog(db, {
      actorUserId: userId,
      actorType: 'user',
      action: 'export.revoke',
      targetType: 'export_token',
      targetId: tokenId,
      metadata: {},
      now,
    });
  }
  return revoked;
}

export async function resolveExportToken(
  db: D1Database,
  rawToken: string,
  now = Date.now(),
): Promise<ResolvedExportToken | null> {
  if (!rawToken || rawToken.length < 20 || rawToken.length > 200) return null;
  const tokenHash = await sha256Hex(rawToken);
  const row = await db
    .prepare(
      `SELECT t.id, t.user_id, t.monitor_id, t.expires_at, t.created_at, u.plan
         FROM export_tokens t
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
      monitor_id: string;
      expires_at: number | null;
      created_at: number;
      plan: string;
    }>();
  if (!row || !isPaidExportPlan(row.plan)) return null;
  return {
    id: row.id,
    user_id: row.user_id,
    monitor_id: row.monitor_id,
    plan: row.plan,
    expires_at: row.expires_at,
    created_at: row.created_at,
  };
}


export async function buildWacz(
  db: D1Database,
  monitorId: string,
  userId: string,
  plan: string,
  now = Date.now(),
): Promise<Uint8Array> {
  const resolvedPlan = (plan === 'starter' || plan === 'pro' ? plan : 'free') as PlanId;
  const limits = getPlanLimits(resolvedPlan);
  void resolvedPlan;
  const cutoff = now - limits.retentionDays * DAY_MS;

  const monitor = await db
    .prepare('SELECT id, url, name FROM monitors WHERE id = ? AND user_id = ?')
    .bind(monitorId, userId)
    .first<{ id: string; url: string; name: string }>();
  if (!monitor) {
    throw new DomainError(404, 'not_found', 'Monitor not found.');
  }

  const result = await db
    .prepare(
      `SELECT id, content, content_hash, http_status, captured_at
         FROM snapshots
        WHERE monitor_id = ? AND captured_at >= ?
        ORDER BY captured_at ASC
        LIMIT 500`,
    )
    .bind(monitorId, cutoff)
    .all<{
      id: string;
      content: string;
      content_hash: string;
      http_status: number | null;
      captured_at: number;
    }>();

  const encoder = new TextEncoder();
  const records: Uint8Array[] = [];
  let totalBytes = 0;
  for (const snap of result.results) {
    const contentBytes = encoder.encode(snap.content ?? '');
    totalBytes += contentBytes.length;
    if (totalBytes > MAX_EXPORT_BYTES) {
      throw new DomainError(413, 'export_too_large', 'Export exceeds the maximum size.');
    }
    const header = [
      'WARC/1.0',
      'WARC-Type: resource',
      `WARC-Target-URI: ${monitor.url}#snapshot-${snap.id}`,
      `WARC-Date: ${new Date(snap.captured_at).toISOString()}`,
      `WARC-Record-ID: <urn:uuid:${crypto.randomUUID()}>`,
      'Content-Type: text/plain; charset=utf-8',
      `Content-Length: ${contentBytes.length}`,
      '',
      '',
    ].join('\r\n');
    records.push(concatBytes([encoder.encode(header), contentBytes, encoder.encode('\r\n\r\n')]));
  }

  const warcBytes = concatBytes(records);
  const indexJson = JSON.stringify({
    wacz_version: '1.1.1',
    software: 'AlertLark',
    created: new Date(now).toISOString(),
    monitor_id: monitor.id,
    monitor_name: monitor.name,
    monitor_url: monitor.url,
    snapshot_count: result.results.length,
  });

  return createZip([
    { name: 'index.json', data: encoder.encode(indexJson) },
    { name: 'archive/data.warc', data: warcBytes },
  ]);
}

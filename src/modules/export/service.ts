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

async function sha256BytesHex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes as unknown as BufferSource);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function warcTimestamp(ms: number): { iso: string; cdx: string } {
  const iso = new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');
  return { iso, cdx: iso.replace(/[-:TZ]/g, '') };
}

function surtKey(rawUrl: string): string {
  try {
    const url = new URL(rawUrl);
    const host = url.hostname.toLowerCase().split('.').reverse().join(',');
    const port = url.port ? `:${url.port}` : '';
    const path = `${url.pathname || '/'}${url.search}`;
    return `${host}${port})${path}`.toLowerCase();
  } catch {
    return rawUrl.toLowerCase();
  }
}

function warcRecord(headerLines: string[], block: Uint8Array): Uint8Array {
  const encoder = new TextEncoder();
  const header = encoder.encode(`${headerLines.join('\r\n')}\r\n\r\n`);
  return concatBytes([header, block, encoder.encode('\r\n\r\n')]);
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

function createZip(
  files: { name: string; data: Uint8Array }[],
  timestampMs = Date.now(),
): Uint8Array {
  const encoder = new TextEncoder();
  const stamp = new Date(timestampMs);
  const dosTime =
    ((stamp.getUTCHours() & 0x1f) << 11) |
    ((stamp.getUTCMinutes() & 0x3f) << 5) |
    ((stamp.getUTCSeconds() >> 1) & 0x1f);
  const dosDate =
    (((stamp.getUTCFullYear() - 1980) & 0x7f) << 9) |
    (((stamp.getUTCMonth() + 1) & 0x0f) << 5) |
    (stamp.getUTCDate() & 0x1f);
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
    view.setUint16(10, dosTime, true);
    view.setUint16(12, dosDate, true);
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
    view.setUint16(12, dosTime, true);
    view.setUint16(14, dosDate, true);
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
        ORDER BY captured_at ASC, rowid ASC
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
  const createdAt = new Date(now).toISOString().replace(/\.\d{3}Z$/, 'Z');
  const warcinfoId = `<urn:uuid:${crypto.randomUUID()}>`;
  const warcinfoBlock = encoder.encode(
    [
      'software: AlertLark',
      'format: WARC File Format 1.0',
      `created: ${createdAt}`,
      `monitor: ${monitor.url}`,
      '',
    ].join('\r\n'),
  );
  const warcinfoDigest = await sha256BytesHex(warcinfoBlock);
  const warcinfoRecord = warcRecord(
    [
      'WARC/1.0',
      'WARC-Type: warcinfo',
      `WARC-Date: ${createdAt}`,
      'WARC-Filename: data.warc',
      `WARC-Record-ID: ${warcinfoId}`,
      'Content-Type: application/warc-fields',
      `WARC-Block-Digest: sha256:${warcinfoDigest}`,
      `WARC-Payload-Digest: sha256:${warcinfoDigest}`,
      `Content-Length: ${warcinfoBlock.length}`,
    ],
    warcinfoBlock,
  );

  const warcChunks: Uint8Array[] = [warcinfoRecord];
  let warcLength = warcinfoRecord.length;
  let totalContentBytes = 0;
  const indexEntries: {
    url: string;
    searchKey: string;
    cdxStamp: string;
    isoStamp: string;
    mime: string;
    status: number;
    digest: string;
    offset: number;
    length: number;
    snapshotId: string;
    size: number;
  }[] = [];
  const pageEntries: string[] = [];

  for (const snap of result.results) {
    const content = snap.content ?? '';
    const contentBytes = encoder.encode(content);
    totalContentBytes += contentBytes.length;
    if (totalContentBytes > MAX_EXPORT_BYTES) {
      throw new DomainError(413, 'export_too_large', 'Export exceeds the maximum size.');
    }
    const digest = await sha256BytesHex(contentBytes);
    const stamp = warcTimestamp(snap.captured_at);
    const recordId = `<urn:uuid:${crypto.randomUUID()}>`;
    const record = warcRecord(
      [
        'WARC/1.0',
        'WARC-Type: resource',
        `WARC-Target-URI: ${monitor.url}`,
        `WARC-Date: ${stamp.iso}`,
        `WARC-Record-ID: ${recordId}`,
        `WARC-Warcinfo-ID: ${warcinfoId}`,
        'Content-Type: text/plain; charset=utf-8',
        `WARC-Block-Digest: sha256:${digest}`,
        `WARC-Payload-Digest: sha256:${digest}`,
        `Content-Length: ${contentBytes.length}`,
      ],
      contentBytes,
    );
    const offset = warcLength;
    warcChunks.push(record);
    warcLength += record.length;
    indexEntries.push({
      url: monitor.url,
      searchKey: surtKey(monitor.url),
      cdxStamp: stamp.cdx,
      isoStamp: stamp.iso,
      mime: 'text/plain',
      status: snap.http_status ?? 200,
      digest,
      offset,
      length: record.length,
      snapshotId: snap.id,
      size: contentBytes.length,
    });
    pageEntries.push(
      JSON.stringify({
        id: snap.id,
        url: monitor.url,
        ts: stamp.iso,
        title: monitor.name,
        size: contentBytes.length,
      }),
    );
  }

  const warcBytes = concatBytes(warcChunks);
  const indexLines = indexEntries
    .map(
      (entry) =>
        `${entry.searchKey} ${entry.cdxStamp} ${JSON.stringify({
          url: entry.url,
          mime: entry.mime,
          status: entry.status,
          digest: `sha256:${entry.digest}`,
          offset: entry.offset,
          length: entry.length,
          filename: 'data.warc',
        })}`,
    )
    .sort();
  const indexBytes = encoder.encode(indexLines.join('\n') + (indexLines.length > 0 ? '\n' : ''));
  const pagesBytes = encoder.encode(
    [
      JSON.stringify({ format: 'json-pages-1.0', id: 'pages', title: 'All Pages' }),
      ...pageEntries,
    ].join('\n') + '\n',
  );
  const legacyIndexBytes = encoder.encode(
    JSON.stringify({
      wacz_version: '1.1.1',
      software: 'AlertLark',
      created: createdAt,
      monitor_id: monitor.id,
      monitor_name: monitor.name,
      monitor_url: monitor.url,
      snapshot_count: result.results.length,
    }),
  );

  const resourceEntry = async (
    name: string,
    path: string,
    data: Uint8Array,
  ): Promise<{ name: string; path: string; hash: string; bytes: number }> => ({
    name,
    path,
    hash: `sha256:${await sha256BytesHex(data)}`,
    bytes: data.length,
  });

  const resources = [
    await resourceEntry('pages.jsonl', 'pages/pages.jsonl', pagesBytes),
    await resourceEntry('index.cdx', 'indexes/index.cdx', indexBytes),
    await resourceEntry('data.warc', 'archive/data.warc', warcBytes),
    await resourceEntry('index.json', 'index.json', legacyIndexBytes),
  ];
  const firstStamp = indexEntries[0]?.isoStamp ?? createdAt;
  const datapackageBytes = encoder.encode(
    JSON.stringify(
      {
        profile: 'data-package',
        wacz_version: '1.1.1',
        title: monitor.name,
        description: `AlertLark snapshots for ${monitor.url}`,
        created: createdAt,
        software: 'AlertLark',
        mainPageUrl: monitor.url,
        mainPageDate: firstStamp,
        monitor_id: monitor.id,
        monitor_url: monitor.url,
        snapshot_count: result.results.length,
        resources,
      },
      null,
      2,
    ),
  );
  const datapackageDigestBytes = encoder.encode(
    JSON.stringify(
      {
        path: 'datapackage.json',
        hash: `sha256:${await sha256BytesHex(datapackageBytes)}`,
      },
      null,
      2,
    ),
  );

  const wacz = createZip(
    [
      { name: 'datapackage.json', data: datapackageBytes },
      { name: 'datapackage-digest.json', data: datapackageDigestBytes },
      { name: 'archive/data.warc', data: warcBytes },
      { name: 'indexes/index.cdx', data: indexBytes },
      { name: 'pages/pages.jsonl', data: pagesBytes },
      { name: 'index.json', data: legacyIndexBytes },
    ],
    now,
  );
  if (wacz.length > MAX_EXPORT_BYTES) {
    throw new DomainError(413, 'export_too_large', 'Export exceeds the maximum size.');
  }
  return wacz;
}

import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app';
import { SESSION_COOKIE } from '../src/modules/auth/session';
import { sha256Hex } from '../src/modules/auth/tokens';
import { buildWacz, createExportToken, revokeExportToken } from '../src/modules/export/service';
import { purgeExpiredData } from '../src/modules/billing/service';
import type { Env } from '../src/modules/shared/env';

function makeEnv(overrides: Partial<Env> = {}): Env {
  return {
    DB: env.DB,
    GITHUB_CLIENT_ID: 'test-client-id',
    GITHUB_CLIENT_SECRET: 'test-client-secret',
    APP_URL: 'https://alertlark.test',
    BETA_MODE: 'false',
    ...overrides,
  };
}

async function seedUser(
  plan: 'free' | 'starter' | 'pro' = 'starter',
): Promise<{ userId: string; cookie: string }> {
  const userId = `usr_${crypto.randomUUID()}`;
  const suffix = crypto.randomUUID().slice(0, 8);
  const now = Date.now();
  await env.DB.prepare(
    'INSERT INTO users (id, github_id, github_login, email, plan, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
  )
    .bind(userId, `gh_${suffix}`, `exp_${suffix}`, `exp_${suffix}@example.com`, plan, now, now)
    .run();
  const token = `token_${crypto.randomUUID()}`;
  await env.DB.prepare(
    'INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)',
  )
    .bind(`ses_${crypto.randomUUID()}`, userId, await sha256Hex(token), now + 86400000, now)
    .run();
  return { userId, cookie: `${SESSION_COOKIE}=${token}` };
}

async function seedMonitor(userId: string): Promise<string> {
  const monitorId = `mon_${crypto.randomUUID()}`;
  const now = Date.now();
  await env.DB.prepare(
    `INSERT INTO monitors (id, user_id, name, url, interval_minutes, webhook_url, webhook_secret, verify_enabled, verify_delay_seconds, active, health_status, created_at, updated_at, next_check_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      monitorId,
      userId,
      'Pricing',
      'https://example.com/pricing',
      60,
      'https://hooks.example/alertlark',
      'secret',
      1,
      60,
      1,
      'healthy',
      now,
      now,
      now + 60000,
    )
    .run();
  await env.DB.prepare(
    "INSERT INTO snapshots (id, monitor_id, kind, reason, content, content_hash, raw_content, raw_content_hash, http_status, captured_at) VALUES (?, ?, 'baseline', 'initial', ?, ?, ?, ?, ?, ?)",
  )
    .bind(
      `snap_${crypto.randomUUID()}`,
      monitorId,
      'hello world',
      'hash1',
      'hello world',
      'hash1',
      200,
      now,
    )
    .run();
  return monitorId;
}

const app = createApp();

beforeEach(async () => {
  await env.DB.prepare('DELETE FROM export_tokens').run();
  await env.DB.prepare('DELETE FROM audit_logs').run();
  await env.DB.prepare('DELETE FROM rate_limits').run();
  await env.DB.prepare('DELETE FROM snapshots').run();
  await env.DB.prepare('DELETE FROM monitors').run();
  await env.DB.prepare('DELETE FROM sessions').run();
  await env.DB.prepare('DELETE FROM users').run();
});

describe('C15 WACZ export', () => {
  it('C15-01 free plan cannot create export token', async () => {
    const user = await seedUser('free');
    const monitorId = await seedMonitor(user.userId);
    const response = await app.request(
      'https://alertlark.test/app/exports',
      {
        method: 'POST',
        headers: { cookie: user.cookie, 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ monitor_id: monitorId, expires_in_days: '30' }).toString(),
      },
      makeEnv(),
    );
    expect(response.status).toBe(403);
  });

  it('C15-02 creates token and downloads a zip with warc', async () => {
    const user = await seedUser('starter');
    const monitorId = await seedMonitor(user.userId);
    const created = await createExportToken(env.DB, user.userId, 'starter', {
      monitor_id: monitorId,
      expires_in_days: 30,
    });
    const response = await app.request(
      `https://alertlark.test/exports/${created.token}`,
      undefined,
      makeEnv(),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('application/wacz+zip');
    const buf = new Uint8Array(await response.arrayBuffer());
    // ZIP local file signature
    expect(buf[0]).toBe(0x50);
    expect(buf[1]).toBe(0x4b);
    const text = new TextDecoder().decode(buf);
    expect(text).toContain('index.json');
    expect(text).toContain('data.warc');
    expect(text).toContain('hello world');
  });

  it('C15-03 unknown token returns 404', async () => {
    const response = await app.request(
      'https://alertlark.test/exports/not-a-real-token',
      undefined,
      makeEnv(),
    );
    expect(response.status).toBe(404);
  });
});

describe('S2 WACZ export hardening', () => {
  it('S2-01 redacts export tokens from request logs and sends private download headers', async () => {
    const user = await seedUser('starter');
    const monitorId = await seedMonitor(user.userId);
    const created = await createExportToken(env.DB, user.userId, 'starter', {
      monitor_id: monitorId,
      expires_in_days: 30,
    });
    const spy = vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
      const response = await app.request(
        `https://alertlark.test/exports/${created.token}.wacz`,
        undefined,
        makeEnv(),
      );
      expect(response.status).toBe(200);
      expect(response.headers.get('cache-control')).toBe('no-store');
      expect(response.headers.get('x-robots-tag')).toBe('noindex, nofollow');
      expect(response.headers.get('referrer-policy')).toBe('no-referrer');

      const lines = spy.mock.calls
        .map((call) => String(call[0] ?? ''))
        .filter((line) => line.includes('"event":"http.request"'));
      expect(lines.length).toBe(1);
      expect(lines[0]).not.toContain(created.token);
      const entry = JSON.parse(lines[0]!) as Record<string, unknown>;
      expect(entry.path).toBe('/exports/[redacted]');
    } finally {
      spy.mockRestore();
    }
  });

  it('S2-02 audits create, revoke and download without storing raw tokens', async () => {
    const user = await seedUser('starter');
    const monitorId = await seedMonitor(user.userId);
    const created = await createExportToken(env.DB, user.userId, 'starter', {
      monitor_id: monitorId,
      expires_in_days: 30,
    });
    const download = await app.request(
      `https://alertlark.test/exports/${created.token}`,
      undefined,
      makeEnv(),
    );
    expect(download.status).toBe(200);
    const revoke = await app.request(
      `https://alertlark.test/app/exports/${created.exportToken.id}/revoke`,
      {
        method: 'POST',
        headers: { cookie: user.cookie, origin: 'https://alertlark.test' },
      },
      makeEnv(),
    );
    expect(revoke.status).toBe(303);

    const rows = await env.DB.prepare(
      'SELECT action, target_type, target_id, metadata FROM audit_logs WHERE target_id = ? ORDER BY action',
    )
      .bind(created.exportToken.id)
      .all<{ action: string; target_type: string; target_id: string; metadata: string }>();
    expect(rows.results.map((row) => row.action)).toEqual([
      'export.create',
      'export.download',
      'export.revoke',
    ]);
    for (const row of rows.results) {
      expect(row.target_type).toBe('export_token');
      expect(row.target_id).toBe(created.exportToken.id);
      expect(row.metadata).not.toContain(created.token);
    }
  });

  it('S2-03 purges expired and revoked export tokens while keeping active ones', async () => {
    const user = await seedUser('starter');
    const monitorId = await seedMonitor(user.userId);
    const now = Date.now();
    const active = await createExportToken(
      env.DB,
      user.userId,
      'starter',
      { monitor_id: monitorId, expires_in_days: 30 },
      now,
    );
    const expired = await createExportToken(
      env.DB,
      user.userId,
      'starter',
      { monitor_id: monitorId, expires_in_days: 30 },
      now,
    );
    const revoked = await createExportToken(
      env.DB,
      user.userId,
      'starter',
      { monitor_id: monitorId, expires_in_days: null },
      now,
    );
    await env.DB.prepare('UPDATE export_tokens SET expires_at = ? WHERE id = ?')
      .bind(now - 1, expired.exportToken.id)
      .run();
    await revokeExportToken(env.DB, user.userId, revoked.exportToken.id, now);

    await purgeExpiredData(env.DB, now);

    const remaining = await env.DB.prepare('SELECT id FROM export_tokens ORDER BY id').all<{
      id: string;
    }>();
    expect(remaining.results.map((row) => row.id)).toEqual([active.exportToken.id]);
  });

  it('S2-04 account deletion removes export tokens and invalidates public downloads', async () => {
    const user = await seedUser('starter');
    const monitorId = await seedMonitor(user.userId);
    const created = await createExportToken(env.DB, user.userId, 'starter', {
      monitor_id: monitorId,
      expires_in_days: 30,
    });
    const deletion = await app.request(
      'https://alertlark.test/app/settings/account/delete',
      {
        method: 'POST',
        headers: {
          cookie: user.cookie,
          'content-type': 'application/x-www-form-urlencoded',
          origin: 'https://alertlark.test',
        },
        body: 'confirm=DELETE',
      },
      makeEnv(),
    );
    expect(deletion.status).toBe(303);
    const count = await env.DB.prepare(
      'SELECT COUNT(*) AS total FROM export_tokens WHERE user_id = ?',
    )
      .bind(user.userId)
      .first<{ total: number }>();
    expect(count?.total).toBe(0);
    const download = await app.request(
      `https://alertlark.test/exports/${created.token}`,
      undefined,
      makeEnv(),
    );
    expect(download.status).toBe(404);
  });
});

async function sha256DataHex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes as unknown as BufferSource);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function crc32Data(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let i = 0; i < 8; i += 1) {
      crc = (crc & 1) !== 0 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function parseZip(bytes: Uint8Array): Map<string, Uint8Array> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 0xffff); i -= 1) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  expect(eocd).toBeGreaterThanOrEqual(0);
  expect(view.getUint16(eocd + 4, true)).toBe(0);
  expect(view.getUint16(eocd + 6, true)).toBe(0);
  const total = view.getUint16(eocd + 10, true);
  expect(view.getUint16(eocd + 8, true)).toBe(total);
  const centralSize = view.getUint32(eocd + 12, true);
  const centralOffset = view.getUint32(eocd + 16, true);
  expect(centralOffset + centralSize).toBe(eocd);
  const decoder = new TextDecoder();
  const entries = new Map<string, Uint8Array>();
  let cursor = centralOffset;
  for (let index = 0; index < total; index += 1) {
    expect(view.getUint32(cursor, true)).toBe(0x02014b50);
    expect(view.getUint16(cursor + 8, true) & 0x08).toBe(0);
    const method = view.getUint16(cursor + 10, true);
    const crc = view.getUint32(cursor + 16, true);
    const compressedSize = view.getUint32(cursor + 20, true);
    const uncompressedSize = view.getUint32(cursor + 24, true);
    const nameLength = view.getUint16(cursor + 28, true);
    const extraLength = view.getUint16(cursor + 30, true);
    const commentLength = view.getUint16(cursor + 32, true);
    const localOffset = view.getUint32(cursor + 42, true);
    const name = decoder.decode(bytes.subarray(cursor + 46, cursor + 46 + nameLength));
    expect(view.getUint32(localOffset, true)).toBe(0x04034b50);
    expect(view.getUint16(localOffset + 6, true) & 0x08).toBe(0);
    expect(view.getUint16(localOffset + 8, true)).toBe(method);
    expect(view.getUint32(localOffset + 14, true)).toBe(crc);
    expect(view.getUint32(localOffset + 18, true)).toBe(compressedSize);
    expect(view.getUint32(localOffset + 22, true)).toBe(uncompressedSize);
    const localNameLength = view.getUint16(localOffset + 26, true);
    const localExtraLength = view.getUint16(localOffset + 28, true);
    expect(
      decoder.decode(bytes.subarray(localOffset + 30, localOffset + 30 + localNameLength)),
    ).toBe(name);
    expect(method).toBe(0);
    expect(compressedSize).toBe(uncompressedSize);
    const dataStart = localOffset + 30 + localNameLength + localExtraLength;
    const data = bytes.slice(dataStart, dataStart + compressedSize);
    expect(crc32Data(data)).toBe(crc);
    entries.set(name, data);
    cursor += 46 + nameLength + extraLength + commentLength;
  }
  expect(cursor).toBe(centralOffset + centralSize);
  return entries;
}

interface ParsedWarcRecord {
  offset: number;
  length: number;
  headers: Record<string, string>;
  block: Uint8Array;
}

function parseWarc(bytes: Uint8Array): ParsedWarcRecord[] {
  const decoder = new TextDecoder();
  const records: ParsedWarcRecord[] = [];
  let offset = 0;
  while (offset < bytes.length) {
    let headerEnd = -1;
    for (let i = offset; i + 3 < bytes.length; i += 1) {
      if (bytes[i] === 13 && bytes[i + 1] === 10 && bytes[i + 2] === 13 && bytes[i + 3] === 10) {
        headerEnd = i;
        break;
      }
    }
    expect(headerEnd).toBeGreaterThan(offset);
    const lines = decoder.decode(bytes.subarray(offset, headerEnd)).split('\r\n');
    expect(lines[0]).toBe('WARC/1.0');
    const headers: Record<string, string> = {};
    for (const line of lines.slice(1)) {
      const colon = line.indexOf(':');
      expect(colon).toBeGreaterThan(0);
      headers[line.slice(0, colon).toLowerCase()] = line.slice(colon + 1).trim();
    }
    const blockLength = Number(headers['content-length']);
    const blockStart = headerEnd + 4;
    const blockEnd = blockStart + blockLength;
    expect(decoder.decode(bytes.subarray(blockEnd, blockEnd + 4))).toBe('\r\n\r\n');
    const block = bytes.slice(blockStart, blockEnd);
    const length = blockEnd + 4 - offset;
    records.push({ offset, length, headers, block });
    offset += length;
  }
  return records;
}

describe('S3 WACZ 1.1.1 format', () => {
  it('S3-01 writes a valid WACZ 1.1.1 ZIP with manifest hashes, CDXJ, pages and WARC digests', async () => {
    const user = await seedUser('starter');
    const monitorId = await seedMonitor(user.userId);
    const created = await createExportToken(env.DB, user.userId, 'starter', {
      monitor_id: monitorId,
      expires_in_days: 30,
    });
    const response = await app.request(
      `https://alertlark.test/exports/${created.token}.wacz`,
      undefined,
      makeEnv(),
    );
    expect(response.status).toBe(200);
    const bytes = new Uint8Array(await response.arrayBuffer());
    expect(response.headers.get('content-length')).toBe(String(bytes.length));
    const entries = parseZip(bytes);
    expect([...entries.keys()].sort()).toEqual(
      [
        'archive/data.warc',
        'datapackage-digest.json',
        'datapackage.json',
        'index.json',
        'indexes/index.cdx',
        'pages/pages.jsonl',
      ].sort(),
    );

    const decoder = new TextDecoder();
    const datapackageRaw = entries.get('datapackage.json')!;
    const datapackage = JSON.parse(decoder.decode(datapackageRaw)) as {
      profile: string;
      wacz_version: string;
      title: string;
      resources: { name: string; path: string; hash: string; bytes: number }[];
    };
    expect(datapackage.profile).toBe('data-package');
    expect(datapackage.wacz_version).toBe('1.1.1');
    expect(datapackage.title).toBe('Pricing');
    const resourcePaths = datapackage.resources.map((resource) => resource.path).sort();
    expect(resourcePaths).toEqual([
      'archive/data.warc',
      'index.json',
      'indexes/index.cdx',
      'pages/pages.jsonl',
    ]);
    for (const resource of datapackage.resources) {
      const data = entries.get(resource.path);
      expect(data).toBeDefined();
      expect(resource.name).toBe(resource.path.split('/').at(-1));
      expect(resource.bytes).toBe(data!.length);
      expect(resource.hash).toBe(`sha256:${await sha256DataHex(data!)}`);
    }
    for (const name of entries.keys()) {
      if (name === 'datapackage.json' || name === 'datapackage-digest.json') continue;
      expect(resourcePaths).toContain(name);
    }
    const digest = JSON.parse(decoder.decode(entries.get('datapackage-digest.json')!)) as {
      path: string;
      hash: string;
    };
    expect(digest.path).toBe('datapackage.json');
    expect(digest.hash).toBe(`sha256:${await sha256DataHex(datapackageRaw)}`);

    const pageLines = decoder
      .decode(entries.get('pages/pages.jsonl')!)
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line) as Record<string, unknown>);
    expect(pageLines[0]).toMatchObject({ format: 'json-pages-1.0' });
    expect(pageLines).toHaveLength(2);
    expect(pageLines[1]).toMatchObject({
      url: 'https://example.com/pricing',
      title: 'Pricing',
    });
    expect(String(pageLines[1]!.ts)).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);

    const indexLines = decoder.decode(entries.get('indexes/index.cdx')!).trim().split('\n');
    expect(indexLines).toHaveLength(1);
    const [cdxUrl, cdxTimestamp, ...cdxJsonParts] = indexLines[0]!.split(' ');
    expect(cdxUrl).toBe('com,example)/pricing');
    expect(cdxTimestamp).toMatch(/^\d{14}$/);
    const cdx = JSON.parse(cdxJsonParts.join(' ')) as {
      url: string;
      mime: string;
      status: number;
      digest: string;
      offset: number;
      length: number;
      filename: string;
    };
    expect(cdx).toMatchObject({
      url: 'https://example.com/pricing',
      mime: 'text/plain',
      status: 200,
      filename: 'data.warc',
    });

    const warc = parseWarc(entries.get('archive/data.warc')!);
    expect(warc).toHaveLength(2);
    const [warcinfo, resource] = warc;
    expect(warcinfo!.offset).toBe(0);
    expect(warcinfo!.headers['warc-type']).toBe('warcinfo');
    expect(decoder.decode(warcinfo!.block)).toContain('software: AlertLark');
    for (const record of warc) {
      const blockDigest = `sha256:${await sha256DataHex(record.block)}`;
      expect(record.headers['warc-block-digest']).toBe(blockDigest);
      expect(record.headers['warc-payload-digest']).toBe(blockDigest);
    }
    expect(resource!.headers['warc-type']).toBe('resource');
    expect(resource!.headers['warc-target-uri']).toBe('https://example.com/pricing');
    expect(resource!.headers['warc-warcinfo-id']).toBe(warcinfo!.headers['warc-record-id']);
    expect(decoder.decode(resource!.block)).toBe('hello world');
    expect(cdx.digest).toBe(resource!.headers['warc-block-digest']);
    expect(cdx.offset).toBe(resource!.offset);
    expect(cdx.length).toBe(resource!.length);
  });

  it('S3-02 rejects exports above the 5 MB limit', async () => {
    const user = await seedUser('starter');
    const monitorId = await seedMonitor(user.userId);
    const chunk = 'x'.repeat(800 * 1024);
    const chunkHash = await sha256Hex(chunk);
    const emptyHash = await sha256Hex('');
    for (let index = 0; index < 7; index += 1) {
      await env.DB.prepare(
        "INSERT INTO snapshots (id, monitor_id, kind, reason, content, content_hash, raw_content, raw_content_hash, http_status, captured_at) VALUES (?, ?, 'verified_change', 'verified_change', ?, ?, '', ?, 200, ?)",
      )
        .bind(
          `snap_${crypto.randomUUID()}`,
          monitorId,
          chunk,
          chunkHash,
          emptyHash,
          Date.now() + 1 + index,
        )
        .run();
    }
    await expect(buildWacz(env.DB, monitorId, user.userId, 'starter')).rejects.toMatchObject({
      status: 413,
      code: 'export_too_large',
    });
  });

  it('S3-03 keeps rate limiting, expiry and revocation on public exports', async () => {
    const user = await seedUser('starter');
    const monitorId = await seedMonitor(user.userId);
    const revoked = await createExportToken(env.DB, user.userId, 'starter', {
      monitor_id: monitorId,
      expires_in_days: 30,
    });
    await revokeExportToken(env.DB, user.userId, revoked.exportToken.id);
    const revokedResponse = await app.request(
      `https://alertlark.test/exports/${revoked.token}`,
      undefined,
      makeEnv(),
    );
    expect(revokedResponse.status).toBe(404);

    const expired = await createExportToken(env.DB, user.userId, 'starter', {
      monitor_id: monitorId,
      expires_in_days: 30,
    });
    await env.DB.prepare('UPDATE export_tokens SET expires_at = ? WHERE id = ?')
      .bind(Date.now() - 1, expired.exportToken.id)
      .run();
    const expiredResponse = await app.request(
      `https://alertlark.test/exports/${expired.token}`,
      undefined,
      makeEnv(),
    );
    expect(expiredResponse.status).toBe(404);

    await env.DB.prepare('DELETE FROM rate_limits').run();
    for (let i = 0; i < 30; i += 1) {
      const response = await app.request(
        'https://alertlark.test/exports/not-a-real-token-xxxxxxxxxxxx',
        undefined,
        makeEnv(),
      );
      expect(response.status).toBe(404);
    }
    const limited = await app.request(
      'https://alertlark.test/exports/not-a-real-token-xxxxxxxxxxxx',
      undefined,
      makeEnv(),
    );
    expect(limited.status).toBe(429);
    expect(limited.headers.get('retry-after')).toBeTruthy();
    expect(limited.headers.get('cache-control')).toBe('no-store');
  });
});

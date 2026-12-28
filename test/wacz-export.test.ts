import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app';
import { SESSION_COOKIE } from '../src/modules/auth/session';
import { sha256Hex } from '../src/modules/auth/tokens';
import { createExportToken, revokeExportToken } from '../src/modules/export/service';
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

    const remaining = await env.DB.prepare('SELECT id FROM export_tokens ORDER BY id')
      .all<{ id: string }>();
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

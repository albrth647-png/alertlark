import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { resetAdminLoginLimiter } from '../src/modules/admin/auth';
import { runScheduled, runScheduledTick } from '../src/modules/checker';
import type { Env } from '../src/modules/shared/env';

function makeEnv(overrides: Partial<Env> = {}): Env {
  return {
    DB: env.DB,
    GITHUB_CLIENT_ID: 'test-client-id',
    GITHUB_CLIENT_SECRET: 'test-client-secret',
    APP_URL: 'https://alertlark.test',
    BETA_MODE: 'false',
    ADMIN_TOKEN: 'admin-secret',
    PAYMENTS_ENABLED: 'false',
    SLO_CRON_STALE_SECONDS: '600',
    ...overrides,
  };
}

const app = createApp();
const noopFetcher = async (): Promise<Response> => new Response('', { status: 200 });

async function adminCookie(): Promise<string> {
  const response = await app.request(
    'https://alertlark.test/admin/login',
    {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        origin: 'https://alertlark.test',
        'sec-fetch-site': 'same-origin',
      },
      body: 'token=admin-secret',
    },
    makeEnv(),
  );
  expect(response.status).toBe(303);
  return (response.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
}

async function seedHeartbeat(
  lastTickAt: number,
  lastSuccessAt: number | null,
  failures = 0,
  lastError: string | null = null,
): Promise<void> {
  await env.DB.prepare('DELETE FROM cron_heartbeat').run();
  await env.DB.prepare(
    `INSERT INTO cron_heartbeat (
       id, last_tick_at, last_success_at, consecutive_failures, last_error, updated_at
     ) VALUES (1, ?, ?, ?, ?, ?)`,
  )
    .bind(lastTickAt, lastSuccessAt, failures, lastError, lastTickAt)
    .run();
}

beforeEach(async () => {
  resetAdminLoginLimiter();
  await env.DB.prepare('DROP TRIGGER IF EXISTS fail_user_update').run();
  await env.DB.prepare('DELETE FROM cron_heartbeat').run();
  await env.DB.prepare('DELETE FROM audit_logs').run();
  await env.DB.prepare('DELETE FROM users').run();
});

describe('C17 SLO Cron heartbeat', () => {
  it('C17-01 runScheduledTick records a successful heartbeat', async () => {
    const now = Date.now();
    await runScheduledTick(env.DB, now, noopFetcher);
    const row = await env.DB.prepare(
      `SELECT last_tick_at, last_success_at, consecutive_failures, last_error
         FROM cron_heartbeat WHERE id = 1`,
    ).first<{
      last_tick_at: number;
      last_success_at: number | null;
      consecutive_failures: number;
      last_error: string | null;
    }>();
    expect(row).toEqual({
      last_tick_at: now,
      last_success_at: now,
      consecutive_failures: 0,
      last_error: null,
    });
  });

  it('C17-08 runScheduled records the heartbeat through the Cron entrypoint', async () => {
    const before = Date.now();
    await runScheduled({} as ScheduledController, makeEnv(), {} as ExecutionContext);
    const row = await env.DB.prepare(
      'SELECT last_tick_at, last_success_at FROM cron_heartbeat WHERE id = 1',
    ).first<{ last_tick_at: number; last_success_at: number | null }>();
    expect(row?.last_tick_at).toBeGreaterThanOrEqual(before);
    expect(row?.last_success_at).toBeGreaterThanOrEqual(before);
  });

  it('C17-02 failed ticks increment failures, keep errors sanitized and reset on success', async () => {
    const now = Date.now();
    const userId = `usr_${crypto.randomUUID()}`;
    await env.DB.prepare(
      `INSERT INTO users (id, github_id, github_login, email, plan, plan_expires_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'starter', ?, ?, ?)`,
    )
      .bind(
        userId,
        `gh_${crypto.randomUUID().slice(0, 8)}`,
        `user_${crypto.randomUUID().slice(0, 8)}`,
        `user_${crypto.randomUUID().slice(0, 8)}@example.com`,
        now - 1000,
        now,
        now,
      )
      .run();
    await env.DB.prepare(
      "CREATE TRIGGER fail_user_update BEFORE UPDATE ON users BEGIN SELECT RAISE(ABORT, 'forced secret text'); END",
    ).run();
    try {
      await expect(runScheduledTick(env.DB, now, noopFetcher)).rejects.toThrow();
      await expect(runScheduledTick(env.DB, now + 1000, noopFetcher)).rejects.toThrow();
    } finally {
      await env.DB.prepare('DROP TRIGGER IF EXISTS fail_user_update').run();
    }

    const failed = await env.DB.prepare(
      `SELECT last_success_at, consecutive_failures, last_error
         FROM cron_heartbeat WHERE id = 1`,
    ).first<{
      last_success_at: number | null;
      consecutive_failures: number;
      last_error: string | null;
    }>();
    expect(failed?.last_success_at).toBeNull();
    expect(failed?.consecutive_failures).toBe(2);
    expect(failed?.last_error).toBeTruthy();
    expect(failed?.last_error).not.toContain('forced secret text');

    await env.DB.prepare('DELETE FROM users WHERE id = ?').bind(userId).run();
    const successAt = now + 2000;
    await runScheduledTick(env.DB, successAt, noopFetcher);
    const recovered = await env.DB.prepare(
      `SELECT last_success_at, consecutive_failures, last_error
         FROM cron_heartbeat WHERE id = 1`,
    ).first<{
      last_success_at: number | null;
      consecutive_failures: number;
      last_error: string | null;
    }>();
    expect(recovered).toEqual({
      last_success_at: successAt,
      consecutive_failures: 0,
      last_error: null,
    });
  });

  it('C17-03 /health returns 200 when the heartbeat is fresh', async () => {
    const now = Date.now();
    await seedHeartbeat(now, now);
    const response = await app.request('https://alertlark.test/health', {}, makeEnv());
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      ok: boolean;
      app: string;
      db: string;
      cron: { stale: boolean; age_seconds: number; last_success_at: number };
    };
    expect(body).toMatchObject({
      ok: true,
      app: 'AlertLark',
      db: 'ok',
      cron: { stale: false, last_success_at: now },
    });
    expect(body.cron.age_seconds).toBeGreaterThanOrEqual(0);
    expect(body.cron.age_seconds).toBeLessThan(60);
  });

  it('C17-04 /health returns 503 when the heartbeat is stale', async () => {
    const now = Date.now();
    await seedHeartbeat(now - 120_000, now - 120_000);
    const response = await app.request(
      'https://alertlark.test/health',
      {},
      makeEnv({ SLO_CRON_STALE_SECONDS: '60' }),
    );
    expect(response.status).toBe(503);
    const body = (await response.json()) as {
      ok: boolean;
      db: string;
      cron: { stale: boolean; stale_after_seconds: number; age_seconds: number };
    };
    expect(body).toMatchObject({
      ok: false,
      db: 'ok',
      cron: { stale: true, stale_after_seconds: 60 },
    });
    expect(body.cron.age_seconds).toBeGreaterThanOrEqual(120);
  });

  it('C17-05 /health returns 503 when no heartbeat exists', async () => {
    const response = await app.request('https://alertlark.test/health', {}, makeEnv());
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({
      ok: false,
      app: 'AlertLark',
      db: 'ok',
      cron: {
        last_tick_at: null,
        last_success_at: null,
        age_seconds: null,
        stale: true,
        consecutive_failures: 0,
      },
    });
  });

  it('C17-06 /health returns 503 when D1 fails', async () => {
    const brokenDb = {
      prepare() {
        throw new Error('d1 down with sensitive details');
      },
    } as unknown as D1Database;
    const response = await app.request(
      'https://alertlark.test/health',
      {},
      makeEnv({ DB: brokenDb }),
    );
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ ok: false, app: 'AlertLark', db: 'error' });
  });

  it('C17-07 admin renders the Cron heartbeat state and sanitized failure count', async () => {
    const now = Date.now();
    await seedHeartbeat(now - 700_000, null, 3, 'Error');
    const cookie = await adminCookie();
    const page = await app.request(
      'https://alertlark.test/admin',
      { headers: { cookie } },
      makeEnv(),
    );
    expect(page.status).toBe(200);
    const html = await page.text();
    expect(html).toContain('Cron heartbeat (stale)');
    expect(html).toContain('<strong>stale</strong>');
    expect(html).toContain('>3<');
    expect(html).toContain('>Error<');
  });
});

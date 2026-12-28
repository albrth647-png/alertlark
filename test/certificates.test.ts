import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { SESSION_COOKIE } from '../src/modules/auth/session';
import { sha256Hex } from '../src/modules/auth/tokens';
import { getReportByToken } from '../src/modules/evidence/service';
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

async function seedUser(plan: 'free' | 'starter' | 'pro' = 'free'): Promise<string> {
  const userId = `usr_${crypto.randomUUID()}`;
  const suffix = crypto.randomUUID().slice(0, 8);
  const now = Date.now();
  await env.DB.prepare(
    'INSERT INTO users (id, github_id, github_login, email, plan, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
  )
    .bind(userId, `gh_${suffix}`, `user_${suffix}`, `user_${suffix}@example.com`, plan, now, now)
    .run();
  await env.DB.prepare(
    'INSERT INTO monitors (id, user_id, name, url, interval_minutes, webhook_url, webhook_secret, verify_enabled, verify_delay_seconds, active, health_status, created_at, updated_at, next_check_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  )
    .bind(
      `mon_${crypto.randomUUID()}`,
      userId,
      'Pricing page',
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
  const token = `token_${crypto.randomUUID()}`;
  await env.DB.prepare(
    'INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)',
  )
    .bind(`ses_${crypto.randomUUID()}`, userId, await sha256Hex(token), now + 86400000, now)
    .run();
  return `${SESSION_COOKIE}=${token}`;
}

const app = createApp();

beforeEach(async () => {
  await env.DB.prepare('DELETE FROM evidence_reports').run();
  await env.DB.prepare('DELETE FROM sessions').run();
  await env.DB.prepare('DELETE FROM users').run();
});

describe('C8 coverage certificates', () => {
  it('C8-01 redirects unauthenticated users', async () => {
    const response = await app.request(
      'https://alertlark.test/app/certificates',
      undefined,
      makeEnv(),
    );
    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('/');
  });

  it('C8-02 renders the certificate form', async () => {
    const cookie = await seedUser('starter');
    const response = await app.request(
      'https://alertlark.test/app/certificates',
      { headers: { cookie } },
      makeEnv(),
    );
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain('Coverage certificates');
    expect(html).toContain('name="month"');
  });

  it('C8-03 creates a frozen certificate with an integrity hash', async () => {
    const cookie = await seedUser('starter');
    const response = await app.request(
      'https://alertlark.test/app/certificates',
      {
        method: 'POST',
        headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ month: '2026-11' }).toString(),
      },
      makeEnv(),
    );
    expect(response.status).toBe(303);
    const location = response.headers.get('location') ?? '';
    expect(location).toContain('/app/reports?token=');
    const token = new URL(location, 'https://alertlark.test').searchParams.get('token')!;
    const report = await getReportByToken(env.DB, token, Date.now());
    expect(report).not.toBeNull();
    expect(report!.title).toBe('Coverage Certificate - 2026-11');
    const payload = JSON.parse(report!.payload) as Record<string, unknown>;
    expect(typeof payload.integrity_hash).toBe('string');
  });

  it('C8-04 shows the integrity hash on the public report page', async () => {
    const cookie = await seedUser('starter');
    const response = await app.request(
      'https://alertlark.test/app/certificates',
      {
        method: 'POST',
        headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ month: '2026-11' }).toString(),
      },
      makeEnv(),
    );
    const token = new URL(
      response.headers.get('location')!,
      'https://alertlark.test',
    ).searchParams.get('token')!;
    const publicResponse = await app.request(
      `https://alertlark.test/r/${token}`,
      undefined,
      makeEnv(),
    );
    expect(publicResponse.status).toBe(200);
    const html = await publicResponse.text();
    expect(html).toContain('Integrity');
  });

  it('C8-05 rejects invalid month values', async () => {
    const cookie = await seedUser('starter');
    const response = await app.request(
      'https://alertlark.test/app/certificates',
      {
        method: 'POST',
        headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ month: 'not-a-month' }).toString(),
      },
      makeEnv(),
    );
    expect(response.status).toBe(400);
  });

  it('C8-06 enforces the Free plan limit', async () => {
    const cookie = await seedUser('free');
    const response = await app.request(
      'https://alertlark.test/app/certificates',
      {
        method: 'POST',
        headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ month: '2026-11' }).toString(),
      },
      makeEnv(),
    );
    expect(response.status).toBe(403);
  });
});

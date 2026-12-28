import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { SESSION_COOKIE } from '../src/modules/auth/session';
import { sha256Hex } from '../src/modules/auth/tokens';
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
  plan: 'free' | 'starter' | 'pro' = 'free',
): Promise<{ cookie: string; userId: string; email: string; login: string }> {
  const userId = `usr_${crypto.randomUUID()}`;
  const suffix = crypto.randomUUID().slice(0, 8);
  const now = Date.now();
  const email = `user_${suffix}@example.com`;
  const login = `user_${suffix}`;
  await env.DB.prepare(
    'INSERT INTO users (id, github_id, github_login, email, plan, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
  )
    .bind(userId, `gh_${suffix}`, login, email, plan, now, now)
    .run();
  const token = `token_${crypto.randomUUID()}`;
  await env.DB.prepare(
    'INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)',
  )
    .bind(`ses_${crypto.randomUUID()}`, userId, await sha256Hex(token), now + 86400000, now)
    .run();
  return { cookie: `${SESSION_COOKIE}=${token}`, userId, email, login };
}

async function seedMonitor(
  userId: string,
  name: string,
  clientLabel: string | null,
): Promise<void> {
  const now = Date.now();
  await env.DB.prepare(
    'INSERT INTO monitors (id, user_id, name, url, client_label, interval_minutes, webhook_url, webhook_secret, verify_enabled, verify_delay_seconds, active, health_status, created_at, updated_at, next_check_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  )
    .bind(
      `mon_${crypto.randomUUID()}`,
      userId,
      name,
      'https://example.com/page',
      clientLabel,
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
}

const app = createApp();

beforeEach(async () => {
  await env.DB.prepare('DELETE FROM client_brands').run();
  await env.DB.prepare('DELETE FROM monitors').run();
  await env.DB.prepare('DELETE FROM sessions').run();
  await env.DB.prepare('DELETE FROM users').run();
});

describe('C10 client view', () => {
  it('C10-01 redirects unauthenticated users', async () => {
    const response = await app.request('https://alertlark.test/app/clients', undefined, makeEnv());
    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('/');
  });

  it('C10-02 renders the client view for authenticated users', async () => {
    const user = await seedUser('starter');
    const response = await app.request(
      'https://alertlark.test/app/clients',
      { headers: { cookie: user.cookie } },
      makeEnv(),
    );
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain('Client view');
  });

  it('C10-03 groups monitors by client label', async () => {
    const user = await seedUser('starter');
    await seedMonitor(user.userId, 'Pricing page', 'Acme');
    await seedMonitor(user.userId, 'Docs page', 'Beta');
    const response = await app.request(
      'https://alertlark.test/app/clients',
      { headers: { cookie: user.cookie } },
      makeEnv(),
    );
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain('Acme');
    expect(html).toContain('Beta');
    expect(html).toContain('Pricing page');
    expect(html).toContain('Docs page');
  });

  it('C10-04 lets a Pro user save a client brand', async () => {
    const user = await seedUser('pro');
    await seedMonitor(user.userId, 'Pricing page', 'Acme');
    const response = await app.request(
      'https://alertlark.test/app/clients',
      {
        method: 'POST',
        headers: { cookie: user.cookie, 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_label: 'Acme',
          display_name: 'Acme Corp',
          color: '#22c55e',
        }).toString(),
      },
      makeEnv(),
    );
    expect(response.status).toBe(303);
    const row = await env.DB.prepare(
      'SELECT display_name, color FROM client_brands WHERE user_id = ? AND client_label = ?',
    )
      .bind(user.userId, 'Acme')
      .first<{ display_name: string; color: string }>();
    expect(row).not.toBeNull();
    expect(row!.display_name).toBe('Acme Corp');
    expect(row!.color).toBe('#22c55e');
  });

  it('C10-05 rejects brand saves from Free users', async () => {
    const user = await seedUser('free');
    const response = await app.request(
      'https://alertlark.test/app/clients',
      {
        method: 'POST',
        headers: { cookie: user.cookie, 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_label: 'Acme',
          display_name: 'Acme Corp',
          color: '#22c55e',
        }).toString(),
      },
      makeEnv(),
    );
    expect(response.status).toBe(403);
    const count = await env.DB.prepare('SELECT COUNT(*) AS c FROM client_brands WHERE user_id = ?')
      .bind(user.userId)
      .first<{ c: number }>();
    expect(count!.c).toBe(0);
  });

  it('C10-06 does not leak user data', async () => {
    const user = await seedUser('starter');
    const response = await app.request(
      'https://alertlark.test/app/clients',
      { headers: { cookie: user.cookie } },
      makeEnv(),
    );
    const html = await response.text();
    expect(html).not.toContain(user.email);
    expect(html).not.toContain(user.login);
  });

  it('C10-07 links back to the dashboard and monitors', async () => {
    const user = await seedUser('starter');
    const response = await app.request(
      'https://alertlark.test/app/clients',
      { headers: { cookie: user.cookie } },
      makeEnv(),
    );
    const html = await response.text();
    expect(html).toContain('href="/app"');
    expect(html).toContain('href="/app/monitors"');
  });
});

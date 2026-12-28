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
): Promise<{ cookie: string; email: string; login: string }> {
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
  return { cookie: `${SESSION_COOKIE}=${token}`, email, login };
}

const app = createApp();

beforeEach(async () => {
  await env.DB.prepare('DELETE FROM sessions').run();
  await env.DB.prepare('DELETE FROM users').run();
});

describe('C7 webhook recipes', () => {
  it('C7-01 redirects unauthenticated users', async () => {
    const response = await app.request('https://alertlark.test/app/recipes', undefined, makeEnv());
    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('/');
  });

  it('C7-02 lists all seven destinations for authenticated users', async () => {
    const user = await seedUser('free');
    const response = await app.request(
      'https://alertlark.test/app/recipes',
      { headers: { cookie: user.cookie } },
      makeEnv(),
    );
    expect(response.status).toBe(200);
    const html = await response.text();
    for (const destination of [
      'Slack',
      'Discord',
      'Google Sheets',
      'n8n',
      'Zapier',
      'Make',
      'Notion',
    ]) {
      expect(html).toContain(destination);
    }
  });

  it('C7-03 does not leak user data', async () => {
    const user = await seedUser('starter');
    const response = await app.request(
      'https://alertlark.test/app/recipes',
      { headers: { cookie: user.cookie } },
      makeEnv(),
    );
    const html = await response.text();
    expect(html).not.toContain(user.email);
    expect(html).not.toContain(user.login);
  });

  it('C7-04 has no mutating forms', async () => {
    const user = await seedUser('free');
    const response = await app.request(
      'https://alertlark.test/app/recipes',
      { headers: { cookie: user.cookie } },
      makeEnv(),
    );
    const html = await response.text();
    expect(html).not.toContain('<form');
  });

  it('C7-05 lists HMAC headers', async () => {
    const user = await seedUser('free');
    const response = await app.request(
      'https://alertlark.test/app/recipes',
      { headers: { cookie: user.cookie } },
      makeEnv(),
    );
    const html = await response.text();
    expect(html).toContain('X-AlertLark-Signature');
    expect(html).toContain('X-AlertLark-Timestamp');
    expect(html).toContain('X-AlertLark-Event-Id');
    expect(html).toContain('X-AlertLark-Delivery-Kind');
  });

  it('C7-06 includes the signed payload envelope and no native integrations claim', async () => {
    const user = await seedUser('free');
    const response = await app.request(
      'https://alertlark.test/app/recipes',
      { headers: { cookie: user.cookie } },
      makeEnv(),
    );
    const html = await response.text();
    for (const field of [
      'id',
      'type',
      'created_at',
      'monitor',
      'client_label',
      'previous_hash',
      'current_hash',
      'diff',
      'detected_at',
      'verified_at',
      'snapshot_id',
      'expected',
      'dashboard_url',
    ]) {
      expect(html).toContain(`&quot;${field}&quot;`);
    }
    expect(html).toContain('no native chat or email integrations');
  });

  it('C7-07 links back to the dashboard and monitors', async () => {
    const user = await seedUser('free');
    const response = await app.request(
      'https://alertlark.test/app/recipes',
      { headers: { cookie: user.cookie } },
      makeEnv(),
    );
    const html = await response.text();
    expect(html).toContain('href="/app"');
    expect(html).toContain('href="/app/monitors"');
  });
});

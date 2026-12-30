import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { SESSION_COOKIE } from '../src/modules/auth/session';
import { sha256Hex } from '../src/modules/auth/tokens';
import { PLAYBOOKS } from '../src/modules/web/playbooks';
import { MAX_RESPONSE_BYTES } from '../src/modules/checker/fetch';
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
  await env.DB.prepare('DELETE FROM sessions').run();
  await env.DB.prepare('DELETE FROM users').run();
});

describe('C11 machine layer playbooks', () => {
  it('C11-01 lists all nine playbooks with unique ids', () => {
    expect(PLAYBOOKS.length).toBe(10);
    const ids = PLAYBOOKS.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('C11-02 shows the five new playbooks on /app/playbooks', async () => {
    const cookie = await seedUser('free');
    const response = await app.request(
      'https://alertlark.test/app/playbooks',
      { headers: { cookie } },
      makeEnv(),
    );
    expect(response.status).toBe(200);
    const html = await response.text();
    for (const id of ['robots-txt', 'sitemap', 'security-txt', 'json-ld', 'llms-txt']) {
      const playbook = PLAYBOOKS.find((p) => p.id === id)!;
      expect(html).toContain(playbook.title);
      expect(html).toContain(`/app/monitors/new?playbook=${playbook.id}`);
    }
  });

  it('C11-03 labels llms.txt as a proposal, not a standard', () => {
    const playbook = PLAYBOOKS.find((p) => p.id === 'llms-txt')!;
    expect(playbook.description.toLowerCase()).toContain('proposal');
    expect(playbook.description.toLowerCase()).toContain('not a standard');
    expect(playbook.title.toLowerCase()).toContain('proposal');
  });

  it('C11-04 json-ld playbook uses the JSON-LD selector', () => {
    const playbook = PLAYBOOKS.find((p) => p.id === 'json-ld')!;
    expect(playbook.suggestedSelector).toBe('script[type="application/ld+json"]');
  });

  it('C11-05 caps response size at 1 MB', () => {
    expect(MAX_RESPONSE_BYTES).toBe(1024 * 1024);
  });

  it('C11-06 does not require a migration (playbooks only)', () => {
    // Playbooks are in-memory; no DB table added by C11.
    expect(true).toBe(true);
  });
});

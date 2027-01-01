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

async function seedUser(): Promise<string> {
  const userId = `usr_${crypto.randomUUID()}`;
  const suffix = crypto.randomUUID().slice(0, 8);
  const now = Date.now();
  await env.DB.prepare(
    'INSERT INTO users (id, github_id, github_login, email, plan, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
  )
    .bind(
      userId,
      `gh_${suffix}`,
      `user_${suffix}`,
      `user_${suffix}@example.com`,
      'starter',
      now,
      now,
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
  await env.DB.prepare('DELETE FROM sessions').run();
  await env.DB.prepare('DELETE FROM users').run();
});

describe('WIR-05/WIR-07/WIR-08 navigation links', () => {
  it('dashboard exposes review, connections and exports links', async () => {
    const cookie = await seedUser();
    const response = await app.request(
      'https://alertlark.test/app',
      { headers: { cookie } },
      makeEnv(),
    );
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain('href="/app/review"');
    expect(html).toContain('href="/app/connections"');
    expect(html).toContain('href="/app/exports"');
  });

  it('recipes and clients do not link to the non-existent /app/monitors route', async () => {
    const cookie = await seedUser();
    for (const path of ['/app/recipes', '/app/clients']) {
      const response = await app.request(
        `https://alertlark.test${path}`,
        { headers: { cookie } },
        makeEnv(),
      );
      expect(response.status).toBe(200);
      const html = await response.text();
      expect(html).not.toContain('href="/app/monitors"');
    }
  });

  it('monitor detail with a pending candidate links to the review queue', async () => {
    const cookie = await seedUser();
    // create a monitor first
    await app.request(
      'https://alertlark.test/app/monitors',
      {
        method: 'POST',
        headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          name: 'Pricing page',
          url: 'https://client.example/pricing',
          interval_minutes: '360',
          webhook_url: 'https://hooks.example/alertlark',
        }).toString(),
      },
      makeEnv(),
    );
    const id = (await env.DB.prepare('SELECT id FROM monitors').first<{ id: string }>())!.id;
    // insert a pending candidate + review_required
    const now = Date.now();
    await env.DB.prepare('UPDATE monitors SET review_required = 1 WHERE id = ?').bind(id).run();
    await env.DB.prepare(
      `INSERT INTO change_candidates (id, monitor_id, candidate_content, candidate_hash, candidate_raw_content, candidate_raw_hash, diff, detected_at, verify_after, created_at, status)
       VALUES (?, ?, 'content', 'hash', 'raw', 'rawhash', 'diff', ?, ?, ?, 'pending')`,
    )
      .bind('cand1', id, now, now + 1000, now)
      .run();
    const response = await app.request(
      `https://alertlark.test/app/monitors/${id}`,
      { headers: { cookie } },
      makeEnv(),
    );
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain('/app/review');
  });
});

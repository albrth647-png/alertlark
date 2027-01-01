import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { SESSION_COOKIE } from '../src/modules/auth/session';
import { sha256Hex } from '../src/modules/auth/tokens';
import type { Env } from '../src/modules/shared/env';

let currentUserId = '';

function makeEnv(overrides: Partial<Env> = {}): Env {
  return {
    DB: env.DB,
    GITHUB_CLIENT_ID: 'test-client-id',
    GITHUB_CLIENT_SECRET: 'test-client-secret',
    APP_URL: 'https://alertlark.test',
    BETA_MODE: 'false',
    CONNECTORS_ENABLED: 'true',
    CONNECTORS_PROVIDERS: 'notion',
    CONNECTORS_BETA_ALLOWLIST: currentUserId,
    CONNECTOR_NOTION_CLIENT_ID: 'notion-client-id',
    CONNECTOR_TOKEN_KEY: 'oEHJClOujHxIkkG4Y_6zP64JKd3TIKBEMRhXXrumwUY',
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
  currentUserId = userId;
  return `${SESSION_COOKIE}=${token}`;
}

const app = createApp();

beforeEach(async () => {
  await env.DB.prepare('DELETE FROM sessions').run();
  await env.DB.prepare('DELETE FROM users').run();
  await env.DB.prepare('DELETE FROM connections').run();
  currentUserId = '';
});

describe('WIR-06 connections web', () => {
  it('renders an OAuth start form for a configured provider', async () => {
    const cookie = await seedUser();
    const response = await app.request(
      'https://alertlark.test/app/connections',
      { headers: { cookie } },
      makeEnv(),
    );
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain('Connect with Notion');
    expect(html).toContain('/app/connections/notion/start');
  });

  it('AUD-27 blocks revoking a connection of a provider that is not enabled', async () => {
    const cookie = await seedUser();
    const now = Date.now();
    const connId = `conn_${crypto.randomUUID()}`;
    await env.DB.prepare(
      `INSERT INTO connections (id, user_id, provider, auth_type, display_name, access_token_enc, status, created_at, updated_at)
       VALUES (?, ?, 'shopify', 'oauth', 'Shop', 'v1:token', 'active', ?, ?)`,
    )
      .bind(connId, currentUserId, now, now)
      .run();
    const response = await app.request(
      `https://alertlark.test/app/connections/${connId}/revoke`,
      { method: 'POST', headers: { cookie }, body: new URLSearchParams({}).toString() },
      makeEnv(),
    );
    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toBe('/app/connections?error=provider_disabled');
    const row = await env.DB.prepare('SELECT status FROM connections WHERE id = ?')
      .bind(connId)
      .first<{ status: string }>();
    expect(row?.status).toBe('active');
  });

  it('maps callback error codes to readable messages', async () => {
    const cookie = await seedUser();
    for (const code of [
      'missing_code',
      'invalid_state',
      'expired_state',
      'token_exchange_failed',
    ]) {
      const response = await app.request(
        `https://alertlark.test/app/connections?error=${code}`,
        { headers: { cookie } },
        makeEnv(),
      );
      expect(response.status).toBe(200);
      const html = await response.text();
      expect(html).not.toContain(code);
    }
  });
});

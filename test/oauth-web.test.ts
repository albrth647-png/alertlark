import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it, vi } from 'vitest';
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

async function seedUser(): Promise<{ cookie: string; userId: string }> {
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
  return { cookie: `${SESSION_COOKIE}=${token}`, userId };
}

const app = createApp();

beforeEach(async () => {
  await env.DB.prepare('DELETE FROM sessions').run();
  await env.DB.prepare('DELETE FROM users').run();
  await env.DB.prepare('DELETE FROM connections').run();
  await env.DB.prepare('DELETE FROM oauth_connection_states').run();
  currentUserId = '';
  vi.restoreAllMocks();
});

describe('WIR-06 OAuth start/callback', () => {
  it('starts the OAuth flow and completes callback with mocked token exchange', async () => {
    const { cookie } = await seedUser();
    const envObj = makeEnv();

    // start
    const startRes = await app.request(
      'https://alertlark.test/app/connections/notion/start',
      {
        method: 'POST',
        headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({}).toString(),
      },
      envObj,
    );
    expect(startRes.status).toBe(302);
    const location = startRes.headers.get('location') ?? '';
    expect(location).toContain('api.notion.com/v1/oauth/authorize');
    const stateMatch = location.match(/[?&]state=([^&]+)/);
    expect(stateMatch).not.toBeNull();
    const state = decodeURIComponent(stateMatch![1]!);

    // mock token exchange
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          access_token: 'acc-123',
          refresh_token: 'ref-123',
          expires_in: 3600,
          scope: 'read',
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    );

    const cbRes = await app.request(
      `https://alertlark.test/oauth/connectors/notion/callback?code=code-abc&state=${encodeURIComponent(state)}`,
      { headers: { cookie } },
      envObj,
    );
    expect(cbRes.status).toBe(303);
    // connection created
    const conn = await env.DB.prepare(
      'SELECT provider, auth_type, status FROM connections WHERE user_id = ?',
    )
      .bind(currentUserId)
      .first<{ provider: string; auth_type: string; status: string }>();
    expect(conn?.provider).toBe('notion');
    expect(conn?.status).toBe('active');
  });

  it('AUD-22 persists the Shopify shop in the OAuth state and uses it in the callback', async () => {
    const { cookie } = await seedUser();
    const envObj = makeEnv({
      CONNECTORS_PROVIDERS: 'shopify',
      CONNECTOR_SHOPIFY_CLIENT_ID: 'shopify-client-id',
      CONNECTOR_SHOPIFY_CLIENT_SECRET: 'shopify-client-secret',
    });

    const startRes = await app.request(
      'https://alertlark.test/app/connections/shopify/start',
      {
        method: 'POST',
        headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ shop: 'Demo-Shop.myshopify.com' }).toString(),
      },
      envObj,
    );
    expect(startRes.status).toBe(302);
    const location = startRes.headers.get('location') ?? '';
    expect(location).toContain('https://demo-shop.myshopify.com/admin/oauth/authorize');
    const stateMatch = location.match(/[?&]state=([^&]+)/);
    expect(stateMatch).not.toBeNull();
    const state = decodeURIComponent(stateMatch![1]!);
    const stateRow = await env.DB.prepare(
      'SELECT server_url FROM oauth_connection_states WHERE state_hash = ?',
    )
      .bind(await sha256Hex(state))
      .first<{ server_url: string | null }>();
    expect(stateRow?.server_url).toBe('demo-shop.myshopify.com');

    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(
        new Response(
          JSON.stringify({ access_token: 'shpat_test', scope: 'read_products read_inventory' }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      );
    const cbRes = await app.request(
      `https://alertlark.test/oauth/connectors/shopify/callback?code=code-shop&state=${encodeURIComponent(state)}`,
      { headers: { cookie } },
      envObj,
    );
    expect(cbRes.status).toBe(303);
    expect(String(fetchMock.mock.calls[0]?.[0])).toBe(
      'https://demo-shop.myshopify.com/admin/oauth/access_token',
    );
    const conn = await env.DB.prepare(
      'SELECT provider, config_json FROM connections WHERE user_id = ?',
    )
      .bind(currentUserId)
      .first<{ provider: string; config_json: string | null }>();
    expect(conn?.provider).toBe('shopify');
    expect(JSON.parse(conn?.config_json ?? '{}')).toEqual({ shop: 'demo-shop.myshopify.com' });
  });
});

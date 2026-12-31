import { env } from 'cloudflare:test';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app';
import { createApiKey } from '../src/modules/auth/api-keys';
import type { Env } from '../src/modules/shared/env';
import { generateKeyPair } from '../src/modules/webbotauth/service';

let privateKeyBase64 = '';
let keyId = '';
let userId = '';
let apiKey = '';
const app = createApp();

function makeEnv(overrides: Partial<Env> = {}): Env {
  return {
    DB: env.DB,
    APP_URL: 'https://alertlark.relvidra.workers.dev',
    WEB_BOT_AUTH_ENABLED: 'true',
    WEB_BOT_AUTH_SIGNING_ENABLED: 'true',
    WEB_BOT_AUTH_PRIVATE_KEY: privateKeyBase64,
    WEB_BOT_AUTH_KEY_ID: keyId,
    ...overrides,
  };
}

function authHeaders(extra: Record<string, string> = {}): Record<string, string> {
  return { authorization: `Bearer ${apiKey}`, ...extra };
}

beforeAll(async () => {
  const pair = await generateKeyPair();
  privateKeyBase64 = pair.privateKeyBase64;
  keyId = pair.kid;

  userId = `usr_${crypto.randomUUID()}`;
  const suffix = crypto.randomUUID().slice(0, 8);
  const now = Date.now();
  await env.DB.prepare(
    'INSERT INTO users (id, github_id, github_login, email, plan, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
  )
    .bind(userId, `gh_${suffix}`, `user_${suffix}`, `user_${suffix}@example.com`, 'free', now, now)
    .run();
  apiKey = (await createApiKey(env.DB, userId, 'wba-api-test', now)).key;
});

afterAll(async () => {
  if (userId) {
    await env.DB.prepare('DELETE FROM audit_logs WHERE actor_user_id = ?').bind(userId).run();
    await env.DB.prepare('DELETE FROM users WHERE id = ?').bind(userId).run();
  }
});

describe('WB-4 Web Bot Auth sign API', () => {
  it('WB4-01 returns 404 when WEB_BOT_AUTH_ENABLED is false', async () => {
    const response = await app.request(
      'https://alertlark.test/api/v1/web-bot-auth/sign',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ target_url: 'https://example.com/page' }),
      },
      makeEnv({ WEB_BOT_AUTH_ENABLED: 'false' }),
    );
    expect(response.status).toBe(404);
  });

  it('WB4-02 returns 400 when target_url is missing', async () => {
    const response = await app.request(
      'https://alertlark.test/api/v1/web-bot-auth/sign',
      {
        method: 'POST',
        headers: authHeaders({ 'content-type': 'application/json' }),
        body: JSON.stringify({}),
      },
      makeEnv(),
    );
    expect(response.status).toBe(400);
    const body = (await response.json()) as { error: { code: string } };
    expect(body.error.code).toBe('invalid_target_url');
  });

  it('WB4-03 returns 400 when target_url is not HTTPS', async () => {
    const response = await app.request(
      'https://alertlark.test/api/v1/web-bot-auth/sign',
      {
        method: 'POST',
        headers: authHeaders({ 'content-type': 'application/json' }),
        body: JSON.stringify({ target_url: 'http://example.com/page' }),
      },
      makeEnv(),
    );
    expect(response.status).toBe(400);
  });

  it('WB4-04 returns 400 when body is invalid JSON', async () => {
    const response = await app.request(
      'https://alertlark.test/api/v1/web-bot-auth/sign',
      {
        method: 'POST',
        headers: authHeaders({ 'content-type': 'application/json' }),
        body: 'not json',
      },
      makeEnv(),
    );
    expect(response.status).toBe(400);
  });

  it('WB4-05 returns signed headers when key is configured and authenticated', async () => {
    const response = await app.request(
      'https://alertlark.test/api/v1/web-bot-auth/sign',
      {
        method: 'POST',
        headers: authHeaders({ 'content-type': 'application/json' }),
        body: JSON.stringify({ target_url: 'https://example.com/page' }),
      },
      makeEnv(),
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      data: { Signature: string; 'Signature-Input': string; 'Signature-Agent': string };
    };
    expect(body.data.Signature).toContain('sig1=:');
    expect(body.data['Signature-Input']).toContain('sig1=');
    expect(body.data['Signature-Agent']).toContain('alertlark');
  });

  it('WB4-06 returns 500 when no signing key is configured', async () => {
    const response = await app.request(
      'https://alertlark.test/api/v1/web-bot-auth/sign',
      {
        method: 'POST',
        headers: authHeaders({ 'content-type': 'application/json' }),
        body: JSON.stringify({ target_url: 'https://example.com/page' }),
      },
      makeEnv({ WEB_BOT_AUTH_PRIVATE_KEY: '', WEB_BOT_AUTH_KEY_ID: '' }),
    );
    expect(response.status).toBe(500);
  });

  it('WB4-07 cache-control is no-store', async () => {
    const response = await app.request(
      'https://alertlark.test/api/v1/web-bot-auth/sign',
      {
        method: 'POST',
        headers: authHeaders({ 'content-type': 'application/json' }),
        body: JSON.stringify({ target_url: 'https://example.com/page' }),
      },
      makeEnv(),
    );
    expect(response.headers.get('cache-control')).toBe('no-store');
  });

  it('WB4-08 rejects missing or invalid API keys', async () => {
    const missing = await app.request(
      'https://alertlark.test/api/v1/web-bot-auth/sign',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ target_url: 'https://example.com/page' }),
      },
      makeEnv(),
    );
    expect(missing.status).toBe(401);
    expect(((await missing.json()) as { error: { code: string } }).error.code).toBe('unauthorized');

    const invalid = await app.request(
      'https://alertlark.test/api/v1/web-bot-auth/sign',
      {
        method: 'POST',
        headers: {
          authorization: 'Bearer al_live_not-a-real-key',
          'content-type': 'application/json',
        },
        body: JSON.stringify({ target_url: 'https://example.com/page' }),
      },
      makeEnv(),
    );
    expect(invalid.status).toBe(401);
  });

  it('WB4-09 logs only target host and never the target URL query or path', async () => {
    const logs: string[] = [];
    const spy = vi.spyOn(console, 'log').mockImplementation((...args: unknown[]) => {
      logs.push(args.map((arg) => String(arg)).join(' '));
    });
    try {
      const targetUrl = 'https://example.com/private/page?token=super-secret#fragment';
      const signed = await app.request(
        'https://alertlark.test/api/v1/web-bot-auth/sign',
        {
          method: 'POST',
          headers: authHeaders({ 'content-type': 'application/json' }),
          body: JSON.stringify({ target_url: targetUrl }),
        },
        makeEnv(),
      );
      expect(signed.status).toBe(200);

      const failed = await app.request(
        'https://alertlark.test/api/v1/web-bot-auth/sign',
        {
          method: 'POST',
          headers: authHeaders({ 'content-type': 'application/json' }),
          body: JSON.stringify({ target_url: targetUrl }),
        },
        makeEnv({ WEB_BOT_AUTH_PRIVATE_KEY: '', WEB_BOT_AUTH_KEY_ID: '' }),
      );
      expect(failed.status).toBe(500);
    } finally {
      spy.mockRestore();
    }

    for (const event of ['webbotauth.signed', 'webbotauth.sign_failed']) {
      const line = logs.find((entry) => entry.includes(event));
      expect(line, event).toBeTruthy();
      expect(line).toContain('example.com');
      expect(line).not.toContain('super-secret');
      expect(line).not.toContain('token=');
      expect(line).not.toContain('/private/page');
    }
  });
});

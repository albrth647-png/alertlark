import { env } from 'cloudflare:test';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import type { Env } from '../src/modules/shared/env';
import { generateKeyPair } from '../src/modules/webbotauth/service';

let privateKeyBase64 = '';
let keyId = '';
const app = createApp();

function makeEnv(overrides: Partial<Env> = {}): Env {
  return {
    DB: env.DB,
    APP_URL: 'https://alertlark.relvidra.workers.dev',
    WEB_BOT_AUTH_ENABLED: 'true',
    WEB_BOT_AUTH_PRIVATE_KEY: privateKeyBase64,
    WEB_BOT_AUTH_KEY_ID: keyId,
    ...overrides,
  };
}

beforeAll(async () => {
  const pair = await generateKeyPair();
  privateKeyBase64 = pair.privateKeyBase64;
  keyId = pair.kid;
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
        headers: { 'content-type': 'application/json' },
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
        headers: { 'content-type': 'application/json' },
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
        headers: { 'content-type': 'application/json' },
        body: 'not json',
      },
      makeEnv(),
    );
    expect(response.status).toBe(400);
  });

  it('WB4-05 returns signed headers when key is configured', async () => {
    const response = await app.request(
      'https://alertlark.test/api/v1/web-bot-auth/sign',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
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
        headers: { 'content-type': 'application/json' },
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
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ target_url: 'https://example.com/page' }),
      },
      makeEnv(),
    );
    expect(response.headers.get('cache-control')).toBe('no-store');
  });
});

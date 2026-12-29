import { env } from 'cloudflare:test';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Env } from '../src/modules/shared/env';
import { generateKeyPair } from '../src/modules/webbotauth/service';
import { signRequest, verifySignature } from '../src/modules/webbotauth/signing';

let privateKeyBase64 = '';
let keyId = '';
let publicKeyJwk: JsonWebKey | null = null;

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
  publicKeyJwk = pair.publicKeyJwk;
});

describe('WB-2 Web Bot Auth signing', () => {
  it('WB2-01 returns null when no key is configured', async () => {
    const result = await signRequest(
      makeEnv({ WEB_BOT_AUTH_PRIVATE_KEY: '', WEB_BOT_AUTH_KEY_ID: '' }),
      'https://example.com/page',
      'https://alertlark.relvidra.workers.dev',
    );
    expect(result).toBeNull();
  });

  it('WB2-02 returns three headers when key is configured', async () => {
    const result = await signRequest(
      makeEnv(),
      'https://example.com/page',
      'https://alertlark.relvidra.workers.dev',
    );
    expect(result).not.toBeNull();
    expect(result!['Signature']).toContain('sig1=:');
    expect(result!['Signature-Input']).toContain('sig1=');
    expect(result!['Signature-Agent']).toBe('"https://alertlark.relvidra.workers.dev"');
  });

  it('WB2-03 signature verifies with the public key', async () => {
    const targetUrl = 'https://example.com/page';
    const agentUrl = 'https://alertlark.relvidra.workers.dev';
    const result = await signRequest(makeEnv(), targetUrl, agentUrl);
    expect(result).not.toBeNull();

    const valid = await verifySignature(publicKeyJwk!, targetUrl, agentUrl, result!);
    expect(valid).toBe(true);
  });

  it('WB2-04 tampered URL fails verification', async () => {
    const targetUrl = 'https://example.com/page';
    const agentUrl = 'https://alertlark.relvidra.workers.dev';
    const result = await signRequest(makeEnv(), targetUrl, agentUrl);
    expect(result).not.toBeNull();

    const valid = await verifySignature(publicKeyJwk!, 'https://evil.com/page', agentUrl, result!);
    expect(valid).toBe(false);
  });

  it('WB2-05 expired signature fails verification', async () => {
    const targetUrl = 'https://example.com/page';
    const agentUrl = 'https://alertlark.relvidra.workers.dev';
    const now = Date.now();
    const result = await signRequest(makeEnv(), targetUrl, agentUrl, now);
    expect(result).not.toBeNull();

    // Verify 2 minutes later (beyond 1 min expiry)
    const valid = await verifySignature(publicKeyJwk!, targetUrl, agentUrl, result!, now + 120_000);
    expect(valid).toBe(false);
  });

  it('WB2-06 signature-agent in headers matches', async () => {
    const result = await signRequest(
      makeEnv(),
      'https://example.com/page',
      'https://alertlark.relvidra.workers.dev',
    );
    expect(result).not.toBeNull();
    expect(result!['Signature-Input']).toContain('signature-agent');
    expect(result!['Signature']).toContain('sig1=:');
  });
});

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

describe('WB-1 Web Bot Auth well-known directory', () => {
  it('WB1-01 returns 404 when WEB_BOT_AUTH_ENABLED is false', async () => {
    const response = await app.request(
      'https://alertlark.test/.well-known/http-message-signatures-directory',
      undefined,
      makeEnv({ WEB_BOT_AUTH_ENABLED: 'false' }),
    );
    expect(response.status).toBe(404);
  });

  it('WB1-02 returns 404 when no signing key is configured', async () => {
    const response = await app.request(
      'https://alertlark.test/.well-known/http-message-signatures-directory',
      undefined,
      makeEnv({ WEB_BOT_AUTH_PRIVATE_KEY: '', WEB_BOT_AUTH_KEY_ID: '' }),
    );
    expect(response.status).toBe(404);
  });

  it('WB1-03 returns JWKS with Ed25519 key when enabled', async () => {
    const response = await app.request(
      'https://alertlark.test/.well-known/http-message-signatures-directory',
      undefined,
      makeEnv(),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain(
      'application/http-message-signatures-directory+json',
    );
    const body = (await response.json()) as { keys: Array<Record<string, unknown>> };
    expect(Array.isArray(body.keys)).toBe(true);
    expect(body.keys.length).toBe(1);
    const key = body.keys[0]!;
    expect(key.kty).toBe('OKP');
    expect(key.crv).toBe('Ed25519');
    expect(key.use).toBe('sig');
    expect(key.alg).toBe('EdDSA');
    expect(typeof key.x).toBe('string');
    expect(key.kid).toBe(keyId);
  });

  it('WB1-04 key id is a valid JWK thumbprint', async () => {
    const response = await app.request(
      'https://alertlark.test/.well-known/http-message-signatures-directory',
      undefined,
      makeEnv(),
    );
    const body = (await response.json()) as { keys: Array<{ kid: string; x: string }> };
    const key = body.keys[0]!;
    // kid should be base64url (no +, /, =)
    expect(key.kid).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(key.kid.length).toBeGreaterThan(20);
  });

  it('WB1-05 private key can sign and public key can verify', async () => {
    // Import private key from base64
    const bytes = Uint8Array.from(atob(privateKeyBase64), (c) => c.charCodeAt(0));
    const privateKey = await crypto.subtle.importKey('pkcs8', bytes, { name: 'Ed25519' }, false, [
      'sign',
    ]);
    const message = new TextEncoder().encode('test message');
    const signature = await crypto.subtle.sign('Ed25519', privateKey, message);

    // Get public key from well-known
    const response = await app.request(
      'https://alertlark.test/.well-known/http-message-signatures-directory',
      undefined,
      makeEnv(),
    );
    const body = (await response.json()) as { keys: Array<{ x: string }> };
    const x = body.keys[0]!.x;
    // Reconstruct public key JWK
    const jwk = { kty: 'OKP', crv: 'Ed25519', x, key_ops: ['verify'], ext: true };
    const publicKey = await crypto.subtle.importKey('jwk', jwk, { name: 'Ed25519' }, false, [
      'verify',
    ]);
    const valid = await crypto.subtle.verify('Ed25519', publicKey, signature, message);
    expect(valid).toBe(true);
  });

  it('WB1-06 cache-control header is set', async () => {
    const response = await app.request(
      'https://alertlark.test/.well-known/http-message-signatures-directory',
      undefined,
      makeEnv(),
    );
    expect(response.headers.get('cache-control')).toContain('max-age=300');
  });

  it('WB1-07 publishes current and previous keys during rotation', async () => {
    const previous = await generateKeyPair();
    const response = await app.request(
      'https://alertlark.test/.well-known/http-message-signatures-directory',
      undefined,
      makeEnv({
        WEB_BOT_AUTH_PRIVATE_KEY_PREVIOUS: previous.privateKeyBase64,
        WEB_BOT_AUTH_KEY_ID_PREVIOUS: previous.kid,
      }),
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      keys: Array<{ kid: string; kty: string; crv: string }>;
    };
    expect(body.keys).toHaveLength(2);
    expect(body.keys.map((key) => key.kid).sort()).toEqual([keyId, previous.kid].sort());
    for (const key of body.keys) {
      expect(key.kty).toBe('OKP');
      expect(key.crv).toBe('Ed25519');
    }
  });

  it('WB1-08 omits previous key when only its key id is configured', async () => {
    const response = await app.request(
      'https://alertlark.test/.well-known/http-message-signatures-directory',
      undefined,
      makeEnv({ WEB_BOT_AUTH_KEY_ID_PREVIOUS: 'previous-kid-without-private-key' }),
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as { keys: Array<{ kid: string }> };
    expect(body.keys).toHaveLength(1);
    expect(body.keys[0]!.kid).toBe(keyId);
  });
});

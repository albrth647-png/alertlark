import { env } from 'cloudflare:test';
import { beforeEach, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { signChangeReceipt, verifyReceiptSignature } from '../src/modules/receipts/service';
import type { Env } from '../src/modules/shared/env';

function base64(bytes: ArrayBuffer): string {
  const view = new Uint8Array(bytes);
  let binary = '';
  for (const byte of view) binary += String.fromCharCode(byte);
  return btoa(binary);
}

let privateKeyBase64 = '';
const app = createApp();

function makeEnv(overrides: Partial<Env> = {}): Env {
  return {
    DB: env.DB,
    GITHUB_CLIENT_ID: 'test-client-id',
    GITHUB_CLIENT_SECRET: 'test-client-secret',
    APP_URL: 'https://alertlark.test',
    BETA_MODE: 'false',
    RECEIPT_PRIVATE_KEY: privateKeyBase64,
    RECEIPT_KEY_ID: 'test-key-1',
    ...overrides,
  };
}

beforeAll(async () => {
  const keyPair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
    'sign',
    'verify',
  ]);
  const pkcs8 = await crypto.subtle.exportKey('pkcs8', keyPair.privateKey);
  privateKeyBase64 = base64(pkcs8);
  env.RECEIPT_PRIVATE_KEY = privateKeyBase64;
  env.RECEIPT_KEY_ID = 'test-key-1';
});

beforeEach(async () => {
  await env.DB.prepare('DELETE FROM receipt_anchors')
    .run()
    .catch(() => undefined);
  await env.DB.prepare('DELETE FROM merkle_log_entries').run();
  await env.DB.prepare('DELETE FROM events').run();
});

describe('C9 verifiable change receipts', () => {
  it('C9-03 returns JWKS when a key is configured', async () => {
    const response = await app.request(
      'https://alertlark.test/keys/receipts.json',
      undefined,
      makeEnv(),
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as { keys: unknown[] };
    expect(Array.isArray(body.keys)).toBe(true);
    expect(body.keys.length).toBe(1);
  });

  it('C9-01 signs a receipt and C9-05 appends it to the Merkle log', async () => {
    const receipt = await signChangeReceipt(
      makeEnv(),
      {
        event_id: 'evt_1',
        monitor_id: 'mon_1',
        created_at: 1000,
        detected_at: 1000,
        verified_at: 2000,
        previous_hash: 'prev',
        current_hash: 'curr',
        diff: '+ change',
        snapshot_id: 'snap_1',
      },
      2000,
    );
    expect(receipt).not.toBeNull();
    expect(receipt!.algorithm).toBe('ES256');
    expect(receipt!.key_id).toBe('test-key-1');
    expect(typeof receipt!.hash).toBe('string');
    expect(typeof receipt!.signature).toBe('string');
    expect(receipt!.merkle_index).toBe(0);
    expect(typeof receipt!.merkle_root).toBe('string');

    const row = await env.DB.prepare('SELECT COUNT(*) AS total FROM merkle_log_entries').first<{
      total: number;
    }>();
    expect(row?.total).toBe(1);
  });

  it('C9-06 skips anchoring when TSA_URL is not configured', async () => {
    const receipt = await signChangeReceipt(
      makeEnv(),
      {
        event_id: 'evt_2',
        monitor_id: 'mon_1',
        created_at: 1000,
        detected_at: 1000,
        verified_at: 2000,
        previous_hash: null,
        current_hash: 'curr',
        diff: 'diff',
        snapshot_id: null,
      },
      2000,
    );
    expect(receipt).not.toBeNull();
    expect(receipt!.anchor_status).toBe('skipped');
  });

  it('C9-04 verifies a valid receipt and rejects a tampered one', async () => {
    const receipt = await signChangeReceipt(
      makeEnv(),
      {
        event_id: 'evt_3',
        monitor_id: 'mon_1',
        created_at: 1000,
        detected_at: 1000,
        verified_at: 2000,
        previous_hash: 'prev',
        current_hash: 'curr',
        diff: 'diff',
        snapshot_id: null,
      },
      2000,
    );
    expect(receipt).not.toBeNull();

    const valid = await verifyReceiptSignature(makeEnv(), {
      payload: receipt!.payload,
      hash: receipt!.hash,
      signature: receipt!.signature,
      key_id: receipt!.key_id,
    });
    expect(valid).toBe(true);

    const tampered = { ...receipt!, payload: receipt!.payload.replace('evt_3', 'evt_9') };
    const tamperedHash = await (async () => {
      const { sha256Hex } = await import('../src/modules/shared/tokens');
      return sha256Hex(tampered.payload);
    })();
    const invalid = await verifyReceiptSignature(makeEnv(), {
      payload: tampered.payload,
      hash: tamperedHash,
      signature: receipt!.signature,
      key_id: receipt!.key_id,
    });
    expect(invalid).toBe(false);

    const response = await app.request(
      'https://alertlark.test/api/verify-receipt',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ receipt }),
      },
      makeEnv(),
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as { valid: boolean };
    expect(body.valid).toBe(true);
  });

  it('C9-02 returns null when no signing key is configured', async () => {
    const receipt = await signChangeReceipt(
      makeEnv({ RECEIPT_PRIVATE_KEY: '', RECEIPT_KEY_ID: '' }),
      {
        event_id: 'evt_4',
        monitor_id: 'mon_1',
        created_at: 1000,
        detected_at: 1000,
        verified_at: 2000,
        previous_hash: null,
        current_hash: 'curr',
        diff: 'diff',
        snapshot_id: null,
      },
      2000,
    );
    expect(receipt).toBeNull();
  });
});

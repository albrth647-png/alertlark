import { describe, expect, it } from 'vitest';
import {
  generateKeyBytes,
  sealSecret,
  openSecret,
  isSealedSecret,
  redactSecrets,
  parseKeyringFromEnv,
} from '../src/modules/connectors/crypto';

// Re-export helper not present; define local encode.
function toB64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

describe('connectors crypto (CONN-CRYPTO)', () => {
  it('CONN-CRYPTO-01 roundtrips a secret with a single key', async () => {
    const key = generateKeyBytes();
    const keyring = { 1: key };
    const sealed = await sealSecret('super-secret-token', keyring, 1, 'conn_1');
    expect(isSealedSecret(sealed)).toBe(true);
    const opened = await openSecret(sealed, keyring, 'conn_1');
    expect(opened).toBe('super-secret-token');
  });

  it('CONN-CRYPTO-02 fails to open with a different key', async () => {
    const key = generateKeyBytes();
    const other = generateKeyBytes();
    const sealed = await sealSecret('value', { 1: key }, 1, 'conn_1');
    await expect(openSecret(sealed, { 1: other }, 'conn_1')).rejects.toThrow();
  });

  it('CONN-CRYPTO-03 fails to open with wrong AAD', async () => {
    const key = generateKeyBytes();
    const keyring = { 1: key };
    const sealed = await sealSecret('value', keyring, 1, 'conn_a');
    await expect(openSecret(sealed, keyring, 'conn_b')).rejects.toThrow();
  });

  it('CONN-CRYPTO-04 opens with the previous key after rotation', async () => {
    const oldKey = generateKeyBytes();
    const newKey = generateKeyBytes();
    const sealed = await sealSecret('rotated', { 1: oldKey }, 1, 'conn_1');
    const keyring = { 1: oldKey, 2: newKey };
    const opened = await openSecret(sealed, keyring, 'conn_1');
    expect(opened).toBe('rotated');
  });

  it('CONN-CRYPTO-05 rejects a tampered ciphertext', async () => {
    const key = generateKeyBytes();
    const keyring = { 1: key };
    const sealed = await sealSecret('value', keyring, 1, 'conn_1');
    const parts = sealed.split(':');
    const tampered = `${parts[0]}:${parts[1]!.slice(0, -4)}AAAA`;
    await expect(openSecret(tampered, keyring, 'conn_1')).rejects.toThrow();
  });

  it('CONN-CRYPTO-06 redacts secrets from text', () => {
    const result = redactSecrets('token=abc123 and key=xyz', ['abc123', 'xyz']);
    expect(result).toBe('token=[redacted] and key=[redacted]');
    expect(result).not.toContain('abc123');
  });

  it('CONN-CRYPTO-07 parses a keyring from env (base64url 32 bytes)', () => {
    const key = generateKeyBytes();
    const encoded = toB64Url(key);
    const keyring = parseKeyringFromEnv(encoded, undefined, '2');
    expect(keyring[2]).toBeTruthy();
    expect(keyring[2]!.byteLength).toBe(32);
  });

  it('CONN-CRYPTO-08 rejects a key of the wrong length', () => {
    const short = toB64Url(new Uint8Array(16));
    expect(() => parseKeyringFromEnv(short, undefined, '1')).toThrow();
  });

  it('CONN-CRYPTO-09 throws when opening with a missing version', async () => {
    const key = generateKeyBytes();
    const sealed = await sealSecret('v', { 1: key }, 1, 'conn_1');
    await expect(openSecret(sealed, {}, 'conn_1')).rejects.toThrow();
  });
});

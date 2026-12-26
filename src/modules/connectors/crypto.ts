// Token vault helpers for connector credentials.
// Secrets are sealed with AES-256-GCM before they reach D1. The sealed format is
// `v<key_version>:<base64url(iv || ciphertext || tag)>`. AES-GCM provides a
// 128-bit authentication tag appended by the Web Crypto implementation.

const IV_LENGTH = 12;
const TAG_LENGTH_BITS = 128;

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(value: string): Uint8Array {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/');
  const padLength = (4 - (padded.length % 4)) % 4;
  const binary = atob(padded + '='.repeat(padLength));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export type Keyring = Record<number, Uint8Array>;

export function parseKeyringFromEnv(
  currentKey: string | undefined,
  previousKey: string | undefined,
  versionRaw: string | undefined,
): Keyring {
  const keyring: Keyring = {};
  const version = Number(versionRaw ?? '1');
  const resolvedVersion = Number.isFinite(version) && version >= 1 ? version : 1;
  if (currentKey) {
    const bytes = base64UrlToBytes(currentKey);
    if (bytes.byteLength !== 32) {
      throw new Error('CONNECTOR_TOKEN_KEY must decode to 32 bytes.');
    }
    keyring[resolvedVersion] = bytes;
  }
  if (previousKey) {
    // Previous key is always version (resolvedVersion - 1) when present.
    const bytes = base64UrlToBytes(previousKey);
    if (bytes.byteLength === 32) {
      keyring[resolvedVersion - 1] = bytes;
    }
  }
  return keyring;
}

export function generateKeyBytes(): Uint8Array {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return bytes;
}

export async function sealSecret(
  plaintext: string,
  keyring: Keyring,
  version: number,
  aad?: string,
): Promise<string> {
  const keyBytes = keyring[version];
  if (!keyBytes) {
    throw new Error(`Missing key for version ${version}.`);
  }
  const iv = new Uint8Array(IV_LENGTH);
  crypto.getRandomValues(iv);
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    keyBytes as unknown as BufferSource,
    'AES-GCM',
    false,
    ['encrypt'],
  );
  const aadBytes = aad ? new TextEncoder().encode(aad) : undefined;
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, tagLength: TAG_LENGTH_BITS, additionalData: aadBytes },
    cryptoKey,
    new TextEncoder().encode(plaintext),
  );
  const combined = new Uint8Array(iv.byteLength + ciphertext.byteLength);
  combined.set(iv, 0);
  combined.set(new Uint8Array(ciphertext), iv.byteLength);
  return `v${version}:${bytesToBase64Url(combined)}`;
}

export async function openSecret(sealed: string, keyring: Keyring, aad?: string): Promise<string> {
  const match = /^v(\d+):(.+)$/.exec(sealed);
  if (!match) throw new Error('Sealed secret has an invalid format.');
  const version = Number(match[1]);
  const keyBytes = keyring[version];
  if (!keyBytes) throw new Error(`Missing key for version ${version}.`);
  const combined = base64UrlToBytes(match[2]!);
  if (combined.byteLength <= IV_LENGTH) throw new Error('Sealed secret is truncated.');
  const iv = combined.slice(0, IV_LENGTH);
  const ciphertext = combined.slice(IV_LENGTH);
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    keyBytes as unknown as BufferSource,
    'AES-GCM',
    false,
    ['decrypt'],
  );
  const aadBytes = aad ? new TextEncoder().encode(aad) : undefined;
  const plaintext = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv, tagLength: TAG_LENGTH_BITS, additionalData: aadBytes },
    cryptoKey,
    ciphertext,
  );
  return new TextDecoder().decode(plaintext);
}

export function isSealedSecret(value: string): boolean {
  return /^v\d+:.+/.test(value);
}

export function redactSecrets(text: string, secrets: readonly string[]): string {
  let result = text;
  for (const secret of secrets) {
    if (secret && secret.length > 0) {
      result = result.split(secret).join('[redacted]');
    }
  }
  return result;
}

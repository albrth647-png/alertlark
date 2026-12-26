// Token vault helpers for connector credentials.
// Secrets are sealed with AES-256-GCM before they reach D1. The sealed format is
// `v<key_version>:<base64url(iv || ciphertext || tag)>`. AES-GCM provides a
// 128-bit authentication tag appended by the Web Crypto implementation.

const IV_LENGTH = 12;
const TAG_LENGTH_BITS = 128;
const TAG_LENGTH_BYTES = 16;

export type ConnectorTokenKind = 'access' | 'refresh' | 'client_secret' | 'pkce_verifier';
export type Keyring = Record<number, Uint8Array>;

export type ConnectorCryptoErrorCode = 'missing_key' | 'invalid_format' | 'invalid_ciphertext';

export class ConnectorCryptoError extends Error {
  constructor(
    public readonly code: ConnectorCryptoErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'ConnectorCryptoError';
  }
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(value: string): Uint8Array {
  const normalized = value.trim().replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  let binary: string;
  try {
    binary = atob(padded);
  } catch {
    throw new ConnectorCryptoError('invalid_format', 'Key material is not valid base64.');
  }
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function parseVersion(name: string, raw: string | undefined, fallback: number): number {
  if (raw === undefined || raw.trim() === '') return fallback;
  const trimmed = raw.trim();
  if (!/^[1-9]\d*$/.test(trimmed)) {
    throw new Error(`${name} must be an integer >= 1.`);
  }
  const value = Number(trimmed);
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new Error(`${name} must be an integer >= 1.`);
  }
  return value;
}

function decodeKey(name: string, raw: string): Uint8Array {
  let bytes: Uint8Array;
  try {
    bytes = base64UrlToBytes(raw);
  } catch {
    throw new Error(`${name} must be valid base64.`);
  }
  if (bytes.byteLength !== 32) {
    throw new Error(`${name} must decode to 32 bytes.`);
  }
  return bytes;
}

export function parseKeyringFromEnv(
  currentKey: string | undefined,
  previousKey: string | undefined,
  versionRaw: string | undefined,
  previousVersionRaw?: string,
): Keyring {
  const keyring: Keyring = {};
  const hasCurrent = currentKey !== undefined && currentKey.trim().length > 0;
  const hasPrevious = previousKey !== undefined && previousKey.trim().length > 0;
  const hasPreviousVersion =
    previousVersionRaw !== undefined && previousVersionRaw.trim().length > 0;

  if (!hasCurrent) {
    if (hasPrevious) {
      throw new Error('CONNECTOR_TOKEN_KEY is required when CONNECTOR_TOKEN_KEY_PREVIOUS is set.');
    }
    if (hasPreviousVersion) {
      throw new Error(
        'CONNECTOR_TOKEN_KEY_PREVIOUS_VERSION requires CONNECTOR_TOKEN_KEY_PREVIOUS.',
      );
    }
    return keyring;
  }

  const currentVersion = parseVersion('CONNECTOR_TOKEN_KEY_VERSION', versionRaw, 1);
  keyring[currentVersion] = decodeKey('CONNECTOR_TOKEN_KEY', currentKey);

  if (hasPrevious) {
    const previousVersion = hasPreviousVersion
      ? parseVersion('CONNECTOR_TOKEN_KEY_PREVIOUS_VERSION', previousVersionRaw, currentVersion - 1)
      : currentVersion - 1;
    if (previousVersion < 1) {
      throw new Error(
        'CONNECTOR_TOKEN_KEY_PREVIOUS_VERSION must be >= 1 when CONNECTOR_TOKEN_KEY_PREVIOUS is set.',
      );
    }
    if (previousVersion === currentVersion) {
      throw new Error(
        'CONNECTOR_TOKEN_KEY_PREVIOUS_VERSION must differ from CONNECTOR_TOKEN_KEY_VERSION.',
      );
    }
    keyring[previousVersion] = decodeKey('CONNECTOR_TOKEN_KEY_PREVIOUS', previousKey);
  } else if (hasPreviousVersion) {
    throw new Error('CONNECTOR_TOKEN_KEY_PREVIOUS_VERSION requires CONNECTOR_TOKEN_KEY_PREVIOUS.');
  }

  return keyring;
}

/**
 * Canonical AAD for connector secrets:
 * alertlark:connector-token:v1:<connection_id>:<provider>:<token_kind>
 */
export function buildTokenAad(
  connectionId: string,
  provider: string,
  tokenKind: ConnectorTokenKind,
): string {
  if (!connectionId || !provider) {
    throw new Error('connectionId and provider are required for token AAD.');
  }
  return `alertlark:connector-token:v1:${connectionId}:${provider}:${tokenKind}`;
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
  aad: string,
): Promise<string> {
  if (!aad) throw new Error('AAD is required to seal connector secrets.');
  const keyBytes = keyring[version];
  if (!keyBytes) {
    throw new ConnectorCryptoError(
      'missing_key',
      `No connector token key is configured for version ${version}.`,
    );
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
  const ciphertext = await crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv,
      tagLength: TAG_LENGTH_BITS,
      additionalData: new TextEncoder().encode(aad),
    },
    cryptoKey,
    new TextEncoder().encode(plaintext),
  );
  const combined = new Uint8Array(iv.byteLength + ciphertext.byteLength);
  combined.set(iv, 0);
  combined.set(new Uint8Array(ciphertext), iv.byteLength);
  return `v${version}:${bytesToBase64Url(combined)}`;
}

export async function openSecret(sealed: string, keyring: Keyring, aad: string): Promise<string> {
  if (!aad) throw new Error('AAD is required to open connector secrets.');
  const match = /^v([1-9]\d*):([A-Za-z0-9_-]+)$/.exec(sealed);
  if (!match) {
    throw new ConnectorCryptoError('invalid_format', 'Sealed secret has an invalid format.');
  }
  const version = Number(match[1]);
  const keyBytes = keyring[version];
  if (!keyBytes) {
    throw new ConnectorCryptoError(
      'missing_key',
      `No connector token key is configured for version ${version}.`,
    );
  }
  const combined = base64UrlToBytes(match[2]!);
  if (combined.byteLength <= IV_LENGTH + TAG_LENGTH_BYTES) {
    throw new ConnectorCryptoError('invalid_format', 'Sealed secret is truncated.');
  }
  const iv = combined.slice(0, IV_LENGTH);
  const ciphertext = combined.slice(IV_LENGTH);
  let plaintext: ArrayBuffer;
  try {
    const cryptoKey = await crypto.subtle.importKey(
      'raw',
      keyBytes as unknown as BufferSource,
      'AES-GCM',
      false,
      ['decrypt'],
    );
    plaintext = await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv,
        tagLength: TAG_LENGTH_BITS,
        additionalData: new TextEncoder().encode(aad),
      },
      cryptoKey,
      ciphertext,
    );
  } catch {
    throw new ConnectorCryptoError('invalid_ciphertext', 'Token verification failed.');
  }
  return new TextDecoder().decode(plaintext);
}

export function isSealedSecret(value: string): boolean {
  return /^v[1-9]\d*:[A-Za-z0-9_-]+$/.test(value);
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

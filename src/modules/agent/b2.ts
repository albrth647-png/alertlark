import type { Env } from '../shared/env';

// E3 — Backblaze B2 (S3-compatible) with AWS SigV4.
// Credentials live in Worker secrets (B2_APPLICATION_KEY_ID / B2_APPLICATION_KEY);
// the application key must be least-privilege. Only structured_json > 32 KB and
// encrypted vault backups are stored in B2. D1 keeps content/raw_content/payload.

export interface B2Config {
  endpoint: string;
  region: string;
  bucket: string;
  keyId: string;
  appKey: string;
}

export type B2Fetcher = (url: string, init?: RequestInit) => Promise<Response>;

export function getB2Config(env: Env): B2Config | null {
  if (
    !env.B2_ENDPOINT ||
    env.B2_ENDPOINT.trim() === '' ||
    !env.B2_BUCKET ||
    env.B2_BUCKET.trim() === '' ||
    !env.B2_APPLICATION_KEY_ID ||
    env.B2_APPLICATION_KEY_ID.trim() === '' ||
    !env.B2_APPLICATION_KEY ||
    env.B2_APPLICATION_KEY.trim() === ''
  ) {
    return null;
  }
  return {
    endpoint: env.B2_ENDPOINT.trim().replace(/\/$/, ''),
    region: env.B2_REGION?.trim() || 'us-east-1',
    bucket: env.B2_BUCKET.trim(),
    keyId: env.B2_APPLICATION_KEY_ID.trim(),
    appKey: env.B2_APPLICATION_KEY.trim(),
  };
}

function toBytes(input: string | Uint8Array): Uint8Array<ArrayBuffer> {
  if (typeof input === 'string') return new TextEncoder().encode(input);
  const copy = new Uint8Array(input.byteLength);
  copy.set(input);
  return copy;
}

function toHex(bytes: Uint8Array): string {
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function sha256Hex(input: string | Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', toBytes(input));
  return toHex(new Uint8Array(digest));
}

async function hmacSha256(key: Uint8Array, data: string): Promise<Uint8Array<ArrayBuffer>> {
  const keyCopy = new Uint8Array(key.byteLength);
  keyCopy.set(key);
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    keyCopy,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', cryptoKey, toBytes(data));
  const out = new Uint8Array(sig.byteLength);
  out.set(new Uint8Array(sig));
  return out;
}

function encodeKeyPath(key: string): string {
  return key
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

interface SignedRequest {
  url: string;
  headers: Record<string, string>;
  bodyHash: string;
}

export async function signB2Request(
  cfg: B2Config,
  method: string,
  path: string,
  body: string | Uint8Array = '',
  now: Date = new Date(),
): Promise<SignedRequest> {
  const url = new URL(`${cfg.endpoint}${path}`);
  const host = url.host;
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = await sha256Hex(body);
  const signedHeaders = 'host;x-amz-content-sha256;x-amz-date';
  const canonicalHeaders = `host:${host}\nx-amz-content-sha256:${payloadHash}\nx-amz-date:${amzDate}\n`;
  const canonicalRequest = `${method}\n${url.pathname}\n${url.searchParams.toString()}\n${canonicalHeaders}\n${signedHeaders}\n${payloadHash}`;
  const credentialScope = `${dateStamp}/${cfg.region}/s3/aws4_request`;
  const stringToSign = `AWS4-HMAC-SHA256\n${amzDate}\n${credentialScope}\n${await sha256Hex(canonicalRequest)}`;

  const kDate = await hmacSha256(toBytes(`AWS4${cfg.appKey}`), dateStamp);
  const kRegion = await hmacSha256(kDate, cfg.region);
  const kService = await hmacSha256(kRegion, 's3');
  const kSigning = await hmacSha256(kService, 'aws4_request');
  const signature = toHex(await hmacSha256(kSigning, stringToSign));

  const authorization =
    `AWS4-HMAC-SHA256 Credential=${cfg.keyId}/${credentialScope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`;

  return {
    url: `${cfg.endpoint}${path}`,
    headers: {
      Host: host,
      'x-amz-content-sha256': payloadHash,
      'x-amz-date': amzDate,
      Authorization: authorization,
    },
    bodyHash: payloadHash,
  };
}

function objectPath(cfg: B2Config, key: string): string {
  return `/${encodeURIComponent(cfg.bucket)}/${encodeKeyPath(key)}`;
}

export async function b2PutObject(
  cfg: B2Config,
  key: string,
  body: string,
  fetcher: B2Fetcher = fetch,
  now: Date = new Date(),
): Promise<string> {
  const signed = await signB2Request(cfg, 'PUT', objectPath(cfg, key), body, now);
  const response = await fetcher(signed.url, {
    method: 'PUT',
    headers: signed.headers,
    body,
  });
  if (!response.ok) {
    throw new Error(`b2_put_failed:${response.status}`);
  }
  return key;
}

export async function b2GetObject(
  cfg: B2Config,
  key: string,
  fetcher: B2Fetcher = fetch,
  now: Date = new Date(),
): Promise<string> {
  const signed = await signB2Request(cfg, 'GET', objectPath(cfg, key), '', now);
  const response = await fetcher(signed.url, { method: 'GET', headers: signed.headers });
  if (response.status === 404) {
    throw new Error('b2_not_found');
  }
  if (!response.ok) {
    throw new Error(`b2_get_failed:${response.status}`);
  }
  return response.text();
}

export async function b2DeleteObject(
  cfg: B2Config,
  key: string,
  fetcher: B2Fetcher = fetch,
  now: Date = new Date(),
): Promise<void> {
  const signed = await signB2Request(cfg, 'DELETE', objectPath(cfg, key), '', now);
  const response = await fetcher(signed.url, { method: 'DELETE', headers: signed.headers });
  // Deleting a missing object is idempotent for our purposes.
  if (!response.ok && response.status !== 404) {
    throw new Error(`b2_delete_failed:${response.status}`);
  }
}

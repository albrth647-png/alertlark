import type { Env } from '../shared/env';
import { validatePublicUrl } from '../shared/url';
import { DomainError } from '../shared/errors';

// E10 — Push PWA with VAPID (WebCrypto ES256).
// The push body is empty: it only wakes the service worker. Site details are
// fetched from the authenticated API, so no secret or page content is pushed.

export interface VapidConfig {
  publicKey: string;
  privateKeyJwk: JsonWebKey;
  subject: string;
}

export type PushFetcher = (url: string, init?: RequestInit) => Promise<Response>;

export interface AgentPushSubscription {
  id: string;
  endpoint: string;
  p256dh: string;
  auth_secret: string;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlEncodeText(value: string): string {
  return toBase64Url(new TextEncoder().encode(value));
}

export function getVapidConfig(env: Env): VapidConfig | null {
  const publicKey = env.AGENT_VAPID_PUBLIC_KEY?.trim();
  const privateRaw = env.AGENT_VAPID_PRIVATE_KEY?.trim();
  const subject = env.AGENT_VAPID_SUBJECT?.trim();
  if (!publicKey || !privateRaw || !subject) return null;
  let privateKeyJwk: JsonWebKey;
  try {
    privateKeyJwk = JSON.parse(privateRaw) as JsonWebKey;
  } catch {
    return null;
  }
  if (privateKeyJwk.kty !== 'EC' || privateKeyJwk.crv !== 'P-256' || !privateKeyJwk.d) {
    return null;
  }
  return { publicKey, privateKeyJwk, subject };
}

export async function signVapidJwt(
  config: VapidConfig,
  audience: string,
  now: number,
): Promise<string> {
  const header = base64UrlEncodeText(JSON.stringify({ typ: 'JWT', alg: 'ES256' }));
  const payload = base64UrlEncodeText(
    JSON.stringify({
      aud: audience,
      exp: Math.floor(now / 1000) + 12 * 60 * 60,
      sub: config.subject,
    }),
  );
  const signingInput = `${header}.${payload}`;
  const key = await crypto.subtle.importKey(
    'jwk',
    config.privateKeyJwk,
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    key,
    new TextEncoder().encode(signingInput),
  );
  return `${signingInput}.${toBase64Url(new Uint8Array(signature))}`;
}

export async function createVapidAuthorization(
  config: VapidConfig,
  endpoint: string,
  now: number,
): Promise<string> {
  const url = new URL(endpoint);
  const jwt = await signVapidJwt(config, url.origin, now);
  return `vapid t=${jwt}, k=${config.publicKey}`;
}

export function validatePushEndpoint(endpoint: string): string {
  const check = validatePublicUrl(endpoint);
  if (!check.ok || check.url.protocol !== 'https:') {
    throw new DomainError(
      400,
      'invalid_push_endpoint',
      'Push endpoint must be a public HTTPS URL.',
    );
  }
  return check.url.toString();
}

export interface SavePushSubscriptionInput {
  deviceId?: string | null;
  endpoint: string;
  p256dh: string;
  authSecret: string;
  now?: number;
}

export async function saveAgentPushSubscription(
  db: D1Database,
  userId: string,
  input: SavePushSubscriptionInput,
): Promise<{ id: string }> {
  const endpoint = validatePushEndpoint(input.endpoint);
  const p256dh = input.p256dh.trim();
  const authSecret = input.authSecret.trim();
  if (p256dh.length < 16 || p256dh.length > 500) {
    throw new DomainError(400, 'invalid_push_subscription', 'p256dh is invalid.');
  }
  if (authSecret.length < 8 || authSecret.length > 500) {
    throw new DomainError(400, 'invalid_push_subscription', 'auth_secret is invalid.');
  }
  const now = input.now ?? Date.now();
  const id = `push_${crypto.randomUUID()}`;
  // Re-subscribing the same endpoint replaces the old row to avoid duplicates.
  await db.batch([
    db
      .prepare('DELETE FROM agent_push_subscriptions WHERE user_id = ? AND endpoint = ?')
      .bind(userId, endpoint),
    db
      .prepare(
        `INSERT INTO agent_push_subscriptions (
           id, user_id, device_id, endpoint, p256dh, auth_secret, active, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      )
      .bind(id, userId, input.deviceId ?? null, endpoint, p256dh, authSecret, now, now),
  ]);
  return { id };
}

export async function sendAgentPushWake(
  subscription: AgentPushSubscription,
  config: VapidConfig,
  fetcher: PushFetcher = fetch,
  now: number = Date.now(),
): Promise<number> {
  const endpoint = validatePushEndpoint(subscription.endpoint);
  const authorization = await createVapidAuthorization(config, endpoint, now);
  const response = await fetcher(endpoint, {
    method: 'POST',
    headers: {
      Authorization: authorization,
      TTL: '60',
      Urgency: 'high',
      'Content-Length': '0',
    },
  });
  return response.status;
}

export async function listActivePushSubscriptions(
  db: D1Database,
  userId: string,
): Promise<AgentPushSubscription[]> {
  const rows = await db
    .prepare(
      `SELECT id, endpoint, p256dh, auth_secret
         FROM agent_push_subscriptions
        WHERE user_id = ? AND active = 1`,
    )
    .bind(userId)
    .all<AgentPushSubscription>();
  return rows.results;
}

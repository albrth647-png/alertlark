import type { Context } from 'hono';
import type { AppEnv } from '../shared/env';
import { sha256Hex } from '../auth/tokens';

export const ADMIN_COOKIE = 'al_admin';
export const ADMIN_COOKIE_TTL_SECONDS = 12 * 60 * 60;
export const ADMIN_LOGIN_MAX_ATTEMPTS = 5;
export const ADMIN_LOGIN_WINDOW_MS = 15 * 60 * 1000;

interface AttemptRecord {
  count: number;
  resetAt: number;
}

const attempts = new Map<string, AttemptRecord>();

export function resetAdminLoginLimiter(): void {
  attempts.clear();
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let index = 0; index < a.length; index += 1) {
    diff |= a.charCodeAt(index) ^ b.charCodeAt(index);
  }
  return diff === 0;
}

export async function verifyAdminToken(
  provided: string | undefined,
  expected: string | undefined,
): Promise<boolean> {
  if (!provided || !expected) return false;
  const [providedHash, expectedHash] = await Promise.all([
    sha256Hex(provided),
    sha256Hex(expected),
  ]);
  return constantTimeEqual(providedHash, expectedHash);
}

export async function adminSessionValue(adminToken: string | undefined): Promise<string | null> {
  if (!adminToken) return null;
  return sha256Hex(`alertlark-admin-session:${adminToken}`);
}

export async function isAdminAuthenticated(c: Context<AppEnv>): Promise<boolean> {
  const expected = await adminSessionValue(c.env.ADMIN_TOKEN);
  if (!expected) return false;
  const cookieHeader = c.req.header('cookie');
  if (!cookieHeader) return false;
  let provided: string | undefined;
  for (const part of cookieHeader.split(';')) {
    const separator = part.indexOf('=');
    if (separator < 0) continue;
    if (part.slice(0, separator).trim() === ADMIN_COOKIE) {
      provided = part.slice(separator + 1).trim();
      break;
    }
  }
  if (!provided) return false;
  return constantTimeEqual(provided, expected);
}

export function adminClientKey(c: Context<AppEnv>): string {
  const cfIp = c.req.header('cf-connecting-ip');
  if (cfIp) return cfIp.trim().slice(0, 64);
  const forwarded = c.req.header('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0]!.trim().slice(0, 64);
  return 'local';
}

export function checkAdminLoginAllowed(
  key: string,
  now = Date.now(),
): { allowed: boolean; retryAfterSeconds: number } {
  const record = attempts.get(key);
  if (!record) return { allowed: true, retryAfterSeconds: 0 };
  if (record.resetAt <= now) {
    attempts.delete(key);
    return { allowed: true, retryAfterSeconds: 0 };
  }
  if (record.count < ADMIN_LOGIN_MAX_ATTEMPTS) {
    return { allowed: true, retryAfterSeconds: 0 };
  }
  return {
    allowed: false,
    retryAfterSeconds: Math.max(1, Math.ceil((record.resetAt - now) / 1000)),
  };
}

export function recordAdminLoginFailure(key: string, now = Date.now()): void {
  const existing = attempts.get(key);
  if (!existing || existing.resetAt <= now) {
    attempts.set(key, { count: 1, resetAt: now + ADMIN_LOGIN_WINDOW_MS });
  } else {
    existing.count += 1;
  }
  if (attempts.size > 1000) {
    for (const [entryKey, record] of attempts) {
      if (record.resetAt <= now) attempts.delete(entryKey);
    }
  }
}

export function clearAdminLoginFailures(key: string): void {
  attempts.delete(key);
}

export function setAdminCookie(c: Context<AppEnv>, value: string): void {
  c.header(
    'Set-Cookie',
    `${ADMIN_COOKIE}=${value}; Path=/admin; HttpOnly; Secure; SameSite=Strict; Max-Age=${ADMIN_COOKIE_TTL_SECONDS}`,
    { append: true },
  );
}

export function clearAdminCookie(c: Context<AppEnv>): void {
  c.header(
    'Set-Cookie',
    `${ADMIN_COOKIE}=; Path=/admin; HttpOnly; Secure; SameSite=Strict; Max-Age=0`,
    { append: true },
  );
}

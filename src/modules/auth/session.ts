import type { Context } from 'hono';
import type { AppEnv } from '../shared/env';
import { generateToken, sha256Hex } from './tokens';

export const SESSION_COOKIE = 'al_session';
export const STATE_COOKIE = 'al_oauth_state';
export const SESSION_TTL_SECONDS = 14 * 24 * 60 * 60;
export const STATE_TTL_SECONDS = 10 * 60;

export interface SessionUser {
  id: string;
  github_id: string;
  github_login: string;
  email: string | null;
  plan: string;
}

export function readCookie(header: string | undefined, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const separator = part.indexOf('=');
    if (separator < 0) continue;
    const key = part.slice(0, separator).trim();
    if (key !== name) continue;
    const raw = part.slice(separator + 1).trim();
    try {
      return decodeURIComponent(raw);
    } catch {
      return raw;
    }
  }
  return undefined;
}

export function setStateCookie(c: Context<AppEnv>, stateHash: string): void {
  c.header(
    'Set-Cookie',
    `${STATE_COOKIE}=${stateHash}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${STATE_TTL_SECONDS}`,
    { append: true },
  );
}

export function clearStateCookie(c: Context<AppEnv>): void {
  c.header('Set-Cookie', `${STATE_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`, {
    append: true,
  });
}

export function setSessionCookie(c: Context<AppEnv>, token: string): void {
  c.header(
    'Set-Cookie',
    `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_TTL_SECONDS}`,
    { append: true },
  );
}

export function clearSessionCookie(c: Context<AppEnv>): void {
  c.header('Set-Cookie', `${SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`, {
    append: true,
  });
}

export async function createSession(
  db: D1Database,
  userId: string,
  now = Date.now(),
): Promise<{ token: string; expiresAt: number }> {
  const token = generateToken(32);
  const tokenHash = await sha256Hex(token);
  const expiresAt = now + SESSION_TTL_SECONDS * 1000;
  await db
    .prepare(
      'INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)',
    )
    .bind(`ses_${crypto.randomUUID()}`, userId, tokenHash, expiresAt, now)
    .run();
  return { token, expiresAt };
}

export async function revokeSession(
  db: D1Database,
  token: string,
  now = Date.now(),
): Promise<void> {
  const tokenHash = await sha256Hex(token);
  await db
    .prepare('UPDATE sessions SET revoked_at = ? WHERE token_hash = ? AND revoked_at IS NULL')
    .bind(now, tokenHash)
    .run();
}

export async function getSessionUser(
  db: D1Database,
  token: string,
  now = Date.now(),
): Promise<SessionUser | null> {
  if (!token) return null;
  const tokenHash = await sha256Hex(token);
  const row = await db
    .prepare(
      `SELECT u.id, u.github_id, u.github_login, u.email, u.plan
         FROM sessions s
         JOIN users u ON u.id = s.user_id
        WHERE s.token_hash = ?
          AND s.revoked_at IS NULL
          AND s.expires_at > ?
          AND u.deleted_at IS NULL`,
    )
    .bind(tokenHash, now)
    .first<SessionUser>();
  return row ?? null;
}

export async function getRequestUser(
  c: Context<AppEnv>,
  now = Date.now(),
): Promise<SessionUser | null> {
  const token = readCookie(c.req.header('cookie'), SESSION_COOKIE);
  return token ? getSessionUser(c.env.DB, token, now) : null;
}

export function parseBetaAllowlist(value: string | undefined): string[] {
  return (value ?? '')
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter((email) => email.length > 0);
}

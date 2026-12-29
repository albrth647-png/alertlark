import type { Context } from 'hono';
import type { AppEnv } from './env';
import { jsonError } from './http';
import { escapeHtml } from './html';
import { sha256Hex } from './tokens';

export interface RateLimitRule {
  limit: number;
  windowMs: number;
}

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfterSeconds: number;
  resetAt: number;
}

// Anti-abuse limits. Keys are scoped per IP or per authenticated user/API key.
export const RATE_LIMITS = {
  waitlist: { limit: 10, windowMs: 10 * 60 * 1000 },
  login: { limit: 20, windowMs: 10 * 60 * 1000 },
  order: { limit: 8, windowMs: 10 * 60 * 1000 },
  api: { limit: 60, windowMs: 60 * 1000 },
  feed: { limit: 60, windowMs: 60 * 1000 },
  export: { limit: 30, windowMs: 60 * 1000 },
  agent_approval_send: { limit: 5, windowMs: 10 * 60 * 1000 },
  agent_approval_verify: { limit: 10, windowMs: 10 * 60 * 1000 },
} satisfies Record<string, RateLimitRule>;

export type RateLimitScope = keyof typeof RATE_LIMITS;

export function clientIp(c: Context<AppEnv>): string {
  const cfIp = c.req.header('cf-connecting-ip');
  if (cfIp && cfIp.trim().length > 0) return cfIp.trim().slice(0, 64);
  const forwarded = c.req.header('x-forwarded-for');
  if (forwarded && forwarded.trim().length > 0) {
    return forwarded.split(',')[0]!.trim().slice(0, 64);
  }
  return 'local';
}

export async function consumeRateLimit(
  db: D1Database,
  scope: RateLimitScope,
  key: string,
  now = Date.now(),
): Promise<RateLimitResult> {
  const rule = RATE_LIMITS[scope];
  const windowStart = Math.floor(now / rule.windowMs) * rule.windowMs;
  const resetAt = windowStart + rule.windowMs;
  // Never store raw IP addresses or user ids: hash the bucket key before D1.
  const keyHash = await sha256Hex(`${scope}:${key}`);
  const bucket = `${scope}:${keyHash}`.slice(0, 200);
  const row = await db
    .prepare(
      `INSERT INTO rate_limits (bucket_key, window_start, count, expires_at)
       VALUES (?, ?, 1, ?)
       ON CONFLICT(bucket_key, window_start) DO UPDATE SET count = count + 1
       RETURNING count`,
    )
    .bind(bucket, windowStart, resetAt)
    .first<{ count: number }>();
  const count = row?.count ?? 1;
  const allowed = count <= rule.limit;
  return {
    allowed,
    limit: rule.limit,
    remaining: Math.max(0, rule.limit - count),
    retryAfterSeconds: allowed ? 0 : Math.max(1, Math.ceil((resetAt - now) / 1000)),
    resetAt,
  };
}

export function applyRateLimitHeaders(c: Context<AppEnv>, result: RateLimitResult): void {
  c.header('RateLimit-Limit', String(result.limit));
  c.header('RateLimit-Remaining', String(result.remaining));
  c.header('RateLimit-Reset', String(Math.ceil(result.resetAt / 1000)));
  if (!result.allowed) {
    c.header('Retry-After', String(result.retryAfterSeconds));
  }
}

export async function checkRateLimit(
  c: Context<AppEnv>,
  scope: RateLimitScope,
  key: string,
  now = Date.now(),
): Promise<RateLimitResult> {
  const result = await consumeRateLimit(c.env.DB, scope, key, now);
  applyRateLimitHeaders(c, result);
  return result;
}

export function rateLimitedJson(c: Context<AppEnv>, result: RateLimitResult): Response {
  applyRateLimitHeaders(c, result);
  return jsonError(c, 429, 'rate_limited', 'Too many requests. Try again later.');
}

export function rateLimitedHtml(
  c: Context<AppEnv>,
  result: RateLimitResult,
  title = 'Too many requests',
): Response {
  applyRateLimitHeaders(c, result);
  c.header('Cache-Control', 'no-store');
  return c.html(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(title)} — AlertLark</title><link rel="stylesheet" href="/assets/app.css"></head><body><a class="skip-link" href="#main">Skip to content</a><main id="main" class="container section"><h1>${escapeHtml(title)}</h1><p>Try again in ${result.retryAfterSeconds} seconds.</p><p><a href="/">Back to AlertLark</a></p></main></body></html>`,
    429,
  );
}

export async function cleanupRateLimits(db: D1Database, now = Date.now()): Promise<number> {
  const result = await db.prepare('DELETE FROM rate_limits WHERE expires_at <= ?').bind(now).run();
  return result.meta?.changes ?? 0;
}

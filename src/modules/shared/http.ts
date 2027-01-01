import type { Context } from 'hono';
import type { MiddlewareHandler } from 'hono';
import type { AppEnv } from './env';
import { log } from './log';

const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  "form-action 'self'",
  "base-uri 'self'",
  "frame-ancestors 'none'",
].join('; ');

export function safeLogPath(path: string): string {
  // Evidence Report, Change Feed and WACZ export tokens are credentials and must never be written to logs.
  if (path.startsWith('/r/')) return '/r/[redacted]';
  if (path.startsWith('/feeds/')) return '/feeds/[redacted]';
  if (path.startsWith('/exports/')) return '/exports/[redacted]';
  return path.slice(0, 300);
}

export const securityHeaders: MiddlewareHandler<AppEnv> = async (c, next) => {
  const requestId = crypto.randomUUID();
  c.set('requestId', requestId);
  const startedAt = Date.now();
  await next();
  const durationMs = Date.now() - startedAt;

  log('info', 'http.request', {
    request_id: requestId,
    method: c.req.method,
    path: safeLogPath(c.req.path),
    status: c.res.status,
    duration_ms: durationMs,
  });

  c.header('X-Request-Id', requestId);
  c.header('Content-Security-Policy', CONTENT_SECURITY_POLICY);
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('X-Frame-Options', 'DENY');
  if (
    !c.req.path.startsWith('/r/') &&
    !c.req.path.startsWith('/feeds/') &&
    !c.req.path.startsWith('/exports/')
  ) {
    c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
  }
  c.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  c.header('Cross-Origin-Opener-Policy', 'same-origin');

  if (new URL(c.req.url).protocol === 'https:') {
    c.header('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
};

export type ErrorStatus = 400 | 401 | 403 | 404 | 409 | 413 | 415 | 422 | 429 | 500 | 503;

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function protectedFromCsrf(path: string): boolean {
  return (
    path === '/app' ||
    path.startsWith('/app/') ||
    path === '/auth/logout' ||
    path.startsWith('/api/v1/api-keys') ||
    path.startsWith('/admin')
  );
}

function allowedOrigins(c: Context<AppEnv>): Set<string> {
  const origins = new Set<string>();
  try {
    origins.add(new URL(c.req.url).origin);
  } catch {
    // Ignore malformed request URLs.
  }
  if (c.env.APP_URL) {
    try {
      origins.add(new URL(c.env.APP_URL).origin);
    } catch {
      // Ignore malformed APP_URL.
    }
  }
  return origins;
}

export const csrfProtection: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (MUTATING_METHODS.has(c.req.method.toUpperCase()) && protectedFromCsrf(c.req.path)) {
    const fetchSite = (c.req.header('sec-fetch-site') ?? '').toLowerCase();
    const origin = c.req.header('origin');
    let blocked = fetchSite === 'cross-site';
    if (!blocked && origin !== undefined) {
      let valid = false;
      if (origin !== 'null') {
        try {
          valid = allowedOrigins(c).has(new URL(origin).origin);
        } catch {
          valid = false;
        }
      }
      blocked = !valid;
    }
    if (blocked) {
      c.header('Cache-Control', 'no-store');
      return c.text('Cross-site request blocked.', 403);
    }
  }
  await next();
};

const DEFAULT_AGENT_CORS_ORIGINS = new Set([
  'http://tauri.localhost',
  'https://tauri.localhost',
  'tauri://localhost',
]);

function agentCorsOrigins(c: Context<AppEnv>): Set<string> {
  const origins = new Set(DEFAULT_AGENT_CORS_ORIGINS);
  const configured = c.env.AGENT_CORS_ORIGINS;
  if (configured) {
    for (const origin of configured.split(',')) {
      const trimmed = origin.trim();
      if (trimmed) origins.add(trimmed);
    }
  }
  return origins;
}

export const agentCors: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (!c.req.path.startsWith('/api/v1/agent/')) {
    await next();
    return;
  }
  const origin = c.req.header('origin');
  const allowed = Boolean(origin && agentCorsOrigins(c).has(origin));
  const allowMethods = 'GET, POST, PUT, PATCH, DELETE, OPTIONS';
  const allowHeaders = 'authorization, content-type';

  if (c.req.method.toUpperCase() === 'OPTIONS') {
    c.header('Cache-Control', 'no-store');
    if (!origin || !allowed) {
      return c.text('Forbidden', 403);
    }
    c.header('Access-Control-Allow-Origin', origin);
    c.header('Access-Control-Allow-Methods', allowMethods);
    c.header('Access-Control-Allow-Headers', allowHeaders);
    c.header('Access-Control-Max-Age', '600');
    c.header('Vary', 'Origin');
    return c.body(null, 204);
  }

  await next();
  if (origin && allowed) {
    c.header('Access-Control-Allow-Origin', origin);
    c.header('Access-Control-Allow-Methods', allowMethods);
    c.header('Access-Control-Allow-Headers', allowHeaders);
    c.header('Vary', 'Origin');
  }
};

export function jsonError(
  c: Context<AppEnv>,
  status: ErrorStatus,
  code: string,
  message: string,
): Response {
  c.header('Cache-Control', 'no-store');
  return c.json({ error: { code, message } }, status);
}

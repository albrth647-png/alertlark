import type { Context } from 'hono';
import type { AppEnv } from '../shared/env';
import { jsonError } from '../shared/http';
import { log } from '../shared/log';
import { waitlistSchema } from '../shared/validation';
import { checkRateLimit, clientIp, rateLimitedHtml, rateLimitedJson } from '../shared/rate-limit';

const MAX_BODY_BYTES = 16 * 1024;

function formRedirect(c: Context<AppEnv>, state: 'joined' | 'error'): Response {
  return c.redirect(`/?waitlist=${state}#waitlist`, 303);
}

async function parseBody(
  c: Context<AppEnv>,
  isJson: boolean,
): Promise<Record<string, unknown> | null> {
  const raw = await c.req.text();
  if (raw.length > MAX_BODY_BYTES) return null;

  if (isJson) {
    try {
      const parsed: unknown = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
      return {};
    } catch {
      return {};
    }
  }

  const params = new URLSearchParams(raw);
  const data: Record<string, unknown> = {};
  for (const [key, value] of params) {
    data[key] = value;
  }
  return data;
}

export async function handleWaitlist(c: Context<AppEnv>): Promise<Response> {
  const contentType = (c.req.header('content-type') ?? '').toLowerCase();
  const isJson = contentType.includes('application/json');
  const isForm = contentType.includes('application/x-www-form-urlencoded');

  if (!isJson && !isForm) {
    return jsonError(c, 415, 'unsupported_media_type', 'Use form encoding or JSON.');
  }

  const limit = await checkRateLimit(c, 'waitlist', clientIp(c));
  if (!limit.allowed) {
    return isJson ? rateLimitedJson(c, limit) : rateLimitedHtml(c, limit);
  }

  const contentLength = Number(c.req.header('content-length') ?? '0');
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    return jsonError(c, 413, 'payload_too_large', 'Request body is too large.');
  }

  const body = await parseBody(c, isJson);
  if (body === null) {
    return jsonError(c, 413, 'payload_too_large', 'Request body is too large.');
  }

  const parsed = waitlistSchema.safeParse(body);
  if (!parsed.success) {
    if (isJson) {
      const message = parsed.error.issues[0]?.message ?? 'Invalid waitlist submission.';
      return jsonError(c, 400, 'invalid_waitlist', message);
    }
    return formRedirect(c, 'error');
  }

  const input = parsed.data;

  // Honeypot: silently accept without storing anything.
  if (typeof input.website === 'string' && input.website.trim().length > 0) {
    return isJson ? c.json({ data: { ok: true } }) : formRedirect(c, 'joined');
  }

  const now = Date.now();
  const id = `wl_${crypto.randomUUID()}`;
  const source = input.source ?? 'landing';

  try {
    await c.env.DB.prepare(
      `INSERT INTO waitlist
        (id, email, role, client_count, current_tool, main_pain, willingness_to_pay, source, consent_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(email) DO UPDATE SET
         role = excluded.role,
         client_count = excluded.client_count,
         current_tool = excluded.current_tool,
         main_pain = excluded.main_pain,
         willingness_to_pay = excluded.willingness_to_pay,
         source = excluded.source,
         consent_at = excluded.consent_at`,
    )
      .bind(
        id,
        input.email,
        input.role,
        input.client_count ?? null,
        input.current_tool ?? null,
        input.main_pain,
        input.willingness_to_pay,
        source,
        now,
        now,
      )
      .run();

    log('info', 'waitlist.joined', { role: input.role, source });
  } catch (error) {
    log('error', 'waitlist.store_failed', {
      error: error instanceof Error ? error.name : 'unknown',
    });
    if (isJson) {
      return jsonError(c, 500, 'waitlist_unavailable', 'Could not save your request. Try again.');
    }
    return formRedirect(c, 'error');
  }

  if (isJson) {
    return c.json({ data: { ok: true } });
  }
  return formRedirect(c, 'joined');
}

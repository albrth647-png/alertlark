import type { Context } from 'hono';
import type { AppEnv } from '../shared/env';
import { jsonError } from '../shared/http';
import { log } from '../shared/log';
import { webBotAuthEnabled, getWebBotAuthJwks } from './service';
import { signRequest } from './signing';

export async function handleWebBotAuthWellKnown(c: Context<AppEnv>): Promise<Response> {
  if (!webBotAuthEnabled(c.env)) {
    c.header('Cache-Control', 'no-store');
    return jsonError(c, 404, 'not_found', 'Resource not found.');
  }
  const jwks = await getWebBotAuthJwks(c.env);
  if (jwks.keys.length === 0) {
    c.header('Cache-Control', 'no-store');
    return jsonError(c, 404, 'not_found', 'No signing key configured.');
  }
  c.header('Content-Type', 'application/http-message-signatures-directory+json');
  c.header('Cache-Control', 'public, max-age=86400');
  return c.body(JSON.stringify(jwks));
}

export async function handleWebBotAuthSignApi(c: Context<AppEnv>): Promise<Response> {
  if (!webBotAuthEnabled(c.env)) {
    return jsonError(c, 404, 'not_found', 'Resource not found.');
  }

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return jsonError(c, 400, 'invalid_json', 'Body must be valid JSON.');
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return jsonError(c, 400, 'invalid_json', 'Body must be a JSON object.');
  }

  const record = body as Record<string, unknown>;
  const targetUrl = typeof record.target_url === 'string' ? record.target_url : '';
  if (!targetUrl) {
    return jsonError(c, 400, 'invalid_target_url', 'target_url is required.');
  }

  // Validate URL
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(targetUrl);
  } catch {
    return jsonError(c, 400, 'invalid_target_url', 'target_url must be a valid URL.');
  }
  if (parsedUrl.protocol !== 'https:') {
    return jsonError(c, 400, 'invalid_target_url', 'target_url must use HTTPS.');
  }

  const signatureAgentUrl = c.env.APP_URL ?? 'https://alertlark.relvidra.workers.dev';
  const result = await signRequest(c.env, targetUrl, signatureAgentUrl);
  if (!result) {
    log('warn', 'webbotauth.sign_failed', {
      request_id: c.get('requestId'),
      target_url: targetUrl,
    });
    return jsonError(c, 500, 'signing_failed', 'Failed to sign request.');
  }

  log('info', 'webbotauth.signed', {
    request_id: c.get('requestId'),
    target_url: targetUrl,
    key_id: c.env.WEB_BOT_AUTH_KEY_ID,
  });

  c.header('Cache-Control', 'no-store');
  return c.json({ data: result });
}

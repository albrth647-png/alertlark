import type { Context } from 'hono';
import type { AppEnv } from '../shared/env';
import { jsonError } from '../shared/http';
import { createApiKey, listApiKeys, revokeApiKey } from '../auth/api-keys';

function userId(c: Context<AppEnv>): string {
  return c.get('apiUserId') ?? '';
}

export async function handleCreateApiKey(c: Context<AppEnv>): Promise<Response> {
  const user = userId(c);
  let body: unknown = {};
  try {
    const text = await c.req.text();
    if (text.trim().length > 0) body = JSON.parse(text);
  } catch {
    return jsonError(c, 400, 'invalid_json', 'The request body must be valid JSON.');
  }
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return jsonError(c, 400, 'invalid_body', 'The request body must be a JSON object.');
  }
  const labelRaw = (body as Record<string, unknown>).label;
  const label =
    typeof labelRaw === 'string' && labelRaw.trim().length > 0
      ? labelRaw.trim().slice(0, 100)
      : null;
  if (labelRaw !== undefined && labelRaw !== null && typeof labelRaw !== 'string') {
    return jsonError(c, 400, 'invalid_field', 'label must be a string.');
  }

  const created = await createApiKey(c.env.DB, user, label, Date.now());
  c.header('Cache-Control', 'no-store');
  return c.json(
    {
      data: {
        id: created.id,
        prefix: created.prefix,
        label: created.label,
        key: created.key,
        created_at: created.created_at,
      },
    },
    201,
  );
}

export async function handleListApiKeys(c: Context<AppEnv>): Promise<Response> {
  const keys = await listApiKeys(c.env.DB, userId(c));
  c.header('Cache-Control', 'no-store');
  return c.json({ data: keys });
}

export async function handleRevokeApiKey(c: Context<AppEnv>): Promise<Response> {
  const keyId = c.req.param('id') ?? '';
  const revoked = await revokeApiKey(c.env.DB, userId(c), keyId, Date.now());
  if (!revoked) {
    return jsonError(c, 404, 'not_found', 'API key not found.');
  }
  c.header('Cache-Control', 'no-store');
  return c.body(null, 204);
}

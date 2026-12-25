import type { MiddlewareHandler } from 'hono';
import type { AppEnv } from '../shared/env';
import { jsonError } from '../shared/http';
import { getRequestUser } from '../auth/session';
import { authenticateApiKey } from '../auth/api-keys';
import { checkRateLimit, rateLimitedJson } from '../shared/rate-limit';

export const requireSession: MiddlewareHandler<AppEnv> = async (c, next) => {
  const user = await getRequestUser(c);
  if (!user) {
    return jsonError(c, 401, 'unauthorized', 'Authentication is required.');
  }
  c.set('apiUserId', user.id);
  await next();
};

export const requireApiKey: MiddlewareHandler<AppEnv> = async (c, next) => {
  const authorization = c.req.header('authorization') ?? '';
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    return jsonError(c, 401, 'unauthorized', 'A Bearer API key is required.');
  }
  const token = match[1]!;
  const result = await authenticateApiKey(c.env.DB, token.trim(), Date.now());
  if (!result) {
    return jsonError(c, 401, 'unauthorized', 'The API key is invalid or revoked.');
  }
  const limit = await checkRateLimit(c, 'api', result.userId);
  if (!limit.allowed) {
    return rateLimitedJson(c, limit);
  }
  c.set('apiUserId', result.userId);
  c.set('apiKeyId', result.keyId);
  await next();
};

import type { Context } from 'hono';
import type { AppEnv } from '../shared/env';
import { DomainError } from '../shared/errors';
import { jsonError } from '../shared/http';
import { activateOrder, listOrders } from '../billing/service';
import { verifyAdminToken } from '../admin/auth';

async function parseJsonBody(c: Context<AppEnv>): Promise<unknown | null> {
  try {
    const text = await c.req.text();
    if (text.trim().length === 0) return {};
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function domainError(c: Context<AppEnv>, error: unknown): Response | null {
  if (error instanceof DomainError) {
    return jsonError(
      c,
      error.status as 400 | 401 | 403 | 404 | 409 | 413 | 415 | 422 | 500 | 503,
      error.code,
      error.message,
    );
  }
  return null;
}

export async function handleListOrdersApi(c: Context<AppEnv>): Promise<Response> {
  const userId = c.get('apiUserId') ?? '';
  const orders = await listOrders(c.env.DB, userId);
  c.header('Cache-Control', 'no-store');
  return c.json({ data: orders });
}

export async function handleActivateOrderApi(c: Context<AppEnv>): Promise<Response> {
  if (!c.env.ADMIN_TOKEN) {
    return jsonError(c, 503, 'admin_unavailable', 'Admin access is not configured.');
  }
  const adminToken = c.req.header('x-admin-token');
  const valid = await verifyAdminToken(adminToken, c.env.ADMIN_TOKEN);
  if (!valid) {
    return jsonError(c, 401, 'unauthorized', 'Admin token is required.');
  }
  const orderId = c.req.param('id') ?? '';
  const body = await parseJsonBody(c);
  if (body === null) {
    return jsonError(c, 400, 'invalid_json', 'The request body must be valid JSON.');
  }
  const value = (body ?? {}) as Record<string, unknown>;
  const txHash = typeof value.tx_hash === 'string' ? value.tx_hash : '';
  try {
    const order = await activateOrder(c.env.DB, orderId, txHash, Date.now());
    c.header('Cache-Control', 'no-store');
    return c.json({ data: order });
  } catch (error) {
    const response = domainError(c, error);
    if (response) return response;
    throw error;
  }
}

import type { Context } from 'hono';
import type { AppEnv } from '../shared/env';
import { listOrders } from '../billing/service';

export async function handleListOrdersApi(c: Context<AppEnv>): Promise<Response> {
  const userId = c.get('apiUserId') ?? '';
  const orders = await listOrders(c.env.DB, userId);
  c.header('Cache-Control', 'no-store');
  return c.json({ data: orders });
}

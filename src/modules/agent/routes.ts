import type { Context, MiddlewareHandler } from 'hono';
import type { AppEnv } from '../shared/env';
import { jsonError } from '../shared/http';
import { agentReaderBetaAllowed, agentReaderEnabled } from './registry';
import { recordAgentHeartbeat } from './heartbeat';

// E1 — Every agent reader route is behind this gate. When AGENT_READER_ENABLED
// is false the routes behave as not found (404). When enabled, only users in
// AGENT_READER_BETA_USER_IDS (or any user when the allowlist is empty) pass.

export const requireAgentReader: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (!agentReaderEnabled(c.env)) {
    return jsonError(c, 404, 'not_found', 'Resource not found.');
  }
  const userId = c.get('apiUserId');
  if (!agentReaderBetaAllowed(c.env, userId)) {
    return jsonError(c, 403, 'forbidden', 'Agent reader access is required.');
  }
  await next();
};

export async function handleAgentHeartbeatApi(c: Context<AppEnv>): Promise<Response> {
  const userId = c.get('apiUserId');
  if (!userId) return jsonError(c, 401, 'unauthorized', 'Authentication is required.');
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return jsonError(c, 400, 'invalid_json', 'Body must be valid JSON.');
  }
  const deviceId =
    body &&
    typeof body === 'object' &&
    typeof (body as { device_id?: unknown }).device_id === 'string'
      ? (body as { device_id: string }).device_id
      : '';
  if (!deviceId) return jsonError(c, 400, 'invalid_device', 'device_id is required.');

  const device = await c.env.DB.prepare(
    'SELECT user_id FROM agent_devices WHERE id = ? AND revoked_at IS NULL',
  )
    .bind(deviceId)
    .first<{ user_id: string }>();
  if (!device || device.user_id !== userId) {
    return jsonError(c, 404, 'not_found', 'Device not found.');
  }

  const result = await recordAgentHeartbeat(c.env.DB, deviceId, Date.now());
  return c.json({ ok: true, wrote: result.wrote, status: result.status });
}

export async function handleAgentJobsApi(c: Context<AppEnv>): Promise<Response> {
  const userId = c.get('apiUserId');
  if (!userId) return jsonError(c, 401, 'unauthorized', 'Authentication is required.');
  const rows = await c.env.DB.prepare(
    `SELECT id, monitor_id, device_id, status, scheduled_for, attempts
       FROM agent_jobs
      WHERE user_id = ?
      ORDER BY scheduled_for ASC
      LIMIT 50`,
  )
    .bind(userId)
    .all<{
      id: string;
      monitor_id: string | null;
      device_id: string | null;
      status: string;
      scheduled_for: number;
      attempts: number;
    }>();
  return c.json({ jobs: rows.results });
}

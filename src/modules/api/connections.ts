import type { Context } from 'hono';
import type { AppEnv } from '../shared/env';
import { DomainError } from '../shared/errors';
import { jsonError } from '../shared/http';
import { parseKeyringFromEnv } from '../connectors/crypto';
import { getAdapter } from '../connectors/adapters';
import type { Fetcher } from '../checker/fetch';
import {
  deleteConnection,
  getConnection,
  listConnections,
  type ConnectionRow,
} from '../connectors/service';
import { connectorsEnabled, connectorsBetaAllowed, providerEnabled } from '../connectors/registry';

function userId(c: Context<AppEnv>): string {
  return c.get('apiUserId') ?? '';
}

function connectorsGuard(c: Context<AppEnv>, userIdValue: string): Response | null {
  if (!connectorsEnabled(c.env) || !connectorsBetaAllowed(c.env, userIdValue)) {
    return jsonError(c, 403, 'connectors_disabled', 'Connectors are disabled.');
  }
  return null;
}

function keyringFromEnv(c: Context<AppEnv>) {
  return parseKeyringFromEnv(
    c.env.CONNECTOR_TOKEN_KEY,
    c.env.CONNECTOR_TOKEN_KEY_PREVIOUS,
    c.env.CONNECTOR_TOKEN_KEY_VERSION,
  );
}

function toSafeConnection(conn: ConnectionRow): Record<string, unknown> {
  const { access_token_enc: _a, refresh_token_enc: _r, client_secret_enc: _s, ...rest } = conn;
  return rest;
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

export async function handleListConnectionsApi(c: Context<AppEnv>): Promise<Response> {
  const uid = userId(c);
  const guard = connectorsGuard(c, uid);
  if (guard) return guard;
  const connections = await listConnections(c.env.DB, uid, c.env);
  c.header('Cache-Control', 'no-store');
  return c.json({ data: connections.map(toSafeConnection) });
}

export async function handleGetConnectionApi(c: Context<AppEnv>): Promise<Response> {
  const uid = userId(c);
  const guard = connectorsGuard(c, uid);
  if (guard) return guard;
  const id = c.req.param('id') ?? '';
  const conn = await getConnection(c.env.DB, uid, id, c.env);
  if (!conn) {
    return jsonError(c, 404, 'not_found', 'Connection not found.');
  }
  c.header('Cache-Control', 'no-store');
  return c.json({ data: toSafeConnection(conn) });
}

export async function handleDeleteConnectionApi(c: Context<AppEnv>): Promise<Response> {
  const uid = userId(c);
  const guard = connectorsGuard(c, uid);
  if (guard) return guard;
  const id = c.req.param('id') ?? '';
  try {
    const deleted = await deleteConnection(c.env.DB, uid, id, Date.now(), c.env);
    if (!deleted) {
      return jsonError(c, 404, 'not_found', 'Connection not found.');
    }
  } catch (error) {
    const response = domainError(c, error);
    if (response) return response;
    throw error;
  }
  c.header('Cache-Control', 'no-store');
  return c.body(null, 204);
}

export async function handleListConnectionResourcesApi(c: Context<AppEnv>): Promise<Response> {
  const uid = userId(c);
  const guard = connectorsGuard(c, uid);
  if (guard) return guard;
  const id = c.req.param('id') ?? '';
  const conn = await getConnection(c.env.DB, uid, id, c.env);
  if (!conn) {
    return jsonError(c, 404, 'not_found', 'Connection not found.');
  }
  if (!providerEnabled(c.env, conn.provider)) {
    return jsonError(c, 403, 'provider_disabled', 'Provider is disabled.');
  }
  const adapter = getAdapter(conn.provider);
  if (!adapter) {
    return jsonError(c, 400, 'unsupported_provider', 'No adapter for this provider.');
  }
  const keyring = keyringFromEnv(c);
  if (Object.keys(keyring).length === 0) {
    return jsonError(c, 503, 'not_configured', 'Connector token key is not configured.');
  }
  const fetcher: Fetcher = (url, init) => fetch(url, init);
  try {
    const resources = await adapter.listResources(conn, keyring, fetcher);
    c.header('Cache-Control', 'no-store');
    return c.json({ data: resources });
  } catch (error) {
    const response = domainError(c, error);
    if (response) return response;
    return jsonError(c, 500, 'provider_error', 'Could not list resources.');
  }
}

export async function handleGetConnectionUsageApi(c: Context<AppEnv>): Promise<Response> {
  const uid = userId(c);
  const guard = connectorsGuard(c, uid);
  if (guard) return guard;
  const id = c.req.param('id') ?? '';
  const conn = await getConnection(c.env.DB, uid, id, c.env);
  if (!conn) {
    return jsonError(c, 404, 'not_found', 'Connection not found.');
  }
  const result = await c.env.DB.prepare(
    `SELECT day_start_at, provider, api_calls, api_errors, api_rate_limited, snapshot_bytes, updated_at
       FROM connector_usage_daily WHERE connection_id = ? ORDER BY day_start_at DESC LIMIT 30`,
  )
    .bind(id)
    .all<Record<string, unknown>>();
  c.header('Cache-Control', 'no-store');
  return c.json({ data: result.results });
}

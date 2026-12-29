import type { Context } from 'hono';
import type { AppEnv } from '../shared/env';
import { DomainError } from '../shared/errors';
import { jsonError } from '../shared/http';
import { writeAuditLog } from '../shared/audit';
import { getRequestUser } from '../auth/session';
import { checkRateLimit, rateLimitedJson } from '../shared/rate-limit';
import {
  buildDataExport,
  buildEventsCsv,
  buildMonitorsCsv,
  parseDataExportPagination,
  serializeDataExport,
  type DataExportPagination,
} from '../account/data-export';

async function requestUserId(c: Context<AppEnv>): Promise<string | null> {
  const apiUserId = c.get('apiUserId');
  if (apiUserId) return apiUserId;
  const user = await getRequestUser(c);
  return user?.id ?? null;
}

function exportFailure(c: Context<AppEnv>, error: unknown): Response {
  if (error instanceof DomainError) {
    return jsonError(
      c,
      error.status as 400 | 401 | 403 | 404 | 409 | 413 | 415 | 422 | 500 | 503,
      error.code,
      error.message,
    );
  }
  throw error;
}

function setDownloadHeaders(c: Context<AppEnv>, contentType: string, filename: string): void {
  c.header('Cache-Control', 'no-store');
  c.header('Pragma', 'no-cache');
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('X-Robots-Tag', 'noindex, nofollow');
  c.header('Referrer-Policy', 'no-referrer');
  c.header('Content-Type', contentType);
  c.header('Content-Disposition', `attachment; filename="${filename}"`);
}

function parsePaginationQuery(c: Context<AppEnv>): DataExportPagination {
  return parseDataExportPagination({
    limit: c.req.query('limit'),
    offset: c.req.query('offset'),
  });
}

async function authenticateForExport(c: Context<AppEnv>): Promise<string | Response> {
  c.header('Cache-Control', 'no-store');
  const userId = await requestUserId(c);
  if (!userId) {
    return jsonError(c, 401, 'unauthorized', 'Authentication is required.');
  }
  const rate = await checkRateLimit(c, 'export', userId, Date.now());
  if (!rate.allowed) {
    return rateLimitedJson(c, rate);
  }
  return userId;
}

export async function handleExportDataJson(c: Context<AppEnv>): Promise<Response> {
  const auth = await authenticateForExport(c);
  if (auth instanceof Response) return auth;
  const userId = auth;
  const now = Date.now();
  try {
    const pagination = parsePaginationQuery(c);
    const data = await buildDataExport(c.env.DB, userId, {
      now,
      limit: pagination.limit,
      offset: pagination.offset,
    });
    const body = serializeDataExport(data);
    const bytes = new TextEncoder().encode(body).length;
    await writeAuditLog(c.env.DB, {
      actorUserId: userId,
      actorType: 'user',
      action: 'account.data_export',
      targetType: 'user',
      targetId: userId,
      metadata: {
        format: 'json',
        bytes,
        events_returned: data.events.length,
        events_has_more: data.meta.pagination.events.has_more,
        offset: pagination.offset,
        limit: pagination.limit,
      },
      now,
    });
    setDownloadHeaders(
      c,
      'application/json; charset=utf-8',
      `alertlark-data-export-${new Date(now).toISOString().slice(0, 10)}.json`,
    );
    return c.body(body, 200);
  } catch (error) {
    return exportFailure(c, error);
  }
}

export async function handleExportMonitorsCsv(c: Context<AppEnv>): Promise<Response> {
  const auth = await authenticateForExport(c);
  if (auth instanceof Response) return auth;
  const userId = auth;
  const now = Date.now();
  try {
    const result = await buildMonitorsCsv(c.env.DB, userId);
    await writeAuditLog(c.env.DB, {
      actorUserId: userId,
      actorType: 'user',
      action: 'account.data_export',
      targetType: 'user',
      targetId: userId,
      metadata: {
        format: 'csv',
        resource: 'monitors',
        rows: result.rows,
        truncated: result.truncated,
      },
      now,
    });
    setDownloadHeaders(c, 'text/csv; charset=utf-8', 'alertlark-monitors.csv');
    if (result.truncated) c.header('X-Export-Truncated', 'true');
    return c.body(result.csv, 200);
  } catch (error) {
    return exportFailure(c, error);
  }
}

export async function handleExportEventsCsv(c: Context<AppEnv>): Promise<Response> {
  const auth = await authenticateForExport(c);
  if (auth instanceof Response) return auth;
  const userId = auth;
  const now = Date.now();
  try {
    const pagination = parsePaginationQuery(c);
    const result = await buildEventsCsv(c.env.DB, userId, {
      now,
      limit: pagination.limit,
      offset: pagination.offset,
    });
    await writeAuditLog(c.env.DB, {
      actorUserId: userId,
      actorType: 'user',
      action: 'account.data_export',
      targetType: 'user',
      targetId: userId,
      metadata: {
        format: 'csv',
        resource: 'events',
        rows: result.rows,
        has_more: result.hasMore,
        offset: pagination.offset,
        limit: pagination.limit,
      },
      now,
    });
    setDownloadHeaders(c, 'text/csv; charset=utf-8', 'alertlark-events.csv');
    if (result.hasMore) {
      c.header('X-Export-Has-More', 'true');
      if (result.nextOffset !== null) c.header('X-Export-Next-Offset', String(result.nextOffset));
    }
    return c.body(result.csv, 200);
  } catch (error) {
    return exportFailure(c, error);
  }
}

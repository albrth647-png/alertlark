import type { Context } from 'hono';
import type { AppEnv } from '../shared/env';
import { flagEnabled } from '../shared/env';
import { DomainError } from '../shared/errors';
import { jsonError } from '../shared/http';
import { getUserPlan } from '../auth/api-keys';
import { createReport, listReports, regenerateReport, revokeReport } from '../evidence/service';

function userId(c: Context<AppEnv>): string {
  return c.get('apiUserId') ?? '';
}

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

export async function handleListReportsApi(c: Context<AppEnv>): Promise<Response> {
  const reports = await listReports(c.env.DB, userId(c));
  c.header('Cache-Control', 'no-store');
  return c.json({ data: reports });
}

export async function handleCreateReportApi(c: Context<AppEnv>): Promise<Response> {
  if (!flagEnabled(c.env.EVIDENCE_REPORTS_ENABLED, true)) {
    return jsonError(c, 403, 'feature_disabled', 'Evidence Reports are temporarily disabled.');
  }
  const body = await parseJsonBody(c);
  if (body === null) {
    return jsonError(c, 400, 'invalid_json', 'The request body must be valid JSON.');
  }
  const value = (body ?? {}) as Record<string, unknown>;
  const title = typeof value.title === 'string' ? value.title : '';
  const plan = await getUserPlan(c.env.DB, userId(c));
  try {
    const result = await createReport(
      c.env.DB,
      userId(c),
      plan,
      {
        title,
        client_label: typeof value.client_label === 'string' ? value.client_label : null,
        period_start: value.period_start as number | string,
        period_end: value.period_end as number | string,
        monitor_ids: Array.isArray(value.monitor_ids)
          ? value.monitor_ids.filter((item): item is string => typeof item === 'string')
          : undefined,
        client_label_filter:
          typeof value.client_label_filter === 'string' ? value.client_label_filter : null,
        expires_in_days:
          typeof value.expires_in_days === 'number' ? value.expires_in_days : undefined,
      },
      Date.now(),
    );
    c.header('Cache-Control', 'no-store');
    return c.json({ data: { report: result.report, token: result.token } }, 201);
  } catch (error) {
    const response = domainError(c, error);
    if (response) return response;
    throw error;
  }
}

export async function handleRevokeReportApi(c: Context<AppEnv>): Promise<Response> {
  const reportId = c.req.param('id') ?? '';
  const revoked = await revokeReport(c.env.DB, userId(c), reportId, Date.now());
  if (!revoked) {
    return jsonError(c, 404, 'not_found', 'Report not found.');
  }
  c.header('Cache-Control', 'no-store');
  return c.body(null, 204);
}

export async function handleRegenerateReportApi(c: Context<AppEnv>): Promise<Response> {
  if (!flagEnabled(c.env.EVIDENCE_REPORTS_ENABLED, true)) {
    return jsonError(c, 403, 'feature_disabled', 'Evidence Reports are temporarily disabled.');
  }
  const reportId = c.req.param('id') ?? '';
  const plan = await getUserPlan(c.env.DB, userId(c));
  try {
    const result = await regenerateReport(c.env.DB, userId(c), plan, reportId, Date.now());
    if (!result) {
      return jsonError(c, 404, 'not_found', 'Report not found.');
    }
    c.header('Cache-Control', 'no-store');
    return c.json({ data: { report: result.report, token: result.token } }, 201);
  } catch (error) {
    const response = domainError(c, error);
    if (response) return response;
    throw error;
  }
}

import type { Context } from 'hono';
import type { AppEnv } from '../shared/env';
import { DomainError } from '../shared/errors';
import { jsonError } from '../shared/http';
import { parseMonitorCreate, parseMonitorUpdate } from '../monitors/input';
import {
  createMonitor,
  deleteMonitor,
  getMonitor,
  listMonitors,
  pauseMonitor,
  resumeMonitor,
  updateMonitor,
} from '../monitors/service';
import {
  createRule,
  deleteRule,
  ignoreChange,
  listRules,
  previewRules,
  updateRule,
} from '../monitors/rules';
import { getUserPlan } from '../auth/api-keys';
import { rebaselineMonitor } from '../checker';
import { setEventFeedback } from '../notifier/feedback';
import type { Fetcher } from '../checker/fetch';
import {
  DEFAULT_APP_URL,
  listWebhookDeliveries,
  replayEvent,
  rotateWebhookSecret,
  sendTestWebhook,
} from '../notifier/webhooks';

function appUrlFrom(c: Context<AppEnv>): string {
  const value = (c.env as { APP_URL?: string }).APP_URL;
  return value && value.length > 0 ? value : DEFAULT_APP_URL;
}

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

export async function handleListMonitorsApi(c: Context<AppEnv>): Promise<Response> {
  const monitors = await listMonitors(c.env.DB, userId(c));
  c.header('Cache-Control', 'no-store');
  return c.json({ data: monitors });
}

export async function handleCreateMonitorApi(c: Context<AppEnv>): Promise<Response> {
  const body = await parseJsonBody(c);
  if (body === null) {
    return jsonError(c, 400, 'invalid_json', 'The request body must be valid JSON.');
  }
  const parsed = parseMonitorCreate(body);
  if (!parsed.ok) {
    return jsonError(c, 422, 'invalid_monitor', parsed.message);
  }
  const plan = await getUserPlan(c.env.DB, userId(c));
  try {
    const monitor = await createMonitor(c.env.DB, userId(c), plan, parsed.value, Date.now(), c.env);
    c.header('Cache-Control', 'no-store');
    return c.json({ data: monitor }, 201);
  } catch (error) {
    const response = domainError(c, error);
    if (response) return response;
    throw error;
  }
}

export async function handleGetMonitorApi(c: Context<AppEnv>): Promise<Response> {
  const monitorId = c.req.param('id') ?? '';
  const monitor = await getMonitor(c.env.DB, userId(c), monitorId);
  if (!monitor) {
    return jsonError(c, 404, 'not_found', 'Monitor not found.');
  }
  c.header('Cache-Control', 'no-store');
  return c.json({ data: monitor });
}

export async function handleUpdateMonitorApi(c: Context<AppEnv>): Promise<Response> {
  const monitorId = c.req.param('id') ?? '';
  const body = await parseJsonBody(c);
  if (body === null) {
    return jsonError(c, 400, 'invalid_json', 'The request body must be valid JSON.');
  }
  const parsed = parseMonitorUpdate(body);
  if (!parsed.ok) {
    return jsonError(c, 422, 'invalid_monitor', parsed.message);
  }
  const plan = await getUserPlan(c.env.DB, userId(c));
  try {
    const monitor = await updateMonitor(
      c.env.DB,
      userId(c),
      monitorId,
      plan,
      parsed.value,
      Date.now(),
      c.env,
    );
    if (!monitor) {
      return jsonError(c, 404, 'not_found', 'Monitor not found.');
    }
    c.header('Cache-Control', 'no-store');
    return c.json({ data: monitor });
  } catch (error) {
    const response = domainError(c, error);
    if (response) return response;
    throw error;
  }
}

export async function handlePauseMonitorApi(c: Context<AppEnv>): Promise<Response> {
  const monitorId = c.req.param('id') ?? '';
  const monitor = await pauseMonitor(c.env.DB, userId(c), monitorId, Date.now());
  if (!monitor) {
    return jsonError(c, 404, 'not_found', 'Monitor not found.');
  }
  c.header('Cache-Control', 'no-store');
  return c.json({ data: monitor });
}

export async function handleResumeMonitorApi(c: Context<AppEnv>): Promise<Response> {
  const monitorId = c.req.param('id') ?? '';
  const plan = await getUserPlan(c.env.DB, userId(c));
  try {
    const monitor = await resumeMonitor(c.env.DB, userId(c), monitorId, plan, Date.now());
    if (!monitor) {
      return jsonError(c, 404, 'not_found', 'Monitor not found.');
    }
    c.header('Cache-Control', 'no-store');
    return c.json({ data: monitor });
  } catch (error) {
    const response = domainError(c, error);
    if (response) return response;
    throw error;
  }
}

export async function handleDeleteMonitorApi(c: Context<AppEnv>): Promise<Response> {
  const monitorId = c.req.param('id') ?? '';
  const deleted = await deleteMonitor(c.env.DB, userId(c), monitorId);
  if (!deleted) {
    return jsonError(c, 404, 'not_found', 'Monitor not found.');
  }
  c.header('Cache-Control', 'no-store');
  return c.body(null, 204);
}

export async function handleListEventsApi(c: Context<AppEnv>): Promise<Response> {
  const monitorId = c.req.query('monitor_id');
  const user = userId(c);
  let sql =
    'SELECT e.id, e.monitor_id, e.type, e.diff, e.details, e.previous_hash, e.current_hash, e.status, e.attempts, e.replay_count, e.created_at, e.delivered_at FROM events e JOIN monitors m ON m.id = e.monitor_id WHERE m.user_id = ?';
  const bindings: unknown[] = [user];
  if (monitorId) {
    const owned = await getMonitor(c.env.DB, user, monitorId);
    if (!owned) {
      return jsonError(c, 404, 'not_found', 'Monitor not found.');
    }
    sql += ' AND e.monitor_id = ?';
    bindings.push(monitorId);
  }
  sql += ' ORDER BY e.created_at DESC LIMIT 100 OFFSET 0';
  const result = await c.env.DB.prepare(sql)
    .bind(...bindings)
    .all<Record<string, unknown>>();
  c.header('Cache-Control', 'no-store');
  return c.json({ data: result.results });
}

export async function handleRebaselineMonitorApi(
  c: Context<AppEnv>,
  fetcher: Fetcher = fetch,
): Promise<Response> {
  const monitorId = c.req.param('id') ?? '';
  const result = await rebaselineMonitor(c.env.DB, userId(c), monitorId, Date.now(), fetcher);
  if (!result.ok) {
    if (result.reason === 'not_found') {
      return jsonError(c, 404, 'not_found', 'Monitor not found.');
    }
    return jsonError(
      c,
      422,
      'rebaseline_failed',
      `Could not fetch the page (${result.error ?? 'unknown_error'}). Baseline was not changed.`,
    );
  }
  c.header('Cache-Control', 'no-store');
  return c.json({ data: { snapshot_id: result.snapshot_id, monitor: result.monitor } });
}

export async function handleTestWebhookApi(
  c: Context<AppEnv>,
  fetcher: Fetcher = fetch,
): Promise<Response> {
  const monitorId = c.req.param('id') ?? '';
  const monitor = await getMonitor(c.env.DB, userId(c), monitorId);
  if (!monitor) {
    return jsonError(c, 404, 'not_found', 'Monitor not found.');
  }
  const result = await sendTestWebhook(c.env.DB, monitor, Date.now(), fetcher, appUrlFrom(c));
  if (!result) {
    return jsonError(c, 500, 'internal_error', 'Webhook secret not available.');
  }
  c.header('Cache-Control', 'no-store');
  return c.json({
    data: {
      delivery_id: result.delivery_id,
      outcome: result.outcome.ok ? 'delivered' : 'failed',
      response_status: result.outcome.status,
      error: result.outcome.error,
    },
  });
}

export async function handleReplayWebhookApi(
  c: Context<AppEnv>,
  fetcher: Fetcher = fetch,
): Promise<Response> {
  const monitorId = c.req.param('id') ?? '';
  const monitor = await getMonitor(c.env.DB, userId(c), monitorId);
  if (!monitor) {
    return jsonError(c, 404, 'not_found', 'Monitor not found.');
  }
  const body = await parseJsonBody(c);
  if (body === null) {
    return jsonError(c, 400, 'invalid_json', 'The request body must be valid JSON.');
  }
  const eventId =
    body &&
    typeof body === 'object' &&
    typeof (body as { event_id?: unknown }).event_id === 'string'
      ? (body as { event_id: string }).event_id
      : '';
  if (eventId.trim().length === 0) {
    return jsonError(c, 422, 'invalid_event', 'event_id is required.');
  }
  const event = await c.env.DB.prepare('SELECT monitor_id FROM events WHERE id = ?')
    .bind(eventId)
    .first<{ monitor_id: string }>();
  if (!event || event.monitor_id !== monitor.id) {
    return jsonError(c, 404, 'not_found', 'Event not found.');
  }
  const result = await replayEvent(
    c.env.DB,
    userId(c),
    eventId,
    Date.now(),
    fetcher,
    appUrlFrom(c),
  );
  if (!result) {
    return jsonError(c, 404, 'not_found', 'Event not found.');
  }
  c.header('Cache-Control', 'no-store');
  return c.json({
    data: {
      event_id: result.event_id,
      delivery_id: result.delivery_id,
      status: result.status,
      outcome: result.outcome.ok ? 'delivered' : 'failed',
      response_status: result.outcome.status,
      error: result.outcome.error,
    },
  });
}

export async function handleReplayEventApi(
  c: Context<AppEnv>,
  fetcher: Fetcher = fetch,
): Promise<Response> {
  const eventId = c.req.param('id') ?? '';
  const result = await replayEvent(
    c.env.DB,
    userId(c),
    eventId,
    Date.now(),
    fetcher,
    appUrlFrom(c),
  );
  if (!result) {
    return jsonError(c, 404, 'not_found', 'Event not found.');
  }
  c.header('Cache-Control', 'no-store');
  return c.json({
    data: {
      event_id: result.event_id,
      delivery_id: result.delivery_id,
      status: result.status,
      outcome: result.outcome.ok ? 'delivered' : 'failed',
      response_status: result.outcome.status,
      error: result.outcome.error,
    },
  });
}

export async function handleRotateWebhookApi(c: Context<AppEnv>): Promise<Response> {
  const monitorId = c.req.param('id') ?? '';
  const result = await rotateWebhookSecret(c.env.DB, userId(c), monitorId, Date.now());
  if (!result) {
    return jsonError(c, 404, 'not_found', 'Monitor not found.');
  }
  c.header('Cache-Control', 'no-store');
  return c.json({ data: result });
}

export async function handleListWebhookDeliveriesApi(c: Context<AppEnv>): Promise<Response> {
  const monitorId = c.req.param('id') ?? '';
  const monitor = await getMonitor(c.env.DB, userId(c), monitorId);
  if (!monitor) {
    return jsonError(c, 404, 'not_found', 'Monitor not found.');
  }
  const deliveries = await listWebhookDeliveries(c.env.DB, userId(c), monitorId);
  c.header('Cache-Control', 'no-store');
  return c.json({ data: deliveries });
}

export async function handleListRulesApi(c: Context<AppEnv>): Promise<Response> {
  const monitorId = c.req.param('id') ?? '';
  const user = userId(c);
  try {
    const rules = await listRules(c.env.DB, user, monitorId);
    c.header('Cache-Control', 'no-store');
    return c.json({ data: rules });
  } catch (error) {
    const response = domainError(c, error);
    if (response) return response;
    throw error;
  }
}

export async function handleCreateRuleApi(c: Context<AppEnv>): Promise<Response> {
  const monitorId = c.req.param('id') ?? '';
  const body = await parseJsonBody(c);
  if (body === null) {
    return jsonError(c, 400, 'invalid_json', 'The request body must be valid JSON.');
  }
  const value = body as {
    type?: unknown;
    pattern?: unknown;
    active?: unknown;
    created_from_event_id?: unknown;
  };
  if (typeof value.type !== 'string' || typeof value.pattern !== 'string') {
    return jsonError(c, 422, 'invalid_rule', 'type and pattern are required.');
  }
  const active =
    value.active === 0 || value.active === false ? 0 : value.active === undefined ? 1 : 1;
  const createdFrom =
    typeof value.created_from_event_id === 'string' ? value.created_from_event_id : null;
  try {
    const rule = await createRule(
      c.env.DB,
      userId(c),
      monitorId,
      {
        type: value.type as 'ignore_line_contains' | 'ignore_regex',
        pattern: value.pattern,
        active,
        created_from_event_id: createdFrom,
      },
      Date.now(),
    );
    c.header('Cache-Control', 'no-store');
    return c.json({ data: rule }, 201);
  } catch (error) {
    const response = domainError(c, error);
    if (response) return response;
    throw error;
  }
}

export async function handleUpdateRuleApi(c: Context<AppEnv>): Promise<Response> {
  const monitorId = c.req.param('id') ?? '';
  const ruleId = c.req.param('ruleId') ?? '';
  const body = await parseJsonBody(c);
  if (body === null) {
    return jsonError(c, 400, 'invalid_json', 'The request body must be valid JSON.');
  }
  const value = body as { type?: unknown; pattern?: unknown; active?: unknown };
  const patch: {
    type?: 'ignore_line_contains' | 'ignore_regex';
    pattern?: string;
    active?: number;
  } = {};
  if (value.type !== undefined) {
    if (typeof value.type !== 'string') {
      return jsonError(c, 422, 'invalid_rule', 'type must be a string.');
    }
    patch.type = value.type as 'ignore_line_contains' | 'ignore_regex';
  }
  if (value.pattern !== undefined) {
    if (typeof value.pattern !== 'string') {
      return jsonError(c, 422, 'invalid_rule', 'pattern must be a string.');
    }
    patch.pattern = value.pattern;
  }
  if (value.active !== undefined) {
    patch.active = value.active === 0 || value.active === false ? 0 : 1;
  }
  try {
    const rule = await updateRule(c.env.DB, userId(c), monitorId, ruleId, patch, Date.now());
    if (!rule) {
      return jsonError(c, 404, 'not_found', 'Rule not found.');
    }
    c.header('Cache-Control', 'no-store');
    return c.json({ data: rule });
  } catch (error) {
    const response = domainError(c, error);
    if (response) return response;
    throw error;
  }
}

export async function handleDeleteRuleApi(c: Context<AppEnv>): Promise<Response> {
  const monitorId = c.req.param('id') ?? '';
  const ruleId = c.req.param('ruleId') ?? '';
  try {
    const deleted = await deleteRule(c.env.DB, userId(c), monitorId, ruleId, Date.now());
    if (!deleted) {
      return jsonError(c, 404, 'not_found', 'Rule not found.');
    }
    c.header('Cache-Control', 'no-store');
    return c.body(null, 204);
  } catch (error) {
    const response = domainError(c, error);
    if (response) return response;
    throw error;
  }
}

export async function handlePreviewRulesApi(c: Context<AppEnv>): Promise<Response> {
  const monitorId = c.req.param('id') ?? '';
  const monitor = await getMonitor(c.env.DB, userId(c), monitorId);
  if (!monitor) {
    return jsonError(c, 404, 'not_found', 'Monitor not found.');
  }
  const body = await parseJsonBody(c);
  if (body === null) {
    return jsonError(c, 400, 'invalid_json', 'The request body must be valid JSON.');
  }
  const value = body as { text?: unknown; rules?: unknown };
  if (typeof value.text !== 'string') {
    return jsonError(c, 422, 'invalid_preview', 'text is required.');
  }
  let rules: Array<{
    type: 'ignore_line_contains' | 'ignore_regex';
    pattern: string;
    active?: number;
  }> = [];
  if (Array.isArray(value.rules)) {
    for (const item of value.rules) {
      if (
        item &&
        typeof item === 'object' &&
        typeof (item as { type?: unknown }).type === 'string' &&
        typeof (item as { pattern?: unknown }).pattern === 'string'
      ) {
        rules.push({
          type: (item as { type: string }).type as 'ignore_line_contains' | 'ignore_regex',
          pattern: (item as { pattern: string }).pattern,
          active: 1,
        });
      }
    }
  } else {
    const stored = await listRules(c.env.DB, userId(c), monitorId);
    rules = stored.map((rule) => ({
      type: rule.type,
      pattern: rule.pattern,
      active: rule.active,
    }));
  }
  const preview = await previewRules(value.text, rules);
  c.header('Cache-Control', 'no-store');
  return c.json({ data: preview });
}

export async function handleIgnoreChangeApi(c: Context<AppEnv>): Promise<Response> {
  const monitorId = c.req.param('id') ?? '';
  const body = await parseJsonBody(c);
  if (body === null) {
    return jsonError(c, 400, 'invalid_json', 'The request body must be valid JSON.');
  }
  const value = body as { text?: unknown; event_id?: unknown };
  if (typeof value.text !== 'string') {
    return jsonError(c, 422, 'invalid_rule', 'text is required.');
  }
  const eventId = typeof value.event_id === 'string' ? value.event_id : null;
  try {
    const rule = await ignoreChange(
      c.env.DB,
      userId(c),
      monitorId,
      value.text,
      eventId,
      Date.now(),
    );
    c.header('Cache-Control', 'no-store');
    return c.json({ data: rule }, 201);
  } catch (error) {
    const response = domainError(c, error);
    if (response) return response;
    throw error;
  }
}

export async function handleSetEventFeedbackApi(c: Context<AppEnv>): Promise<Response> {
  const eventId = c.req.param('id') ?? '';
  const body = await parseJsonBody(c);
  if (body === null) {
    return jsonError(c, 400, 'invalid_json', 'The request body must be valid JSON.');
  }
  const verdict =
    body && typeof body === 'object' && typeof (body as { verdict?: unknown }).verdict === 'string'
      ? (body as { verdict: string }).verdict
      : '';
  if (verdict !== 'useful' && verdict !== 'noise') {
    return jsonError(c, 400, 'invalid_verdict', 'verdict must be useful or noise.');
  }
  const ok = await setEventFeedback(
    c.env.DB,
    userId(c),
    eventId,
    verdict as 'useful' | 'noise',
    Date.now(),
  );
  if (!ok) {
    return jsonError(c, 404, 'not_found', 'Event not found.');
  }
  c.header('Cache-Control', 'no-store');
  return c.json({ data: { event_id: eventId, verdict } });
}

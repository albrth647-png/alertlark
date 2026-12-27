import { log } from '../shared/log';
import { generateToken } from '../shared/tokens';
import { writeAuditLog } from '../shared/audit';
import { validatePublicUrl } from '../shared/url';
import { getMonitor, getMonitorWebhookSecrets, type MonitorRow } from '../monitors/service';
import type { Fetcher } from '../checker/fetch';

export const DEFAULT_APP_URL = 'https://alertlark.relvidra.workers.dev';
export const SECRET_ROTATION_GRACE_MS = 24 * 60 * 60 * 1000;
export const WEBHOOK_MAX_ATTEMPTS = 3;
export const WEBHOOK_MIN_RETRY_BASE_SECONDS = 10;
export const WEBHOOK_MAX_RETRY_BASE_SECONDS = 3600;
export const WEBHOOK_MAX_BACKOFF_MS = 6 * 60 * 60 * 1000;

function jitterFraction(seed: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < seed.length; index += 1) {
    hash ^= seed.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0) / 0xffffffff;
}

/**
 * Exponential backoff with deterministic per-event jitter.
 * Delay before retrying after a failed attempt: base * 2^(attempt-1) * factor,
 * where factor is in [0.5, 1.0] derived from the event id. Capped at 6 hours.
 */
export function webhookRetryDelayMs(attempt: number, baseSeconds: number, seed = ''): number {
  const safeBase = Math.min(
    WEBHOOK_MAX_RETRY_BASE_SECONDS,
    Math.max(WEBHOOK_MIN_RETRY_BASE_SECONDS, Math.trunc(baseSeconds) || 60),
  );
  const exponent = Math.max(0, Math.trunc(attempt) - 1);
  const raw = safeBase * 1000 * 2 ** exponent;
  const factor = 0.5 + 0.5 * jitterFraction(seed);
  return Math.min(WEBHOOK_MAX_BACKOFF_MS, Math.round(raw * factor));
}

export interface WebhookEventPayload {
  id: string;
  type: string;
  created_at: number;
  monitor: {
    id: string;
    name: string;
    url: string;
    client_label: string | null;
  };
  data: Record<string, unknown>;
  dashboard_url: string;
}

export interface EventDeliveryRow {
  id: string;
  type: string;
  monitor_id: string;
  diff: string | null;
  details: string | null;
  previous_hash: string | null;
  current_hash: string | null;
  status: string;
  attempts: number;
  replay_count: number;
  created_at: number;
  delivered_at: number | null;
  expected?: number;
}

export interface WebhookSendOutcome {
  ok: boolean;
  status: number | null;
  error: string | null;
  duration_ms: number;
}

export interface WebhookSecrets {
  webhook_secret: string;
  webhook_secret_previous: string | null;
  webhook_secret_prev_expires_at: number | null;
}

function parseDetails(details: string | null): Record<string, unknown> {
  if (!details) return {};
  try {
    const parsed: unknown = JSON.parse(details);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // ignore malformed details
  }
  return {};
}

export async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message));
  return Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, '0')).join(
    '',
  );
}

export function buildWebhookEvent(
  monitor: MonitorRow,
  input: {
    id: string;
    type: string;
    created_at: number;
    data: Record<string, unknown>;
  },
  appUrl: string = DEFAULT_APP_URL,
): WebhookEventPayload {
  const base = appUrl.replace(/\/+$/, '');
  return {
    id: input.id,
    type: input.type,
    created_at: input.created_at,
    monitor: {
      id: monitor.id,
      name: monitor.name,
      url: monitor.url,
      client_label: monitor.client_label,
    },
    data: input.data,
    dashboard_url: `${base}/app/monitors/${encodeURIComponent(monitor.id)}`,
  };
}

export function eventWebhookData(event: EventDeliveryRow): Record<string, unknown> {
  const details = parseDetails(event.details);
  if (event.type === 'change.detected') {
    return {
      previous_hash: event.previous_hash,
      current_hash: event.current_hash,
      diff: event.diff,
      detected_at: typeof details.detected_at === 'number' ? details.detected_at : event.created_at,
      verified_at: typeof details.verified_at === 'number' ? details.verified_at : event.created_at,
      snapshot_id: typeof details.snapshot_id === 'string' ? details.snapshot_id : null,
      expected: event.expected === 1,
    };
  }
  return {
    reason: details.reason ?? null,
    error_code: details.error_code ?? null,
    since: details.since ?? null,
    last_success_at: details.last_success_at ?? null,
  };
}

async function signAndSend(
  monitor: MonitorRow,
  secrets: WebhookSecrets,
  payload: WebhookEventPayload,
  kind: 'event' | 'replay' | 'test',
  eventId: string,
  now: number,
  fetcher: Fetcher,
): Promise<WebhookSendOutcome> {
  const timestamp = Math.floor(now / 1000);
  const rawBody = JSON.stringify(payload);
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-AlertLark-Signature': `sha256=${await hmacSha256Hex(
      secrets.webhook_secret,
      `${timestamp}.${rawBody}`,
    )}`,
    'X-AlertLark-Timestamp': String(timestamp),
    'X-AlertLark-Event-Id': eventId,
    'X-AlertLark-Delivery-Kind': kind,
  };

  const previousSecret = secrets.webhook_secret_previous;
  const previousExpires = secrets.webhook_secret_prev_expires_at;
  if (previousSecret && previousExpires !== null && previousExpires > now) {
    headers['X-AlertLark-Signature-Previous'] = `sha256=${await hmacSha256Hex(
      previousSecret,
      `${timestamp}.${rawBody}`,
    )}`;
  }

  const startedAt = Date.now();
  let status: number | null = null;
  let error: string | null = null;
  let ok = false;
  const validation = validatePublicUrl(monitor.webhook_url);
  if (!validation.ok) {
    return {
      ok: false,
      status: null,
      error: 'invalid_webhook_url',
      duration_ms: Date.now() - startedAt,
    };
  }
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    let response: Response;
    try {
      response = await fetcher(validation.url.toString(), {
        method: 'POST',
        headers,
        body: rawBody,
        signal: controller.signal,
        redirect: 'manual',
      });
    } finally {
      clearTimeout(timeout);
    }
    status = response.status;
    ok = response.status >= 200 && response.status < 300;
    if (!ok) error = `HTTP ${response.status}`;
  } catch (caught) {
    error = caught instanceof Error ? caught.message : 'network error';
  }
  return { ok, status, error, duration_ms: Date.now() - startedAt };
}

async function insertDelivery(
  db: D1Database,
  input: {
    eventId: string | null;
    monitorId: string;
    kind: 'event' | 'replay' | 'test';
    attempt: number;
    outcome: WebhookSendOutcome;
    attemptedAt: number;
  },
): Promise<string> {
  const id = `dlv_${crypto.randomUUID()}`;
  await db
    .prepare(
      `INSERT INTO webhook_deliveries (
         id, event_id, monitor_id, kind, attempt, outcome, response_status, error, duration_ms, attempted_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      id,
      input.eventId,
      input.monitorId,
      input.kind,
      input.attempt,
      input.outcome.ok ? 'delivered' : 'failed',
      input.outcome.status,
      input.outcome.error,
      input.outcome.duration_ms,
      input.attemptedAt,
    )
    .run();
  return id;
}

export { writeAuditLog } from '../shared/audit';

export async function deliverEventWebhook(
  db: D1Database,
  monitor: MonitorRow,
  event: EventDeliveryRow,
  now: number,
  fetcher: Fetcher = fetch,
  appUrl: string = DEFAULT_APP_URL,
): Promise<WebhookSendOutcome | null> {
  const secrets = await getMonitorWebhookSecrets(db, monitor.user_id, monitor.id);
  if (!secrets) return null;

  const payload = buildWebhookEvent(
    monitor,
    {
      id: event.id,
      type: event.type,
      created_at: event.created_at,
      data: eventWebhookData(event),
    },
    appUrl,
  );

  const outcome = await signAndSend(monitor, secrets, payload, 'event', event.id, now, fetcher);

  const attemptRow = await db
    .prepare('SELECT attempts FROM events WHERE id = ?')
    .bind(event.id)
    .first<{ attempts: number }>();
  const attempt = (attemptRow?.attempts ?? 0) + 1;

  await insertDelivery(db, {
    eventId: event.id,
    monitorId: monitor.id,
    kind: 'event',
    attempt,
    outcome,
    attemptedAt: now,
  });

  const maxAttempts = Math.min(
    WEBHOOK_MAX_ATTEMPTS,
    Math.max(1, Math.trunc(monitor.webhook_max_attempts ?? WEBHOOK_MAX_ATTEMPTS)),
  );
  const baseSeconds = Math.min(
    WEBHOOK_MAX_RETRY_BASE_SECONDS,
    Math.max(WEBHOOK_MIN_RETRY_BASE_SECONDS, Math.trunc(monitor.webhook_retry_base_seconds ?? 60)),
  );
  if (outcome.ok) {
    await db
      .prepare(
        'UPDATE events SET status = ?, attempts = ?, delivered_at = ?, last_error = NULL, next_attempt_at = NULL WHERE id = ?',
      )
      .bind('delivered', attempt, now, event.id)
      .run();
  } else if (attempt >= maxAttempts) {
    await db
      .prepare(
        'UPDATE events SET status = ?, attempts = ?, next_attempt_at = NULL, last_error = ? WHERE id = ?',
      )
      .bind('failed', attempt, outcome.error, event.id)
      .run();
  } else {
    const retryDelay = webhookRetryDelayMs(attempt, baseSeconds, event.id);
    await db
      .prepare(
        'UPDATE events SET status = ?, attempts = ?, next_attempt_at = ?, last_error = ? WHERE id = ?',
      )
      .bind('pending', attempt, now + retryDelay, outcome.error, event.id)
      .run();
  }
  return outcome;
}

export async function deliverDueEventRetries(
  db: D1Database,
  now: number,
  fetcher: Fetcher,
  appUrl: string = DEFAULT_APP_URL,
): Promise<void> {
  const due = await db
    .prepare(
      `SELECT e.id, e.type, e.monitor_id, e.diff, e.details, e.previous_hash, e.current_hash,
              e.status, e.attempts, e.replay_count, e.created_at, e.delivered_at, e.expected
         FROM events e
         JOIN monitors m ON m.id = e.monitor_id
        WHERE e.status = 'pending' AND e.next_attempt_at IS NOT NULL AND e.next_attempt_at <= ? AND m.active = 1
        ORDER BY e.next_attempt_at ASC LIMIT 20`,
    )
    .bind(now)
    .all<EventDeliveryRow>();

  for (const event of due.results) {
    try {
      const ownerRow = await db
        .prepare('SELECT user_id FROM monitors WHERE id = ?')
        .bind(event.monitor_id)
        .first<{ user_id: string }>();
      if (!ownerRow) continue;
      const monitor = await getMonitor(db, ownerRow.user_id, event.monitor_id);
      if (!monitor) continue;
      await deliverEventWebhook(db, monitor, event, now, fetcher, appUrl);
    } catch (error) {
      log('error', 'checker.event_retry_failed', {
        event_id: event.id,
        error: error instanceof Error ? error.name : 'unknown',
      });
    }
  }
}

export async function sendTestWebhook(
  db: D1Database,
  monitor: MonitorRow,
  now: number,
  fetcher: Fetcher = fetch,
  appUrl: string = DEFAULT_APP_URL,
): Promise<{ delivery_id: string; outcome: WebhookSendOutcome } | null> {
  const secrets = await getMonitorWebhookSecrets(db, monitor.user_id, monitor.id);
  if (!secrets) return null;
  const testEventId = `evt_test_${crypto.randomUUID()}`;
  const payload = buildWebhookEvent(
    monitor,
    {
      id: testEventId,
      type: 'webhook.test',
      created_at: now,
      data: { message: 'This is a test webhook from AlertLark.' },
    },
    appUrl,
  );
  const outcome = await signAndSend(monitor, secrets, payload, 'test', testEventId, now, fetcher);
  const deliveryId = await insertDelivery(db, {
    eventId: null,
    monitorId: monitor.id,
    kind: 'test',
    attempt: 1,
    outcome,
    attemptedAt: now,
  });
  await writeAuditLog(db, {
    actorUserId: monitor.user_id,
    action: 'webhook.test',
    targetType: 'monitor',
    targetId: monitor.id,
    metadata: { delivery_id: deliveryId },
    now,
  });
  return { delivery_id: deliveryId, outcome };
}

export async function replayEvent(
  db: D1Database,
  userId: string,
  eventId: string,
  now: number,
  fetcher: Fetcher = fetch,
  appUrl: string = DEFAULT_APP_URL,
): Promise<{
  event_id: string;
  delivery_id: string;
  status: string;
  outcome: WebhookSendOutcome;
} | null> {
  const event = await db
    .prepare(
      `SELECT e.id, e.type, e.monitor_id, e.diff, e.details, e.previous_hash, e.current_hash,
              e.status, e.attempts, e.replay_count, e.created_at, e.delivered_at, e.expected
         FROM events e
         JOIN monitors m ON m.id = e.monitor_id
        WHERE e.id = ? AND m.user_id = ?`,
    )
    .bind(eventId, userId)
    .first<EventDeliveryRow>();
  if (!event) return null;
  const monitor = await getMonitor(db, userId, event.monitor_id);
  if (!monitor) return null;
  const secrets = await getMonitorWebhookSecrets(db, userId, monitor.id);
  if (!secrets) return null;

  const payload = buildWebhookEvent(
    monitor,
    {
      id: event.id,
      type: event.type,
      created_at: event.created_at,
      data: eventWebhookData(event),
    },
    appUrl,
  );
  const outcome = await signAndSend(monitor, secrets, payload, 'replay', event.id, now, fetcher);
  const replayAttempt = event.replay_count + 1;
  const deliveryId = await insertDelivery(db, {
    eventId: event.id,
    monitorId: monitor.id,
    kind: 'replay',
    attempt: replayAttempt,
    outcome,
    attemptedAt: now,
  });

  let nextStatus = event.status;
  if (outcome.ok) {
    nextStatus = 'delivered';
    await db
      .prepare(
        'UPDATE events SET status = ?, delivered_at = ?, last_error = NULL, next_attempt_at = NULL, replay_count = ? WHERE id = ?',
      )
      .bind('delivered', now, replayAttempt, event.id)
      .run();
  } else {
    if (event.status !== 'delivered') nextStatus = 'failed';
    await db
      .prepare(
        'UPDATE events SET status = ?, last_error = ?, next_attempt_at = NULL, replay_count = ? WHERE id = ?',
      )
      .bind(nextStatus, outcome.error, replayAttempt, event.id)
      .run();
  }

  await writeAuditLog(db, {
    actorUserId: userId,
    action: 'webhook.replay',
    targetType: 'event',
    targetId: event.id,
    metadata: { delivery_id: deliveryId, outcome: outcome.ok ? 'delivered' : 'failed' },
    now,
  });

  return { event_id: event.id, delivery_id: deliveryId, status: nextStatus, outcome };
}

export async function cleanupExpiredWebhookSecrets(
  db: D1Database,
  now = Date.now(),
): Promise<number> {
  const result = await db
    .prepare(
      `UPDATE monitors
          SET webhook_secret_previous = NULL,
              webhook_secret_prev_expires_at = NULL
        WHERE webhook_secret_previous IS NOT NULL
          AND webhook_secret_prev_expires_at IS NOT NULL
          AND webhook_secret_prev_expires_at <= ?`,
    )
    .bind(now)
    .run();
  return result.meta?.changes ?? 0;
}

export async function rotateWebhookSecret(
  db: D1Database,
  userId: string,
  monitorId: string,
  now: number,
): Promise<{ webhook_secret: string; previous_expires_at: number } | null> {
  const existing = await getMonitorWebhookSecrets(db, userId, monitorId);
  if (!existing) return null;
  const newSecret = generateToken(32);
  const previousExpiresAt = now + SECRET_ROTATION_GRACE_MS;
  await db
    .prepare(
      `UPDATE monitors
          SET webhook_secret_previous = ?, webhook_secret_prev_expires_at = ?,
              webhook_secret = ?, updated_at = ?
        WHERE id = ? AND user_id = ?`,
    )
    .bind(existing.webhook_secret, previousExpiresAt, newSecret, now, monitorId, userId)
    .run();

  await writeAuditLog(db, {
    actorUserId: userId,
    action: 'webhook.secret_rotate',
    targetType: 'monitor',
    targetId: monitorId,
    metadata: { previous_expires_at: previousExpiresAt },
    now,
  });

  return { webhook_secret: newSecret, previous_expires_at: previousExpiresAt };
}

export async function listWebhookDeliveries(
  db: D1Database,
  userId: string,
  monitorId: string,
  limit = 50,
): Promise<Array<Record<string, unknown>>> {
  const safeLimit = Math.min(Math.max(limit, 1), 200);
  const result = await db
    .prepare(
      `SELECT d.id, d.event_id, d.monitor_id, d.kind, d.attempt, d.outcome,
              d.response_status, d.error, d.duration_ms, d.attempted_at
         FROM webhook_deliveries d
         JOIN monitors m ON m.id = d.monitor_id
        WHERE d.monitor_id = ? AND m.user_id = ?
        ORDER BY d.attempted_at DESC LIMIT ?`,
    )
    .bind(monitorId, userId, safeLimit)
    .all<Record<string, unknown>>();
  return result.results;
}

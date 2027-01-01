import { DomainError } from '../shared/errors';
import { writeAuditLog } from '../shared/audit';
import { getPlanLimits, type PlanId, type PlanLimits } from '../shared/plans';
import { generateToken, sha256Hex } from '../shared/tokens';
import { validatePublicUrl } from '../shared/url';
import type { Env } from '../shared/env';
import { validateSourceConfig } from '../connectors/source-config';
import { monitorSourceTypeEnabled } from '../connectors/registry';
import type { MonitorCreateInput, MonitorUpdateInput } from './input';

function isConnectedSourceType(sourceType: string): boolean {
  return sourceType === 'connected_app' || sourceType === 'mcp' || sourceType === 'webmcp';
}

export interface MonitorRow {
  id: string;
  user_id: string;
  name: string;
  url: string;
  selector: string | null;
  source_type: string;
  monitor_kind: 'page' | 'radar';
  radar_mode: 'auto' | 'sitemap' | 'feed' | null;
  connection_id: string | null;
  source_config: string | null;
  source_config_hash: string | null;
  source_label: string | null;
  client_label: string | null;
  interval_minutes: number;
  verify_enabled: number;
  verify_delay_seconds: number;
  webhook_max_attempts: number;
  webhook_retry_base_seconds: number;
  review_required: number;
  webhook_url: string;
  active: number;
  health_status: string;
  health_reason: string | null;
  degraded_at: number | null;
  last_checked_at: number | null;
  last_success_at: number | null;
  last_hash: string | null;
  last_raw_hash: string | null;
  baseline_snapshot_id: string | null;
  consecutive_failures: number;
  last_error: string | null;
  next_check_at: number | null;
  created_at: number;
  updated_at: number;
}

const MONITOR_COLUMNS = `id, user_id, name, url, selector, source_type, monitor_kind, radar_mode, connection_id, source_config, source_config_hash, source_label, client_label, interval_minutes,
  verify_enabled, verify_delay_seconds,   webhook_max_attempts, webhook_retry_base_seconds, review_required,
  webhook_url, active, health_status, health_reason,
  degraded_at, last_checked_at, last_success_at, last_hash, last_raw_hash, baseline_snapshot_id,
  consecutive_failures, last_error, next_check_at, created_at, updated_at`;

export function resolvePlanId(plan: string): PlanId {
  return plan === 'starter' || plan === 'pro' ? plan : 'free';
}

export function planLimitsForPlan(plan: string): PlanLimits {
  return getPlanLimits(resolvePlanId(plan));
}

function validateInterval(intervalMinutes: number, limits: PlanLimits): void {
  if (intervalMinutes < limits.minIntervalMinutes) {
    throw new DomainError(
      400,
      'invalid_monitor',
      `Interval must be at least ${limits.minIntervalMinutes} minutes for the ${limits.name} plan.`,
    );
  }
}

function validateUrlField(value: string, label: string): void {
  const result = validatePublicUrl(value);
  if (!result.ok) {
    throw new DomainError(400, 'invalid_url', `${label}: ${result.message}`);
  }
}

export async function listMonitors(db: D1Database, userId: string): Promise<MonitorRow[]> {
  const result = await db
    .prepare(`SELECT ${MONITOR_COLUMNS} FROM monitors WHERE user_id = ? ORDER BY created_at ASC`)
    .bind(userId)
    .all<MonitorRow>();
  return result.results;
}

export async function getMonitor(
  db: D1Database,
  userId: string,
  monitorId: string,
): Promise<MonitorRow | null> {
  const row = await db
    .prepare(`SELECT ${MONITOR_COLUMNS} FROM monitors WHERE id = ? AND user_id = ?`)
    .bind(monitorId, userId)
    .first<MonitorRow>();
  return row ?? null;
}

export async function createMonitor(
  db: D1Database,
  userId: string,
  plan: string,
  input: MonitorCreateInput,
  now = Date.now(),
  env?: Env,
): Promise<MonitorRow> {
  const limits = planLimitsForPlan(plan);
  validateInterval(input.interval_minutes, limits);
  validateUrlField(input.url, 'URL');
  validateUrlField(input.webhook_url, 'Webhook URL');

  const sourceType = input.source_type ?? 'web_html';
  if (!monitorSourceTypeEnabled(env, sourceType, userId)) {
    throw new DomainError(403, 'source_type_disabled', 'This source type is not available.');
  }
  const monitorKind = input.monitor_kind ?? 'page';
  if (monitorKind === 'radar') {
    if (sourceType !== 'web_html') {
      throw new DomainError(
        400,
        'invalid_monitor',
        'Radar monitors only support public web XML URLs.',
      );
    }
    if (input.selector) {
      throw new DomainError(400, 'invalid_monitor', 'Radar monitors do not accept a CSS selector.');
    }
  }
  const radarMode = monitorKind === 'radar' ? (input.radar_mode ?? 'auto') : null;
  if (!isConnectedSourceType(sourceType) && (input.connection_id || input.source_config)) {
    throw new DomainError(
      400,
      'invalid_monitor',
      'Only connected monitors can set connection_id or source_config.',
    );
  }
  let sourceConfigHash: string | null = null;
  if (isConnectedSourceType(sourceType)) {
    if (!input.connection_id) {
      throw new DomainError(
        400,
        'invalid_monitor',
        'connection_id is required for connected monitors.',
      );
    }
    // Validate ownership + active status.
    const conn = await db
      .prepare('SELECT id, user_id, status, provider FROM connections WHERE id = ? AND user_id = ?')
      .bind(input.connection_id, userId)
      .first<{ id: string; user_id: string; status: string; provider: string }>();
    if (!conn) {
      throw new DomainError(403, 'forbidden', 'Connection not found.');
    }
    if (conn.status !== 'active') {
      throw new DomainError(400, 'invalid_monitor', 'Connection is not active.');
    }
    if (sourceType === 'mcp' && conn.provider !== 'mcp') {
      throw new DomainError(
        400,
        'invalid_monitor',
        'Connection provider does not match the source type.',
      );
    }
    if (!input.source_config) {
      throw new DomainError(
        400,
        'invalid_monitor',
        'source_config is required for connected monitors.',
      );
    }
    validateSourceConfig(conn.provider, input.source_config);
    sourceConfigHash = await sha256Hex(input.source_config);
    const connectedCount = await db
      .prepare(
        "SELECT COUNT(*) AS c FROM monitors WHERE user_id = ? AND source_type IN ('connected_app', 'mcp', 'webmcp') AND active = 1",
      )
      .bind(userId)
      .first<{ c: number }>();
    if ((connectedCount?.c ?? 0) >= limits.maxConnectedMonitors) {
      throw new DomainError(
        403,
        'plan_limit',
        `Your plan allows ${limits.maxConnectedMonitors} connected monitors.`,
      );
    }
  }

  const id = `mon_${crypto.randomUUID()}`;
  const result = await db
    .prepare(
      `INSERT INTO monitors (
         id, user_id, name, url, selector, client_label, interval_minutes, verify_enabled,
         verify_delay_seconds, webhook_max_attempts, webhook_retry_base_seconds, review_required,
         webhook_url, webhook_secret, active, health_status,
         source_type, monitor_kind, radar_mode, connection_id, source_config, source_config_hash,
         source_label, consecutive_failures, next_check_at, created_at, updated_at
       )
       SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'healthy',
              ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?
        WHERE (SELECT COUNT(*) FROM monitors WHERE user_id = ? AND active = 1) < ?`,
    )
    .bind(
      id,
      userId,
      input.name,
      input.url,
      input.selector ?? null,
      input.client_label ?? null,
      input.interval_minutes,
      input.verify_enabled,
      input.verify_delay_seconds,
      input.webhook_max_attempts ?? 3,
      input.webhook_retry_base_seconds ?? 60,
      input.review_required ?? 0,
      input.webhook_url,
      generateToken(32),
      sourceType,
      monitorKind,
      radarMode,
      input.connection_id ?? null,
      input.source_config ?? null,
      sourceConfigHash,
      input.source_label ?? null,
      now,
      now,
      now,
      userId,
      limits.maxMonitors,
    )
    .run();

  if ((result.meta?.changes ?? 0) === 0) {
    throw new DomainError(
      403,
      'plan_limit',
      `Your plan allows ${limits.maxMonitors} active monitor${limits.maxMonitors === 1 ? '' : 's'}. Pause or delete one first.`,
    );
  }

  const created = await getMonitor(db, userId, id);
  if (!created) throw new Error('Monitor was not stored');
  await writeAuditLog(db, {
    actorUserId: userId,
    actorType: 'user',
    action: 'monitor.create',
    targetType: 'monitor',
    targetId: id,
    metadata: {
      interval_minutes: input.interval_minutes,
      verify_enabled: input.verify_enabled,
      has_selector: Boolean(input.selector),
      monitor_kind: monitorKind,
    },
    now,
  });
  return created;
}

export async function updateMonitor(
  db: D1Database,
  userId: string,
  monitorId: string,
  plan: string,
  patch: MonitorUpdateInput,
  now = Date.now(),
  env?: Env,
): Promise<MonitorRow | null> {
  const existing = await getMonitor(db, userId, monitorId);
  if (!existing) return null;

  const limits = planLimitsForPlan(plan);
  if (patch.interval_minutes !== undefined) {
    validateInterval(patch.interval_minutes, limits);
  }
  if (patch.url !== undefined) validateUrlField(patch.url, 'URL');
  if (patch.webhook_url !== undefined) validateUrlField(patch.webhook_url, 'Webhook URL');

  if (patch.source_type !== undefined && patch.source_type !== existing.source_type) {
    throw new DomainError(
      400,
      'monitor_source_immutable',
      'Monitor source type cannot be changed.',
    );
  }
  if (patch.connection_id !== undefined && patch.connection_id !== existing.connection_id) {
    throw new DomainError(400, 'monitor_source_immutable', 'Monitor connection cannot be changed.');
  }

  const nextSourceType = patch.source_type ?? existing.source_type;
  const nextConnectionId =
    patch.connection_id !== undefined ? patch.connection_id : existing.connection_id;
  const nextSourceConfig =
    patch.source_config !== undefined ? patch.source_config : existing.source_config;
  const nextSourceLabel =
    patch.source_label !== undefined ? patch.source_label : existing.source_label;

  if (!monitorSourceTypeEnabled(env, nextSourceType, userId)) {
    throw new DomainError(403, 'source_type_disabled', 'This source type is not available.');
  }
  const nextMonitorKind = patch.monitor_kind ?? existing.monitor_kind;
  const nextSelector = patch.selector !== undefined ? patch.selector : existing.selector;
  if (nextMonitorKind === 'radar') {
    if (nextSourceType !== 'web_html') {
      throw new DomainError(
        400,
        'invalid_monitor',
        'Radar monitors only support public web XML URLs.',
      );
    }
    if (nextSelector) {
      throw new DomainError(400, 'invalid_monitor', 'Radar monitors do not accept a CSS selector.');
    }
  }
  const nextRadarMode =
    nextMonitorKind === 'radar' ? (patch.radar_mode ?? existing.radar_mode ?? 'auto') : null;
  if (!isConnectedSourceType(nextSourceType) && (nextConnectionId || nextSourceConfig)) {
    throw new DomainError(
      400,
      'invalid_monitor',
      'Only connected monitors can set connection_id or source_config.',
    );
  }
  let nextSourceConfigHash: string | null = null;
  if (isConnectedSourceType(nextSourceType)) {
    if (!nextConnectionId) {
      throw new DomainError(
        400,
        'invalid_monitor',
        'connection_id is required for connected monitors.',
      );
    }
    const conn = await db
      .prepare('SELECT id, user_id, status, provider FROM connections WHERE id = ? AND user_id = ?')
      .bind(nextConnectionId, userId)
      .first<{ id: string; user_id: string; status: string; provider: string }>();
    if (!conn) {
      throw new DomainError(403, 'forbidden', 'Connection not found.');
    }
    if (conn.status !== 'active') {
      throw new DomainError(400, 'invalid_monitor', 'Connection is not active.');
    }
    if (nextSourceType === 'mcp' && conn.provider !== 'mcp') {
      throw new DomainError(
        400,
        'invalid_monitor',
        'Connection provider does not match the source type.',
      );
    }
    if (!nextSourceConfig) {
      throw new DomainError(
        400,
        'invalid_monitor',
        'source_config is required for connected monitors.',
      );
    }
    validateSourceConfig(conn.provider, nextSourceConfig);
    nextSourceConfigHash = await sha256Hex(nextSourceConfig);
  }

  const next = {
    name: patch.name ?? existing.name,
    client_label: patch.client_label !== undefined ? patch.client_label : existing.client_label,
    url: patch.url ?? existing.url,
    selector: nextSelector,
    interval_minutes: patch.interval_minutes ?? existing.interval_minutes,
    webhook_url: patch.webhook_url ?? existing.webhook_url,
    verify_enabled: patch.verify_enabled ?? existing.verify_enabled,
    verify_delay_seconds: patch.verify_delay_seconds ?? existing.verify_delay_seconds,
    webhook_max_attempts: patch.webhook_max_attempts ?? existing.webhook_max_attempts,
    webhook_retry_base_seconds:
      patch.webhook_retry_base_seconds ?? existing.webhook_retry_base_seconds,
    review_required: patch.review_required ?? existing.review_required,
  };

  const resetBaseline =
    next.url !== existing.url ||
    next.selector !== existing.selector ||
    nextSourceType !== existing.source_type ||
    nextMonitorKind !== existing.monitor_kind ||
    nextRadarMode !== existing.radar_mode ||
    nextConnectionId !== existing.connection_id ||
    nextSourceConfig !== existing.source_config;

  const updateStatement = db
    .prepare(
      `UPDATE monitors
          SET name = ?, client_label = ?, url = ?, selector = ?, interval_minutes = ?,
              webhook_url = ?, verify_enabled = ?, verify_delay_seconds = ?,
              webhook_max_attempts = ?, webhook_retry_base_seconds = ?, review_required = ?,
              source_type = ?, monitor_kind = ?, radar_mode = ?,
              connection_id = ?, source_config = ?, source_config_hash = ?,
              source_label = ?, updated_at = ?
        WHERE id = ? AND user_id = ?`,
    )
    .bind(
      next.name,
      next.client_label,
      next.url,
      next.selector,
      next.interval_minutes,
      next.webhook_url,
      next.verify_enabled,
      next.verify_delay_seconds,
      next.webhook_max_attempts,
      next.webhook_retry_base_seconds,
      next.review_required,
      nextSourceType,
      nextMonitorKind,
      nextRadarMode,
      nextConnectionId,
      nextSourceConfig,
      nextSourceConfigHash,
      nextSourceLabel,
      now,
      monitorId,
      userId,
    );

  try {
    if (resetBaseline) {
      const resetStatement = db
        .prepare(
          `UPDATE monitors
              SET last_hash = NULL, last_raw_hash = NULL, baseline_snapshot_id = NULL,
                  health_status = 'healthy', health_reason = NULL, degraded_at = NULL,
                  consecutive_failures = 0, last_error = NULL, next_check_at = ?
            WHERE id = ? AND user_id = ?`,
        )
        .bind(now, monitorId, userId);
      await db.batch([updateStatement, resetStatement]);
    } else {
      await updateStatement.run();
    }
  } catch (error) {
    if (error instanceof DomainError) throw error;
    const message = error instanceof Error ? error.message : String(error);
    if (/immutable|trigger|constraint|RAISE|CHECK/i.test(message)) {
      throw new DomainError(400, 'invalid_monitor', `Monitor update rejected: ${message}`);
    }
    throw error;
  }

  const updated = await getMonitor(db, userId, monitorId);
  if (!updated) throw new Error('Monitor was not updated');
  const changedFields = (Object.keys(patch) as Array<keyof MonitorUpdateInput>).filter(
    (key) => patch[key] !== undefined,
  );
  await writeAuditLog(db, {
    actorUserId: userId,
    actorType: 'user',
    action: 'monitor.update',
    targetType: 'monitor',
    targetId: monitorId,
    metadata: { changed_fields: changedFields, baseline_reset: resetBaseline },
    now,
  });
  return updated;
}

export async function pauseMonitor(
  db: D1Database,
  userId: string,
  monitorId: string,
  now = Date.now(),
): Promise<MonitorRow | null> {
  const result = await db
    .prepare('UPDATE monitors SET active = 0, updated_at = ? WHERE id = ? AND user_id = ?')
    .bind(now, monitorId, userId)
    .run();
  if ((result.meta?.changes ?? 0) === 0) return null;
  await writeAuditLog(db, {
    actorUserId: userId,
    actorType: 'user',
    action: 'monitor.pause',
    targetType: 'monitor',
    targetId: monitorId,
    metadata: {},
    now,
  });
  return getMonitor(db, userId, monitorId);
}

export async function resumeMonitor(
  db: D1Database,
  userId: string,
  monitorId: string,
  plan: string,
  now = Date.now(),
): Promise<MonitorRow | null> {
  const existing = await getMonitor(db, userId, monitorId);
  if (!existing) return null;
  if (existing.active === 1) return existing;

  const limits = planLimitsForPlan(plan);
  const result = await db
    .prepare(
      `UPDATE monitors
          SET active = 1, updated_at = ?
        WHERE id = ? AND user_id = ? AND active = 0
          AND (SELECT COUNT(*) FROM monitors WHERE user_id = ? AND active = 1) < ?`,
    )
    .bind(now, monitorId, userId, userId, limits.maxMonitors)
    .run();
  if ((result.meta?.changes ?? 0) === 0) {
    throw new DomainError(
      403,
      'plan_limit',
      `Your plan allows ${limits.maxMonitors} active monitor${limits.maxMonitors === 1 ? '' : 's'}. Pause or delete one first.`,
    );
  }
  await writeAuditLog(db, {
    actorUserId: userId,
    actorType: 'user',
    action: 'monitor.resume',
    targetType: 'monitor',
    targetId: monitorId,
    metadata: {},
    now,
  });
  return getMonitor(db, userId, monitorId);
}

export async function deleteMonitor(
  db: D1Database,
  userId: string,
  monitorId: string,
  now = Date.now(),
): Promise<boolean> {
  const result = await db
    .prepare('DELETE FROM monitors WHERE id = ? AND user_id = ?')
    .bind(monitorId, userId)
    .run();
  if ((result.meta?.changes ?? 0) === 0) return false;
  await writeAuditLog(db, {
    actorUserId: userId,
    actorType: 'user',
    action: 'monitor.delete',
    targetType: 'monitor',
    targetId: monitorId,
    metadata: {},
    now,
  });
  return true;
}

export async function getMonitorWebhookSecrets(
  db: D1Database,
  userId: string,
  monitorId: string,
): Promise<{
  webhook_secret: string;
  webhook_secret_previous: string | null;
  webhook_secret_prev_expires_at: number | null;
} | null> {
  const row = await db
    .prepare(
      'SELECT webhook_secret, webhook_secret_previous, webhook_secret_prev_expires_at FROM monitors WHERE id = ? AND user_id = ?',
    )
    .bind(monitorId, userId)
    .first<{
      webhook_secret: string;
      webhook_secret_previous: string | null;
      webhook_secret_prev_expires_at: number | null;
    }>();
  return row ?? null;
}

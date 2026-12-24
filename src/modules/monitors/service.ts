import { DomainError } from '../shared/errors';
import { getPlanLimits, type PlanId, type PlanLimits } from '../shared/plans';
import { generateToken } from '../shared/tokens';
import { validatePublicUrl } from '../shared/url';
import type { MonitorCreateInput } from './input';

export interface MonitorRow {
  id: string;
  user_id: string;
  name: string;
  url: string;
  selector: string | null;
  client_label: string | null;
  interval_minutes: number;
  verify_enabled: number;
  verify_delay_seconds: number;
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

const MONITOR_COLUMNS = `id, user_id, name, url, selector, client_label, interval_minutes,
  verify_enabled, verify_delay_seconds, webhook_url, active, health_status, health_reason,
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
): Promise<MonitorRow> {
  const limits = planLimitsForPlan(plan);
  validateInterval(input.interval_minutes, limits);
  validateUrlField(input.url, 'URL');
  validateUrlField(input.webhook_url, 'Webhook URL');

  const id = `mon_${crypto.randomUUID()}`;
  const result = await db
    .prepare(
      `INSERT INTO monitors (
         id, user_id, name, url, selector, client_label, interval_minutes, verify_enabled,
         verify_delay_seconds, webhook_url, webhook_secret, active, health_status,
         consecutive_failures, next_check_at, created_at, updated_at
       )
       SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'healthy', 0, ?, ?, ?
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
      input.webhook_url,
      generateToken(32),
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
      `Your plan allows ${limits.maxMonitors} active monitors. Pause or delete one first.`,
    );
  }

  const created = await getMonitor(db, userId, id);
  if (!created) throw new Error('Monitor was not stored');
  return created;
}

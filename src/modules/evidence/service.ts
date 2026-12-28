import { DomainError } from '../shared/errors';
import { writeAuditLog } from '../shared/audit';
import { sha256Hex, generateToken } from '../shared/tokens';
import { getPlanLimits, type PlanId } from '../shared/plans';
import { listMonitors, type MonitorRow } from '../monitors/service';

export interface ReportRow {
  id: string;
  user_id: string;
  title: string;
  client_label: string | null;
  period_start: number;
  period_end: number;
  monitor_ids: string;
  payload: string;
  token_hash: string;
  expires_at: number;
  revoked_at: number | null;
  created_at: number;
  last_viewed_at: number | null;
  view_count: number;
}

export interface ReportCreateInput {
  title: string;
  client_label?: string | null;
  period_start: number | string;
  period_end: number | string;
  monitor_ids?: string[];
  client_label_filter?: string | null;
  expires_in_days?: number;
}

export interface CreatedReport {
  report: ReportRow;
  token: string;
}

function monthStartUtc(now: number): number {
  const date = new Date(now);
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1, 0, 0, 0, 0);
}

function placeholders(count: number): string {
  return Array.from({ length: count }, () => '?').join(', ');
}

function toNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    if (!Number.isNaN(parsed)) return parsed;
    const numeric = Number(value);
    if (Number.isFinite(numeric)) return numeric;
  }
  return null;
}

async function ownedMonitorIds(
  db: D1Database,
  userId: string,
  input: ReportCreateInput,
): Promise<string[]> {
  const monitors = await listMonitors(db, userId);
  // FR-18 does not limit reports to active monitors: a paused monitor can still
  // have coverage and verified changes inside the requested period.
  let selected: MonitorRow[] = [];
  if (Array.isArray(input.monitor_ids) && input.monitor_ids.length > 0) {
    const requested = new Set(input.monitor_ids);
    selected = monitors.filter((monitor) => requested.has(monitor.id));
  } else if (input.client_label_filter) {
    selected = monitors.filter((monitor) => monitor.client_label === input.client_label_filter);
  } else if (input.client_label) {
    selected = monitors.filter((monitor) => monitor.client_label === input.client_label);
  }

  if (selected.length === 0) {
    // Fall back to all monitors when no filter is provided.
    if (
      !input.client_label_filter &&
      !input.client_label &&
      (!Array.isArray(input.monitor_ids) || input.monitor_ids.length === 0)
    ) {
      selected = monitors;
    }
  }

  // Validate ownership already ensured by listMonitors.
  if (selected.length === 0) {
    throw new DomainError(400, 'invalid_report', 'No monitor matches the report selection.');
  }
  return selected.map((monitor) => monitor.id);
}

export async function countReportsThisMonth(
  db: D1Database,
  userId: string,
  now: number,
): Promise<number> {
  const row = await db
    .prepare('SELECT COUNT(*) AS total FROM evidence_reports WHERE user_id = ? AND created_at >= ?')
    .bind(userId, monthStartUtc(now))
    .first<{ total: number }>();
  return row?.total ?? 0;
}

interface AggregateRow {
  checks_total: number;
  checks_success: number;
  checks_failed: number;
  checks_noise_filtered: number;
  changes_confirmed: number;
  changes_transient: number;
  degraded_events: number;
  recovered_events: number;
}

async function buildPayload(
  db: D1Database,
  userId: string,
  title: string,
  clientLabel: string | null,
  periodStart: number,
  periodEnd: number,
  monitorIds: string[],
): Promise<Record<string, unknown>> {
  const monitors = await listMonitors(db, userId);
  const selectedMonitors = monitors.filter((monitor) => monitorIds.includes(monitor.id));

  const monitorPlaceholders = placeholders(monitorIds.length);

  // Coverage from daily stats.
  const statsRow = await db
    .prepare(
      `SELECT COALESCE(SUM(checks_total),0) AS checks_total,
              COALESCE(SUM(checks_success),0) AS checks_success,
              COALESCE(SUM(checks_failed),0) AS checks_failed,
              COALESCE(SUM(checks_noise_filtered),0) AS checks_noise_filtered,
              COALESCE(SUM(changes_confirmed),0) AS changes_confirmed,
              COALESCE(SUM(changes_transient),0) AS changes_transient,
              COALESCE(SUM(degraded_events),0) AS degraded_events,
              COALESCE(SUM(recovered_events),0) AS recovered_events
         FROM monitor_daily_stats
        WHERE monitor_id IN (${monitorPlaceholders})
          AND day_start_at >= ? AND day_start_at <= ?`,
    )
    .bind(...monitorIds, periodStart, periodEnd)
    .first<AggregateRow>();

  const coverage = {
    checks_total: statsRow?.checks_total ?? 0,
    checks_success: statsRow?.checks_success ?? 0,
    checks_failed: statsRow?.checks_failed ?? 0,
    success_rate:
      (statsRow?.checks_total ?? 0) > 0
        ? Math.round(((statsRow?.checks_success ?? 0) / (statsRow?.checks_total ?? 1)) * 100)
        : 0,
    checks_noise_filtered: statsRow?.checks_noise_filtered ?? 0,
  };

  // Verified changes.
  const changesResult = await db
    .prepare(
      `SELECT e.id, e.monitor_id, m.name AS monitor_name, e.created_at, e.previous_hash, e.current_hash, e.diff,
              e.receipt_hash, e.receipt_signature, e.receipt_key_id, e.receipt_payload
         FROM events e
         JOIN monitors m ON m.id = e.monitor_id
        WHERE e.type = 'change.detected'
          AND e.monitor_id IN (${monitorPlaceholders})
          AND e.created_at >= ? AND e.created_at <= ?
        ORDER BY e.created_at ASC`,
    )
    .bind(...monitorIds, periodStart, periodEnd)
    .all<{
      id: string;
      monitor_id: string;
      monitor_name: string;
      created_at: number;
      previous_hash: string | null;
      current_hash: string | null;
      diff: string | null;
      receipt_hash: string | null;
      receipt_signature: string | null;
      receipt_key_id: string | null;
      receipt_payload: string | null;
    }>();

  const verifiedChanges = changesResult.results.map((row) => ({
    event_id: row.id,
    monitor_id: row.monitor_id,
    monitor_name: row.monitor_name,
    created_at: row.created_at,
    previous_hash: row.previous_hash,
    current_hash: row.current_hash,
    diff: row.diff,
    receipt: row.receipt_hash
      ? {
          hash: row.receipt_hash,
          signature: row.receipt_signature,
          key_id: row.receipt_key_id,
          payload: row.receipt_payload,
        }
      : null,
  }));

  // Health incidents.
  const healthResult = await db
    .prepare(
      `SELECT e.id, e.monitor_id, m.name AS monitor_name, e.type, e.created_at, e.details
         FROM events e
         JOIN monitors m ON m.id = e.monitor_id
        WHERE e.type IN ('monitor.degraded','monitor.recovered')
          AND e.monitor_id IN (${monitorPlaceholders})
          AND e.created_at >= ? AND e.created_at <= ?
        ORDER BY e.created_at ASC`,
    )
    .bind(...monitorIds, periodStart, periodEnd)
    .all<{
      id: string;
      monitor_id: string;
      monitor_name: string;
      type: string;
      created_at: number;
      details: string | null;
    }>();

  const healthIncidents = healthResult.results.map((row) => {
    let parsedDetails: unknown = null;
    if (row.details) {
      try {
        parsedDetails = JSON.parse(row.details);
      } catch {
        parsedDetails = row.details;
      }
    }
    return {
      event_id: row.id,
      monitor_id: row.monitor_id,
      monitor_name: row.monitor_name,
      type: row.type,
      created_at: row.created_at,
      details: parsedDetails,
    };
  });

  // Noise stats.
  const transientRow = await db
    .prepare(
      `SELECT COUNT(*) AS total FROM change_candidates
        WHERE monitor_id IN (${monitorPlaceholders})
          AND status = 'transient'
          AND created_at >= ? AND created_at <= ?`,
    )
    .bind(...monitorIds, periodStart, periodEnd)
    .first<{ total: number }>();

  const rulesRow = await db
    .prepare(
      `SELECT COUNT(*) AS total FROM monitor_rules WHERE monitor_id IN (${monitorPlaceholders}) AND active = 1`,
    )
    .bind(...monitorIds)
    .first<{ total: number }>();

  const feedbackResult = await db
    .prepare(
      `SELECT ef.verdict AS verdict, COUNT(*) AS total
         FROM event_feedback ef
         JOIN events e ON e.id = ef.event_id
        WHERE e.monitor_id IN (${monitorPlaceholders})
          AND e.created_at >= ? AND e.created_at <= ?
        GROUP BY ef.verdict`,
    )
    .bind(...monitorIds, periodStart, periodEnd)
    .all<{ verdict: string; total: number }>();

  let usefulFeedback = 0;
  let noiseFeedback = 0;
  for (const row of feedbackResult.results) {
    if (row.verdict === 'useful') usefulFeedback = row.total;
    if (row.verdict === 'noise') noiseFeedback = row.total;
  }

  // Webhook stats.
  const webhookResult = await db
    .prepare(
      `SELECT outcome, duration_ms FROM webhook_deliveries
        WHERE monitor_id IN (${monitorPlaceholders})
          AND attempted_at >= ? AND attempted_at <= ?`,
    )
    .bind(...monitorIds, periodStart, periodEnd)
    .all<{ outcome: string; duration_ms: number | null }>();

  let delivered = 0;
  let failed = 0;
  const durations: number[] = [];
  for (const row of webhookResult.results) {
    if (row.outcome === 'delivered') delivered += 1;
    else failed += 1;
    if (typeof row.duration_ms === 'number') durations.push(row.duration_ms);
  }
  durations.sort((a, b) => a - b);
  const median =
    durations.length === 0
      ? 0
      : durations.length % 2 === 1
        ? durations[Math.floor(durations.length / 2)]!
        : Math.round((durations[durations.length / 2 - 1]! + durations[durations.length / 2]!) / 2);
  const maxDuration = durations.length === 0 ? 0 : Math.max(...durations);

  const webhooks = {
    delivered,
    failed,
    median_duration_ms: median,
    max_duration_ms: maxDuration,
  };

  const noise = {
    transient_candidates: transientRow?.total ?? 0,
    checks_noise_filtered: coverage.checks_noise_filtered,
    feedback_useful: usefulFeedback,
    feedback_noise: noiseFeedback,
    active_rules: rulesRow?.total ?? 0,
  };

  const payload: Record<string, unknown> = {
    title,
    client_label: clientLabel,
    period_start: periodStart,
    period_end: periodEnd,
    generated_at: Date.now(),
    monitors: selectedMonitors.map((monitor) => ({
      id: monitor.id,
      name: monitor.name,
      client_label: monitor.client_label,
    })),
    coverage: {
      checks_total: coverage.checks_total,
      checks_success: coverage.checks_success,
      checks_failed: coverage.checks_failed,
      success_rate: coverage.success_rate,
    },
    verified_changes: verifiedChanges,
    health_incidents: healthIncidents,
    noise,
    webhooks,
  };

  if (verifiedChanges.length === 0) {
    payload.value_message =
      'Monitoring maintained baseline stability: no verified changes were detected in this period.';
  }

  // Freeze an integrity hash over the canonical JSON payload (without the hash itself).
  payload.integrity_hash = await sha256Hex(JSON.stringify(payload));

  return payload;
}

export async function createReport(
  db: D1Database,
  userId: string,
  plan: string,
  input: ReportCreateInput,
  now = Date.now(),
): Promise<CreatedReport> {
  const resolvedPlan = (plan === 'starter' || plan === 'pro' ? plan : 'free') as PlanId;
  const limits = getPlanLimits(resolvedPlan);
  if (limits.evidenceReportsPerMonth <= 0) {
    throw new DomainError(403, 'plan_limit', 'Evidence Reports require a Starter or Pro plan.');
  }

  const title = typeof input.title === 'string' ? input.title.trim() : '';
  if (title.length === 0 || title.length > 120) {
    throw new DomainError(
      400,
      'invalid_report',
      'title is required and must be at most 120 characters.',
    );
  }

  const periodStart = toNumber(input.period_start);
  const periodEnd = toNumber(input.period_end);
  if (periodStart === null || periodEnd === null || periodStart >= periodEnd) {
    throw new DomainError(400, 'invalid_report', 'period_start must be before period_end.');
  }

  const retentionCutoff = now - limits.retentionDays * 24 * 60 * 60 * 1000;
  if (periodStart < retentionCutoff) {
    throw new DomainError(
      422,
      'period_out_of_retention',
      `period_start is outside the ${limits.name} plan's ${limits.retentionDays}-day retention window.`,
    );
  }

  const used = await countReportsThisMonth(db, userId, now);
  if (used >= limits.evidenceReportsPerMonth) {
    throw new DomainError(403, 'report_limit', 'Monthly Evidence Report quota exceeded.');
  }

  const monitorIds = await ownedMonitorIds(db, userId, input);
  if (monitorIds.length === 0) {
    throw new DomainError(400, 'invalid_report', 'No monitor matches the report selection.');
  }

  const clientLabel =
    input.client_label !== undefined ? input.client_label : (input.client_label_filter ?? null);

  const expiresInDaysRaw = input.expires_in_days;
  const expiresInDays =
    typeof expiresInDaysRaw === 'number' && Number.isFinite(expiresInDaysRaw)
      ? Math.min(90, Math.max(1, Math.round(expiresInDaysRaw)))
      : 30;
  const expiresAt = now + expiresInDays * 24 * 60 * 60 * 1000;

  const payload = await buildPayload(
    db,
    userId,
    title,
    clientLabel,
    periodStart,
    periodEnd,
    monitorIds,
  );

  const token = generateToken(32);
  const tokenHash = await sha256Hex(token);
  const id = `rep_${crypto.randomUUID()}`;

  await db
    .prepare(
      `INSERT INTO evidence_reports (
         id, user_id, title, client_label, period_start, period_end, monitor_ids, payload,
         token_hash, expires_at, created_at, view_count
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
    )
    .bind(
      id,
      userId,
      title,
      clientLabel,
      periodStart,
      periodEnd,
      JSON.stringify(monitorIds),
      JSON.stringify(payload),
      tokenHash,
      expiresAt,
      now,
    )
    .run();

  const report = await db
    .prepare(
      'SELECT id, user_id, title, client_label, period_start, period_end, monitor_ids, payload, token_hash, expires_at, revoked_at, created_at, last_viewed_at, view_count FROM evidence_reports WHERE id = ?',
    )
    .bind(id)
    .first<ReportRow>();
  if (!report) throw new Error('Report was not stored');

  await writeAuditLog(db, {
    actorUserId: userId,
    actorType: 'user',
    action: 'report.create',
    targetType: 'evidence_report',
    targetId: id,
    metadata: {
      plan: resolvedPlan,
      monitor_count: monitorIds.length,
      expires_at: expiresAt,
    },
    now,
  });

  return { report, token };
}

export async function listReports(db: D1Database, userId: string): Promise<ReportRow[]> {
  const result = await db
    .prepare(
      'SELECT id, user_id, title, client_label, period_start, period_end, monitor_ids, payload, token_hash, expires_at, revoked_at, created_at, last_viewed_at, view_count FROM evidence_reports WHERE user_id = ? ORDER BY created_at DESC',
    )
    .bind(userId)
    .all<ReportRow>();
  return result.results;
}

export async function getReportByToken(
  db: D1Database,
  token: string,
  now = Date.now(),
): Promise<ReportRow | null> {
  if (!token || token.length < 10) return null;
  const tokenHash = await sha256Hex(token);
  const row = await db
    .prepare(
      'SELECT id, user_id, title, client_label, period_start, period_end, monitor_ids, payload, token_hash, expires_at, revoked_at, created_at, last_viewed_at, view_count FROM evidence_reports WHERE token_hash = ? AND revoked_at IS NULL AND expires_at > ?',
    )
    .bind(tokenHash, now)
    .first<ReportRow>();
  if (!row) return null;
  await db
    .prepare(
      'UPDATE evidence_reports SET last_viewed_at = ?, view_count = view_count + 1 WHERE id = ?',
    )
    .bind(now, row.id)
    .run();
  return row;
}

export async function revokeReport(
  db: D1Database,
  userId: string,
  reportId: string,
  now = Date.now(),
): Promise<boolean> {
  const result = await db
    .prepare(
      'UPDATE evidence_reports SET revoked_at = ? WHERE id = ? AND user_id = ? AND revoked_at IS NULL',
    )
    .bind(now, reportId, userId)
    .run();
  const revoked = (result.meta?.changes ?? 0) > 0;
  if (revoked) {
    await writeAuditLog(db, {
      actorUserId: userId,
      actorType: 'user',
      action: 'report.revoke',
      targetType: 'evidence_report',
      targetId: reportId,
      metadata: {},
      now,
    });
  }
  return revoked;
}

export async function regenerateReport(
  db: D1Database,
  userId: string,
  plan: string,
  reportId: string,
  now = Date.now(),
): Promise<CreatedReport | null> {
  const existing = await db
    .prepare(
      'SELECT id, user_id, title, client_label, period_start, period_end, monitor_ids, payload, token_hash, expires_at, revoked_at, created_at, last_viewed_at, view_count FROM evidence_reports WHERE id = ? AND user_id = ?',
    )
    .bind(reportId, userId)
    .first<ReportRow>();
  if (!existing) return null;

  const resolvedPlan = (plan === 'starter' || plan === 'pro' ? plan : 'free') as PlanId;
  const limits = getPlanLimits(resolvedPlan);
  if (limits.evidenceReportsPerMonth <= 0) {
    throw new DomainError(403, 'plan_limit', 'Evidence Reports require a Starter or Pro plan.');
  }
  const used = await countReportsThisMonth(db, userId, now);
  if (used >= limits.evidenceReportsPerMonth) {
    throw new DomainError(403, 'report_limit', 'Monthly Evidence Report quota exceeded.');
  }

  const token = generateToken(32);
  const tokenHash = await sha256Hex(token);
  const newId = `rep_${crypto.randomUUID()}`;
  const expiresAt = now + 30 * 24 * 60 * 60 * 1000;

  await db
    .prepare(
      `INSERT INTO evidence_reports (
         id, user_id, title, client_label, period_start, period_end, monitor_ids, payload,
         token_hash, expires_at, created_at, view_count
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
    )
    .bind(
      newId,
      userId,
      existing.title,
      existing.client_label,
      existing.period_start,
      existing.period_end,
      existing.monitor_ids,
      existing.payload,
      tokenHash,
      expiresAt,
      now,
    )
    .run();

  await db
    .prepare('UPDATE evidence_reports SET revoked_at = ? WHERE id = ? AND user_id = ?')
    .bind(now, reportId, userId)
    .run();

  const report = await db
    .prepare(
      'SELECT id, user_id, title, client_label, period_start, period_end, monitor_ids, payload, token_hash, expires_at, revoked_at, created_at, last_viewed_at, view_count FROM evidence_reports WHERE id = ?',
    )
    .bind(newId)
    .first<ReportRow>();
  if (!report) throw new Error('Report was not stored');

  await writeAuditLog(db, {
    actorUserId: userId,
    actorType: 'user',
    action: 'report.regenerate',
    targetType: 'evidence_report',
    targetId: newId,
    metadata: { previous_report_id: reportId, plan: resolvedPlan, expires_at: expiresAt },
    now,
  });

  return { report, token };
}

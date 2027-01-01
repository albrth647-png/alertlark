import { DomainError } from '../shared/errors';
import { getPlanLimits } from '../shared/plans';
import { resolvePlanId } from '../monitors/service';

export const DATA_EXPORT_SCHEMA = 'alertlark.data-export.v1';
export const DEFAULT_DATA_EXPORT_LIMIT = 500;
export const MAX_DATA_EXPORT_LIMIT = 2000;
export const MAX_DATA_EXPORT_JSON_BYTES = 2 * 1024 * 1024;
export const MAX_DATA_EXPORT_CSV_BYTES = 5 * 1024 * 1024;
const MAX_COLLECTION_ROWS = 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const COLLECTION_LIMIT = MAX_COLLECTION_ROWS + 1;

export interface DataExportPagination {
  limit: number;
  offset: number;
}

export interface DataExportOptions {
  now?: number;
  limit?: number;
  offset?: number;
}

interface ProfileRow {
  id: string;
  github_id: string;
  github_login: string;
  email: string | null;
  plan: string;
  plan_expires_at: number | null;
  created_at: number;
  updated_at: number;
}

interface PaginatedEvents {
  rows: Record<string, unknown>[];
  hasMore: boolean;
}

export interface DataExportResult {
  meta: {
    schema: string;
    generated_at: string;
    generated_at_ms: number;
    plan: string;
    retention_days: number;
    retention_cutoff_at: number;
    limits: {
      event_limit: number;
      event_offset: number;
      max_event_limit: number;
      max_json_bytes: number;
      max_collection_rows: number;
      max_csv_bytes: number;
    };
    pagination: {
      events: {
        limit: number;
        offset: number;
        returned: number;
        has_more: boolean;
        next_offset: number | null;
      };
    };
    truncated_collections: string[];
  };
  profile: Record<string, unknown>;
  monitors: Record<string, unknown>[];
  rules: Record<string, unknown>[];
  events: Record<string, unknown>[];
  reports: Record<string, unknown>[];
  connections: Record<string, unknown>[];
  connection_usage: Record<string, unknown>[];
  tokens: {
    api_keys: Record<string, unknown>[];
    sessions: Record<string, unknown>[];
    feed_tokens: Record<string, unknown>[];
    export_tokens: Record<string, unknown>[];
  };
  orders: Record<string, unknown>[];
  audit_logs: Record<string, unknown>[];
  feedback: Record<string, unknown>[];
  review_queue: Record<string, unknown>[];
  maintenance_windows: Record<string, unknown>[];
  client_brands: Record<string, unknown>[];
  monitor_daily_stats: Record<string, unknown>[];
  webhook_deliveries: Record<string, unknown>[];
  cluster_suppressions: Record<string, unknown>[];
  waitlist: Record<string, unknown>[];
  agent_devices: Record<string, unknown>[];
  agent_jobs: Record<string, unknown>[];
  agent_snapshots: Record<string, unknown>[];
  agent_vault_metadata: Record<string, unknown>[];
  agent_approvals: Record<string, unknown>[];
  agent_push_subscriptions: Record<string, unknown>[];
  agent_ntfy_settings: Record<string, unknown>[];
}

function parseJsonField(raw: string | null): unknown {
  if (raw === null) return null;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return raw;
  }
}

function resolvePagination(options: DataExportOptions): DataExportPagination {
  const limit = options.limit ?? DEFAULT_DATA_EXPORT_LIMIT;
  const offset = options.offset ?? 0;
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_DATA_EXPORT_LIMIT) {
    throw new DomainError(
      400,
      'invalid_export',
      `limit must be an integer between 1 and ${MAX_DATA_EXPORT_LIMIT}.`,
    );
  }
  if (!Number.isInteger(offset) || offset < 0 || offset > 1_000_000) {
    throw new DomainError(
      400,
      'invalid_export',
      'offset must be an integer between 0 and 1000000.',
    );
  }
  return { limit, offset };
}

export function parseDataExportPagination(query: {
  limit?: string;
  offset?: string;
}): DataExportPagination {
  const parse = (name: 'limit' | 'offset', fallback: number): number => {
    const raw = query[name];
    if (raw === undefined || raw === '') return fallback;
    if (!/^\d+$/.test(raw)) {
      throw new DomainError(400, 'invalid_export', `${name} must be a non-negative integer.`);
    }
    const value = Number(raw);
    if (!Number.isSafeInteger(value)) {
      throw new DomainError(400, 'invalid_export', `${name} is out of range.`);
    }
    return value;
  };
  return resolvePagination({
    limit: parse('limit', DEFAULT_DATA_EXPORT_LIMIT),
    offset: parse('offset', 0),
  });
}

async function fetchCapped<T>(
  db: D1Database,
  sql: string,
  binds: unknown[],
  onTruncated?: () => void,
): Promise<T[]> {
  const result = await db
    .prepare(sql)
    .bind(...binds)
    .all<T>();
  if (result.results.length > MAX_COLLECTION_ROWS) {
    onTruncated?.();
    return result.results.slice(0, MAX_COLLECTION_ROWS);
  }
  return result.results;
}

async function fetchEvents(
  db: D1Database,
  userId: string,
  cutoff: number,
  pagination: DataExportPagination,
): Promise<PaginatedEvents> {
  const result = await db
    .prepare(
      `SELECT e.id, e.monitor_id, m.name AS monitor_name, m.url AS monitor_url,
              e.type, e.diff, e.details, e.previous_hash, e.current_hash, e.status,
              e.attempts, e.next_attempt_at, e.last_error, e.replay_count, e.created_at,
              e.delivered_at, e.suppressed, e.expected, e.receipt_hash, e.receipt_signature,
              e.receipt_key_id, e.receipt_payload
         FROM events e
         JOIN monitors m ON m.id = e.monitor_id
        WHERE m.user_id = ? AND e.created_at >= ?
        ORDER BY e.created_at DESC, e.id DESC
        LIMIT ? OFFSET ?`,
    )
    .bind(userId, cutoff, pagination.limit + 1, pagination.offset)
    .all<Record<string, unknown>>();
  const hasMore = result.results.length > pagination.limit;
  return {
    rows: hasMore ? result.results.slice(0, pagination.limit) : result.results,
    hasMore,
  };
}

export async function buildDataExport(
  db: D1Database,
  userId: string,
  options: DataExportOptions = {},
): Promise<DataExportResult> {
  const now = options.now ?? Date.now();
  const pagination = resolvePagination(options);
  const profile = await db
    .prepare(
      `SELECT id, github_id, github_login, email, plan, plan_expires_at, created_at, updated_at
         FROM users
        WHERE id = ? AND deleted_at IS NULL`,
    )
    .bind(userId)
    .first<ProfileRow>();
  if (!profile) {
    throw new DomainError(404, 'not_found', 'Account not found.');
  }
  const planId = resolvePlanId(profile.plan);
  const limits = getPlanLimits(planId);
  const cutoff = now - limits.retentionDays * DAY_MS;
  const truncated = new Set<string>();
  const markTruncated = (name: string): void => {
    truncated.add(name);
  };

  const rawMonitors = await fetchCapped<Record<string, unknown>>(
    db,
    `SELECT id, name, url, selector, source_type, monitor_kind, radar_mode, connection_id,
            source_config, source_config_hash, source_label, client_label, interval_minutes,
            verify_enabled, verify_delay_seconds, webhook_max_attempts,
            webhook_retry_base_seconds, review_required, webhook_url, active, health_status,
            health_reason, degraded_at, last_checked_at, last_success_at, last_hash,
            last_raw_hash, baseline_snapshot_id, consecutive_failures, last_error, next_check_at,
            created_at, updated_at,
            CASE WHEN webhook_secret IS NOT NULL AND length(webhook_secret) > 0 THEN 1 ELSE 0 END
              AS has_webhook_secret,
            CASE WHEN webhook_secret_previous IS NOT NULL THEN 1 ELSE 0 END
              AS has_webhook_secret_previous
       FROM monitors
      WHERE user_id = ?
      ORDER BY created_at ASC
      LIMIT ?`,
    [userId, COLLECTION_LIMIT],
    () => markTruncated('monitors'),
  );
  const monitors = rawMonitors.map((row) => ({
    ...row,
    source_config: parseJsonField(typeof row.source_config === 'string' ? row.source_config : null),
  }));

  const rules = await fetchCapped<Record<string, unknown>>(
    db,
    `SELECT r.id, r.monitor_id, r.type, r.pattern, r.active, r.created_from_event_id,
            r.created_by_user_id, r.created_at, r.updated_at, r.platform_pack,
            r.platform_pack_version
       FROM monitor_rules r
       JOIN monitors m ON m.id = r.monitor_id
      WHERE m.user_id = ?
      ORDER BY r.created_at ASC
      LIMIT ?`,
    [userId, COLLECTION_LIMIT],
    () => markTruncated('rules'),
  );

  const events = await fetchEvents(db, userId, cutoff, pagination);

  const rawReports = await fetchCapped<Record<string, unknown>>(
    db,
    `SELECT id, title, client_label, period_start, period_end, monitor_ids, payload,
            expires_at, revoked_at, created_at, last_viewed_at, view_count
       FROM evidence_reports
      WHERE user_id = ?
      ORDER BY created_at DESC
      LIMIT ?`,
    [userId, COLLECTION_LIMIT],
    () => markTruncated('reports'),
  );
  const reports = rawReports.map((row) => ({
    ...row,
    monitor_ids: parseJsonField(typeof row.monitor_ids === 'string' ? row.monitor_ids : null),
    payload: parseJsonField(typeof row.payload === 'string' ? row.payload : null),
  }));

  const connections = await fetchCapped<Record<string, unknown>>(
    db,
    `SELECT id, provider, auth_type, external_account_id, display_name, scopes, status,
            token_key_version, client_id, access_expires_at, refresh_expires_at,
            last_refreshed_at, last_used_at, last_error_code, last_error_at, created_at,
            updated_at, revoked_at,
            CASE WHEN access_token_enc IS NOT NULL THEN 1 ELSE 0 END AS has_access_token,
            CASE WHEN refresh_token_enc IS NOT NULL THEN 1 ELSE 0 END AS has_refresh_token,
            CASE WHEN client_secret_enc IS NOT NULL THEN 1 ELSE 0 END AS has_client_secret,
            CASE WHEN config_json IS NOT NULL THEN 1 ELSE 0 END AS has_config
       FROM connections
      WHERE user_id = ?
      ORDER BY created_at ASC
      LIMIT ?`,
    [userId, COLLECTION_LIMIT],
    () => markTruncated('connections'),
  );

  const connectionUsage = await fetchCapped<Record<string, unknown>>(
    db,
    `SELECT u.connection_id, u.day_start_at, u.provider, u.api_calls, u.api_errors,
            u.api_rate_limited, u.snapshot_bytes, u.updated_at
       FROM connector_usage_daily u
       JOIN connections c ON c.id = u.connection_id
      WHERE c.user_id = ?
      ORDER BY u.day_start_at DESC
      LIMIT ?`,
    [userId, COLLECTION_LIMIT],
    () => markTruncated('connection_usage'),
  );

  const apiKeys = await fetchCapped<Record<string, unknown>>(
    db,
    `SELECT id, prefix, label, created_at, last_used_at, revoked_at
       FROM api_keys
      WHERE user_id = ?
      ORDER BY created_at DESC
      LIMIT ?`,
    [userId, COLLECTION_LIMIT],
    () => markTruncated('tokens.api_keys'),
  );
  const sessions = await fetchCapped<Record<string, unknown>>(
    db,
    `SELECT id, expires_at, created_at, revoked_at
       FROM sessions
      WHERE user_id = ?
      ORDER BY created_at DESC
      LIMIT ?`,
    [userId, COLLECTION_LIMIT],
    () => markTruncated('tokens.sessions'),
  );
  const feedTokens = await fetchCapped<Record<string, unknown>>(
    db,
    `SELECT id, label, client_label, expires_at, revoked_at, created_at, last_access_at
       FROM change_feed_tokens
      WHERE user_id = ?
      ORDER BY created_at DESC
      LIMIT ?`,
    [userId, COLLECTION_LIMIT],
    () => markTruncated('tokens.feed_tokens'),
  );
  const exportTokens = await fetchCapped<Record<string, unknown>>(
    db,
    `SELECT id, monitor_id, expires_at, revoked_at, created_at
       FROM export_tokens
      WHERE user_id = ?
      ORDER BY created_at DESC
      LIMIT ?`,
    [userId, COLLECTION_LIMIT],
    () => markTruncated('tokens.export_tokens'),
  );

  const orders = await fetchCapped<Record<string, unknown>>(
    db,
    `SELECT id, plan, amount_usd_cents, provider, provider_order_id, checkout_url, status,
            tx_hash, created_at, paid_at, expires_at, reconcile_attempts, last_reconciled_at,
            CASE WHEN ipn_token IS NOT NULL THEN 1 ELSE 0 END AS has_ipn_token
       FROM orders
      WHERE user_id = ?
      ORDER BY created_at DESC
      LIMIT ?`,
    [userId, COLLECTION_LIMIT],
    () => markTruncated('orders'),
  );

  const rawAuditLogs = await fetchCapped<Record<string, unknown>>(
    db,
    `SELECT id, actor_type, action, target_type, target_id, metadata, created_at
       FROM audit_logs
      WHERE actor_user_id = ? OR (target_type = 'user' AND target_id = ?)
      ORDER BY created_at DESC
      LIMIT ?`,
    [userId, userId, COLLECTION_LIMIT],
    () => markTruncated('audit_logs'),
  );
  const auditLogs = rawAuditLogs.map((row) => ({
    ...row,
    metadata: parseJsonField(typeof row.metadata === 'string' ? row.metadata : null),
  }));

  const feedback = await fetchCapped<Record<string, unknown>>(
    db,
    `SELECT f.id, f.event_id, f.verdict, f.created_at, f.updated_at
       FROM event_feedback f
       JOIN events e ON e.id = f.event_id
       JOIN monitors m ON m.id = e.monitor_id
      WHERE f.user_id = ? AND m.user_id = ? AND e.created_at >= ?
      ORDER BY f.created_at DESC
      LIMIT ?`,
    [userId, userId, cutoff, COLLECTION_LIMIT],
    () => markTruncated('feedback'),
  );

  const reviewQueue = await fetchCapped<Record<string, unknown>>(
    db,
    `SELECT id, monitor_id, event_id, status, created_at, resolved_at, resolved_by_user_id
       FROM review_queue
      WHERE user_id = ?
      ORDER BY created_at DESC
      LIMIT ?`,
    [userId, COLLECTION_LIMIT],
    () => markTruncated('review_queue'),
  );

  const maintenanceWindows = await fetchCapped<Record<string, unknown>>(
    db,
    `SELECT id, monitor_id, starts_at, ends_at, weekday, start_minute, end_minute, created_at
       FROM maintenance_windows
      WHERE user_id = ?
      ORDER BY created_at DESC
      LIMIT ?`,
    [userId, COLLECTION_LIMIT],
    () => markTruncated('maintenance_windows'),
  );

  const clientBrands = await fetchCapped<Record<string, unknown>>(
    db,
    `SELECT client_label, display_name, color, created_at, updated_at
       FROM client_brands
      WHERE user_id = ?
      ORDER BY client_label ASC
      LIMIT ?`,
    [userId, COLLECTION_LIMIT],
    () => markTruncated('client_brands'),
  );

  const monitorDailyStats = await fetchCapped<Record<string, unknown>>(
    db,
    `SELECT s.monitor_id, s.day_start_at, s.checks_total, s.checks_success, s.checks_failed,
            s.verification_checks, s.checks_noise_filtered, s.candidates_created,
            s.changes_confirmed, s.changes_transient, s.degraded_events, s.recovered_events,
            s.updated_at
       FROM monitor_daily_stats s
       JOIN monitors m ON m.id = s.monitor_id
      WHERE m.user_id = ?
      ORDER BY s.day_start_at DESC
      LIMIT ?`,
    [userId, COLLECTION_LIMIT],
    () => markTruncated('monitor_daily_stats'),
  );

  const webhookDeliveries = await fetchCapped<Record<string, unknown>>(
    db,
    `SELECT w.id, w.event_id, w.monitor_id, w.kind, w.attempt, w.outcome, w.response_status,
            w.error, w.duration_ms, w.attempted_at
       FROM webhook_deliveries w
       JOIN monitors m ON m.id = w.monitor_id
      WHERE m.user_id = ? AND w.attempted_at >= ?
      ORDER BY w.attempted_at DESC
      LIMIT ?`,
    [userId, cutoff, COLLECTION_LIMIT],
    () => markTruncated('webhook_deliveries'),
  );

  const clusterSuppressions = await fetchCapped<Record<string, unknown>>(
    db,
    `SELECT cluster_id, created_at
       FROM cluster_suppressions
      WHERE user_id = ?
      ORDER BY created_at DESC
      LIMIT ?`,
    [userId, COLLECTION_LIMIT],
    () => markTruncated('cluster_suppressions'),
  );

  const agentDevices = await fetchCapped<Record<string, unknown>>(
    db,
    `SELECT id, platform, label, last_seen_at, created_at, updated_at
       FROM agent_devices
      WHERE user_id = ?
      ORDER BY created_at ASC
      LIMIT ?`,
    [userId, COLLECTION_LIMIT],
    () => markTruncated('agent_devices'),
  );

  const agentJobs = await fetchCapped<Record<string, unknown>>(
    db,
    `SELECT id, monitor_id, device_id, status, scheduled_for, attempts, last_error,
            created_at, updated_at
       FROM agent_jobs
      WHERE user_id = ?
      ORDER BY created_at DESC
      LIMIT ?`,
    [userId, COLLECTION_LIMIT],
    () => markTruncated('agent_jobs'),
  );

  const agentSnapshots = await fetchCapped<Record<string, unknown>>(
    db,
    `SELECT id, monitor_id, job_id, content_hash, is_baseline, captured_at, structured_ref,
            created_at
       FROM agent_snapshots
      WHERE user_id = ?
      ORDER BY created_at DESC
      LIMIT ?`,
    [userId, COLLECTION_LIMIT],
    () => markTruncated('agent_snapshots'),
  );

  const agentVaultMetadata = await fetchCapped<Record<string, unknown>>(
    db,
    `SELECT id, device_id, kdf, kdf_params_json, backup_ref, created_at, updated_at
       FROM agent_vault_metadata
      WHERE user_id = ?
      ORDER BY created_at ASC
      LIMIT ?`,
    [userId, COLLECTION_LIMIT],
    () => markTruncated('agent_vault_metadata'),
  );

  // Code hashes and push key material are excluded from the export.
  const agentApprovals = await fetchCapped<Record<string, unknown>>(
    db,
    `SELECT id, job_id, device_id, direction, expires_at, attempts, max_attempts, used_at,
            created_at
       FROM agent_approvals
      WHERE user_id = ?
      ORDER BY created_at DESC
      LIMIT ?`,
    [userId, COLLECTION_LIMIT],
    () => markTruncated('agent_approvals'),
  );

  const agentPushSubscriptions = await fetchCapped<Record<string, unknown>>(
    db,
    `SELECT id, device_id, endpoint, active, created_at, updated_at
       FROM agent_push_subscriptions
      WHERE user_id = ?
      ORDER BY created_at DESC
      LIMIT ?`,
    [userId, COLLECTION_LIMIT],
    () => markTruncated('agent_push_subscriptions'),
  );

  const agentNtfySettings = await fetchCapped<Record<string, unknown>>(
    db,
    `SELECT user_id, enabled, topic, consent_at, fallback_to_ntfy, updated_at
       FROM agent_ntfy_settings
      WHERE user_id = ?
      LIMIT ?`,
    [userId, COLLECTION_LIMIT],
    () => markTruncated('agent_ntfy_settings'),
  );

  let waitlist: Record<string, unknown>[] = [];
  if (profile.email) {
    waitlist = await fetchCapped<Record<string, unknown>>(
      db,
      `SELECT id, email, role, client_count, current_tool, main_pain, willingness_to_pay,
              source, consent_at, created_at
         FROM waitlist
        WHERE email = ?
        LIMIT ?`,
      [profile.email.trim().toLowerCase(), COLLECTION_LIMIT],
      () => markTruncated('waitlist'),
    );
  }

  return {
    meta: {
      schema: DATA_EXPORT_SCHEMA,
      generated_at: new Date(now).toISOString(),
      generated_at_ms: now,
      plan: planId,
      retention_days: limits.retentionDays,
      retention_cutoff_at: cutoff,
      limits: {
        event_limit: pagination.limit,
        event_offset: pagination.offset,
        max_event_limit: MAX_DATA_EXPORT_LIMIT,
        max_json_bytes: MAX_DATA_EXPORT_JSON_BYTES,
        max_collection_rows: MAX_COLLECTION_ROWS,
        max_csv_bytes: MAX_DATA_EXPORT_CSV_BYTES,
      },
      pagination: {
        events: {
          limit: pagination.limit,
          offset: pagination.offset,
          returned: events.rows.length,
          has_more: events.hasMore,
          next_offset: events.hasMore ? pagination.offset + events.rows.length : null,
        },
      },
      truncated_collections: [...truncated].sort(),
    },
    profile: {
      id: profile.id,
      github_id: profile.github_id,
      github_login: profile.github_login,
      email: profile.email,
      plan: profile.plan,
      plan_expires_at: profile.plan_expires_at,
      created_at: profile.created_at,
      updated_at: profile.updated_at,
    },
    monitors,
    rules,
    events: events.rows,
    reports,
    connections,
    connection_usage: connectionUsage,
    tokens: {
      api_keys: apiKeys,
      sessions,
      feed_tokens: feedTokens,
      export_tokens: exportTokens,
    },
    orders,
    audit_logs: auditLogs,
    feedback,
    review_queue: reviewQueue,
    maintenance_windows: maintenanceWindows,
    client_brands: clientBrands,
    monitor_daily_stats: monitorDailyStats,
    webhook_deliveries: webhookDeliveries,
    cluster_suppressions: clusterSuppressions,
    waitlist,
    agent_devices: agentDevices,
    agent_jobs: agentJobs,
    agent_snapshots: agentSnapshots,
    agent_vault_metadata: agentVaultMetadata,
    agent_approvals: agentApprovals,
    agent_push_subscriptions: agentPushSubscriptions,
    agent_ntfy_settings: agentNtfySettings,
  };
}

export function serializeDataExport(data: DataExportResult): string {
  const body = JSON.stringify(data, null, 2);
  const bytes = new TextEncoder().encode(body).length;
  if (bytes > MAX_DATA_EXPORT_JSON_BYTES) {
    throw new DomainError(
      413,
      'export_too_large',
      `Data export exceeds the ${MAX_DATA_EXPORT_JSON_BYTES} byte limit. Use the CSV downloads or a smaller limit/offset range.`,
    );
  }
  return body;
}

export function csvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  let text: string;
  if (typeof value === 'string') text = value;
  else if (typeof value === 'number' || typeof value === 'boolean') text = String(value);
  else text = JSON.stringify(value);
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

export function renderCsv(columns: string[], rows: Record<string, unknown>[]): string {
  const lines = [columns.map(csvCell).join(',')];
  for (const row of rows) {
    lines.push(columns.map((column) => csvCell(row[column])).join(','));
  }
  return `${lines.join('\r\n')}\r\n`;
}

export const MONITOR_CSV_COLUMNS = [
  'id',
  'name',
  'url',
  'selector',
  'source_type',
  'monitor_kind',
  'radar_mode',
  'connection_id',
  'source_config',
  'source_label',
  'client_label',
  'interval_minutes',
  'verify_enabled',
  'verify_delay_seconds',
  'webhook_max_attempts',
  'webhook_retry_base_seconds',
  'review_required',
  'webhook_url',
  'has_webhook_secret',
  'has_webhook_secret_previous',
  'active',
  'health_status',
  'health_reason',
  'degraded_at',
  'last_checked_at',
  'last_success_at',
  'last_hash',
  'last_raw_hash',
  'baseline_snapshot_id',
  'last_error',
  'next_check_at',
  'created_at',
  'updated_at',
] as const;

export const EVENT_CSV_COLUMNS = [
  'id',
  'monitor_id',
  'monitor_name',
  'monitor_url',
  'type',
  'status',
  'expected',
  'suppressed',
  'diff',
  'details',
  'previous_hash',
  'current_hash',
  'attempts',
  'replay_count',
  'last_error',
  'created_at',
  'delivered_at',
  'receipt_hash',
  'receipt_key_id',
] as const;

export async function buildMonitorsCsv(
  db: D1Database,
  userId: string,
): Promise<{ csv: string; rows: number; truncated: boolean }> {
  const data = await buildDataExport(db, userId, {
    limit: 1,
    offset: 0,
  });
  const csv = renderCsv([...MONITOR_CSV_COLUMNS], data.monitors);
  if (new TextEncoder().encode(csv).length > MAX_DATA_EXPORT_CSV_BYTES) {
    throw new DomainError(413, 'export_too_large', 'CSV export exceeds the maximum size.');
  }
  return {
    csv,
    rows: data.monitors.length,
    truncated: data.meta.truncated_collections.includes('monitors'),
  };
}

export async function buildEventsCsv(
  db: D1Database,
  userId: string,
  options: DataExportOptions = {},
): Promise<{ csv: string; rows: number; hasMore: boolean; nextOffset: number | null }> {
  const data = await buildDataExport(db, userId, options);
  const csv = renderCsv([...EVENT_CSV_COLUMNS], data.events);
  if (new TextEncoder().encode(csv).length > MAX_DATA_EXPORT_CSV_BYTES) {
    throw new DomainError(413, 'export_too_large', 'CSV export exceeds the maximum size.');
  }
  return {
    csv,
    rows: data.events.length,
    hasMore: data.meta.pagination.events.has_more,
    nextOffset: data.meta.pagination.events.next_offset,
  };
}

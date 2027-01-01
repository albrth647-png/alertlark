import type { Env } from '../shared/env';
import { log } from '../shared/log';
import { sha256Hex } from '../shared/tokens';
import { getMonitor, type MonitorRow, planLimitsForPlan } from '../monitors/service';
import { fetchPage, type Fetcher } from './fetch';
import type { RadarMode } from './radar';
import { fetchConnectedSnapshot, parseSourceConfig } from './sources';
import { evaluateConditions, normalizeData, parseConditionSet } from '../connectors/conditions';
import { recordUsage } from '../connectors/usage';
import type { Keyring } from '../connectors/crypto';
import { parseKeyringFromEnv } from '../connectors/crypto';
import { computeDiff } from './diff';
import { applyNoiseRules } from './noise';
import {
  DEFAULT_APP_URL,
  cleanupExpiredWebhookSecrets,
  deliverDueEventRetries,
  deliverEventWebhook,
  writeAuditLog,
} from '../notifier/webhooks';
import { expirePlans, purgeExpiredData, paymentsEnabled } from '../billing/service';
import { getPayGateConfig, type PayGateConfig } from '../billing/paygate';
import { reconcilePendingOrders } from '../billing/reconcile';
import { cleanupRateLimits } from '../shared/rate-limit';
import {
  cronErrorLabel,
  recordCronTickFailure,
  recordCronTickStart,
  recordCronTickSuccess,
} from '../shared/cron-heartbeat';
import { signChangeReceipt } from '../receipts/service';
import type { ReceiptEnv } from '../receipts/service';

interface CandidateRow {
  id: string;
  monitor_id: string;
  previous_snapshot_id: string | null;
  candidate_content: string;
  candidate_hash: string;
  candidate_raw_content: string;
  candidate_raw_hash: string;
  diff: string;
  detected_at: number;
  verify_after: number;
  status: string;
  verify_attempts: number;
  last_verify_error: string | null;
  resolved_at: number | null;
  created_event_id: string | null;
}

function dayStart(now: number): number {
  return now - (now % 86400000);
}

export const DEFAULT_CHECK_BATCH_LIMIT = 5;
const MAX_CHECK_BATCH_LIMIT = 500;
const JITTER_RATIO = 0.1;

export function checkBatchLimit(env?: Env): number {
  const raw = env?.CHECK_BATCH_LIMIT?.trim();
  if (!raw) return DEFAULT_CHECK_BATCH_LIMIT;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < 1) return DEFAULT_CHECK_BATCH_LIMIT;
  return Math.min(parsed, MAX_CHECK_BATCH_LIMIT);
}

function stableMonitorHash(monitorId: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < monitorId.length; index += 1) {
    hash ^= monitorId.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * Schedules the next check after the configured minimum interval plus a
 * deterministic jitter of up to 10% derived from the monitor id. This keeps
 * monitors created at the same time from expiring in lockstep without
 * shortening the promised interval.
 */
export function nextCheckAt(now: number, monitorId: string, intervalMinutes: number): number {
  const intervalMs = intervalMinutes * 60 * 1000;
  const jitterWindowMs = Math.floor(intervalMs * JITTER_RATIO);
  const jitterMs = jitterWindowMs > 0 ? stableMonitorHash(monitorId) % jitterWindowMs : 0;
  return now + intervalMs + jitterMs;
}

async function upsertDailyStats(
  db: D1Database,
  monitorId: string,
  now: number,
  increments: {
    checksTotal?: number;
    checksSuccess?: number;
    checksFailed?: number;
    verificationChecks?: number;
    checksNoiseFiltered?: number;
    candidatesCreated?: number;
    changesConfirmed?: number;
    changesTransient?: number;
    degradedEvents?: number;
    recoveredEvents?: number;
  },
): Promise<void> {
  const day = dayStart(now);
  await db
    .prepare(
      `INSERT INTO monitor_daily_stats (
         monitor_id, day_start_at, checks_total, checks_success, checks_failed,
         verification_checks, checks_noise_filtered, candidates_created, changes_confirmed,
         changes_transient, degraded_events, recovered_events, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (monitor_id, day_start_at) DO UPDATE SET
         checks_total = checks_total + excluded.checks_total,
         checks_success = checks_success + excluded.checks_success,
         checks_failed = checks_failed + excluded.checks_failed,
         verification_checks = verification_checks + excluded.verification_checks,
         checks_noise_filtered = checks_noise_filtered + excluded.checks_noise_filtered,
         candidates_created = candidates_created + excluded.candidates_created,
         changes_confirmed = changes_confirmed + excluded.changes_confirmed,
         changes_transient = changes_transient + excluded.changes_transient,
         degraded_events = degraded_events + excluded.degraded_events,
         recovered_events = recovered_events + excluded.recovered_events,
         updated_at = excluded.updated_at`,
    )
    .bind(
      monitorId,
      day,
      increments.checksTotal ?? 0,
      increments.checksSuccess ?? 0,
      increments.checksFailed ?? 0,
      increments.verificationChecks ?? 0,
      increments.checksNoiseFiltered ?? 0,
      increments.candidatesCreated ?? 0,
      increments.changesConfirmed ?? 0,
      increments.changesTransient ?? 0,
      increments.degradedEvents ?? 0,
      increments.recoveredEvents ?? 0,
      now,
    )
    .run();
}

async function currentBaselineRawLength(db: D1Database, monitor: MonitorRow): Promise<number> {
  if (!monitor.baseline_snapshot_id) return 0;
  const row = await db
    .prepare('SELECT raw_content FROM snapshots WHERE id = ? AND monitor_id = ?')
    .bind(monitor.baseline_snapshot_id, monitor.id)
    .first<{ raw_content: string }>();
  return row?.raw_content?.length ?? 0;
}

async function getBaselineContent(db: D1Database, monitor: MonitorRow): Promise<string> {
  if (!monitor.baseline_snapshot_id) return '';
  const row = await db
    .prepare('SELECT content FROM snapshots WHERE id = ? AND monitor_id = ?')
    .bind(monitor.baseline_snapshot_id, monitor.id)
    .first<{ content: string }>();
  return row?.content ?? '';
}

async function createEvent(
  db: D1Database,
  monitor: MonitorRow,
  type: string,
  diff: string | null,
  details: Record<string, unknown> | null,
  previousHash: string | null,
  currentHash: string | null,
  now: number,
): Promise<{ id: string; created_at: number }> {
  const id = `evt_${crypto.randomUUID()}`;
  await db
    .prepare(
      `INSERT INTO events (
         id, monitor_id, type, diff, details, previous_hash, current_hash, status, attempts, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', 0, ?)`,
    )
    .bind(
      id,
      monitor.id,
      type,
      diff,
      details ? JSON.stringify(details) : null,
      previousHash,
      currentHash,
      now,
    )
    .run();
  return { id, created_at: now };
}

async function updateMonitorHealth(
  db: D1Database,
  monitor: MonitorRow,
  now: number,
  status: 'healthy' | 'degraded',
  reason: string | null,
  consecutiveFailures: number,
  degradedAt: number | null,
  lastError: string | null,
): Promise<void> {
  await db
    .prepare(
      `UPDATE monitors
          SET health_status = ?, health_reason = ?, degraded_at = ?, consecutive_failures = ?, last_error = ?, updated_at = ?
        WHERE id = ? AND user_id = ?`,
    )
    .bind(
      status,
      reason,
      degradedAt,
      consecutiveFailures,
      lastError,
      now,
      monitor.id,
      monitor.user_id,
    )
    .run();
}

async function emitHealthEvent(
  db: D1Database,
  monitor: MonitorRow,
  type: 'monitor.degraded' | 'monitor.recovered',
  reason: string | null,
  now: number,
  fetcher: Fetcher,
  appUrl: string,
): Promise<void> {
  const details =
    type === 'monitor.degraded'
      ? {
          reason,
          error_code: reason,
          since: monitor.degraded_at ?? now,
          last_success_at: monitor.last_success_at,
        }
      : {
          reason: null,
          error_code: null,
          since: monitor.degraded_at,
          last_success_at: now,
        };
  const event = await createEvent(db, monitor, type, null, details, null, null, now);
  await deliverEventWebhook(
    db,
    monitor,
    {
      id: event.id,
      type,
      monitor_id: monitor.id,
      diff: null,
      details: JSON.stringify(details),
      previous_hash: null,
      current_hash: null,
      status: 'pending',
      attempts: 0,
      replay_count: 0,
      created_at: event.created_at,
      delivered_at: null,
    },
    now,
    fetcher,
    appUrl,
  );
}

async function confirmChange(
  db: D1Database,
  monitor: MonitorRow,
  fetched: { content: string; rawContent: string },
  now: number,
  candidateId: string | null,
  fetcher: Fetcher,
  appUrl: string,
  env?: Env,
): Promise<void> {
  const currentHash = await sha256Hex(fetched.content);
  const rawHash = await sha256Hex(fetched.rawContent);
  const eventId = `evt_${crypto.randomUUID()}`;
  const snapshotId = `snap_${crypto.randomUUID()}`;
  const previousSnapshotId = monitor.baseline_snapshot_id;

  let candidateRow: CandidateRow | null = null;
  if (candidateId) {
    candidateRow =
      (await db
        .prepare('SELECT * FROM change_candidates WHERE id = ?')
        .bind(candidateId)
        .first<CandidateRow>()) ?? null;
  }

  const baselineContent = await getBaselineContent(db, monitor);
  const diff =
    candidateRow?.diff && candidateRow.diff.length > 0
      ? candidateRow.diff
      : computeDiff(baselineContent, fetched.content);
  const detectedAt = candidateRow?.detected_at ?? now;

  await db
    .prepare(
      `INSERT INTO snapshots (
         id, monitor_id, kind, reason, content, content_hash, raw_content, raw_content_hash,
         previous_snapshot_id, source_event_id, http_status, captured_at
       ) VALUES (?, ?, 'verified_change', 'verified_change', ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      snapshotId,
      monitor.id,
      fetched.content,
      currentHash,
      fetched.rawContent,
      rawHash,
      previousSnapshotId,
      eventId,
      200,
      now,
    )
    .run();

  const { isInMaintenanceWindow } = await import('../monitors/maintenance');
  const expected = (await isInMaintenanceWindow(db, monitor.id, now)) ? 1 : 0;

  const details = {
    detected_at: detectedAt,
    verified_at: now,
    snapshot_id: snapshotId,
    expected: expected === 1,
  };
  const receipt = env
    ? await signChangeReceipt(
        env as ReceiptEnv,
        {
          event_id: eventId,
          monitor_id: monitor.id,
          created_at: now,
          detected_at: detectedAt,
          verified_at: now,
          previous_hash: monitor.last_hash,
          current_hash: currentHash,
          diff,
          snapshot_id: snapshotId,
        },
        now,
      )
    : null;
  await db
    .prepare(
      `INSERT INTO events (
         id, monitor_id, type, diff, details, previous_hash, current_hash, status, attempts, created_at, expected,
         receipt_hash, receipt_signature, receipt_key_id, receipt_payload
       ) VALUES (?, ?, 'change.detected', ?, ?, ?, ?, 'pending', 0, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      eventId,
      monitor.id,
      diff,
      JSON.stringify(details),
      monitor.last_hash,
      currentHash,
      now,
      expected,
      receipt?.hash ?? null,
      receipt?.signature ?? null,
      receipt?.key_id ?? null,
      receipt?.payload ?? null,
    )
    .run();

  let resolvedCandidateId: string | null = candidateId;
  if (candidateId) {
    await db
      .prepare(
        'UPDATE change_candidates SET status = ?, resolved_at = ?, created_event_id = ?, verify_attempts = verify_attempts, resolution_reason = ?, resolution_detail = ?, expected = ? WHERE id = ?',
      )
      .bind('confirmed', now, eventId, 'confirmed', null, expected, candidateId)
      .run();
  } else {
    const newCandidateId = `cand_${crypto.randomUUID()}`;
    resolvedCandidateId = newCandidateId;
    const signature = computeMinHash(fetched.content);
    const clusterId = await resolveClusterId(db, monitor.user_id, signature, now);
    await db
      .prepare(
        `INSERT INTO change_candidates (
            id, monitor_id, previous_snapshot_id, candidate_content, candidate_hash,
            candidate_raw_content, candidate_raw_hash, diff, detected_at, verify_after,
            status, verify_attempts, resolved_at, created_event_id, created_at,
            resolution_reason, noise_lines_removed, minhash_signature, cluster_id, expected
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'confirmed', 0, ?, ?, ?, 'confirmed', 0, ?, ?, ?)`,
      )
      .bind(
        newCandidateId,
        monitor.id,
        previousSnapshotId,
        fetched.content,
        currentHash,
        fetched.rawContent,
        rawHash,
        diff,
        now,
        now,
        now,
        eventId,
        now,
        JSON.stringify(signature),
        clusterId,
        expected,
      )
      .run();
  }

  await db
    .prepare(
      `UPDATE monitors
          SET last_hash = ?, last_raw_hash = ?, baseline_snapshot_id = ?, last_checked_at = ?,
              last_success_at = ?, next_check_at = ?, health_status = 'healthy', health_reason = NULL,
              degraded_at = NULL, consecutive_failures = 0, last_error = NULL, updated_at = ?
        WHERE id = ? AND user_id = ?`,
    )
    .bind(
      currentHash,
      rawHash,
      snapshotId,
      now,
      now,
      nextCheckAt(now, monitor.id, monitor.interval_minutes),
      now,
      monitor.id,
      monitor.user_id,
    )
    .run();

  const event = {
    id: eventId,
    type: 'change.detected',
    monitor_id: monitor.id,
    diff,
    details: JSON.stringify(details),
    previous_hash: monitor.last_hash,
    current_hash: currentHash,
    status: 'pending',
    attempts: 0,
    replay_count: 0,
    created_at: now,
    delivered_at: null,
  };
  if ((monitor as { review_required?: number }).review_required === 1) {
    await db
      .prepare(
        `INSERT INTO review_queue (id, monitor_id, event_id, user_id, status, created_at)
         VALUES (?, ?, ?, ?, 'pending', ?)`,
      )
      .bind(`rq_${crypto.randomUUID()}`, monitor.id, eventId, monitor.user_id, now)
      .run();
  } else {
    let suppressed = false;
    if (resolvedCandidateId) {
      const cand = await db
        .prepare('SELECT cluster_id FROM change_candidates WHERE id = ?')
        .bind(resolvedCandidateId)
        .first<{ cluster_id: string | null }>();
      if (cand?.cluster_id) {
        const sup = await db
          .prepare('SELECT 1 FROM cluster_suppressions WHERE user_id = ? AND cluster_id = ?')
          .bind(monitor.user_id, cand.cluster_id)
          .first();
        if (sup) suppressed = true;
      }
    }
    if (suppressed) {
      await db
        .prepare('UPDATE events SET status = ?, suppressed = 1, delivered_at = ? WHERE id = ?')
        .bind('failed', now, eventId)
        .run();
    } else {
      await deliverEventWebhook(db, monitor, event, now, fetcher, appUrl);
    }
  }

  await upsertDailyStats(db, monitor.id, now, {
    checksTotal: 1,
    checksSuccess: 1,
    changesConfirmed: 1,
    candidatesCreated: candidateId ? 0 : 1,
  });
}

async function resolveCandidate(
  db: D1Database,
  monitor: MonitorRow,
  candidate: CandidateRow,
  fetched: { content: string; rawContent: string },
  now: number,
  fetcher: Fetcher,
  appUrl: string,
  env?: Env,
): Promise<void> {
  const currentHash = await sha256Hex(fetched.content);
  const interval = monitor.interval_minutes;

  if (currentHash === candidate.candidate_hash) {
    await confirmChange(db, monitor, fetched, now, candidate.id, fetcher, appUrl, env);
    return;
  }

  if (currentHash === monitor.last_hash) {
    await db
      .prepare(
        'UPDATE change_candidates SET status = ?, resolved_at = ?, resolution_reason = ?, resolution_detail = ? WHERE id = ?',
      )
      .bind('transient', now, 'transient', 'recheck_matched_baseline', candidate.id)
      .run();
    await db
      .prepare(
        'UPDATE monitors SET last_checked_at = ?, last_success_at = ?, next_check_at = ?, health_status = ?, health_reason = NULL, degraded_at = NULL, consecutive_failures = 0, last_error = NULL, updated_at = ? WHERE id = ? AND user_id = ?',
      )
      .bind(
        now,
        now,
        nextCheckAt(now, monitor.id, interval),
        'healthy',
        now,
        monitor.id,
        monitor.user_id,
      )
      .run();
    await upsertDailyStats(db, monitor.id, now, {
      checksTotal: 1,
      checksSuccess: 1,
      changesTransient: 1,
      verificationChecks: 1,
    });
    return;
  }

  await db
    .prepare(
      'UPDATE change_candidates SET status = ?, resolved_at = ?, resolution_reason = ?, resolution_detail = ? WHERE id = ?',
    )
    .bind('superseded', now, 'superseded', 'newer_content_observed', candidate.id)
    .run();

  const newCandidateId = `cand_${crypto.randomUUID()}`;
  const rawHash = await sha256Hex(fetched.rawContent);
  const baselineContent = await getBaselineContent(db, monitor);
  const currentDiff = computeDiff(baselineContent, fetched.content);
  const signature = computeMinHash(fetched.content);
  const clusterId = await resolveClusterId(db, monitor.user_id, signature, now);
  await db
    .prepare(
      `INSERT INTO change_candidates (
         id, monitor_id, previous_snapshot_id, candidate_content, candidate_hash,
         candidate_raw_content, candidate_raw_hash, diff, detected_at, verify_after,
         status, verify_attempts, created_at,
         minhash_signature, cluster_id
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 0, ?, ?, ?)`,
    )
    .bind(
      newCandidateId,
      monitor.id,
      monitor.baseline_snapshot_id,
      fetched.content,
      currentHash,
      fetched.rawContent,
      rawHash,
      currentDiff,
      now,
      now + monitor.verify_delay_seconds * 1000,
      now,
      JSON.stringify(signature),
      clusterId,
    )
    .run();

  await db
    .prepare(
      'UPDATE monitors SET last_checked_at = ?, last_success_at = ?, next_check_at = ?, health_status = ?, health_reason = NULL, degraded_at = NULL, consecutive_failures = 0, last_error = NULL, updated_at = ? WHERE id = ? AND user_id = ?',
    )
    .bind(
      now,
      now,
      nextCheckAt(now, monitor.id, interval),
      'healthy',
      now,
      monitor.id,
      monitor.user_id,
    )
    .run();

  await upsertDailyStats(db, monitor.id, now, {
    checksTotal: 1,
    checksSuccess: 1,
    candidatesCreated: 1,
    verificationChecks: 1,
  });
}

import { flagEnabled } from '../shared/env';
import { agentReaderEnabled } from '../agent/registry';
import { purgeAgentSnapshots } from '../agent/retention';
import { computeMinHash, signatureSimilarity, signaturesCandidatePair } from './clustering';
import { connectorsEnabled as connectorsFlagEnabled } from '../connectors/registry';

async function resolveClusterId(
  db: D1Database,
  userId: string,
  signature: number[],
  now: number,
): Promise<string> {
  const cutoff = now - 30 * 24 * 60 * 60 * 1000;
  const rows = await db
    .prepare(
      `SELECT cc.cluster_id, cc.minhash_signature FROM change_candidates cc
       JOIN monitors m ON m.id = cc.monitor_id
       WHERE m.user_id = ? AND cc.detected_at >= ? AND cc.minhash_signature IS NOT NULL`,
    )
    .bind(userId, cutoff)
    .all<{ cluster_id: string | null; minhash_signature: string }>();
  let bestCluster: string | null = null;
  let bestSim = 0;
  for (const row of rows.results) {
    let otherSig: number[];
    try {
      otherSig = JSON.parse(row.minhash_signature) as number[];
    } catch {
      continue;
    }
    if (!signaturesCandidatePair(signature, otherSig)) continue;
    const sim = signatureSimilarity(signature, otherSig);
    if (sim >= 0.75 && sim > bestSim && row.cluster_id) {
      bestSim = sim;
      bestCluster = row.cluster_id;
    }
  }
  if (bestCluster) return bestCluster;
  return `clu_${crypto.randomUUID()}`;
}

function radarModeFor(monitor: MonitorRow): RadarMode | null {
  if (monitor.monitor_kind !== 'radar') return null;
  return monitor.radar_mode ?? 'auto';
}

async function processMonitor(
  db: D1Database,
  monitor: MonitorRow,
  now: number,
  fetcher: Fetcher,
  appUrl: string,
  verificationEnabled: boolean,
  keyring: Keyring = {},
  connectorsEnabledFlag = true,
  env?: Env,
): Promise<void> {
  const interval = monitor.interval_minutes;
  const baselineRawLength = await currentBaselineRawLength(db, monitor);

  if (monitor.source_type === 'connected_app' && monitor.connection_id) {
    const userRow = await db
      .prepare('SELECT plan FROM users WHERE id = ?')
      .bind(monitor.user_id)
      .first<{ plan: string }>();
    const limits = planLimitsForPlan(userRow?.plan ?? 'free');
    if (limits.maxConnectedChecksPerDay <= 0) {
      await db
        .prepare(
          'UPDATE monitors SET last_checked_at = ?, next_check_at = ?, updated_at = ? WHERE id = ? AND user_id = ?',
        )
        .bind(now, nextCheckAt(now, monitor.id, interval), now, monitor.id, monitor.user_id)
        .run();
      return;
    }
    const day = now - (now % 86400000);
    const usage = await db
      .prepare(
        'SELECT api_calls FROM connector_usage_daily WHERE connection_id = ? AND day_start_at = ?',
      )
      .bind(monitor.connection_id, day)
      .first<{ api_calls: number }>();
    if ((usage?.api_calls ?? 0) >= limits.maxConnectedChecksPerDay) {
      await db
        .prepare(
          'UPDATE monitors SET last_checked_at = ?, next_check_at = ?, updated_at = ? WHERE id = ? AND user_id = ?',
        )
        .bind(now, nextCheckAt(now, monitor.id, interval), now, monitor.id, monitor.user_id)
        .run();
      return;
    }
  }

  const fetched =
    monitor.source_type === 'connected_app'
      ? await fetchConnectedSnapshot(
          db,
          monitor.user_id,
          monitor,
          baselineRawLength,
          keyring,
          fetcher,
          connectorsEnabledFlag,
          env,
        )
      : await fetchPage(
          monitor.url,
          monitor.selector,
          baselineRawLength,
          fetcher,
          radarModeFor(monitor),
        );

  if (!fetched.ok) {
    const newConsecutive = monitor.consecutive_failures + 1;
    const structural = fetched.kind === 'structural';
    let degraded = monitor.health_status === 'degraded';
    let reason = monitor.health_reason;
    let emitDegraded = false;
    let consecutive = newConsecutive;

    if (structural) {
      if (monitor.health_status !== 'degraded') emitDegraded = true;
      degraded = true;
      reason = fetched.reason;
      consecutive = 0;
    } else if (newConsecutive >= 2) {
      if (monitor.health_status !== 'degraded') emitDegraded = true;
      degraded = true;
      reason = fetched.reason;
    }

    const degradedAt = degraded ? (monitor.degraded_at ?? now) : monitor.degraded_at;

    await updateMonitorHealth(
      db,
      monitor,
      now,
      degraded ? 'degraded' : (monitor.health_status as 'healthy' | 'degraded'),
      degraded ? reason : monitor.health_reason,
      consecutive,
      degradedAt,
      fetched.reason,
    );

    if (emitDegraded) {
      await emitHealthEvent(
        db,
        { ...monitor, degraded_at: degradedAt },
        'monitor.degraded',
        reason,
        now,
        fetcher,
        appUrl,
      );
    }

    await db
      .prepare(
        'UPDATE monitors SET last_checked_at = ?, next_check_at = ?, updated_at = ? WHERE id = ? AND user_id = ?',
      )
      .bind(now, nextCheckAt(now, monitor.id, interval), now, monitor.id, monitor.user_id)
      .run();

    const pending = await db
      .prepare('SELECT * FROM change_candidates WHERE monitor_id = ? AND status = ? LIMIT 1')
      .bind(monitor.id, 'pending')
      .first<CandidateRow>();
    const connectionStructural =
      fetched.kind === 'structural' &&
      /connection_|connection_needs_reauth|insufficient_scope|resource_not_found/i.test(
        fetched.reason,
      );
    if (pending && !connectionStructural) {
      const attempts = pending.verify_attempts + 1;
      if (attempts >= 3) {
        await db
          .prepare(
            'UPDATE change_candidates SET status = ?, resolved_at = ?, verify_attempts = ?, last_verify_error = ?, resolution_reason = ?, resolution_detail = ? WHERE id = ?',
          )
          .bind('expired', now, attempts, fetched.reason, 'expired', fetched.reason, pending.id)
          .run();
      } else {
        await db
          .prepare(
            'UPDATE change_candidates SET verify_attempts = ?, last_verify_error = ? WHERE id = ?',
          )
          .bind(attempts, fetched.reason, pending.id)
          .run();
      }
    }

    if (monitor.source_type === 'connected_app' && monitor.connection_id) {
      const day = now - (now % 86400000);
      const rateLimited = /rate_limited|429/i.test(fetched.reason);
      await recordUsage(
        db,
        monitor.connection_id,
        day,
        { apiCalls: 1, apiErrors: 1, apiRateLimited: rateLimited ? 1 : 0 },
        now,
      ).catch(() => {});
    }
    await upsertDailyStats(db, monitor.id, now, {
      checksTotal: 1,
      checksFailed: 1,
      degradedEvents: emitDegraded ? 1 : 0,
    });
    return;
  }

  const page = fetched.page;
  const rawContent = page.rawContent;
  if (monitor.source_type === 'connected_app' && monitor.connection_id) {
    const day = now - (now % 86400000);
    await recordUsage(
      db,
      monitor.connection_id,
      day,
      { apiCalls: 1, snapshotBytes: rawContent.length },
      now,
    ).catch(() => {});
  }
  const activeRules = await db
    .prepare(
      'SELECT type, pattern, active FROM monitor_rules WHERE monitor_id = ? AND active = 1 ORDER BY created_at ASC',
    )
    .bind(monitor.id)
    .all<{ type: 'ignore_line_contains' | 'ignore_regex'; pattern: string; active: number }>();
  const filtered = applyNoiseRules(rawContent, activeRules.results);
  page.content = filtered.text.length > 0 ? filtered.text : rawContent;
  page.rawContent = rawContent;
  const removedLines = filtered.removedLines;
  const currentHash = await sha256Hex(page.content);

  // F7: threshold/condition gating for connected monitors. When a monitor
  // defines a condition set in source_config.conditions, a content change
  // only counts as a change when the conditions are triggered.
  let effectiveHash = currentHash;
  if (monitor.source_type === 'connected_app' && monitor.last_hash) {
    const cfg = parseSourceConfig(monitor.source_config);
    const cset = cfg ? parseConditionSet(cfg.conditions) : null;
    if (cset) {
      const baselineContent = await getBaselineContent(db, monitor);
      const evalRes = evaluateConditions(
        cset,
        normalizeData(page.content),
        normalizeData(baselineContent),
      );
      if (!evalRes.triggered) {
        effectiveHash = monitor.last_hash;
      }
    }
  }

  const pending = await db
    .prepare('SELECT * FROM change_candidates WHERE monitor_id = ? AND status = ? LIMIT 1')
    .bind(monitor.id, 'pending')
    .first<CandidateRow>();

  if (monitor.health_status === 'degraded') {
    await db
      .prepare(
        'UPDATE monitors SET health_status = ?, health_reason = NULL, degraded_at = NULL, consecutive_failures = 0, last_error = NULL, updated_at = ? WHERE id = ? AND user_id = ?',
      )
      .bind('healthy', now, monitor.id, monitor.user_id)
      .run();
    await emitHealthEvent(db, monitor, 'monitor.recovered', null, now, fetcher, appUrl);
  }

  if (pending && now < pending.verify_after) {
    await db
      .prepare(
        'UPDATE monitors SET last_checked_at = ?, last_success_at = ?, next_check_at = ?, health_status = ?, health_reason = NULL, degraded_at = NULL, consecutive_failures = 0, last_error = NULL, updated_at = ? WHERE id = ? AND user_id = ?',
      )
      .bind(
        now,
        now,
        nextCheckAt(now, monitor.id, interval),
        'healthy',
        now,
        monitor.id,
        monitor.user_id,
      )
      .run();
    await upsertDailyStats(db, monitor.id, now, {
      checksTotal: 1,
      checksSuccess: 1,
      checksNoiseFiltered: removedLines,
    });
    return;
  }

  if (pending) {
    await resolveCandidate(db, monitor, pending, page, now, fetcher, appUrl, env);
    await db
      .prepare('UPDATE monitors SET next_check_at = ?, updated_at = ? WHERE id = ? AND user_id = ?')
      .bind(nextCheckAt(now, monitor.id, interval), now, monitor.id, monitor.user_id)
      .run();
    return;
  }

  if (!monitor.last_hash) {
    const snapshotId = `snap_${crypto.randomUUID()}`;
    await db
      .prepare(
        `INSERT INTO snapshots (
           id, monitor_id, kind, reason, content, content_hash, raw_content, raw_content_hash,
           previous_snapshot_id, source_event_id, http_status, captured_at
         ) VALUES (?, ?, 'baseline', 'initial', ?, ?, ?, ?, NULL, NULL, ?, ?)`,
      )
      .bind(
        snapshotId,
        monitor.id,
        page.content,
        currentHash,
        page.rawContent,
        await sha256Hex(page.rawContent),
        page.status,
        now,
      )
      .run();
    await db
      .prepare(
        `UPDATE monitors
            SET last_hash = ?, last_raw_hash = ?, baseline_snapshot_id = ?, last_checked_at = ?,
                last_success_at = ?, next_check_at = ?, health_status = 'healthy', health_reason = NULL,
                degraded_at = NULL, consecutive_failures = 0, last_error = NULL, updated_at = ?
          WHERE id = ? AND user_id = ?`,
      )
      .bind(
        currentHash,
        await sha256Hex(page.rawContent),
        snapshotId,
        now,
        now,
        nextCheckAt(now, monitor.id, interval),
        now,
        monitor.id,
        monitor.user_id,
      )
      .run();
    await upsertDailyStats(db, monitor.id, now, {
      checksTotal: 1,
      checksSuccess: 1,
      checksNoiseFiltered: removedLines,
    });
    return;
  }

  if (effectiveHash === monitor.last_hash) {
    await db
      .prepare(
        'UPDATE monitors SET last_checked_at = ?, last_success_at = ?, next_check_at = ?, health_status = ?, health_reason = NULL, degraded_at = NULL, consecutive_failures = 0, last_error = NULL, updated_at = ? WHERE id = ? AND user_id = ?',
      )
      .bind(
        now,
        now,
        nextCheckAt(now, monitor.id, interval),
        'healthy',
        now,
        monitor.id,
        monitor.user_id,
      )
      .run();
    await upsertDailyStats(db, monitor.id, now, {
      checksTotal: 1,
      checksSuccess: 1,
      checksNoiseFiltered: removedLines,
    });
    return;
  }

  const verifyEnabled = verificationEnabled && monitor.verify_enabled === 1;
  if (!verifyEnabled) {
    await confirmChange(db, monitor, page, now, null, fetcher, appUrl, env);
    await db
      .prepare('UPDATE monitors SET next_check_at = ?, updated_at = ? WHERE id = ? AND user_id = ?')
      .bind(nextCheckAt(now, monitor.id, interval), now, monitor.id, monitor.user_id)
      .run();
    return;
  }

  const candidateId = `cand_${crypto.randomUUID()}`;
  const rawHash = await sha256Hex(page.rawContent);
  const baselineContent = await getBaselineContent(db, monitor);
  const diff = computeDiff(baselineContent, page.content);
  const signature = computeMinHash(page.content);
  const clusterId = await resolveClusterId(db, monitor.user_id, signature, now);
  await db
    .prepare(
      `INSERT INTO change_candidates (
         id, monitor_id, previous_snapshot_id, candidate_content, candidate_hash,
         candidate_raw_content, candidate_raw_hash, diff, detected_at, verify_after,
         status, verify_attempts, created_at, noise_lines_removed,
         minhash_signature, cluster_id
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 0, ?, ?, ?, ?)`,
    )
    .bind(
      candidateId,
      monitor.id,
      monitor.baseline_snapshot_id,
      page.content,
      currentHash,
      page.rawContent,
      rawHash,
      diff,
      now,
      now + monitor.verify_delay_seconds * 1000,
      now,
      removedLines,
      JSON.stringify(signature),
      clusterId,
    )
    .run();

  await db
    .prepare(
      'UPDATE monitors SET last_checked_at = ?, last_success_at = ?, next_check_at = ?, health_status = ?, health_reason = NULL, degraded_at = NULL, consecutive_failures = 0, last_error = NULL, updated_at = ? WHERE id = ? AND user_id = ?',
    )
    .bind(
      now,
      now,
      nextCheckAt(now, monitor.id, interval),
      'healthy',
      now,
      monitor.id,
      monitor.user_id,
    )
    .run();

  await upsertDailyStats(db, monitor.id, now, {
    checksTotal: 1,
    checksSuccess: 1,
    candidatesCreated: 1,
    checksNoiseFiltered: removedLines,
  });
}

async function runScheduledTickWork(
  db: D1Database,
  now = Date.now(),
  fetcher: Fetcher = fetch,
  appUrl: string = DEFAULT_APP_URL,
  verificationEnabled = true,
  paygateConfig: PayGateConfig | null = null,
  keyring: Keyring = {},
  connectorsEnabledFlag = true,
  env?: Env,
): Promise<void> {
  const batchLimit = checkBatchLimit(env);
  const selected: Array<{ id: string; user_id: string }> = [];
  const selectedIds = new Set<string>();

  // Candidate verifications with an elapsed verify_after are processed first,
  // within the same per-tick batch budget as regular due monitors.
  const candidates = await db
    .prepare(
      `SELECT m.id, m.user_id, MIN(cc.verify_after) AS first_verify_after
         FROM change_candidates cc
         JOIN monitors m ON m.id = cc.monitor_id
        WHERE cc.status = 'pending' AND cc.verify_after <= ? AND m.active = 1
        GROUP BY m.id, m.user_id
        ORDER BY first_verify_after ASC, m.id ASC
        LIMIT ?`,
    )
    .bind(now, batchLimit)
    .all<{ id: string; user_id: string }>();
  for (const row of candidates.results) {
    if (selectedIds.has(row.id)) continue;
    selected.push(row);
    selectedIds.add(row.id);
  }

  const remainingBudget = batchLimit - selected.length;
  if (remainingBudget > 0) {
    const due = await db
      .prepare(
        `SELECT id, user_id FROM monitors
          WHERE active = 1 AND next_check_at <= ?
          ORDER BY next_check_at ASC, id ASC
          LIMIT ?`,
      )
      .bind(now, remainingBudget + selectedIds.size)
      .all<{ id: string; user_id: string }>();
    for (const row of due.results) {
      if (selectedIds.has(row.id)) continue;
      selected.push(row);
      selectedIds.add(row.id);
      if (selected.length >= batchLimit) break;
    }
  }

  for (const row of selected) {
    const monitor = await getMonitor(db, row.user_id, row.id);
    if (!monitor) continue;
    try {
      await processMonitor(
        db,
        monitor,
        now,
        fetcher,
        appUrl,
        verificationEnabled,
        keyring,
        connectorsEnabledFlag,
        env,
      );
    } catch (error) {
      log('error', 'checker.monitor_failed', {
        monitor_id: monitor.id,
        error: error instanceof Error ? error.name : 'unknown',
      });
    }
  }

  await expirePlans(db, now);
  if (paygateConfig) {
    try {
      await reconcilePendingOrders(db, paygateConfig, now, fetcher);
    } catch (error) {
      log('error', 'billing.reconcile_failed', {
        error: error instanceof Error ? error.name : 'unknown',
      });
    }
  }
  if (now % 86400000 < 60000) {
    await purgeExpiredData(db, now);
    if (env && agentReaderEnabled(env)) {
      await purgeAgentSnapshots(db, env, now).catch(() => {});
    }
  }
  await cleanupExpiredWebhookSecrets(db, now);
  await cleanupRateLimits(db, now);
  await deliverDueEventRetries(db, now, fetcher, appUrl);
}

export async function runScheduledTick(
  db: D1Database,
  now = Date.now(),
  fetcher: Fetcher = fetch,
  appUrl: string = DEFAULT_APP_URL,
  verificationEnabled = true,
  paygateConfig: PayGateConfig | null = null,
  keyring: Keyring = {},
  connectorsEnabledFlag = true,
  env?: Env,
): Promise<void> {
  try {
    await recordCronTickStart(db, now);
  } catch (error) {
    log('error', 'cron.heartbeat_start_failed', { error: cronErrorLabel(error) });
  }

  try {
    await runScheduledTickWork(
      db,
      now,
      fetcher,
      appUrl,
      verificationEnabled,
      paygateConfig,
      keyring,
      connectorsEnabledFlag,
      env,
    );
  } catch (error) {
    try {
      await recordCronTickFailure(db, now, error);
    } catch (heartbeatError) {
      log('error', 'cron.heartbeat_failure_failed', {
        error: cronErrorLabel(heartbeatError),
      });
    }
    log('error', 'cron.tick_failed', { error: cronErrorLabel(error) });
    throw error;
  }

  try {
    await recordCronTickSuccess(db, now);
  } catch (error) {
    log('error', 'cron.heartbeat_success_failed', { error: cronErrorLabel(error) });
  }
}

export type RebaselineResult =
  | { ok: true; snapshot_id: string; monitor: MonitorRow }
  | { ok: false; reason: 'not_found' | 'fetch_failed'; error?: string };

/**
 * FR-16: manually resets the baseline to the current page content.
 * Stores a `baseline` snapshot with reason `manual_rebaseline`, emits no change.detected event
 * and leaves the monitor healthy.
 */
export async function rebaselineMonitor(
  db: D1Database,
  userId: string,
  monitorId: string,
  now = Date.now(),
  fetcher: Fetcher = fetch,
): Promise<RebaselineResult> {
  const monitor = await getMonitor(db, userId, monitorId);
  if (!monitor) return { ok: false, reason: 'not_found' };

  const fetched = await fetchPage(monitor.url, monitor.selector, 0, fetcher, radarModeFor(monitor));
  if (!fetched.ok) {
    return { ok: false, reason: 'fetch_failed', error: fetched.reason };
  }

  const page = fetched.page;
  const contentHash = await sha256Hex(page.content);
  const rawHash = await sha256Hex(page.rawContent);
  const snapshotId = `snap_${crypto.randomUUID()}`;

  await db
    .prepare(
      `INSERT INTO snapshots (
         id, monitor_id, kind, reason, content, content_hash, raw_content, raw_content_hash,
         previous_snapshot_id, source_event_id, http_status, captured_at
       ) VALUES (?, ?, 'baseline', 'manual_rebaseline', ?, ?, ?, ?, ?, NULL, ?, ?)`,
    )
    .bind(
      snapshotId,
      monitor.id,
      page.content,
      contentHash,
      page.rawContent,
      rawHash,
      monitor.baseline_snapshot_id,
      page.status,
      now,
    )
    .run();

  await db.batch([
    db
      .prepare(
        `UPDATE monitors
            SET last_hash = ?, last_raw_hash = ?, baseline_snapshot_id = ?,
                health_status = 'healthy', health_reason = NULL, degraded_at = NULL,
                consecutive_failures = 0, last_error = NULL,
                last_checked_at = ?, last_success_at = ?,
                next_check_at = ?, updated_at = ?
          WHERE id = ? AND user_id = ?`,
      )
      .bind(
        contentHash,
        rawHash,
        snapshotId,
        now,
        now,
        nextCheckAt(now, monitor.id, monitor.interval_minutes),
        now,
        monitor.id,
        userId,
      ),
    db
      .prepare(
        "UPDATE change_candidates SET status = 'superseded', resolved_at = ? WHERE monitor_id = ? AND status = 'pending'",
      )
      .bind(now, monitor.id),
  ]);

  await writeAuditLog(db, {
    actorUserId: userId,
    action: 'monitor.rebaseline',
    targetType: 'monitor',
    targetId: monitor.id,
    metadata: { snapshot_id: snapshotId },
    now,
  });

  const updated = await getMonitor(db, userId, monitor.id);
  if (!updated) return { ok: false, reason: 'not_found' };
  return { ok: true, snapshot_id: snapshotId, monitor: updated };
}

export type RecalculateResult =
  | { ok: true; snapshot_id: string | null; monitor: MonitorRow }
  | { ok: false; reason: 'not_found' };

export interface RecalculateBaselineOptions {
  /** Use the pending candidate's raw content when present (Ignore this change). */
  fromPendingCandidate?: boolean;
}

/**
 * FR-17: recalculates the baseline from the raw text of the current baseline
 * after Noise Guard rules change. When recalculating from an ignored pending
 * candidate, its raw content is used instead. No fetch is performed and no
 * event is created.
 */
export async function recalculateBaseline(
  db: D1Database,
  userId: string,
  monitorId: string,
  now = Date.now(),
  options: RecalculateBaselineOptions = {},
): Promise<RecalculateResult> {
  const monitor = await getMonitor(db, userId, monitorId);
  if (!monitor) return { ok: false, reason: 'not_found' };

  const rules = await db
    .prepare(
      'SELECT type, pattern, active FROM monitor_rules WHERE monitor_id = ? AND active = 1 ORDER BY created_at ASC',
    )
    .bind(monitorId)
    .all<{ type: 'ignore_line_contains' | 'ignore_regex'; pattern: string; active: number }>();

  let pendingCandidate: { id: string; candidate_raw_content: string } | null = null;
  if (options.fromPendingCandidate) {
    pendingCandidate = await db
      .prepare(
        "SELECT id, candidate_raw_content FROM change_candidates WHERE monitor_id = ? AND status = 'pending' LIMIT 1",
      )
      .bind(monitorId)
      .first<{ id: string; candidate_raw_content: string }>();
  }

  if (!monitor.baseline_snapshot_id && !pendingCandidate) {
    await writeAuditLog(db, {
      actorUserId: userId,
      action: 'monitor.noise_rule_recalculate',
      targetType: 'monitor',
      targetId: monitor.id,
      metadata: { snapshot_id: null, rules: rules.results.length, source: 'baseline' },
      now,
    });
    const updated = await getMonitor(db, userId, monitor.id);
    if (!updated) return { ok: false, reason: 'not_found' };
    return { ok: true, snapshot_id: null, monitor: updated };
  }

  let rawContent: string;
  let source: 'baseline' | 'pending_candidate';
  if (pendingCandidate) {
    rawContent = pendingCandidate.candidate_raw_content;
    source = 'pending_candidate';
  } else {
    const baseline = await db
      .prepare('SELECT raw_content FROM snapshots WHERE id = ? AND monitor_id = ?')
      .bind(monitor.baseline_snapshot_id, monitor.id)
      .first<{ raw_content: string }>();
    rawContent = baseline?.raw_content ?? monitor.last_raw_hash ?? '';
    source = 'baseline';
  }

  const filtered = applyNoiseRules(rawContent, rules.results);
  const fallbackContent = filtered.text.length > 0 ? filtered.text : rawContent;
  const contentHash = await sha256Hex(fallbackContent);
  const rawHash = await sha256Hex(rawContent);
  const snapshotId = `snap_${crypto.randomUUID()}`;

  await db
    .prepare(
      `INSERT INTO snapshots (
         id, monitor_id, kind, reason, content, content_hash, raw_content, raw_content_hash,
         previous_snapshot_id, source_event_id, http_status, captured_at
       ) VALUES (?, ?, 'baseline', 'noise_rule', ?, ?, ?, ?, ?, NULL, NULL, ?)`,
    )
    .bind(
      snapshotId,
      monitor.id,
      fallbackContent,
      contentHash,
      rawContent,
      rawHash,
      monitor.baseline_snapshot_id,
      now,
    )
    .run();

  await db.batch([
    db
      .prepare(
        `UPDATE monitors
            SET last_hash = ?, last_raw_hash = ?, baseline_snapshot_id = ?, updated_at = ?
          WHERE id = ? AND user_id = ?`,
      )
      .bind(contentHash, rawHash, snapshotId, now, monitor.id, userId),
    db
      .prepare(
        "UPDATE change_candidates SET status = 'superseded', resolved_at = ? WHERE monitor_id = ? AND status = 'pending'",
      )
      .bind(now, monitor.id),
  ]);

  await writeAuditLog(db, {
    actorUserId: userId,
    action: 'monitor.noise_rule_recalculate',
    targetType: 'monitor',
    targetId: monitor.id,
    metadata: {
      snapshot_id: snapshotId,
      rules: rules.results.length,
      removed_lines: filtered.removedLines,
      source,
      candidate_id: pendingCandidate?.id ?? null,
    },
    now,
  });

  const updated = await getMonitor(db, userId, monitor.id);
  if (!updated) return { ok: false, reason: 'not_found' };
  return { ok: true, snapshot_id: snapshotId, monitor: updated };
}

export async function runScheduled(
  _controller: ScheduledController,
  env: Env,
  _ctx: ExecutionContext,
): Promise<void> {
  const paygateConfig = paymentsEnabled(env.PAYMENTS_ENABLED) ? getPayGateConfig(env) : null;
  const keyring = parseKeyringFromEnv(
    env.CONNECTOR_TOKEN_KEY,
    env.CONNECTOR_TOKEN_KEY_PREVIOUS,
    env.CONNECTOR_TOKEN_KEY_VERSION,
  );
  await runScheduledTick(
    env.DB,
    Date.now(),
    fetch,
    env.APP_URL ?? DEFAULT_APP_URL,
    flagEnabled(env.VERIFICATION_ENABLED, true),
    paygateConfig,
    keyring,
    connectorsFlagEnabled(env),
    env,
  );
}

export { applyNoiseRules, previewNoiseRules } from './noise';

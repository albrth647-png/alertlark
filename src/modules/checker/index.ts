import type { Env } from '../shared/env';
import { log } from '../shared/log';
import { sha256Hex } from '../shared/tokens';
import { getMonitor, getMonitorWebhookSecrets, type MonitorRow } from '../monitors/service';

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

import type { Fetcher } from './fetch';

function dayStart(now: number): number {
  return now - (now % 86400000);
}

function addMinutes(now: number, minutes: number): number {
  return now + minutes * 60 * 1000;
}

async function hmacSha256Hex(secret: string, message: string): Promise<string> {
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

async function upsertDailyStats(
  db: D1Database,
  monitorId: string,
  now: number,
  increments: {
    checksTotal?: number;
    checksSuccess?: number;
    checksFailed?: number;
    verificationChecks?: number;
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
       ) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (monitor_id, day_start_at) DO UPDATE SET
         checks_total = checks_total + excluded.checks_total,
         checks_success = checks_success + excluded.checks_success,
         checks_failed = checks_failed + excluded.checks_failed,
         verification_checks = verification_checks + excluded.verification_checks,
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
      increments.candidatesCreated ?? 0,
      increments.changesConfirmed ?? 0,
      increments.changesTransient ?? 0,
      increments.degradedEvents ?? 0,
      increments.recoveredEvents ?? 0,
      now,
    )
    .run();
}

async function latestBaselineSnapshot(
  db: D1Database,
  monitorId: string,
): Promise<{ id: string; raw_content: string } | null> {
  const row = await db
    .prepare(
      'SELECT id, raw_content FROM snapshots WHERE monitor_id = ? AND kind = ? ORDER BY captured_at DESC LIMIT 1',
    )
    .bind(monitorId, 'baseline')
    .first<{ id: string; raw_content: string }>();
  return row ?? null;
}

async function deliverEventWebhook(
  db: D1Database,
  monitor: MonitorRow,
  event: {
    id: string;
    type: string;
    monitor_id: string;
    diff: string | null;
    previous_hash: string | null;
    current_hash: string | null;
    created_at: number;
  },
  now: number,
  fetcher: Fetcher = fetch,
): Promise<void> {
  const timestamp = Math.floor(now / 1000);
  const payload = {
    event: {
      id: event.id,
      type: event.type,
      monitor_id: event.monitor_id,
      diff: event.diff,
      previous_hash: event.previous_hash,
      current_hash: event.current_hash,
      created_at: event.created_at,
    },
    monitor: { id: monitor.id, name: monitor.name },
  };
  const secrets = await getMonitorWebhookSecrets(db, monitor.user_id, monitor.id);
  if (!secrets) return;
  const rawBody = JSON.stringify(payload);
  const signature = `sha256=${await hmacSha256Hex(secrets.webhook_secret, `${timestamp}.${rawBody}`)}`;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-AlertLark-Signature': signature,
    'X-AlertLark-Timestamp': String(timestamp),
    'X-AlertLark-Event-Id': event.id,
    'X-AlertLark-Delivery-Kind': 'event',
  };

  const previousSecret = secrets.webhook_secret_previous;
  const previousExpires = secrets.webhook_secret_prev_expires_at;
  if (previousSecret && (previousExpires === null || previousExpires > now)) {
    headers['X-AlertLark-Signature-Previous'] = `sha256=${await hmacSha256Hex(
      previousSecret,
      `${timestamp}.${rawBody}`,
    )}`;
  }

  const startedAt = Date.now();
  let status: number | null = null;
  let error: string | null = null;
  let ok = false;
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    const response = await fetcher(monitor.webhook_url, {
      method: 'POST',
      headers,
      body: rawBody,
      signal: controller.signal,
    });
    clearTimeout(timeout);
    status = response.status;
    ok = response.ok;
    if (!ok) error = `HTTP ${response.status}`;
  } catch (caught) {
    error = caught instanceof Error ? caught.message : 'network error';
  }
  const duration = Date.now() - startedAt;

  await db
    .prepare(
      `INSERT INTO webhook_deliveries (
         id, event_id, monitor_id, kind, attempt, outcome, response_status, error, duration_ms, attempted_at
       ) VALUES (?, ?, ?, 'event', 1, ?, ?, ?, ?, ?)`,
    )
    .bind(
      `wd_${crypto.randomUUID()}`,
      event.id,
      monitor.id,
      ok ? 'delivered' : 'failed',
      status,
      error,
      duration,
      now,
    )
    .run();

  if (ok) {
    await db
      .prepare(
        'UPDATE events SET status = ?, attempts = 1, delivered_at = ?, last_error = NULL WHERE id = ?',
      )
      .bind('delivered', now, event.id)
      .run();
  } else {
    await db
      .prepare(
        'UPDATE events SET status = ?, attempts = 1, next_attempt_at = ?, last_error = ? WHERE id = ?',
      )
      .bind('failed', now + 60 * 1000, error, event.id)
      .run();
  }
}

async function createEvent(
  db: D1Database,
  monitor: MonitorRow,
  type: string,
  diff: string,
  previousHash: string | null,
  currentHash: string | null,
  now: number,
): Promise<{ id: string; created_at: number }> {
  const id = `evt_${crypto.randomUUID()}`;
  await db
    .prepare(
      `INSERT INTO events (
         id, monitor_id, type, diff, previous_hash, current_hash, status, attempts, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, 'pending', 0, ?)`,
    )
    .bind(id, monitor.id, type, diff, previousHash, currentHash, now)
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
): Promise<void> {
  await db
    .prepare(
      `UPDATE monitors
          SET health_status = ?, health_reason = ?, degraded_at = ?, consecutive_failures = ?, updated_at = ?
        WHERE id = ? AND user_id = ?`,
    )
    .bind(status, reason, degradedAt, consecutiveFailures, now, monitor.id, monitor.user_id)
    .run();
}

async function emitHealthEvent(
  db: D1Database,
  monitor: MonitorRow,
  type: 'monitor.degraded' | 'monitor.recovered',
  reason: string | null,
  now: number,
  fetcher: Fetcher = fetch,
): Promise<void> {
  const event = await createEvent(db, monitor, type, type, null, null, now);
  const fullEvent = {
    id: event.id,
    type,
    monitor_id: monitor.id,
    diff: type,
    previous_hash: null,
    current_hash: null,
    created_at: now,
  };
  await deliverEventWebhook(db, monitor, fullEvent, now, fetcher);
}

async function confirmChange(
  db: D1Database,
  monitor: MonitorRow,
  fetched: { content: string; rawContent: string },
  now: number,
  candidateId: string | null,
  verifyEnabled: boolean,
  fetcher: Fetcher = fetch,
): Promise<void> {
  const currentHash = await sha256Hex(fetched.content);
  const rawHash = await sha256Hex(fetched.rawContent);
  const eventId = `evt_${crypto.randomUUID()}`;
  const snapshotId = `snap_${crypto.randomUUID()}`;
  const previousSnapshotId = monitor.baseline_snapshot_id;
  const diff = 'baseline -> verified change';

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

  await db
    .prepare(
      `INSERT INTO events (
         id, monitor_id, type, diff, previous_hash, current_hash, status, attempts, created_at
       ) VALUES (?, ?, 'change.detected', ?, ?, ?, 'pending', 0, ?)`,
    )
    .bind(eventId, monitor.id, diff, monitor.last_hash, currentHash, now)
    .run();

  if (candidateId) {
    await db
      .prepare(
        'UPDATE change_candidates SET status = ?, resolved_at = ?, created_event_id = ?, verify_attempts = verify_attempts WHERE id = ?',
      )
      .bind('confirmed', now, eventId, candidateId)
      .run();
  } else {
    const newCandidateId = `cand_${crypto.randomUUID()}`;
    await db
      .prepare(
        `INSERT INTO change_candidates (
           id, monitor_id, previous_snapshot_id, candidate_content, candidate_hash,
           candidate_raw_content, candidate_raw_hash, diff, detected_at, verify_after,
           status, verify_attempts, resolved_at, created_event_id, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'confirmed', 0, ?, ?, ?)`,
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
      )
      .run();
  }

  await db
    .prepare(
      `UPDATE monitors
          SET last_hash = ?, last_raw_hash = ?, baseline_snapshot_id = ?, last_checked_at = ?,
              last_success_at = ?, next_check_at = ?, health_status = 'healthy', health_reason = NULL,
              degraded_at = NULL, consecutive_failures = 0, updated_at = ?
        WHERE id = ? AND user_id = ?`,
    )
    .bind(
      currentHash,
      rawHash,
      snapshotId,
      now,
      now,
      addMinutes(now, monitor.interval_minutes),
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
    previous_hash: monitor.last_hash,
    current_hash: currentHash,
    created_at: now,
  };
  await deliverEventWebhook(db, monitor, event, now, fetcher);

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
  fetcher: Fetcher = fetch,
): Promise<void> {
  const currentHash = await sha256Hex(fetched.content);
  const interval = monitor.interval_minutes;

  if (currentHash === candidate.candidate_hash) {
    await confirmChange(
      db,
      monitor,
      fetched,
      now,
      candidate.id,
      monitor.verify_enabled === 1,
      fetcher,
    );
    return;
  }

  if (currentHash === monitor.last_hash) {
    await db
      .prepare('UPDATE change_candidates SET status = ?, resolved_at = ? WHERE id = ?')
      .bind('transient', now, candidate.id)
      .run();
    await db
      .prepare(
        'UPDATE monitors SET last_checked_at = ?, last_success_at = ?, next_check_at = ?, health_status = ?, health_reason = NULL, degraded_at = NULL, consecutive_failures = 0, updated_at = ? WHERE id = ? AND user_id = ?',
      )
      .bind(now, now, addMinutes(now, interval), 'healthy', now, monitor.id, monitor.user_id)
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
    .prepare('UPDATE change_candidates SET status = ?, resolved_at = ? WHERE id = ?')
    .bind('superseded', now, candidate.id)
    .run();

  const newCandidateId = `cand_${crypto.randomUUID()}`;
  const rawHash = await sha256Hex(fetched.rawContent);
  const currentDiff = 'baseline -> candidate';
  await db
    .prepare(
      `INSERT INTO change_candidates (
         id, monitor_id, previous_snapshot_id, candidate_content, candidate_hash,
         candidate_raw_content, candidate_raw_hash, diff, detected_at, verify_after,
         status, verify_attempts, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 0, ?)`,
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
    )
    .run();

  await db
    .prepare(
      'UPDATE monitors SET last_checked_at = ?, last_success_at = ?, next_check_at = ?, health_status = ?, health_reason = NULL, degraded_at = NULL, consecutive_failures = 0, updated_at = ? WHERE id = ? AND user_id = ?',
    )
    .bind(now, now, addMinutes(now, interval), 'healthy', now, monitor.id, monitor.user_id)
    .run();

  await upsertDailyStats(db, monitor.id, now, {
    checksTotal: 1,
    checksSuccess: 1,
    candidatesCreated: 1,
    verificationChecks: 1,
  });
}

async function processMonitor(
  db: D1Database,
  monitor: MonitorRow,
  now: number,
  fetcher: Fetcher,
): Promise<void> {
  const interval = monitor.interval_minutes;
  const baselineSnapshot = await latestBaselineSnapshot(db, monitor.id);
  const baselineRawLength = baselineSnapshot?.raw_content?.length ?? 0;

  const fetched = await (
    await import('./fetch')
  ).fetchPage(monitor.url, monitor.selector, baselineRawLength, fetcher);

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
    );

    if (emitDegraded) {
      await emitHealthEvent(db, monitor, 'monitor.degraded', reason, now, fetcher);
    }

    await db
      .prepare(
        'UPDATE monitors SET last_checked_at = ?, next_check_at = ?, updated_at = ? WHERE id = ? AND user_id = ?',
      )
      .bind(now, addMinutes(now, interval), now, monitor.id, monitor.user_id)
      .run();

    const pending = await db
      .prepare('SELECT * FROM change_candidates WHERE monitor_id = ? AND status = ? LIMIT 1')
      .bind(monitor.id, 'pending')
      .first<CandidateRow>();
    if (pending) {
      const attempts = pending.verify_attempts + 1;
      if (attempts >= 3) {
        await db
          .prepare(
            'UPDATE change_candidates SET status = ?, resolved_at = ?, verify_attempts = ?, last_verify_error = ? WHERE id = ?',
          )
          .bind('expired', now, attempts, fetched.reason, pending.id)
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

    await upsertDailyStats(db, monitor.id, now, {
      checksTotal: 1,
      checksFailed: 1,
      degradedEvents: emitDegraded ? 1 : 0,
    });
    return;
  }

  const page = fetched.page;
  const currentHash = await sha256Hex(page.content);

  const pending = await db
    .prepare('SELECT * FROM change_candidates WHERE monitor_id = ? AND status = ? LIMIT 1')
    .bind(monitor.id, 'pending')
    .first<CandidateRow>();

  if (pending && now < pending.verify_after) {
    await db
      .prepare(
        'UPDATE monitors SET last_checked_at = ?, last_success_at = ?, next_check_at = ?, health_status = ?, health_reason = NULL, degraded_at = NULL, consecutive_failures = 0, updated_at = ? WHERE id = ? AND user_id = ?',
      )
      .bind(now, now, addMinutes(now, interval), 'healthy', now, monitor.id, monitor.user_id)
      .run();
    await upsertDailyStats(db, monitor.id, now, { checksTotal: 1, checksSuccess: 1 });
    return;
  }

  if (monitor.health_status === 'degraded') {
    await db
      .prepare(
        'UPDATE monitors SET health_status = ?, health_reason = NULL, degraded_at = NULL, consecutive_failures = 0, updated_at = ? WHERE id = ? AND user_id = ?',
      )
      .bind('healthy', now, monitor.id, monitor.user_id)
      .run();
    await emitHealthEvent(db, monitor, 'monitor.recovered', null, now, fetcher);
  }

  if (pending) {
    await resolveCandidate(db, monitor, pending, page, now, fetcher);
    await db
      .prepare('UPDATE monitors SET next_check_at = ?, updated_at = ? WHERE id = ? AND user_id = ?')
      .bind(addMinutes(now, interval), now, monitor.id, monitor.user_id)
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
                degraded_at = NULL, consecutive_failures = 0, updated_at = ?
          WHERE id = ? AND user_id = ?`,
      )
      .bind(
        currentHash,
        await sha256Hex(page.rawContent),
        snapshotId,
        now,
        now,
        addMinutes(now, interval),
        now,
        monitor.id,
        monitor.user_id,
      )
      .run();
    await upsertDailyStats(db, monitor.id, now, { checksTotal: 1, checksSuccess: 1 });
    return;
  }

  if (currentHash === monitor.last_hash) {
    await db
      .prepare(
        'UPDATE monitors SET last_checked_at = ?, last_success_at = ?, next_check_at = ?, health_status = ?, health_reason = NULL, degraded_at = NULL, consecutive_failures = 0, updated_at = ? WHERE id = ? AND user_id = ?',
      )
      .bind(now, now, addMinutes(now, interval), 'healthy', now, monitor.id, monitor.user_id)
      .run();
    await upsertDailyStats(db, monitor.id, now, { checksTotal: 1, checksSuccess: 1 });
    return;
  }

  const verifyEnabled = monitor.verify_enabled === 1;
  if (!verifyEnabled) {
    await confirmChange(db, monitor, page, now, null, false, fetcher);
    await db
      .prepare('UPDATE monitors SET next_check_at = ?, updated_at = ? WHERE id = ? AND user_id = ?')
      .bind(addMinutes(now, interval), now, monitor.id, monitor.user_id)
      .run();
    return;
  }

  const candidateId = `cand_${crypto.randomUUID()}`;
  const rawHash = await sha256Hex(page.rawContent);
  const diff = 'baseline -> candidate';
  await db
    .prepare(
      `INSERT INTO change_candidates (
         id, monitor_id, previous_snapshot_id, candidate_content, candidate_hash,
         candidate_raw_content, candidate_raw_hash, diff, detected_at, verify_after,
         status, verify_attempts, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 0, ?)`,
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
    )
    .run();

  await db
    .prepare(
      'UPDATE monitors SET last_checked_at = ?, last_success_at = ?, next_check_at = ?, health_status = ?, health_reason = NULL, degraded_at = NULL, consecutive_failures = 0, updated_at = ? WHERE id = ? AND user_id = ?',
    )
    .bind(now, now, addMinutes(now, interval), 'healthy', now, monitor.id, monitor.user_id)
    .run();

  await upsertDailyStats(db, monitor.id, now, {
    checksTotal: 1,
    checksSuccess: 1,
    candidatesCreated: 1,
  });
}

export async function runScheduledTick(
  db: D1Database,
  now = Date.now(),
  fetcher: Fetcher = fetch,
): Promise<void> {
  const candidates = await db
    .prepare(
      `SELECT cc.id FROM change_candidates cc
         JOIN monitors m ON m.id = cc.monitor_id
        WHERE cc.status = 'pending' AND cc.verify_after <= ? AND m.active = 1`,
    )
    .bind(now)
    .all<{ id: string }>();

  for (const row of candidates.results) {
    const candidate = await db
      .prepare('SELECT * FROM change_candidates WHERE id = ?')
      .bind(row.id)
      .first<CandidateRow>();
    if (!candidate) continue;
    const monitor = await getMonitor(
      db,
      await ownerOfMonitor(db, candidate.monitor_id),
      candidate.monitor_id,
    );
    if (!monitor || monitor.active !== 1) continue;
    // candidate verification is handled inside processMonitor when the monitor is due;
    // ensure the monitor is processed now by forcing next_check_at.
    await db
      .prepare('UPDATE monitors SET next_check_at = ? WHERE id = ?')
      .bind(now, monitor.id)
      .run();
  }

  const due = await db
    .prepare('SELECT id, user_id FROM monitors WHERE active = 1 AND next_check_at <= ?')
    .bind(now)
    .all<{ id: string; user_id: string }>();

  for (const row of due.results) {
    const monitor = await getMonitor(db, row.user_id, row.id);
    if (!monitor) continue;
    try {
      await processMonitor(db, monitor, now, fetcher);
    } catch (error) {
      log('error', 'checker.monitor_failed', {
        monitor_id: monitor.id,
        error: error instanceof Error ? error.name : 'unknown',
      });
    }
  }
}

async function ownerOfMonitor(db: D1Database, monitorId: string): Promise<string> {
  const row = await db
    .prepare('SELECT user_id FROM monitors WHERE id = ?')
    .bind(monitorId)
    .first<{ user_id: string }>();
  return row?.user_id ?? '';
}

export async function runScheduled(
  _controller: ScheduledController,
  env: Env,
  _ctx: ExecutionContext,
): Promise<void> {
  await runScheduledTick(env.DB, Date.now(), fetch);
}

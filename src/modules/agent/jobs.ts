import type { Env } from '../shared/env';
import { DomainError } from '../shared/errors';
import { AGENT_LEASE_TTL_MS } from './heartbeat';
import { storeAgentSnapshot } from './snapshots';
import type { B2Fetcher } from './b2';

// E4/E5 — Agent job lifecycle: one active lease per device, snapshots stored
// with the two-step helper, and completion that releases the lease.

export interface AgentJobRow {
  id: string;
  user_id: string;
  monitor_id: string | null;
  device_id: string | null;
  status: string;
  scheduled_for: number;
  attempts: number;
  last_error: string | null;
}

export interface LeaseAgentJobResult {
  leaseId: string;
  expiresAt: number;
  reused: boolean;
}

export async function leaseAgentJob(
  db: D1Database,
  userId: string,
  jobId: string,
  deviceId: string,
  now: number = Date.now(),
): Promise<LeaseAgentJobResult> {
  const job = await db
    .prepare(
      'SELECT id, user_id, monitor_id, device_id, status, scheduled_for, attempts, last_error FROM agent_jobs WHERE id = ? AND user_id = ?',
    )
    .bind(jobId, userId)
    .first<AgentJobRow>();
  if (!job) throw new DomainError(404, 'job_not_found', 'Job not found.');
  if (job.status === 'done' || job.status === 'failed' || job.status === 'paused') {
    throw new DomainError(409, 'job_not_leasable', `Job is ${job.status}.`);
  }
  if (job.device_id && job.device_id !== deviceId) {
    const activeLease = await db
      .prepare(
        `SELECT id FROM agent_leases
          WHERE job_id = ? AND device_id = ? AND released_at IS NULL AND expires_at > ?
          LIMIT 1`,
      )
      .bind(jobId, job.device_id, now)
      .first<{ id: string }>();
    if (activeLease) {
      throw new DomainError(409, 'job_assigned_other_device', 'Job is assigned to another device.');
    }
    // Lease expired/released: allow reassignment to the new device.
  }
  const activeDeviceLease = await db
    .prepare(
      `SELECT id, job_id, expires_at
         FROM agent_leases
        WHERE device_id = ? AND released_at IS NULL AND expires_at > ?
        ORDER BY expires_at DESC
        LIMIT 1`,
    )
    .bind(deviceId, now)
    .first<{ id: string; job_id: string; expires_at: number }>();
  if (activeDeviceLease) {
    if (activeDeviceLease.job_id === jobId) {
      return {
        leaseId: activeDeviceLease.id,
        expiresAt: activeDeviceLease.expires_at,
        reused: true,
      };
    }
    throw new DomainError(409, 'lease_conflict', 'Device already holds an active lease.');
  }
  const activeJobLease = await db
    .prepare(
      `SELECT id, device_id, expires_at
         FROM agent_leases
        WHERE job_id = ? AND released_at IS NULL AND expires_at > ?
        LIMIT 1`,
    )
    .bind(jobId, now)
    .first<{ id: string; device_id: string; expires_at: number }>();
  if (activeJobLease) {
    if (activeJobLease.device_id === deviceId) {
      return { leaseId: activeJobLease.id, expiresAt: activeJobLease.expires_at, reused: true };
    }
    throw new DomainError(409, 'job_leased', 'Job is already leased to another device.');
  }
  const leaseId = `lease_${crypto.randomUUID()}`;
  const expiresAt = now + AGENT_LEASE_TTL_MS;
  await db.batch([
    db
      .prepare(
        `INSERT INTO agent_leases (id, device_id, job_id, expires_at, created_at)
         VALUES (?, ?, ?, ?, ?)`,
      )
      .bind(leaseId, deviceId, jobId, expiresAt, now),
    db
      .prepare(
        `UPDATE agent_jobs
            SET status = 'leased', device_id = ?, attempts = attempts + 1, updated_at = ?
          WHERE id = ? AND user_id = ?`,
      )
      .bind(deviceId, now, jobId, userId),
  ]);
  return { leaseId, expiresAt, reused: false };
}

export async function releaseAgentJobLease(
  db: D1Database,
  userId: string,
  jobId: string,
  deviceId: string,
  leaseId?: string | null,
  now: number = Date.now(),
): Promise<boolean> {
  const job = await db
    .prepare('SELECT id FROM agent_jobs WHERE id = ? AND user_id = ?')
    .bind(jobId, userId)
    .first<{ id: string }>();
  if (!job) throw new DomainError(404, 'job_not_found', 'Job not found.');
  const lease = await db
    .prepare(
      `SELECT id
         FROM agent_leases
        WHERE job_id = ? AND device_id = ? AND released_at IS NULL
          AND expires_at > ?
          AND (? IS NULL OR id = ?)
        ORDER BY expires_at DESC
        LIMIT 1`,
    )
    .bind(jobId, deviceId, now, leaseId ?? null, leaseId ?? null)
    .first<{ id: string }>();
  if (!lease) return false;
  await db.batch([
    db.prepare('UPDATE agent_leases SET released_at = ? WHERE id = ?').bind(now, lease.id),
    db
      .prepare(
        `UPDATE agent_jobs
            SET status = CASE WHEN status = 'leased' THEN 'pending' ELSE status END,
                updated_at = ?
          WHERE id = ? AND user_id = ?`,
      )
      .bind(now, jobId, userId),
  ]);
  return true;
}

export interface CompleteAgentJobInput {
  deviceId: string;
  leaseId?: string | null;
  status: 'done' | 'failed';
  error?: string | null;
  structured?: unknown;
  contentHash?: string | null;
  isBaseline?: boolean;
  capturedAt?: number;
}

export interface CompleteAgentJobResult {
  jobId: string;
  status: 'done' | 'failed';
  snapshotId: string | null;
  storedIn: 'd1' | 'b2' | null;
}

export async function completeAgentJob(
  db: D1Database,
  env: Env,
  userId: string,
  jobId: string,
  input: CompleteAgentJobInput,
  now: number = Date.now(),
  fetcher: B2Fetcher = fetch,
): Promise<CompleteAgentJobResult> {
  const job = await db
    .prepare(
      'SELECT id, user_id, monitor_id, device_id, status, scheduled_for, attempts, last_error FROM agent_jobs WHERE id = ? AND user_id = ?',
    )
    .bind(jobId, userId)
    .first<AgentJobRow>();
  if (!job) throw new DomainError(404, 'job_not_found', 'Job not found.');
  if (job.status === 'done' || job.status === 'failed') {
    throw new DomainError(409, 'job_already_completed', 'Job is already completed.');
  }
  if (job.status === 'paused') {
    throw new DomainError(409, 'job_not_completable', 'Job is paused.');
  }
  if (job.device_id && job.device_id !== input.deviceId) {
    throw new DomainError(409, 'job_assigned_other_device', 'Job is assigned to another device.');
  }
  if (!input.leaseId) {
    throw new DomainError(409, 'lease_required', 'An active lease is required to complete a job.');
  }
  {
    const lease = await db
      .prepare(
        `SELECT id
           FROM agent_leases
          WHERE id = ? AND job_id = ? AND device_id = ? AND released_at IS NULL
            AND expires_at > ?`,
      )
      .bind(input.leaseId, jobId, input.deviceId, now)
      .first<{ id: string }>();
    if (!lease) throw new DomainError(409, 'lease_invalid', 'Lease is missing or expired.');
  }
  let snapshotId: string | null = null;
  let storedIn: 'd1' | 'b2' | null = null;
  if (input.status === 'done' && input.structured !== undefined) {
    if (!job.monitor_id) {
      throw new DomainError(400, 'missing_monitor', 'Job has no monitor for a snapshot.');
    }
    const contentHash = typeof input.contentHash === 'string' ? input.contentHash : '';
    if (!/^[0-9a-f]{64}$/.test(contentHash)) {
      throw new DomainError(400, 'invalid_content_hash', 'content_hash must be SHA-256 hex.');
    }
    // Derive baseline server-side: only the first snapshot for a monitor is baseline.
    const existingBaseline = await db
      .prepare('SELECT COUNT(*) AS c FROM agent_snapshots WHERE monitor_id = ? AND is_baseline = 1')
      .bind(job.monitor_id)
      .first<{ c: number }>();
    const isBaseline = (existingBaseline?.c ?? 0) === 0;
    snapshotId = `asnap_${crypto.randomUUID()}`;
    const stored = await storeAgentSnapshot(
      db,
      env,
      {
        id: snapshotId,
        userId,
        monitorId: job.monitor_id,
        jobId,
        structured: input.structured,
        contentHash,
        isBaseline,
        capturedAt: now,
        now,
      },
      fetcher,
    );
    storedIn = stored.storedIn;
  }
  const errorMessage =
    input.status === 'failed' && input.error ? String(input.error).slice(0, 500) : null;
  await db.batch([
    db
      .prepare(
        `UPDATE agent_jobs
            SET status = ?, last_error = ?, completed_at = ?, updated_at = ?
          WHERE id = ? AND user_id = ?`,
      )
      .bind(input.status, errorMessage, now, now, jobId, userId),
    db
      .prepare(
        `UPDATE agent_leases
            SET released_at = ?
          WHERE job_id = ? AND released_at IS NULL`,
      )
      .bind(now, jobId),
  ]);
  return { jobId, status: input.status, snapshotId, storedIn };
}

import type { Env } from './env';

export const DEFAULT_CRON_STALE_SECONDS = 600;
export const MIN_CRON_STALE_SECONDS = 60;
export const MAX_CRON_STALE_SECONDS = 86400;

export interface CronHealth {
  last_tick_at: number | null;
  last_success_at: number | null;
  age_seconds: number | null;
  stale: boolean;
  consecutive_failures: number;
  last_error: string | null;
  stale_after_seconds: number;
}

interface CronHeartbeatRow {
  last_tick_at: number;
  last_success_at: number | null;
  consecutive_failures: number;
  last_error: string | null;
  updated_at: number;
}

export function cronStaleAfterSeconds(env?: Pick<Env, 'SLO_CRON_STALE_SECONDS'>): number {
  const raw = env?.SLO_CRON_STALE_SECONDS;
  if (raw === undefined || raw.trim() === '') return DEFAULT_CRON_STALE_SECONDS;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed)) return DEFAULT_CRON_STALE_SECONDS;
  return Math.min(MAX_CRON_STALE_SECONDS, Math.max(MIN_CRON_STALE_SECONDS, parsed));
}

export function cronErrorLabel(error: unknown): string {
  if (error instanceof Error && error.name.trim() !== '') {
    return error.name.trim().slice(0, 80);
  }
  return 'UnknownError';
}

export async function recordCronTickStart(db: D1Database, now: number): Promise<void> {
  await db
    .prepare(
      `INSERT INTO cron_heartbeat (
         id, last_tick_at, last_success_at, consecutive_failures, last_error, updated_at
       ) VALUES (1, ?, NULL, 0, NULL, ?)
       ON CONFLICT(id) DO UPDATE SET
         last_tick_at = excluded.last_tick_at,
         updated_at = excluded.updated_at`,
    )
    .bind(now, now)
    .run();
}

export async function recordCronTickSuccess(db: D1Database, now: number): Promise<void> {
  await db
    .prepare(
      `INSERT INTO cron_heartbeat (
         id, last_tick_at, last_success_at, consecutive_failures, last_error, updated_at
       ) VALUES (1, ?, ?, 0, NULL, ?)
       ON CONFLICT(id) DO UPDATE SET
         last_tick_at = excluded.last_tick_at,
         last_success_at = excluded.last_success_at,
         consecutive_failures = 0,
         last_error = NULL,
         updated_at = excluded.updated_at`,
    )
    .bind(now, now, now)
    .run();
}

export async function recordCronTickFailure(
  db: D1Database,
  now: number,
  error: unknown,
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO cron_heartbeat (
         id, last_tick_at, last_success_at, consecutive_failures, last_error, updated_at
       ) VALUES (1, ?, NULL, 1, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         last_tick_at = excluded.last_tick_at,
         consecutive_failures = cron_heartbeat.consecutive_failures + 1,
         last_error = excluded.last_error,
         updated_at = excluded.updated_at`,
    )
    .bind(now, cronErrorLabel(error), now)
    .run();
}

export async function loadCronHealth(
  db: D1Database,
  now: number,
  staleAfterSeconds: number,
): Promise<CronHealth> {
  const row = await db
    .prepare(
      `SELECT last_tick_at, last_success_at, consecutive_failures, last_error, updated_at
         FROM cron_heartbeat
        WHERE id = 1`,
    )
    .first<CronHeartbeatRow>();

  const ageSeconds =
    row?.last_success_at !== null && row?.last_success_at !== undefined
      ? Math.max(0, Math.floor((now - row.last_success_at) / 1000))
      : null;
  const stale =
    !row || ageSeconds === null || now - (row.last_success_at as number) > staleAfterSeconds * 1000;

  return {
    last_tick_at: row?.last_tick_at ?? null,
    last_success_at: row?.last_success_at ?? null,
    age_seconds: ageSeconds,
    stale,
    consecutive_failures: row?.consecutive_failures ?? 0,
    last_error: row?.last_error ?? null,
    stale_after_seconds: staleAfterSeconds,
  };
}

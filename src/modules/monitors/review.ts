import type { MonitorRow } from './service';

export interface ReviewQueueItem {
  id: string;
  monitor_id: string;
  monitor_name: string;
  event_id: string;
  diff: string | null;
  created_at: number;
  detected_at: number | null;
}

export async function listReviewQueue(db: D1Database, userId: string): Promise<ReviewQueueItem[]> {
  const result = await db
    .prepare(
      `SELECT rq.id AS id, rq.monitor_id AS monitor_id, m.name AS monitor_name,
              rq.event_id AS event_id, e.diff AS diff, rq.created_at AS created_at,
              e.created_at AS detected_at
         FROM review_queue rq
         JOIN monitors m ON m.id = rq.monitor_id
         JOIN events e ON e.id = rq.event_id
        WHERE rq.user_id = ? AND rq.status = 'pending'
        ORDER BY rq.created_at DESC`,
    )
    .bind(userId)
    .all<ReviewQueueItem>();
  return result.results;
}

export async function acknowledgeReview(
  db: D1Database,
  userId: string,
  reviewId: string,
  now: number,
  fetcher: (url: string, init?: RequestInit) => Promise<Response> = fetch,
  appUrl = 'https://alertlark.test',
): Promise<boolean> {
  const row = await db
    .prepare(
      `SELECT rq.id, rq.monitor_id, rq.event_id, rq.user_id, m.user_id AS monitor_user
         FROM review_queue rq JOIN monitors m ON m.id = rq.monitor_id
        WHERE rq.id = ? AND rq.user_id = ? AND rq.status = 'pending'`,
    )
    .bind(reviewId, userId)
    .first<{
      id: string;
      monitor_id: string;
      event_id: string;
      user_id: string;
      monitor_user: string;
    }>();
  if (!row) return false;

  const monitor = await db
    .prepare(
      `SELECT id, user_id, name, url, selector, client_label, interval_minutes, verify_enabled,
              verify_delay_seconds, webhook_max_attempts, webhook_retry_base_seconds, webhook_url,
              active, health_status, health_reason, degraded_at, last_checked_at, last_success_at,
              last_hash, last_raw_hash, baseline_snapshot_id, consecutive_failures, last_error,
              next_check_at, created_at, updated_at, review_required
         FROM monitors WHERE id = ? AND user_id = ?`,
    )
    .bind(row.monitor_id, userId)
    .first<MonitorRow>();
  if (!monitor) return false;

  const event = await db
    .prepare(
      'SELECT id, type, monitor_id, diff, details, previous_hash, current_hash, status, attempts, replay_count, created_at, delivered_at, expected FROM events WHERE id = ?',
    )
    .bind(row.event_id)
    .first<{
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
      expected: number | null;
    }>();
  if (!event) return false;

  const { deliverEventWebhook } = await import('../notifier/webhooks');
  await deliverEventWebhook(
    db,
    monitor,
    {
      id: event.id,
      type: event.type,
      monitor_id: event.monitor_id,
      diff: event.diff,
      details: event.details,
      previous_hash: event.previous_hash,
      current_hash: event.current_hash,
      status: event.status,
      attempts: event.attempts,
      replay_count: event.replay_count,
      created_at: event.created_at,
      delivered_at: event.delivered_at,
      expected: event.expected ?? 0,
    },
    now,
    fetcher,
    appUrl,
  );

  await db
    .prepare(
      "UPDATE review_queue SET status = 'acknowledged', resolved_at = ?, resolved_by_user_id = ? WHERE id = ?",
    )
    .bind(now, userId, reviewId)
    .run();
  return true;
}

export async function dismissReview(
  db: D1Database,
  userId: string,
  reviewId: string,
  now: number,
): Promise<boolean> {
  const row = await db
    .prepare('SELECT id FROM review_queue WHERE id = ? AND user_id = ? AND status = ?')
    .bind(reviewId, userId, 'pending')
    .first<{ id: string }>();
  if (!row) return false;
  await db
    .prepare(
      "UPDATE review_queue SET status = 'dismissed', resolved_at = ?, resolved_by_user_id = ? WHERE id = ?",
    )
    .bind(now, userId, reviewId)
    .run();
  return true;
}

import type { D1Database } from '@cloudflare/workers-types';

export type FeedbackVerdict = 'useful' | 'noise';

export async function eventBelongsToUser(
  db: D1Database,
  userId: string,
  eventId: string,
): Promise<boolean> {
  const row = await db
    .prepare(
      'SELECT e.id FROM events e JOIN monitors m ON m.id = e.monitor_id WHERE e.id = ? AND m.user_id = ?',
    )
    .bind(eventId, userId)
    .first<{ id: string }>();
  return Boolean(row);
}

export async function setEventFeedback(
  db: D1Database,
  userId: string,
  eventId: string,
  verdict: FeedbackVerdict,
  now: number,
): Promise<boolean> {
  const owned = await eventBelongsToUser(db, userId, eventId);
  if (!owned) return false;
  await db
    .prepare(
      `INSERT INTO event_feedback (id, event_id, user_id, verdict, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(event_id, user_id) DO UPDATE SET
         verdict = excluded.verdict,
         updated_at = excluded.updated_at`,
    )
    .bind(`fb_${crypto.randomUUID()}`, eventId, userId, verdict, now, now)
    .run();
  return true;
}

export async function getEventFeedback(
  db: D1Database,
  userId: string,
  eventId: string,
): Promise<FeedbackVerdict | null> {
  const row = await db
    .prepare('SELECT verdict FROM event_feedback WHERE event_id = ? AND user_id = ?')
    .bind(eventId, userId)
    .first<{ verdict: string }>();
  if (!row) return null;
  return row.verdict === 'useful' || row.verdict === 'noise'
    ? (row.verdict as FeedbackVerdict)
    : null;
}

export async function feedbackCountsForMonitor(
  db: D1Database,
  monitorId: string,
): Promise<{ useful: number; noise: number }> {
  const rows = await db
    .prepare(
      `SELECT ef.verdict AS verdict, COUNT(*) AS total
       FROM event_feedback ef
       JOIN events e ON e.id = ef.event_id
       WHERE e.monitor_id = ?
       GROUP BY ef.verdict`,
    )
    .bind(monitorId)
    .all<{ verdict: string; total: number }>();
  let useful = 0;
  let noise = 0;
  for (const row of rows.results) {
    if (row.verdict === 'useful') useful = row.total;
    if (row.verdict === 'noise') noise = row.total;
  }
  return { useful, noise };
}

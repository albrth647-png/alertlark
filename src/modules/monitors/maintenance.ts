import type { D1Database } from '@cloudflare/workers-types';

export interface MaintenanceWindow {
  id: string;
  monitor_id: string;
  user_id: string;
  // One-off absolute range (epoch ms). Null when recurring.
  starts_at: number | null;
  ends_at: number | null;
  // Recurring: weekday 0-6 (Sunday=0). Null when one-off.
  weekday: number | null;
  // Recurring: minutes from midnight for start/end of day window.
  start_minute: number | null;
  end_minute: number | null;
  created_at: number;
}

const COLUMNS = `id, monitor_id, user_id, starts_at, ends_at, weekday, start_minute, end_minute, created_at`;

export async function listMaintenanceWindows(
  db: D1Database,
  userId: string,
  monitorId: string,
): Promise<MaintenanceWindow[]> {
  const result = await db
    .prepare(
      `SELECT ${COLUMNS} FROM maintenance_windows WHERE monitor_id = ? AND user_id = ? ORDER BY created_at ASC`,
    )
    .bind(monitorId, userId)
    .all<MaintenanceWindow>();
  return result.results;
}

export async function createMaintenanceWindow(
  db: D1Database,
  userId: string,
  monitorId: string,
  input: {
    starts_at?: number | null;
    ends_at?: number | null;
    weekday?: number | null;
    start_minute?: number | null;
    end_minute?: number | null;
  },
  now = Date.now(),
): Promise<MaintenanceWindow> {
  const id = `mw_${crypto.randomUUID()}`;
  await db
    .prepare(
      `INSERT INTO maintenance_windows (id, monitor_id, user_id, starts_at, ends_at, weekday, start_minute, end_minute, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      id,
      monitorId,
      userId,
      input.starts_at ?? null,
      input.ends_at ?? null,
      input.weekday ?? null,
      input.start_minute ?? null,
      input.end_minute ?? null,
      now,
    )
    .run();
  const row = await db
    .prepare(`SELECT ${COLUMNS} FROM maintenance_windows WHERE id = ?`)
    .bind(id)
    .first<MaintenanceWindow>();
  if (!row) throw new Error('Maintenance window was not stored');
  return row;
}

export async function deleteMaintenanceWindow(
  db: D1Database,
  userId: string,
  monitorId: string,
  windowId: string,
): Promise<boolean> {
  const result = await db
    .prepare('DELETE FROM maintenance_windows WHERE id = ? AND monitor_id = ? AND user_id = ?')
    .bind(windowId, monitorId, userId)
    .run();
  return (result.meta?.changes ?? 0) > 0;
}

export async function isInMaintenanceWindow(
  db: D1Database,
  monitorId: string,
  now: number,
): Promise<boolean> {
  const result = await db
    .prepare(`SELECT ${COLUMNS} FROM maintenance_windows WHERE monitor_id = ?`)
    .bind(monitorId)
    .all<MaintenanceWindow>();
  const date = new Date(now);
  const weekday = date.getUTCDay();
  const minuteOfDay = date.getUTCHours() * 60 + date.getUTCMinutes();
  for (const w of result.results) {
    if (w.weekday !== null && w.start_minute !== null && w.end_minute !== null) {
      if (w.weekday === weekday && minuteOfDay >= w.start_minute && minuteOfDay <= w.end_minute) {
        return true;
      }
      continue;
    }
    if (w.starts_at !== null && w.ends_at !== null) {
      if (now >= w.starts_at && now <= w.ends_at) return true;
    }
  }
  return false;
}

import type { Env } from '../shared/env';
import { planLimitsForPlan } from '../monitors/service';
import { b2DeleteObject, getB2Config, type B2Fetcher } from './b2';

// E6 — Agent snapshot retention: 7 days Free, 90 days Starter, 365 days Pro.
// The active baseline (is_baseline = 1) is never purged while the monitor exists.
// Objects referenced by structured_ref in B2 are removed with their row.

const DAY_MS = 86_400_000;

export interface PurgeAgentSnapshotsResult {
  deleted: number;
  objectsDeleted: number;
}

export async function purgeAgentSnapshots(
  db: D1Database,
  env: Env,
  now: number,
  fetcher: B2Fetcher = fetch,
): Promise<PurgeAgentSnapshotsResult> {
  const cfg = getB2Config(env);
  const rows = await db
    .prepare(
      `SELECT s.id, s.structured_ref, s.captured_at, u.plan
         FROM agent_snapshots s
         JOIN users u ON u.id = s.user_id
        WHERE s.is_baseline = 0`,
    )
    .all<{ id: string; structured_ref: string | null; captured_at: number; plan: string }>();

  let deleted = 0;
  let objectsDeleted = 0;
  for (const row of rows.results) {
    const cutoff = now - planLimitsForPlan(row.plan).retentionDays * DAY_MS;
    if (row.captured_at >= cutoff) continue;
    if (row.structured_ref) {
      if (!cfg) continue;
      try {
        await b2DeleteObject(cfg, row.structured_ref, fetcher);
        objectsDeleted++;
      } catch {
        // Keep the row so a later run can retry deleting its object.
        continue;
      }
    }
    await db.prepare('DELETE FROM agent_snapshots WHERE id = ?').bind(row.id).run();
    deleted++;
  }
  return { deleted, objectsDeleted };
}

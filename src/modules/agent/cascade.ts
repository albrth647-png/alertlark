import type { Env } from '../shared/env';
import { b2DeleteObject, getB2Config, type B2Fetcher } from './b2';

// E7 — Delete all agent data for an account, including B2 objects and failed jobs.

export interface AgentCascadeResult {
  snapshotsDeleted: number;
  objectsDeleted: number;
}

export async function collectAgentStructuredRefs(
  db: D1Database,
  userId: string,
): Promise<string[]> {
  const rows = await db
    .prepare(
      'SELECT structured_ref FROM agent_snapshots WHERE user_id = ? AND structured_ref IS NOT NULL',
    )
    .bind(userId)
    .all<{ structured_ref: string }>();
  const refs = rows.results.map((row) => row.structured_ref);
  const vaultRows = await db
    .prepare(
      'SELECT backup_ref FROM agent_vault_metadata WHERE user_id = ? AND backup_ref IS NOT NULL',
    )
    .bind(userId)
    .all<{ backup_ref: string }>();
  for (const row of vaultRows.results) refs.push(row.backup_ref);
  return refs;
}

export async function deleteAgentObjects(
  env: Env,
  refs: string[],
  fetcher: B2Fetcher = fetch,
): Promise<number> {
  const cfg = getB2Config(env);
  if (!cfg) return 0;
  let deleted = 0;
  for (const ref of refs) {
    try {
      await b2DeleteObject(cfg, ref, fetcher);
      deleted++;
    } catch {
      // Best effort: a failed object delete must not block account deletion.
    }
  }
  return deleted;
}

export async function deleteAgentDataForUser(
  db: D1Database,
  env: Env,
  userId: string,
  fetcher: B2Fetcher = fetch,
): Promise<AgentCascadeResult> {
  const refs = await collectAgentStructuredRefs(db, userId);
  const snapshots = await db
    .prepare('SELECT COUNT(*) AS count FROM agent_snapshots WHERE user_id = ?')
    .bind(userId)
    .first<{ count: number }>();
  await db.batch([
    db.prepare('DELETE FROM agent_push_subscriptions WHERE user_id = ?').bind(userId),
    db.prepare('DELETE FROM agent_ntfy_settings WHERE user_id = ?').bind(userId),
    db.prepare('DELETE FROM agent_approvals WHERE user_id = ?').bind(userId),
    db.prepare('DELETE FROM agent_vault_metadata WHERE user_id = ?').bind(userId),
    db.prepare('DELETE FROM agent_snapshots WHERE user_id = ?').bind(userId),
    db.prepare('DELETE FROM agent_jobs WHERE user_id = ?').bind(userId),
    db.prepare('DELETE FROM agent_devices WHERE user_id = ?').bind(userId),
  ]);
  const objectsDeleted = await deleteAgentObjects(env, refs, fetcher);
  return { snapshotsDeleted: snapshots?.count ?? 0, objectsDeleted };
}

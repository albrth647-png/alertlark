import type { Env } from '../shared/env';
import { b2DeleteObject, b2PutObject, getB2Config, type B2Fetcher } from './b2';

// E5 — Agent snapshot stored in two steps: the object goes to B2 first (only
// when structured_json exceeds 32 KB), then the D1 row references it. A failed
// second step removes the object so no orphan reference is left behind, and
// retries are idempotent by snapshot id.

export const AGENT_STRUCTURED_JSON_THRESHOLD_BYTES = 32 * 1024;

export interface StoreAgentSnapshotParams {
  id: string;
  userId: string;
  monitorId: string;
  jobId?: string | null;
  structured: unknown;
  contentHash: string;
  isBaseline?: boolean;
  capturedAt?: number;
  now?: number;
}

export interface StoreAgentSnapshotResult {
  id: string;
  storedIn: 'd1' | 'b2';
  structuredRef: string | null;
}

function snapshotObjectKey(userId: string, monitorId: string, id: string): string {
  return `agent-snapshots/${userId}/${monitorId}/${id}.json`;
}

export async function storeAgentSnapshot(
  db: D1Database,
  env: Env,
  params: StoreAgentSnapshotParams,
  fetcher: B2Fetcher = fetch,
): Promise<StoreAgentSnapshotResult> {
  const existing = await db
    .prepare('SELECT id, structured_ref FROM agent_snapshots WHERE id = ?')
    .bind(params.id)
    .first<{ id: string; structured_ref: string | null }>();
  if (existing) {
    return {
      id: existing.id,
      storedIn: existing.structured_ref ? 'b2' : 'd1',
      structuredRef: existing.structured_ref,
    };
  }

  const serialized = JSON.stringify(params.structured);
  const bytes = new TextEncoder().encode(serialized).byteLength;
  const now = params.now ?? Date.now();
  const capturedAt = params.capturedAt ?? now;
  const isBaseline = params.isBaseline ? 1 : 0;

  if (bytes > AGENT_STRUCTURED_JSON_THRESHOLD_BYTES) {
    const cfg = getB2Config(env);
    if (!cfg) throw new Error('b2_not_configured');
    const key = snapshotObjectKey(params.userId, params.monitorId, params.id);
    await b2PutObject(cfg, key, serialized, fetcher);
    try {
      await db
        .prepare(
          `INSERT INTO agent_snapshots (
             id, user_id, monitor_id, job_id, structured_json, structured_ref,
             content_hash, is_baseline, captured_at, created_at
           ) VALUES (?, ?, ?, ?, NULL, ?, ?, ?, ?, ?)`,
        )
        .bind(
          params.id,
          params.userId,
          params.monitorId,
          params.jobId ?? null,
          key,
          params.contentHash,
          isBaseline,
          capturedAt,
          now,
        )
        .run();
    } catch (error) {
      await b2DeleteObject(cfg, key, fetcher).catch(() => {});
      throw error;
    }
    return { id: params.id, storedIn: 'b2', structuredRef: key };
  }

  await db
    .prepare(
      `INSERT INTO agent_snapshots (
         id, user_id, monitor_id, job_id, structured_json, structured_ref,
         content_hash, is_baseline, captured_at, created_at
       ) VALUES (?, ?, ?, ?, ?, NULL, ?, ?, ?, ?)`,
    )
    .bind(
      params.id,
      params.userId,
      params.monitorId,
      params.jobId ?? null,
      serialized,
      params.contentHash,
      isBaseline,
      capturedAt,
      now,
    )
    .run();
  return { id: params.id, storedIn: 'd1', structuredRef: null };
}

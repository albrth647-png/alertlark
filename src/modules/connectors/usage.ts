export interface UsageUpdate {
  apiCalls?: number;
  apiErrors?: number;
  apiRateLimited?: number;
  snapshotBytes?: number;
  // Backward-compatible aliases.
  checksTotal?: number;
  checksFailed?: number;
  providerCalls?: number;
  provider429?: number;
  bytesRead?: number;
}

export async function recordUsage(
  db: D1Database,
  connectionId: string,
  dayStartAt: number,
  update: UsageUpdate,
  now = Date.now(),
): Promise<void> {
  const connection = await db
    .prepare('SELECT provider FROM connections WHERE id = ?')
    .bind(connectionId)
    .first<{ provider: string }>();
  const provider = connection?.provider ?? 'unknown';

  const apiCalls = update.apiCalls ?? update.checksTotal ?? update.providerCalls ?? 0;
  const apiErrors = update.apiErrors ?? update.checksFailed ?? 0;
  const apiRateLimited = update.apiRateLimited ?? update.provider429 ?? 0;
  const snapshotBytes = update.snapshotBytes ?? update.bytesRead ?? 0;

  await db
    .prepare(
      `INSERT INTO connector_usage_daily (connection_id, day_start_at, provider, api_calls, api_errors, api_rate_limited, snapshot_bytes, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (connection_id, day_start_at) DO UPDATE SET
         api_calls = api_calls + excluded.api_calls,
         api_errors = api_errors + excluded.api_errors,
         api_rate_limited = api_rate_limited + excluded.api_rate_limited,
         snapshot_bytes = snapshot_bytes + excluded.snapshot_bytes,
         updated_at = excluded.updated_at`,
    )
    .bind(
      connectionId,
      dayStartAt,
      provider,
      apiCalls,
      apiErrors,
      apiRateLimited,
      snapshotBytes,
      now,
    )
    .run();
}

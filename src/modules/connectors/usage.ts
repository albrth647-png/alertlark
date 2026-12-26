export interface UsageUpdate {
  checksTotal?: number;
  checksSuccess?: number;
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
  const existing = await db
    .prepare(
      'SELECT checks_total, checks_success, checks_failed, provider_calls, provider_429, bytes_read FROM connector_usage_daily WHERE connection_id = ? AND day_start_at = ?',
    )
    .bind(connectionId, dayStartAt)
    .first<{
      checks_total: number;
      checks_success: number;
      checks_failed: number;
      provider_calls: number;
      provider_429: number;
      bytes_read: number;
    }>();

  const next = {
    checks_total: (existing?.checks_total ?? 0) + (update.checksTotal ?? 0),
    checks_success: (existing?.checks_success ?? 0) + (update.checksSuccess ?? 0),
    checks_failed: (existing?.checks_failed ?? 0) + (update.checksFailed ?? 0),
    provider_calls: (existing?.provider_calls ?? 0) + (update.providerCalls ?? 0),
    provider_429: (existing?.provider_429 ?? 0) + (update.provider429 ?? 0),
    bytes_read: (existing?.bytes_read ?? 0) + (update.bytesRead ?? 0),
  };

  await db
    .prepare(
      `INSERT INTO connector_usage_daily (connection_id, day_start_at, checks_total, checks_success, checks_failed, provider_calls, provider_429, bytes_read, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (connection_id, day_start_at) DO UPDATE SET
         checks_total = excluded.checks_total,
         checks_success = excluded.checks_success,
         checks_failed = excluded.checks_failed,
         provider_calls = excluded.provider_calls,
         provider_429 = excluded.provider_429,
         bytes_read = excluded.bytes_read,
         updated_at = excluded.updated_at`,
    )
    .bind(
      connectionId,
      dayStartAt,
      next.checks_total,
      next.checks_success,
      next.checks_failed,
      next.provider_calls,
      next.provider_429,
      next.bytes_read,
      now,
    )
    .run();
}

// E4 — Agent heartbeat and polling rules.
// Heartbeat every 60 s (±5 s); last_seen_at is written at most once per 5 min;
// a device is offline when last_seen_at is older than 10 min; idle polling is
// <= 60 s; fast polling (10–15 s) is only allowed while holding an active lease.

export const AGENT_HEARTBEAT_INTERVAL_MS = 60_000;
export const AGENT_HEARTBEAT_TOLERANCE_MS = 5_000;
export const AGENT_LAST_SEEN_THROTTLE_MS = 5 * 60_000;
export const AGENT_OFFLINE_THRESHOLD_MS = 10 * 60_000;
export const AGENT_POLL_IDLE_MS = 60_000;
export const AGENT_POLL_ACTIVE_MS = 10_000;
export const AGENT_LEASE_TTL_MS = 60_000;

export type AgentDeviceStatus = 'online' | 'offline' | 'never_seen';

export function isAgentOffline(lastSeenAt: number | null | undefined, now: number): boolean {
  if (lastSeenAt === null || lastSeenAt === undefined) return true;
  return now - lastSeenAt > AGENT_OFFLINE_THRESHOLD_MS;
}

export function agentDeviceStatus(
  lastSeenAt: number | null | undefined,
  now: number,
): AgentDeviceStatus {
  if (lastSeenAt === null || lastSeenAt === undefined) return 'never_seen';
  return isAgentOffline(lastSeenAt, now) ? 'offline' : 'online';
}

export function shouldWriteLastSeen(
  previousLastSeenAt: number | null | undefined,
  now: number,
): boolean {
  if (previousLastSeenAt === null || previousLastSeenAt === undefined) return true;
  return now - previousLastSeenAt >= AGENT_LAST_SEEN_THROTTLE_MS;
}

export function agentPollIntervalMs(hasActiveLease: boolean): number {
  return hasActiveLease ? AGENT_POLL_ACTIVE_MS : AGENT_POLL_IDLE_MS;
}

export interface HeartbeatResult {
  wrote: boolean;
  status: AgentDeviceStatus;
}

export async function recordAgentHeartbeat(
  db: D1Database,
  deviceId: string,
  now: number,
): Promise<HeartbeatResult> {
  const row = await db
    .prepare('SELECT last_seen_at FROM agent_devices WHERE id = ? AND revoked_at IS NULL')
    .bind(deviceId)
    .first<{ last_seen_at: number | null }>();
  if (!row) {
    return { wrote: false, status: 'never_seen' };
  }
  const wrote = shouldWriteLastSeen(row.last_seen_at, now);
  if (wrote) {
    await db
      .prepare('UPDATE agent_devices SET last_seen_at = ?, updated_at = ? WHERE id = ?')
      .bind(now, now, deviceId)
      .run();
  }
  return { wrote, status: 'online' };
}

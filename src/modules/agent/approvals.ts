import { sha256Hex } from '../shared/tokens';
import { DomainError } from '../shared/errors';
import { consumeRateLimit } from '../shared/rate-limit';
import { isAgentOffline } from './heartbeat';

// E10 — Number-matching approvals.
// A random 6–8 digit code is shown on one device and typed on the other.
// Codes are single-use, bound to a job and a user, expire after 5 minutes and
// are protected by attempt and send rate limits. There is no simple "Approve".

export const AGENT_APPROVAL_TTL_MS = 5 * 60_000;
export const AGENT_APPROVAL_MIN_DIGITS = 6;
export const AGENT_APPROVAL_MAX_DIGITS = 8;
export const AGENT_APPROVAL_DEFAULT_DIGITS = 6;
export const AGENT_APPROVAL_MAX_ATTEMPTS = 5;

export type AgentApprovalDirection = 'desktop_to_mobile' | 'mobile_to_desktop';

export interface AgentApprovalChallenge {
  id: string;
  code: string;
  direction: AgentApprovalDirection;
  expiresAt: number;
}

export interface VerifyAgentApprovalResult {
  approvalId: string;
  jobId: string;
  approvedAt: number;
}

export function generateApprovalCode(digits = AGENT_APPROVAL_DEFAULT_DIGITS): string {
  const count = Math.trunc(digits);
  if (count < AGENT_APPROVAL_MIN_DIGITS || count > AGENT_APPROVAL_MAX_DIGITS) {
    throw new Error('invalid_digit_count');
  }
  // Rejection sampling keeps every digit uniform (250 = 25 × 10).
  let code = '';
  while (code.length < count) {
    const bytes = crypto.getRandomValues(new Uint8Array(count * 2));
    for (const byte of bytes) {
      if (byte >= 250) continue;
      code += String(byte % 10);
      if (code.length === count) break;
    }
  }
  return code;
}

export function normalizeApprovalCode(raw: string): string | null {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  if (trimmed.length < AGENT_APPROVAL_MIN_DIGITS || trimmed.length > AGENT_APPROVAL_MAX_DIGITS) {
    return null;
  }
  return trimmed;
}

export function hashApprovalCode(approvalId: string, code: string): Promise<string> {
  return sha256Hex(`${approvalId}:${code}`);
}

function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

// Adaptive direction: when a desktop device is online, the desktop shows the
// code and the mobile enters it; otherwise the mobile shows the code and the
// desktop enters it when it comes back online.
export function chooseApprovalDirection(input: {
  desktopOnline: boolean;
  mobilePushActive: boolean;
}): AgentApprovalDirection {
  if (input.desktopOnline) return 'desktop_to_mobile';
  if (input.mobilePushActive) return 'mobile_to_desktop';
  return 'mobile_to_desktop';
}

export interface CreateAgentApprovalInput {
  userId: string;
  jobId: string;
  deviceId?: string | null;
  direction: AgentApprovalDirection;
  code?: string;
  digits?: number;
  now?: number;
  ttlMs?: number;
}

export async function createAgentApproval(
  db: D1Database,
  input: CreateAgentApprovalInput,
): Promise<AgentApprovalChallenge> {
  const now = input.now ?? Date.now();
  const limit = await consumeRateLimit(db, 'agent_approval_send', input.userId, now);
  if (!limit.allowed) {
    throw new DomainError(429, 'rate_limited', 'Too many approval requests. Try again later.');
  }
  const code = input.code ?? generateApprovalCode(input.digits ?? AGENT_APPROVAL_DEFAULT_DIGITS);
  const normalized = normalizeApprovalCode(code);
  if (!normalized) {
    throw new DomainError(400, 'invalid_code', 'Approval code must have 6 to 8 digits.');
  }
  const id = `appr_${crypto.randomUUID()}`;
  const expiresAt = now + (input.ttlMs ?? AGENT_APPROVAL_TTL_MS);
  await db
    .prepare(
      `INSERT INTO agent_approvals (
         id, user_id, job_id, device_id, direction, code_hash, expires_at,
         attempts, max_attempts, used_at, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, NULL, ?)`,
    )
    .bind(
      id,
      input.userId,
      input.jobId,
      input.deviceId ?? null,
      input.direction,
      await hashApprovalCode(id, normalized),
      expiresAt,
      AGENT_APPROVAL_MAX_ATTEMPTS,
      now,
    )
    .run();
  return { id, code: normalized, direction: input.direction, expiresAt };
}

export interface VerifyAgentApprovalInput {
  id: string;
  userId: string;
  code: string;
  deviceId?: string | null;
  devicePlatform?: string | null;
  direction?: AgentApprovalDirection;
  now?: number;
}

export async function verifyAgentApproval(
  db: D1Database,
  input: VerifyAgentApprovalInput,
): Promise<VerifyAgentApprovalResult> {
  const now = input.now ?? Date.now();
  const limit = await consumeRateLimit(db, 'agent_approval_verify', input.userId, now);
  if (!limit.allowed) {
    throw new DomainError(429, 'rate_limited', 'Too many approval attempts. Try again later.');
  }
  const row = await db
    .prepare(
      `SELECT id, job_id, code_hash, expires_at, attempts, max_attempts, used_at,
              device_id, direction
         FROM agent_approvals
        WHERE id = ? AND user_id = ?`,
    )
    .bind(input.id, input.userId)
    .first<{
      id: string;
      job_id: string;
      code_hash: string;
      expires_at: number;
      attempts: number;
      max_attempts: number;
      used_at: number | null;
      device_id: string | null;
      direction: string;
    }>();
  if (!row) {
    throw new DomainError(404, 'approval_not_found', 'Approval request not found.');
  }
  if (input.direction !== undefined && row.direction !== input.direction) {
    throw new DomainError(403, 'approval_context_mismatch', 'Approval direction does not match.');
  }
  if (input.deviceId !== undefined && input.deviceId !== null) {
    if (row.direction === 'desktop_to_mobile' && row.device_id === input.deviceId) {
      throw new DomainError(
        403,
        'approval_context_mismatch',
        'Approval must be verified on the other device.',
      );
    }
    if (input.devicePlatform !== undefined && input.devicePlatform !== null) {
      const wantsMobile = row.direction === 'desktop_to_mobile';
      const isMobile = input.devicePlatform === 'android';
      if (wantsMobile !== isMobile) {
        throw new DomainError(403, 'approval_context_mismatch', 'Approval device does not match.');
      }
    }
  }
  if (row.used_at !== null) {
    throw new DomainError(409, 'approval_used', 'This approval was already used.');
  }
  if (now >= row.expires_at) {
    throw new DomainError(409, 'approval_expired', 'This approval request expired.');
  }
  if (row.attempts >= row.max_attempts) {
    throw new DomainError(409, 'approval_attempts_exceeded', 'Too many failed attempts.');
  }
  const normalized = normalizeApprovalCode(input.code);
  const candidateHash = normalized ? await hashApprovalCode(row.id, normalized) : 'x'.repeat(64);
  if (!normalized || !timingSafeEqualHex(candidateHash, row.code_hash)) {
    // Increment attempts atomically so concurrent guesses cannot exceed the cap.
    await db
      .prepare(
        `UPDATE agent_approvals
            SET attempts = MIN(attempts + 1, max_attempts)
          WHERE id = ? AND used_at IS NULL`,
      )
      .bind(row.id)
      .run();
    throw new DomainError(400, 'invalid_code', 'The code does not match.');
  }
  // Single use: the conditional update succeeds only once.
  const updated = await db
    .prepare(
      `UPDATE agent_approvals
          SET used_at = ?, attempts = MIN(attempts + 1, max_attempts)
        WHERE id = ? AND used_at IS NULL AND expires_at > ? AND attempts < max_attempts`,
    )
    .bind(now, row.id, now)
    .run();
  if ((updated.meta?.changes ?? 0) !== 1) {
    throw new DomainError(409, 'approval_used', 'This approval was already used.');
  }
  return { approvalId: row.id, jobId: row.job_id, approvedAt: now };
}

export interface PendingAgentApproval {
  id: string;
  jobId: string;
  deviceId: string | null;
  direction: AgentApprovalDirection;
  expiresAt: number;
  createdAt: number;
  monitorId: string | null;
  monitorName: string | null;
  monitorUrl: string | null;
}

export interface ListPendingAgentApprovalsInput {
  userId: string;
  devicePlatform?: string | null;
  limit?: number;
  now?: number;
}

// Lists pending approvals for a user without exposing the code hash or code.
// When a device platform is given, only approvals that this kind of device can
// verify are returned: desktop_to_mobile is typed on mobile (android) and
// mobile_to_desktop is typed on a desktop device.
export async function listPendingAgentApprovals(
  db: D1Database,
  input: ListPendingAgentApprovalsInput,
): Promise<PendingAgentApproval[]> {
  const now = input.now ?? Date.now();
  const limit = Math.min(Math.max(Math.trunc(input.limit ?? 20), 1), 50);
  const params: (string | number)[] = [input.userId, now];
  let deviceClause = '';
  if (input.devicePlatform) {
    deviceClause = 'AND a.direction = ?';
    params.push(input.devicePlatform === 'android' ? 'desktop_to_mobile' : 'mobile_to_desktop');
  }
  params.push(limit);
  const rows = await db
    .prepare(
      `SELECT a.id, a.job_id, a.device_id, a.direction, a.expires_at, a.created_at,
              j.monitor_id, m.name AS monitor_name, m.url AS monitor_url
         FROM agent_approvals a
         JOIN agent_jobs j ON j.id = a.job_id AND j.user_id = a.user_id
         LEFT JOIN monitors m ON m.id = j.monitor_id
        WHERE a.user_id = ? AND a.used_at IS NULL AND a.expires_at > ?
          AND a.attempts < a.max_attempts
          ${deviceClause}
        ORDER BY a.created_at DESC
        LIMIT ?`,
    )
    .bind(...params)
    .all<{
      id: string;
      job_id: string;
      device_id: string | null;
      direction: string;
      expires_at: number;
      created_at: number;
      monitor_id: string | null;
      monitor_name: string | null;
      monitor_url: string | null;
    }>();
  return rows.results.map((row) => ({
    id: row.id,
    jobId: row.job_id,
    deviceId: row.device_id,
    direction: row.direction as AgentApprovalDirection,
    expiresAt: row.expires_at,
    createdAt: row.created_at,
    monitorId: row.monitor_id,
    monitorName: row.monitor_name,
    monitorUrl: row.monitor_url,
  }));
}

export async function resolveApprovalDirection(
  db: D1Database,
  userId: string,
  preferredDeviceId: string | null | undefined,
  now: number,
): Promise<AgentApprovalDirection> {
  const devices = await db
    .prepare(
      `SELECT id, platform, last_seen_at
         FROM agent_devices
        WHERE user_id = ? AND revoked_at IS NULL
        ORDER BY updated_at DESC`,
    )
    .bind(userId)
    .all<{ id: string; platform: string; last_seen_at: number | null }>();
  const desktopDevices = devices.results.filter((device) => device.platform !== 'android');
  const chosenDesktop =
    desktopDevices.find((device) => device.id === preferredDeviceId) ??
    desktopDevices.find((device) => device.last_seen_at !== null) ??
    desktopDevices[0];
  const desktopOnline = Boolean(chosenDesktop && !isAgentOffline(chosenDesktop.last_seen_at, now));
  const push = await db
    .prepare(
      `SELECT COUNT(*) AS count
         FROM agent_push_subscriptions p
         JOIN agent_devices d ON d.id = p.device_id
        WHERE p.user_id = ? AND p.active = 1 AND d.revoked_at IS NULL AND d.platform = 'android'`,
    )
    .bind(userId)
    .first<{ count: number }>();
  return chooseApprovalDirection({
    desktopOnline,
    mobilePushActive: (push?.count ?? 0) > 0,
  });
}

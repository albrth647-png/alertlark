import type { Context, MiddlewareHandler } from 'hono';
import type { AppEnv } from '../shared/env';
import { jsonError, type ErrorStatus } from '../shared/http';
import { DomainError } from '../shared/errors';
import { agentReaderBetaAllowed, agentReaderEnabled } from './registry';
import { agentPollIntervalMs, recordAgentHeartbeat } from './heartbeat';
import { completeAgentJob, leaseAgentJob, releaseAgentJobLease } from './jobs';
import { uploadAgentVaultBackup } from './vault-backup';
import {
  createAgentApproval,
  listPendingAgentApprovals,
  resolveApprovalDirection,
  verifyAgentApproval,
  type AgentApprovalDirection,
} from './approvals';
import { saveAgentPushSubscription } from './push';
import { saveNtfySettings } from './ntfy';
import { detectCaptcha, pauseAgentJobForCaptcha } from './captcha';

// E1 — Every agent reader route is behind this gate. When AGENT_READER_ENABLED
// is false the routes behave as not found (404). When enabled, only users in
// AGENT_READER_BETA_USER_IDS (or any user when the allowlist is empty) pass.

export const requireAgentReader: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (!agentReaderEnabled(c.env)) {
    return jsonError(c, 404, 'not_found', 'Resource not found.');
  }
  const userId = c.get('apiUserId');
  if (!agentReaderBetaAllowed(c.env, userId)) {
    return jsonError(c, 403, 'forbidden', 'Agent reader access is required.');
  }
  await next();
};

function domainError(c: Context<AppEnv>, error: unknown): Response | null {
  if (error instanceof DomainError) {
    return jsonError(c, error.status as ErrorStatus, error.code, error.message);
  }
  return null;
}

async function readObject(c: Context<AppEnv>): Promise<Record<string, unknown> | Response> {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return jsonError(c, 400, 'invalid_json', 'Body must be valid JSON.');
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return jsonError(c, 400, 'invalid_json', 'Body must be a JSON object.');
  }
  return body as Record<string, unknown>;
}

async function deviceBelongsToUser(
  db: D1Database,
  userId: string,
  deviceId: string,
): Promise<boolean> {
  const device = await db
    .prepare('SELECT user_id FROM agent_devices WHERE id = ? AND revoked_at IS NULL')
    .bind(deviceId)
    .first<{ user_id: string }>();
  return device?.user_id === userId;
}

async function getOwnedDevice(
  db: D1Database,
  userId: string,
  deviceId: string,
): Promise<{ id: string; platform: string } | null> {
  const device = await db
    .prepare('SELECT id, user_id, platform FROM agent_devices WHERE id = ? AND revoked_at IS NULL')
    .bind(deviceId)
    .first<{ id: string; user_id: string; platform: string }>();
  if (!device || device.user_id !== userId) return null;
  return { id: device.id, platform: device.platform };
}

export async function handleAgentHeartbeatApi(c: Context<AppEnv>): Promise<Response> {
  const userId = c.get('apiUserId');
  if (!userId) return jsonError(c, 401, 'unauthorized', 'Authentication is required.');
  const body = await readObject(c);
  if (body instanceof Response) return body;
  const deviceId = typeof body.device_id === 'string' ? body.device_id : '';
  if (!deviceId) return jsonError(c, 400, 'invalid_device', 'device_id is required.');

  const device = await c.env.DB.prepare(
    'SELECT user_id FROM agent_devices WHERE id = ? AND revoked_at IS NULL',
  )
    .bind(deviceId)
    .first<{ user_id: string }>();
  if (!device || device.user_id !== userId) {
    return jsonError(c, 404, 'not_found', 'Device not found.');
  }

  const result = await recordAgentHeartbeat(c.env.DB, deviceId, Date.now());
  return c.json({ ok: true, wrote: result.wrote, status: result.status });
}

export async function handleAgentJobsApi(c: Context<AppEnv>): Promise<Response> {
  const userId = c.get('apiUserId');
  if (!userId) return jsonError(c, 401, 'unauthorized', 'Authentication is required.');
  const rows = await c.env.DB.prepare(
    `SELECT id, monitor_id, device_id, status, scheduled_for, attempts
       FROM agent_jobs
      WHERE user_id = ?
      ORDER BY scheduled_for ASC
      LIMIT 50`,
  )
    .bind(userId)
    .all<{
      id: string;
      monitor_id: string | null;
      device_id: string | null;
      status: string;
      scheduled_for: number;
      attempts: number;
    }>();
  const now = Date.now();
  const deviceId = c.req.query('device_id') ?? '';
  let hasActiveLease = false;
  if (deviceId) {
    const lease = await c.env.DB.prepare(
      `SELECT l.id
         FROM agent_leases l
         JOIN agent_devices d ON d.id = l.device_id
        WHERE l.device_id = ? AND d.user_id = ?
          AND l.released_at IS NULL AND l.expires_at > ?
        LIMIT 1`,
    )
      .bind(deviceId, userId, now)
      .first<{ id: string }>();
    hasActiveLease = Boolean(lease);
  }
  return c.json({
    jobs: rows.results,
    poll_interval_ms: agentPollIntervalMs(hasActiveLease),
    server_time: now,
  });
}

export async function handleAgentLeaseJobApi(c: Context<AppEnv>): Promise<Response> {
  const userId = c.get('apiUserId');
  if (!userId) return jsonError(c, 401, 'unauthorized', 'Authentication is required.');
  const jobId = c.req.param('id') ?? '';
  const body = await readObject(c);
  if (body instanceof Response) return body;
  const deviceId = typeof body.device_id === 'string' ? body.device_id : '';
  if (!deviceId) return jsonError(c, 400, 'invalid_device', 'device_id is required.');
  if (!(await deviceBelongsToUser(c.env.DB, userId, deviceId))) {
    return jsonError(c, 404, 'not_found', 'Device not found.');
  }
  try {
    const lease = await leaseAgentJob(c.env.DB, userId, jobId, deviceId);
    c.header('Cache-Control', 'no-store');
    return c.json(
      {
        data: {
          lease_id: lease.leaseId,
          job_id: jobId,
          expires_at: lease.expiresAt,
          reused: lease.reused,
          poll_interval_ms: 10_000,
        },
      },
      201,
    );
  } catch (error) {
    const response = domainError(c, error);
    if (response) return response;
    throw error;
  }
}

export async function handleAgentReleaseJobApi(c: Context<AppEnv>): Promise<Response> {
  const userId = c.get('apiUserId');
  if (!userId) return jsonError(c, 401, 'unauthorized', 'Authentication is required.');
  const jobId = c.req.param('id') ?? '';
  const body = await readObject(c);
  if (body instanceof Response) return body;
  const deviceId = typeof body.device_id === 'string' ? body.device_id : '';
  if (!deviceId) return jsonError(c, 400, 'invalid_device', 'device_id is required.');
  if (!(await deviceBelongsToUser(c.env.DB, userId, deviceId))) {
    return jsonError(c, 404, 'not_found', 'Device not found.');
  }
  const leaseId = typeof body.lease_id === 'string' ? body.lease_id : null;
  try {
    const released = await releaseAgentJobLease(c.env.DB, userId, jobId, deviceId, leaseId);
    if (!released) return jsonError(c, 404, 'lease_not_found', 'No active lease found.');
    c.header('Cache-Control', 'no-store');
    return c.json({ data: { job_id: jobId, released: true } });
  } catch (error) {
    const response = domainError(c, error);
    if (response) return response;
    throw error;
  }
}

export async function handleAgentCompleteJobApi(c: Context<AppEnv>): Promise<Response> {
  const userId = c.get('apiUserId');
  if (!userId) return jsonError(c, 401, 'unauthorized', 'Authentication is required.');
  const jobId = c.req.param('id') ?? '';
  const body = await readObject(c);
  if (body instanceof Response) return body;
  const deviceId = typeof body.device_id === 'string' ? body.device_id : '';
  if (!deviceId) return jsonError(c, 400, 'invalid_device', 'device_id is required.');
  if (!(await deviceBelongsToUser(c.env.DB, userId, deviceId))) {
    return jsonError(c, 404, 'not_found', 'Device not found.');
  }
  const status = body.status === 'failed' ? 'failed' : body.status === 'done' ? 'done' : null;
  if (!status) {
    return jsonError(c, 400, 'invalid_status', 'status must be done or failed.');
  }
  try {
    const result = await completeAgentJob(c.env.DB, c.env, userId, jobId, {
      deviceId,
      leaseId: typeof body.lease_id === 'string' ? body.lease_id : null,
      status,
      error: typeof body.error === 'string' ? body.error : null,
      structured: body.structured,
      contentHash: typeof body.content_hash === 'string' ? body.content_hash : null,
      isBaseline: body.is_baseline === true,
      capturedAt: typeof body.captured_at === 'number' ? body.captured_at : undefined,
    });
    c.header('Cache-Control', 'no-store');
    return c.json({
      data: {
        job_id: result.jobId,
        status: result.status,
        snapshot_id: result.snapshotId,
        stored_in: result.storedIn,
      },
    });
  } catch (error) {
    const response = domainError(c, error);
    if (response) return response;
    throw error;
  }
}

export async function handleAgentVaultBackupApi(c: Context<AppEnv>): Promise<Response> {
  const userId = c.get('apiUserId');
  if (!userId) return jsonError(c, 401, 'unauthorized', 'Authentication is required.');
  const body = await readObject(c);
  if (body instanceof Response) return body;
  const deviceId = typeof body.device_id === 'string' ? body.device_id : '';
  if (!deviceId) return jsonError(c, 400, 'invalid_device', 'device_id is required.');
  if (!(await deviceBelongsToUser(c.env.DB, userId, deviceId))) {
    return jsonError(c, 404, 'not_found', 'Device not found.');
  }
  const backupId = typeof body.backup_id === 'string' ? body.backup_id : '';
  const encryptedVault = typeof body.encrypted_vault === 'string' ? body.encrypted_vault : '';
  try {
    const result = await uploadAgentVaultBackup(c.env, {
      userId,
      deviceId,
      backupId,
      encryptedVault,
    });
    c.header('Cache-Control', 'no-store');
    return c.json({ data: { backup_ref: result.ref, bytes: result.bytes } }, 201);
  } catch (error) {
    const response = domainError(c, error);
    if (response) return response;
    throw error;
  }
}

export async function handleAgentRegisterDeviceApi(c: Context<AppEnv>): Promise<Response> {
  const userId = c.get('apiUserId');
  if (!userId) return jsonError(c, 401, 'unauthorized', 'Authentication is required.');
  const body = await readObject(c);
  if (body instanceof Response) return body;
  const platform = typeof body.platform === 'string' ? body.platform : '';
  if (!['windows', 'macos', 'linux', 'android'].includes(platform)) {
    return jsonError(c, 400, 'invalid_platform', 'platform is invalid.');
  }
  const label =
    typeof body.label === 'string' && body.label.trim().length > 0
      ? body.label.trim().slice(0, 120)
      : null;
  const requestedId = typeof body.id === 'string' ? body.id : '';
  const id = /^dev_[A-Za-z0-9-]{4,80}$/.test(requestedId)
    ? requestedId
    : `dev_${crypto.randomUUID()}`;
  const existing = await c.env.DB.prepare('SELECT id FROM agent_devices WHERE id = ?')
    .bind(id)
    .first<{ id: string }>();
  if (existing) {
    return jsonError(c, 409, 'device_exists', 'Device id already exists.');
  }
  const now = Date.now();
  await c.env.DB.prepare(
    `INSERT INTO agent_devices (id, user_id, platform, label, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  )
    .bind(id, userId, platform, label, now, now)
    .run();
  c.header('Cache-Control', 'no-store');
  return c.json({ data: { id, platform, label } }, 201);
}

export async function handleAgentVaultMetadataApi(c: Context<AppEnv>): Promise<Response> {
  const userId = c.get('apiUserId');
  if (!userId) return jsonError(c, 401, 'unauthorized', 'Authentication is required.');
  const body = await readObject(c);
  if (body instanceof Response) return body;
  const allowed = new Set(['device_id', 'kdf', 'kdf_params', 'backup_ref']);
  if (Object.keys(body).some((key) => !allowed.has(key))) {
    return jsonError(
      c,
      400,
      'invalid_vault_metadata',
      'Vault metadata accepts device_id, kdf, kdf_params and backup_ref only. Secrets are never stored.',
    );
  }
  const kdf = typeof body.kdf === 'string' ? body.kdf : '';
  if (kdf !== 'keychain' && kdf !== 'argon2id') {
    return jsonError(c, 400, 'invalid_kdf', 'kdf must be keychain or argon2id.');
  }
  let kdfParamsJson: string | null = null;
  if (body.kdf_params !== undefined && body.kdf_params !== null) {
    if (typeof body.kdf_params !== 'object' || Array.isArray(body.kdf_params)) {
      return jsonError(c, 400, 'invalid_kdf_params', 'kdf_params must be an object.');
    }
    const params = body.kdf_params as Record<string, unknown>;
    const allowedParams = new Set(['memory_kib', 'iterations', 'parallelism', 'version']);
    if (Object.keys(params).some((key) => !allowedParams.has(key))) {
      return jsonError(c, 400, 'invalid_kdf_params', 'kdf_params contains unsupported fields.');
    }
    // Range validation for KDF parameters.
    if (params.memory_kib !== undefined) {
      const v = params.memory_kib;
      if (typeof v !== 'number' || !Number.isFinite(v) || v < 1024 || v > 1048576) {
        return jsonError(c, 400, 'invalid_kdf_params', 'memory_kib out of range.');
      }
    }
    if (params.iterations !== undefined) {
      const v = params.iterations;
      if (typeof v !== 'number' || !Number.isFinite(v) || v < 1 || v > 100) {
        return jsonError(c, 400, 'invalid_kdf_params', 'iterations out of range.');
      }
    }
    if (params.parallelism !== undefined) {
      const v = params.parallelism;
      if (typeof v !== 'number' || !Number.isFinite(v) || v < 1 || v > 64) {
        return jsonError(c, 400, 'invalid_kdf_params', 'parallelism out of range.');
      }
    }
    if (params.version !== undefined) {
      const v = params.version;
      if (v !== 19) {
        return jsonError(c, 400, 'invalid_kdf_params', 'version must be 19 (Argon2id v0x13).');
      }
    }
    kdfParamsJson = JSON.stringify(params);
    if (kdfParamsJson.length > 2000) {
      return jsonError(c, 400, 'invalid_kdf_params', 'kdf_params is too large.');
    }
  }
  let backupRef: string | null = null;
  if (body.backup_ref !== undefined && body.backup_ref !== null) {
    if (typeof body.backup_ref !== 'string' || !/^[A-Za-z0-9._/-]{1,500}$/.test(body.backup_ref)) {
      return jsonError(c, 400, 'invalid_backup_ref', 'backup_ref is invalid.');
    }
    if (!body.backup_ref.startsWith(`agent-vault-backups/${userId}/`)) {
      return jsonError(c, 400, 'invalid_backup_ref', 'backup_ref does not belong to this user.');
    }
    backupRef = body.backup_ref;
  }
  let deviceId: string | null = null;
  if (typeof body.device_id === 'string' && body.device_id.length > 0) {
    if (!(await deviceBelongsToUser(c.env.DB, userId, body.device_id))) {
      return jsonError(c, 404, 'not_found', 'Device not found.');
    }
    deviceId = body.device_id;
  }
  const id = `vault_${crypto.randomUUID()}`;
  const now = Date.now();
  await c.env.DB.prepare(
    `INSERT INTO agent_vault_metadata (
       id, user_id, device_id, kdf, kdf_params_json, backup_ref, created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(id, userId, deviceId, kdf, kdfParamsJson, backupRef, now, now)
    .run();
  c.header('Cache-Control', 'no-store');
  return c.json({ data: { id, kdf, has_backup_ref: backupRef !== null } }, 201);
}

export async function handleAgentCreateApprovalApi(c: Context<AppEnv>): Promise<Response> {
  const userId = c.get('apiUserId');
  if (!userId) return jsonError(c, 401, 'unauthorized', 'Authentication is required.');
  const body = await readObject(c);
  if (body instanceof Response) return body;
  const jobId = typeof body.job_id === 'string' ? body.job_id : '';
  if (!jobId) return jsonError(c, 400, 'invalid_job', 'job_id is required.');
  const job = await c.env.DB.prepare('SELECT id FROM agent_jobs WHERE id = ? AND user_id = ?')
    .bind(jobId, userId)
    .first<{ id: string }>();
  if (!job) return jsonError(c, 404, 'job_not_found', 'Job not found.');
  let deviceId: string | null = null;
  if (typeof body.device_id === 'string' && body.device_id.length > 0) {
    if (!(await deviceBelongsToUser(c.env.DB, userId, body.device_id))) {
      return jsonError(c, 404, 'not_found', 'Device not found.');
    }
    deviceId = body.device_id;
  }
  const now = Date.now();
  try {
    const direction = await resolveApprovalDirection(c.env.DB, userId, deviceId, now);
    const challenge = await createAgentApproval(c.env.DB, {
      userId,
      jobId,
      deviceId,
      direction,
      now,
    });
    c.header('Cache-Control', 'no-store');
    return c.json(
      {
        data: {
          id: challenge.id,
          direction: challenge.direction,
          code: challenge.code,
          expires_at: challenge.expiresAt,
          ttl_seconds: Math.floor((challenge.expiresAt - now) / 1000),
        },
      },
      201,
    );
  } catch (error) {
    const response = domainError(c, error);
    if (response) return response;
    throw error;
  }
}

export async function handleAgentListApprovalsApi(c: Context<AppEnv>): Promise<Response> {
  const userId = c.get('apiUserId');
  if (!userId) return jsonError(c, 401, 'unauthorized', 'Authentication is required.');
  const deviceIdQuery = (c.req.query('device_id') ?? '').trim();
  let devicePlatform: string | null = null;
  if (deviceIdQuery) {
    const device = await getOwnedDevice(c.env.DB, userId, deviceIdQuery);
    if (!device) {
      return jsonError(c, 404, 'not_found', 'Device not found.');
    }
    devicePlatform = device.platform;
  }
  const now = Date.now();
  try {
    const approvals = await listPendingAgentApprovals(c.env.DB, {
      userId,
      devicePlatform,
      now,
    });
    c.header('Cache-Control', 'no-store');
    return c.json({
      data: {
        approvals: approvals.map((approval) => ({
          id: approval.id,
          job_id: approval.jobId,
          device_id: approval.deviceId,
          direction: approval.direction,
          expires_at: approval.expiresAt,
          created_at: approval.createdAt,
          monitor_id: approval.monitorId,
          monitor_name: approval.monitorName,
          monitor_url: approval.monitorUrl,
        })),
        server_time: now,
      },
    });
  } catch (error) {
    const response = domainError(c, error);
    if (response) return response;
    throw error;
  }
}

export async function handleAgentVerifyApprovalApi(c: Context<AppEnv>): Promise<Response> {
  const userId = c.get('apiUserId');
  if (!userId) return jsonError(c, 401, 'unauthorized', 'Authentication is required.');
  const id = c.req.param('id') ?? '';
  const body = await readObject(c);
  if (body instanceof Response) return body;
  const code = typeof body.code === 'string' ? body.code.trim() : '';
  if (!code) return jsonError(c, 400, 'invalid_code', 'code is required.');
  const deviceId = typeof body.device_id === 'string' ? body.device_id.trim() : '';
  let devicePlatform: string | null = null;
  if (deviceId) {
    const device = await getOwnedDevice(c.env.DB, userId, deviceId);
    if (!device) {
      return jsonError(c, 404, 'not_found', 'Device not found.');
    }
    devicePlatform = device.platform;
  }
  let direction: AgentApprovalDirection | undefined;
  if (body.direction !== undefined && body.direction !== null) {
    if (body.direction !== 'desktop_to_mobile' && body.direction !== 'mobile_to_desktop') {
      return jsonError(c, 400, 'invalid_direction', 'direction is invalid.');
    }
    direction = body.direction;
  }
  try {
    const result = await verifyAgentApproval(c.env.DB, {
      id,
      userId,
      code,
      ...(deviceId ? { deviceId, devicePlatform } : {}),
      ...(direction ? { direction } : {}),
    });
    c.header('Cache-Control', 'no-store');
    return c.json({
      data: { approved: true, job_id: result.jobId, approved_at: result.approvedAt },
    });
  } catch (error) {
    const response = domainError(c, error);
    if (response) return response;
    throw error;
  }
}

export async function handleAgentPushSubscribeApi(c: Context<AppEnv>): Promise<Response> {
  const userId = c.get('apiUserId');
  if (!userId) return jsonError(c, 401, 'unauthorized', 'Authentication is required.');
  const body = await readObject(c);
  if (body instanceof Response) return body;
  const keys =
    body.keys && typeof body.keys === 'object' && !Array.isArray(body.keys)
      ? (body.keys as Record<string, unknown>)
      : {};
  const endpoint = typeof body.endpoint === 'string' ? body.endpoint : '';
  const p256dh =
    typeof body.p256dh === 'string'
      ? body.p256dh
      : typeof keys.p256dh === 'string'
        ? keys.p256dh
        : '';
  const authSecret =
    typeof body.auth_secret === 'string'
      ? body.auth_secret
      : typeof keys.auth === 'string'
        ? keys.auth
        : '';
  let deviceId: string | null = null;
  if (typeof body.device_id === 'string' && body.device_id.length > 0) {
    if (!(await deviceBelongsToUser(c.env.DB, userId, body.device_id))) {
      return jsonError(c, 404, 'not_found', 'Device not found.');
    }
    deviceId = body.device_id;
  }
  try {
    const saved = await saveAgentPushSubscription(c.env.DB, userId, {
      deviceId,
      endpoint,
      p256dh,
      authSecret,
    });
    c.header('Cache-Control', 'no-store');
    return c.json({ data: { id: saved.id, active: true } }, 201);
  } catch (error) {
    const response = domainError(c, error);
    if (response) return response;
    throw error;
  }
}

export async function handleAgentNtfySettingsApi(c: Context<AppEnv>): Promise<Response> {
  const userId = c.get('apiUserId');
  if (!userId) return jsonError(c, 401, 'unauthorized', 'Authentication is required.');
  const body = await readObject(c);
  if (body instanceof Response) return body;
  if (typeof body.enabled !== 'boolean') {
    return jsonError(c, 400, 'invalid_ntfy_settings', 'enabled must be a boolean.');
  }
  try {
    const settings = await saveNtfySettings(c.env.DB, userId, {
      enabled: body.enabled,
      topic: typeof body.topic === 'string' ? body.topic : null,
      consent: body.consent === true,
      fallbackToNtfy: body.fallback_to_ntfy === true,
    });
    c.header('Cache-Control', 'no-store');
    return c.json({
      data: {
        enabled: settings.enabled,
        topic: settings.topic,
        consent_at: settings.consentAt,
        fallback_to_ntfy: settings.fallbackToNtfy,
      },
    });
  } catch (error) {
    const response = domainError(c, error);
    if (response) return response;
    throw error;
  }
}

export async function handleAgentCaptchaApi(c: Context<AppEnv>): Promise<Response> {
  const userId = c.get('apiUserId');
  if (!userId) return jsonError(c, 401, 'unauthorized', 'Authentication is required.');
  const jobId = c.req.param('id') ?? '';
  const body = await readObject(c);
  if (body instanceof Response) return body;
  const pageHtml = typeof body.page_html === 'string' ? body.page_html : '';
  const shouldPause = body.detected === true || (pageHtml.length > 0 && detectCaptcha(pageHtml));
  if (!shouldPause) {
    return jsonError(c, 400, 'captcha_not_detected', 'No CAPTCHA was detected.');
  }
  const result = await pauseAgentJobForCaptcha(c.env.DB, userId, jobId, Date.now());
  if (!result) {
    return jsonError(c, 404, 'job_not_found', 'Job not found.');
  }
  c.header('Cache-Control', 'no-store');
  return c.json({
    data: {
      job_id: result.jobId,
      status: 'paused',
      notice: result.notice,
      action: 'paused_and_notified',
    },
  });
}

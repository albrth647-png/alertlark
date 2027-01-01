import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { SESSION_COOKIE } from '../src/modules/auth/session';
import { sha256Hex } from '../src/modules/auth/tokens';
import type { Env } from '../src/modules/shared/env';
import { agentReaderBetaAllowed, agentReaderEnabled } from '../src/modules/agent/registry';
import {
  b2DeleteObject,
  b2GetObject,
  b2PutObject,
  getB2Config,
  signB2Request,
  type B2Config,
  type B2Fetcher,
} from '../src/modules/agent/b2';
import {
  AGENT_HEARTBEAT_INTERVAL_MS,
  AGENT_HEARTBEAT_TOLERANCE_MS,
  AGENT_LAST_SEEN_THROTTLE_MS,
  AGENT_OFFLINE_THRESHOLD_MS,
  AGENT_POLL_ACTIVE_MS,
  AGENT_POLL_IDLE_MS,
  agentDeviceStatus,
  agentPollIntervalMs,
  isAgentOffline,
  recordAgentHeartbeat,
  shouldWriteLastSeen,
} from '../src/modules/agent/heartbeat';
import { storeAgentSnapshot } from '../src/modules/agent/snapshots';
import { purgeAgentSnapshots } from '../src/modules/agent/retention';
import { deleteAgentDataForUser } from '../src/modules/agent/cascade';
import { createMonitor } from '../src/modules/monitors/service';
import {
  AGENT_APPROVAL_TTL_MS,
  chooseApprovalDirection,
  createAgentApproval,
  generateApprovalCode,
  normalizeApprovalCode,
  verifyAgentApproval,
} from '../src/modules/agent/approvals';
import {
  createVapidAuthorization,
  getVapidConfig,
  saveAgentPushSubscription,
  sendAgentPushWake,
  signVapidJwt,
  type VapidConfig,
} from '../src/modules/agent/push';
import {
  NTFY_NOTICE,
  canUseNtfyFallback,
  deliverAgentNotification,
  generateNtfyTopic,
  getNtfySettings,
  saveNtfySettings,
} from '../src/modules/agent/ntfy';
import { detectCaptcha, pauseAgentJobForCaptcha } from '../src/modules/agent/captcha';

function makeEnv(overrides: Partial<Env> = {}): Env {
  return {
    DB: env.DB,
    APP_URL: 'https://alertlark.test',
    BETA_MODE: 'false',
    ...overrides,
  };
}

async function seedUser(plan = 'free'): Promise<{ userId: string; cookie: string }> {
  const userId = `usr_${crypto.randomUUID()}`;
  const now = Date.now();
  const suffix = crypto.randomUUID().slice(0, 8);
  await env.DB.prepare(
    'INSERT INTO users (id, github_id, github_login, email, plan, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
  )
    .bind(userId, `gh_${suffix}`, `user_${suffix}`, `user_${suffix}@example.com`, plan, now, now)
    .run();
  const token = `token_${crypto.randomUUID()}`;
  await env.DB.prepare(
    'INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)',
  )
    .bind(
      `ses_${crypto.randomUUID()}`,
      userId,
      await sha256Hex(token),
      now + 24 * 60 * 60 * 1000,
      now,
    )
    .run();
  return { userId, cookie: `${SESSION_COOKIE}=${token}` };
}

const app = createApp();

async function createApiKey(cookie: string): Promise<string> {
  const response = await app.request(
    'https://alertlark.test/api/v1/api-keys',
    {
      method: 'POST',
      headers: { cookie, 'content-type': 'application/json' },
      body: JSON.stringify({ label: 'agent' }),
    },
    makeEnv(),
  );
  expect(response.status).toBe(201);
  const body = (await response.json()) as { data: { key: string } };
  return body.data.key;
}

async function seedDevice(
  userId: string,
  id = `dev_${crypto.randomUUID()}`,
  platform = 'linux',
  lastSeenAt: number | null = null,
) {
  const now = Date.now();
  await env.DB.prepare(
    'INSERT INTO agent_devices (id, user_id, platform, label, created_at, updated_at, last_seen_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
  )
    .bind(id, userId, platform, 'test device', now, now, lastSeenAt)
    .run();
  return id;
}

async function seedJob(
  userId: string,
  options: { monitorId?: string; deviceId?: string | null; status?: string } = {},
): Promise<{ id: string; monitorId: string }> {
  const monitorId = options.monitorId ?? (await seedMonitor(userId));
  const now = Date.now();
  const id = `job_${crypto.randomUUID()}`;
  await env.DB.prepare(
    `INSERT INTO agent_jobs (id, user_id, monitor_id, device_id, status, scheduled_for, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      id,
      userId,
      monitorId,
      options.deviceId ?? null,
      options.status ?? 'pending',
      now,
      now,
      now,
    )
    .run();
  return { id, monitorId };
}

function agentEnabledEnv(overrides: Partial<Env> = {}): Env {
  return makeEnv({ AGENT_READER_ENABLED: 'true', AGENT_READER_BETA_USER_IDS: '*', ...overrides });
}

async function agentKey(): Promise<{ userId: string; cookie: string; key: string }> {
  const user = await seedUser();
  const key = await createApiKey(user.cookie);
  return { ...user, key };
}

function decodeBase64UrlText(value: string): string {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
  const padding = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
  return atob(normalized + padding);
}

async function seedMonitor(userId: string, plan = 'free'): Promise<string> {
  const monitor = await createMonitor(
    env.DB,
    userId,
    plan,
    {
      name: 'Agent monitor',
      url: 'https://example.com/agent',
      webhook_url: 'https://hooks.example/x',
      interval_minutes: 360,
      verify_enabled: 0,
      verify_delay_seconds: 30,
      source_type: 'web_html',
    },
    Date.now(),
  );
  return monitor.id;
}

const b2Config: B2Config = {
  endpoint: 'https://s3.us-west-004.backblazeb2.com',
  region: 'us-west-004',
  bucket: 'alertlark-agent',
  keyId: 'key-id-1',
  appKey: 'app-key-secret',
};

beforeEach(async () => {
  await env.DB.prepare('DELETE FROM agent_push_subscriptions').run();
  await env.DB.prepare('DELETE FROM agent_ntfy_settings').run();
  await env.DB.prepare('DELETE FROM agent_approvals').run();
  await env.DB.prepare('DELETE FROM agent_vault_metadata').run();
  await env.DB.prepare('DELETE FROM agent_snapshots').run();
  await env.DB.prepare('DELETE FROM agent_leases').run();
  await env.DB.prepare('DELETE FROM agent_jobs').run();
  await env.DB.prepare('DELETE FROM agent_devices').run();
  await env.DB.prepare('DELETE FROM agent_keys').run();
  await env.DB.prepare('DELETE FROM monitors').run();
  await env.DB.prepare('DELETE FROM api_keys').run();
  await env.DB.prepare('DELETE FROM sessions').run();
  await env.DB.prepare('DELETE FROM users').run();
});

describe('E1 agent reader gate', () => {
  it('E1-01 flag helpers default to disabled', () => {
    expect(agentReaderEnabled(makeEnv())).toBe(false);
    expect(agentReaderEnabled(makeEnv({ AGENT_READER_ENABLED: 'false' }))).toBe(false);
    expect(agentReaderEnabled(makeEnv({ AGENT_READER_ENABLED: 'true' }))).toBe(true);
    expect(agentReaderBetaAllowed(makeEnv({ AGENT_READER_ENABLED: 'true' }), 'usr_1')).toBe(false);
    expect(
      agentReaderBetaAllowed(
        makeEnv({ AGENT_READER_ENABLED: 'true', AGENT_READER_BETA_USER_IDS: 'usr_2' }),
        'usr_1',
      ),
    ).toBe(false);
  });

  it('AUD-13 E1-02 agent routes return 404 with a valid API key when disabled', async () => {
    const user = await seedUser();
    const key = await createApiKey(user.cookie);
    const response = await app.request(
      'https://alertlark.test/api/v1/agent/jobs',
      { headers: { authorization: `Bearer ${key}` } },
      makeEnv({ AGENT_READER_ENABLED: 'false' }),
    );
    expect(response.status).toBe(404);
  });

  it('AUD-13 E1-02b agent routes return 401 without credentials when disabled', async () => {
    const response = await app.request(
      'https://alertlark.test/api/v1/agent/jobs',
      {},
      makeEnv({ AGENT_READER_ENABLED: 'false' }),
    );
    expect(response.status).toBe(401);
  });

  it('E1-03 enabled route respects the beta allowlist', async () => {
    const allowed = await seedUser();
    const other = await seedUser();
    const allowedKey = await createApiKey(allowed.cookie);
    const otherKey = await createApiKey(other.cookie);

    const ok = await app.request(
      'https://alertlark.test/api/v1/agent/jobs',
      { headers: { authorization: `Bearer ${allowedKey}` } },
      makeEnv({
        AGENT_READER_ENABLED: 'true',
        AGENT_READER_BETA_USER_IDS: allowed.userId,
      }),
    );
    expect(ok.status).toBe(200);

    const forbidden = await app.request(
      'https://alertlark.test/api/v1/agent/jobs',
      { headers: { authorization: `Bearer ${otherKey}` } },
      makeEnv({
        AGENT_READER_ENABLED: 'true',
        AGENT_READER_BETA_USER_IDS: allowed.userId,
      }),
    );
    expect(forbidden.status).toBe(403);
  });
});

describe('E2 agent reader schema', () => {
  it('E2-01 migration creates the expected agent tables', async () => {
    const rows = await env.DB.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE 'agent_%'",
    ).all<{ name: string }>();
    const names = rows.results.map((r) => r.name).sort();
    expect(names).toEqual(
      expect.arrayContaining([
        'agent_devices',
        'agent_jobs',
        'agent_keys',
        'agent_leases',
        'agent_push_subscriptions',
        'agent_snapshots',
        'agent_vault_metadata',
      ]),
    );
  });
});

describe('E3 Backblaze B2 SigV4', () => {
  it('E3-01 signs requests with AWS4-HMAC-SHA256 and credential scope', async () => {
    const signed = await signB2Request(
      b2Config,
      'PUT',
      '/alertlark-agent/structured%2Ffile.json',
      'hello',
      new Date('2026-12-29T00:00:00.000Z'),
    );
    expect(signed.headers.Authorization).toContain(
      'AWS4-HMAC-SHA256 Credential=key-id-1/20261229/us-west-004/s3/aws4_request',
    );
    expect(signed.headers.Authorization).toContain(
      'SignedHeaders=host;x-amz-content-sha256;x-amz-date',
    );
    expect(signed.headers['x-amz-date']).toBe('20261229T000000Z');
    expect(signed.headers['x-amz-content-sha256']).toHaveLength(64);
  });

  it('E3-02 getB2Config returns null without complete credentials', () => {
    expect(getB2Config(makeEnv())).toBeNull();
    const cfg = getB2Config(
      makeEnv({
        B2_ENDPOINT: 'https://s3.us-west-004.backblazeb2.com',
        B2_BUCKET: 'bucket',
        B2_APPLICATION_KEY_ID: 'id',
        B2_APPLICATION_KEY: 'secret',
      }),
    );
    expect(cfg?.bucket).toBe('bucket');
  });

  it('E3-03 put/get/delete use the B2 endpoint and handle errors', async () => {
    const calls: Array<{ url: string; method?: string }> = [];
    const fetcher: B2Fetcher = async (url, init) => {
      calls.push({ url, method: init?.method });
      if (init?.method === 'PUT') return new Response('', { status: 200 });
      if (init?.method === 'GET') return new Response('payload', { status: 200 });
      return new Response('', { status: 404 });
    };
    await b2PutObject(b2Config, 'agent-snapshots/u/m/s.json', 'payload', fetcher);
    const got = await b2GetObject(b2Config, 'agent-snapshots/u/m/s.json', fetcher);
    expect(got).toBe('payload');
    await expect(
      b2DeleteObject(b2Config, 'agent-snapshots/u/m/s.json', fetcher),
    ).resolves.toBeUndefined();
    expect(calls[0]?.url).toContain('https://s3.us-west-004.backblazeb2.com/');

    const missing: B2Fetcher = async () => new Response('', { status: 404 });
    await expect(b2GetObject(b2Config, 'missing', missing)).rejects.toThrow(/b2_not_found/);
  });
});

describe('E4 heartbeat and polling', () => {
  it('E4-01 offline, throttling and poll intervals', () => {
    expect(AGENT_HEARTBEAT_INTERVAL_MS).toBe(60_000);
    expect(AGENT_HEARTBEAT_TOLERANCE_MS).toBe(5_000);
    const now = 1_000_000;
    expect(isAgentOffline(now - AGENT_OFFLINE_THRESHOLD_MS, now)).toBe(false);
    expect(isAgentOffline(now - AGENT_OFFLINE_THRESHOLD_MS - 1, now)).toBe(true);
    expect(agentDeviceStatus(null, now)).toBe('never_seen');
    expect(agentDeviceStatus(now - 1000, now)).toBe('online');
    expect(shouldWriteLastSeen(null, now)).toBe(true);
    expect(shouldWriteLastSeen(now - AGENT_LAST_SEEN_THROTTLE_MS + 1, now)).toBe(false);
    expect(shouldWriteLastSeen(now - AGENT_LAST_SEEN_THROTTLE_MS, now)).toBe(true);
    expect(agentPollIntervalMs(false)).toBe(AGENT_POLL_IDLE_MS);
    expect(agentPollIntervalMs(true)).toBe(AGENT_POLL_ACTIVE_MS);
  });

  it('E4-02 heartbeat writes last_seen_at at most once per 5 minutes', async () => {
    const user = await seedUser();
    const deviceId = await seedDevice(user.userId);
    const now = 1_000_000_000;
    const first = await recordAgentHeartbeat(env.DB, deviceId, now);
    expect(first.wrote).toBe(true);
    const second = await recordAgentHeartbeat(env.DB, deviceId, now + 60_000);
    expect(second.wrote).toBe(false);
    const third = await recordAgentHeartbeat(env.DB, deviceId, now + AGENT_LAST_SEEN_THROTTLE_MS);
    expect(third.wrote).toBe(true);
  });
});

describe('E5 two-step snapshot', () => {
  it('E5-01 small structured_json is stored in D1', async () => {
    const user = await seedUser();
    const monitorId = await seedMonitor(user.userId);
    const result = await storeAgentSnapshot(env.DB, makeEnv(), {
      id: `asnap_${crypto.randomUUID()}`,
      userId: user.userId,
      monitorId,
      structured: { price: 10 },
      contentHash: await sha256Hex('small'),
    });
    expect(result.storedIn).toBe('d1');
    expect(result.structuredRef).toBeNull();
    const row = await env.DB.prepare(
      'SELECT structured_json, structured_ref FROM agent_snapshots WHERE id = ?',
    )
      .bind(result.id)
      .first<{ structured_json: string; structured_ref: string | null }>();
    expect(row?.structured_json).toContain('"price":10');
    expect(row?.structured_ref).toBeNull();
  });

  it('E5-02 large structured_json goes to B2 first, then D1 references it', async () => {
    const user = await seedUser();
    const monitorId = await seedMonitor(user.userId);
    const order: string[] = [];
    const fetcher: B2Fetcher = async (_url, init) => {
      order.push(String(init?.method));
      return new Response('', { status: 200 });
    };
    const id = `asnap_${crypto.randomUUID()}`;
    const result = await storeAgentSnapshot(
      env.DB,
      makeEnv({
        B2_ENDPOINT: b2Config.endpoint,
        B2_BUCKET: b2Config.bucket,
        B2_APPLICATION_KEY_ID: b2Config.keyId,
        B2_APPLICATION_KEY: b2Config.appKey,
        B2_REGION: b2Config.region,
      }),
      {
        id,
        userId: user.userId,
        monitorId,
        structured: { blob: 'x'.repeat(40_000) },
        contentHash: await sha256Hex('large'),
      },
      fetcher,
    );
    expect(result.storedIn).toBe('b2');
    expect(result.structuredRef).toContain(id);
    expect(order).toEqual(['PUT']);
    const row = await env.DB.prepare(
      'SELECT structured_json, structured_ref FROM agent_snapshots WHERE id = ?',
    )
      .bind(id)
      .first<{ structured_json: string | null; structured_ref: string | null }>();
    expect(row?.structured_json).toBeNull();
    expect(row?.structured_ref).toBe(result.structuredRef);

    // Idempotent retry returns the existing row.
    const retry = await storeAgentSnapshot(
      env.DB,
      makeEnv(),
      {
        id,
        userId: user.userId,
        monitorId,
        structured: { blob: 'x'.repeat(40_000) },
        contentHash: await sha256Hex('large'),
      },
      fetcher,
    );
    expect(retry.storedIn).toBe('b2');
    expect(order).toEqual(['PUT']);
  });

  it('E5-03 failed D1 insert removes the uploaded object', async () => {
    const user = await seedUser();
    await seedMonitor(user.userId);
    const methods: string[] = [];
    const fetcher: B2Fetcher = async (_url, init) => {
      methods.push(String(init?.method));
      return new Response('', { status: 200 });
    };
    await expect(
      storeAgentSnapshot(
        env.DB,
        makeEnv({
          B2_ENDPOINT: b2Config.endpoint,
          B2_BUCKET: b2Config.bucket,
          B2_APPLICATION_KEY_ID: b2Config.keyId,
          B2_APPLICATION_KEY: b2Config.appKey,
        }),
        {
          id: `asnap_${crypto.randomUUID()}`,
          userId: user.userId,
          monitorId: 'mon_missing',
          structured: { blob: 'x'.repeat(40_000) },
          contentHash: await sha256Hex('large'),
        },
        fetcher,
      ),
    ).rejects.toThrow();
    expect(methods).toEqual(['PUT', 'DELETE']);
  });
});

describe('E6 nightly retention', () => {
  it('E6-01 purges expired snapshots per plan and keeps baselines', async () => {
    const free = await seedUser('free');
    const starter = await seedUser('starter');
    const freeMonitor = await seedMonitor(free.userId);
    const starterMonitor = await seedMonitor(starter.userId, 'starter');
    const old = 1_000_000_000_000;
    const now = old + 400 * 86_400_000;
    const insert = async (
      id: string,
      userId: string,
      monitorId: string,
      capturedAt: number,
      isBaseline: number,
      ref: string | null,
    ) => {
      await env.DB.prepare(
        `INSERT INTO agent_snapshots (
           id, user_id, monitor_id, structured_json, structured_ref, content_hash,
           is_baseline, captured_at, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
        .bind(
          id,
          userId,
          monitorId,
          ref ? null : '{}',
          ref,
          await sha256Hex(id),
          isBaseline,
          capturedAt,
          capturedAt,
        )
        .run();
    };
    await insert(`asnap_${crypto.randomUUID()}`, free.userId, freeMonitor, old - 1000, 0, null);
    await insert(`asnap_${crypto.randomUUID()}`, free.userId, freeMonitor, old - 1000, 1, null);
    await insert(
      `asnap_${crypto.randomUUID()}`,
      starter.userId,
      starterMonitor,
      old - 1000,
      0,
      null,
    );
    // Starter snapshot 100 days old is inside its 90-day window? No: 100 > 90, so it is purged.
    const deletedRefs: string[] = [];
    const fetcher: B2Fetcher = async (url, init) => {
      if (init?.method === 'DELETE') deletedRefs.push(url);
      return new Response('', { status: 200 });
    };
    const result = await purgeAgentSnapshots(
      env.DB,
      makeEnv({
        B2_ENDPOINT: b2Config.endpoint,
        B2_BUCKET: b2Config.bucket,
        B2_APPLICATION_KEY_ID: b2Config.keyId,
        B2_APPLICATION_KEY: b2Config.appKey,
      }),
      now,
      fetcher,
    );
    expect(result.deleted).toBe(2);
    const baseline = await env.DB.prepare(
      'SELECT COUNT(*) AS count FROM agent_snapshots WHERE user_id = ? AND is_baseline = 1',
    )
      .bind(free.userId)
      .first<{ count: number }>();
    expect(baseline?.count).toBe(1);
    const starterLeft = await env.DB.prepare(
      'SELECT COUNT(*) AS count FROM agent_snapshots WHERE user_id = ?',
    )
      .bind(starter.userId)
      .first<{ count: number }>();
    expect(starterLeft?.count).toBe(0);
    expect(deletedRefs.length).toBe(0);
  });
});

describe('E7 cascade deletion', () => {
  it('E7-01 deletes agent rows and B2 objects for the account', async () => {
    const user = await seedUser();
    const monitorId = await seedMonitor(user.userId);
    const deviceId = await seedDevice(user.userId);
    const now = Date.now();
    await env.DB.prepare(
      `INSERT INTO agent_jobs (id, user_id, monitor_id, device_id, status, scheduled_for, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'failed', ?, ?, ?)`,
    )
      .bind(`job_${crypto.randomUUID()}`, user.userId, monitorId, deviceId, now, now, now)
      .run();
    await env.DB.prepare(
      `INSERT INTO agent_snapshots (id, user_id, monitor_id, structured_json, structured_ref, content_hash, is_baseline, captured_at, created_at)
       VALUES (?, ?, ?, NULL, ?, ?, 0, ?, ?)`,
    )
      .bind(
        `asnap_${crypto.randomUUID()}`,
        user.userId,
        monitorId,
        'agent-snapshots/u/m/s.json',
        await sha256Hex('ref'),
        now,
        now,
      )
      .run();
    await env.DB.prepare(
      'INSERT INTO agent_vault_metadata (id, user_id, device_id, kdf, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
    )
      .bind(`vault_${crypto.randomUUID()}`, user.userId, deviceId, 'keychain', now, now)
      .run();

    const deletedUrls: string[] = [];
    const fetcher: B2Fetcher = async (url, init) => {
      if (init?.method === 'DELETE') deletedUrls.push(url);
      return new Response('', { status: 200 });
    };
    const result = await deleteAgentDataForUser(
      env.DB,
      makeEnv({
        B2_ENDPOINT: b2Config.endpoint,
        B2_BUCKET: b2Config.bucket,
        B2_APPLICATION_KEY_ID: b2Config.keyId,
        B2_APPLICATION_KEY: b2Config.appKey,
      }),
      user.userId,
      fetcher,
    );
    expect(result.snapshotsDeleted).toBe(1);
    expect(result.objectsDeleted).toBe(1);
    expect(deletedUrls.length).toBe(1);
    for (const table of [
      'agent_push_subscriptions',
      'agent_ntfy_settings',
      'agent_approvals',
      'agent_vault_metadata',
      'agent_snapshots',
      'agent_jobs',
      'agent_devices',
    ]) {
      const row = await env.DB.prepare(`SELECT COUNT(*) AS count FROM ${table} WHERE user_id = ?`)
        .bind(user.userId)
        .first<{ count: number }>();
      expect(row?.count).toBe(0);
    }
  });
});

describe('E8-06 vault metadata API', () => {
  it('E8-06 stores KDF metadata only and rejects secret fields', async () => {
    const { userId, key } = await agentKey();
    const deviceId = await seedDevice(userId);
    const ok = await app.request(
      'https://alertlark.test/api/v1/agent/vault',
      {
        method: 'PUT',
        headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          device_id: deviceId,
          kdf: 'argon2id',
          kdf_params: { memory_kib: 65536, iterations: 3, parallelism: 1 },
          backup_ref: `agent-vault-backups/${userId}/v.json`,
        }),
      },
      agentEnabledEnv(),
    );
    expect(ok.status).toBe(201);
    const row = await env.DB.prepare(
      'SELECT kdf, kdf_params_json, backup_ref FROM agent_vault_metadata WHERE user_id = ?',
    )
      .bind(userId)
      .first<{ kdf: string; kdf_params_json: string; backup_ref: string }>();
    expect(row?.kdf).toBe('argon2id');
    expect(row?.kdf_params_json).toContain('"memory_kib":65536');
    expect(row?.backup_ref).toBe(`agent-vault-backups/${userId}/v.json`);

    const withSecret = await app.request(
      'https://alertlark.test/api/v1/agent/vault',
      {
        method: 'PUT',
        headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
        body: JSON.stringify({ kdf: 'argon2id', passphrase: 'not-allowed' }),
      },
      agentEnabledEnv(),
    );
    expect(withSecret.status).toBe(400);
    const badParams = await app.request(
      'https://alertlark.test/api/v1/agent/vault',
      {
        method: 'PUT',
        headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
        body: JSON.stringify({ kdf: 'argon2id', kdf_params: { password: 'nope' } }),
      },
      agentEnabledEnv(),
    );
    expect(badParams.status).toBe(400);

    const disabled = await app.request(
      'https://alertlark.test/api/v1/agent/vault',
      {
        method: 'PUT',
        headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
        body: JSON.stringify({ kdf: 'keychain' }),
      },
      makeEnv({ AGENT_READER_ENABLED: 'false' }),
    );
    expect(disabled.status).toBe(404);
  });
});

describe('E10 number matching, push and ntfy', () => {
  it('E10-01 approval codes have 6-8 digits, are single-use, expire and enforce limits', async () => {
    expect(generateApprovalCode()).toMatch(/^\d{6}$/);
    expect(generateApprovalCode(8)).toMatch(/^\d{8}$/);
    expect(normalizeApprovalCode('123456')).toBe('123456');
    expect(normalizeApprovalCode('12345')).toBeNull();
    expect(normalizeApprovalCode('12ab56')).toBeNull();
    expect(AGENT_APPROVAL_TTL_MS).toBe(5 * 60_000);

    const user = await seedUser();
    const deviceId = await seedDevice(user.userId);
    const job = await seedJob(user.userId, { deviceId });
    const now = 1_000_000_000;
    const challenge = await createAgentApproval(env.DB, {
      userId: user.userId,
      jobId: job.id,
      deviceId,
      direction: 'desktop_to_mobile',
      code: '123456',
      now,
    });
    await expect(
      verifyAgentApproval(env.DB, {
        id: challenge.id,
        userId: user.userId,
        code: '000000',
        now: now + 1000,
      }),
    ).rejects.toMatchObject({ code: 'invalid_code' });
    const verified = await verifyAgentApproval(env.DB, {
      id: challenge.id,
      userId: user.userId,
      code: '123456',
      now: now + 2000,
    });
    expect(verified.jobId).toBe(job.id);
    await expect(
      verifyAgentApproval(env.DB, {
        id: challenge.id,
        userId: user.userId,
        code: '123456',
        now: now + 3000,
      }),
    ).rejects.toMatchObject({ code: 'approval_used' });

    const otherUser = await seedUser();
    const otherJob = await seedJob(otherUser.userId);
    const expired = await createAgentApproval(env.DB, {
      userId: otherUser.userId,
      jobId: otherJob.id,
      direction: 'mobile_to_desktop',
      code: '654321',
      now,
      ttlMs: 1000,
    });
    await expect(
      verifyAgentApproval(env.DB, {
        id: expired.id,
        userId: otherUser.userId,
        code: '654321',
        now: now + 5000,
      }),
    ).rejects.toMatchObject({ code: 'approval_expired' });

    const attemptsUser = await seedUser();
    const attemptsJob = await seedJob(attemptsUser.userId);
    const attempts = await createAgentApproval(env.DB, {
      userId: attemptsUser.userId,
      jobId: attemptsJob.id,
      direction: 'desktop_to_mobile',
      code: '111111',
      now,
    });
    for (let i = 0; i < 5; i++) {
      await expect(
        verifyAgentApproval(env.DB, {
          id: attempts.id,
          userId: attemptsUser.userId,
          code: '222222',
          now: now + i,
        }),
      ).rejects.toMatchObject({ code: 'invalid_code' });
    }
    await expect(
      verifyAgentApproval(env.DB, {
        id: attempts.id,
        userId: attemptsUser.userId,
        code: '111111',
        now: now + 100,
      }),
    ).rejects.toMatchObject({ code: 'approval_attempts_exceeded' });

    // Send limit: 5 challenges per user in a 10-minute window.
    const limitUser = await seedUser();
    const limitJob = await seedJob(limitUser.userId);
    for (let i = 0; i < 5; i++) {
      await createAgentApproval(env.DB, {
        userId: limitUser.userId,
        jobId: limitJob.id,
        direction: 'desktop_to_mobile',
        now: now + i,
      });
    }
    await expect(
      createAgentApproval(env.DB, {
        userId: limitUser.userId,
        jobId: limitJob.id,
        direction: 'desktop_to_mobile',
        now: now + 10,
      }),
    ).rejects.toMatchObject({ code: 'rate_limited' });
  });

  it('E10-02 adaptive approval direction and API challenge flow', async () => {
    expect(chooseApprovalDirection({ desktopOnline: true, mobilePushActive: false })).toBe(
      'desktop_to_mobile',
    );
    expect(chooseApprovalDirection({ desktopOnline: false, mobilePushActive: true })).toBe(
      'mobile_to_desktop',
    );
    expect(chooseApprovalDirection({ desktopOnline: false, mobilePushActive: false })).toBe(
      'mobile_to_desktop',
    );

    const { userId, key } = await agentKey();
    const deviceId = await seedDevice(userId, `dev_${crypto.randomUUID()}`, 'linux', Date.now());
    const job = await seedJob(userId, { deviceId });
    const created = await app.request(
      'https://alertlark.test/api/v1/agent/approvals',
      {
        method: 'POST',
        headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
        body: JSON.stringify({ job_id: job.id, device_id: deviceId }),
      },
      agentEnabledEnv(),
    );
    expect(created.status).toBe(201);
    const createdBody = (await created.json()) as {
      data: {
        id: string;
        direction: string;
        code: string;
        expires_at: number;
        ttl_seconds: number;
      };
    };
    expect(createdBody.data.direction).toBe('desktop_to_mobile');
    expect(createdBody.data.code).toMatch(/^\d{6}$/);
    expect(createdBody.data.ttl_seconds).toBe(300);
    expect(createdBody.data.expires_at).toBeGreaterThan(Date.now());

    const verified = await app.request(
      `https://alertlark.test/api/v1/agent/approvals/${createdBody.data.id}/verify`,
      {
        method: 'POST',
        headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
        body: JSON.stringify({ code: createdBody.data.code }),
      },
      agentEnabledEnv(),
    );
    expect(verified.status).toBe(200);
    const verifiedBody = (await verified.json()) as {
      data: { approved: boolean; job_id: string };
    };
    expect(verifiedBody.data.approved).toBe(true);
    expect(verifiedBody.data.job_id).toBe(job.id);

    const other = await seedUser();
    const otherJob = await seedJob(other.userId);
    const forbidden = await app.request(
      'https://alertlark.test/api/v1/agent/approvals',
      {
        method: 'POST',
        headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
        body: JSON.stringify({ job_id: otherJob.id }),
      },
      agentEnabledEnv(),
    );
    expect(forbidden.status).toBe(404);
  });

  it('E10-06 pending approval list and verify context binding (AUD-34)', async () => {
    const owner = await seedUser();
    const ownerKey = await createApiKey(owner.cookie);
    const desktopId = await seedDevice(
      owner.userId,
      `dev_${crypto.randomUUID()}`,
      'linux',
      Date.now(),
    );
    const mobileId = await seedDevice(owner.userId, `dev_${crypto.randomUUID()}`, 'android');
    const monitorId = await seedMonitor(owner.userId);
    const job = await seedJob(owner.userId, { deviceId: desktopId, monitorId });
    const otherJob = await seedJob(owner.userId, { deviceId: desktopId, monitorId });
    const mobileJob = await seedJob(owner.userId, { deviceId: desktopId, monitorId });
    const code = '135790';
    const created = await createAgentApproval(env.DB, {
      userId: owner.userId,
      jobId: job.id,
      deviceId: desktopId,
      direction: 'desktop_to_mobile',
      code,
      now: Date.now(),
    });
    const unbound = await createAgentApproval(env.DB, {
      userId: owner.userId,
      jobId: otherJob.id,
      direction: 'desktop_to_mobile',
      code: '246802',
      now: Date.now(),
    });
    const mobileApproval = await createAgentApproval(env.DB, {
      userId: owner.userId,
      jobId: mobileJob.id,
      deviceId: desktopId,
      direction: 'mobile_to_desktop',
      code: '975310',
      now: Date.now(),
    });
    const other = await seedUser();
    const otherKey = await createApiKey(other.cookie);
    const otherDevice = await seedDevice(other.userId);
    const otherJobRow = await seedJob(other.userId, { deviceId: otherDevice });
    await createAgentApproval(env.DB, {
      userId: other.userId,
      jobId: otherJobRow.id,
      deviceId: otherDevice,
      direction: 'desktop_to_mobile',
      code: '111222',
      now: Date.now(),
    });

    const list = await app.request(
      'https://alertlark.test/api/v1/agent/approvals',
      { headers: { authorization: `Bearer ${ownerKey}` } },
      agentEnabledEnv(),
    );
    expect(list.status).toBe(200);
    expect(list.headers.get('cache-control')).toBe('no-store');
    const listBody = (await list.json()) as {
      data: {
        approvals: Array<{
          id: string;
          job_id: string;
          device_id: string | null;
          direction: string;
          expires_at: number;
          monitor_id: string | null;
          monitor_name: string | null;
          monitor_url: string | null;
        }>;
        server_time: number;
      };
    };
    const ids = listBody.data.approvals.map((approval) => approval.id);
    expect(ids).toContain(created.id);
    expect(ids).toContain(unbound.id);
    expect(ids).toContain(mobileApproval.id);
    expect(ids).toHaveLength(3);
    const listed = listBody.data.approvals.find((approval) => approval.id === created.id);
    expect(listed).toMatchObject({
      job_id: job.id,
      device_id: desktopId,
      direction: 'desktop_to_mobile',
      monitor_id: monitorId,
      monitor_name: 'Agent monitor',
      monitor_url: 'https://example.com/agent',
    });
    const serialized = JSON.stringify(listBody);
    expect(serialized).not.toContain(code);
    expect(serialized).not.toContain('code_hash');

    // A desktop device only sees approvals it can type (mobile_to_desktop).
    const forDesktop = await app.request(
      `https://alertlark.test/api/v1/agent/approvals?device_id=${desktopId}`,
      { headers: { authorization: `Bearer ${ownerKey}` } },
      agentEnabledEnv(),
    );
    expect(forDesktop.status).toBe(200);
    const desktopIds = ((await forDesktop.json()) as typeof listBody).data.approvals.map(
      (approval) => approval.id,
    );
    expect(desktopIds).toEqual([mobileApproval.id]);

    // An android device only sees approvals it can type (desktop_to_mobile).
    const forMobile = await app.request(
      `https://alertlark.test/api/v1/agent/approvals?device_id=${mobileId}`,
      { headers: { authorization: `Bearer ${ownerKey}` } },
      agentEnabledEnv(),
    );
    expect(forMobile.status).toBe(200);
    const mobileIds = ((await forMobile.json()) as typeof listBody).data.approvals.map(
      (approval) => approval.id,
    );
    expect(mobileIds).toContain(created.id);
    expect(mobileIds).toContain(unbound.id);
    expect(mobileIds).not.toContain(mobileApproval.id);

    const foreignDevice = await app.request(
      `https://alertlark.test/api/v1/agent/approvals?device_id=${otherDevice}`,
      { headers: { authorization: `Bearer ${ownerKey}` } },
      agentEnabledEnv(),
    );
    expect(foreignDevice.status).toBe(404);

    const otherList = await app.request(
      'https://alertlark.test/api/v1/agent/approvals',
      { headers: { authorization: `Bearer ${otherKey}` } },
      agentEnabledEnv(),
    );
    const otherIds = ((await otherList.json()) as typeof listBody).data.approvals.map(
      (approval) => approval.id,
    );
    expect(otherIds).toHaveLength(1);
    expect(otherIds).not.toContain(created.id);

    const verifyUrl = `https://alertlark.test/api/v1/agent/approvals/${created.id}/verify`;
    const postVerify = (id: string, body: Record<string, unknown>) =>
      app.request(
        `https://alertlark.test/api/v1/agent/approvals/${id}/verify`,
        {
          method: 'POST',
          headers: { authorization: `Bearer ${ownerKey}`, 'content-type': 'application/json' },
          body: JSON.stringify(body),
        },
        agentEnabledEnv(),
      );

    // The showing device cannot verify its own desktop_to_mobile code.
    const sameDevice = await postVerify(created.id, { code, device_id: desktopId });
    expect(sameDevice.status).toBe(403);
    expect(((await sameDevice.json()) as { error: { code: string } }).error.code).toBe(
      'approval_context_mismatch',
    );

    // A mobile device cannot verify a mobile_to_desktop approval.
    const wrongPlatform = await postVerify(mobileApproval.id, {
      code: '975310',
      device_id: mobileId,
      direction: 'mobile_to_desktop',
    });
    expect(wrongPlatform.status).toBe(403);
    expect(((await wrongPlatform.json()) as { error: { code: string } }).error.code).toBe(
      'approval_context_mismatch',
    );

    const wrongDirection = await postVerify(created.id, {
      code,
      device_id: mobileId,
      direction: 'mobile_to_desktop',
    });
    expect(wrongDirection.status).toBe(403);
    expect(((await wrongDirection.json()) as { error: { code: string } }).error.code).toBe(
      'approval_context_mismatch',
    );

    const unknownDevice = await postVerify(created.id, {
      code,
      device_id: `dev_${crypto.randomUUID()}`,
    });
    expect(unknownDevice.status).toBe(404);

    const invalidDirection = await postVerify(created.id, {
      code,
      device_id: mobileId,
      direction: 'sideways',
    });
    expect(invalidDirection.status).toBe(400);
    expect(((await invalidDirection.json()) as { error: { code: string } }).error.code).toBe(
      'invalid_direction',
    );

    // A mobile device verifies desktop_to_mobile with its own device context.
    const verified = await postVerify(created.id, {
      code,
      device_id: mobileId,
      direction: 'desktop_to_mobile',
    });
    expect(verified.status).toBe(200);
    const verifiedBody = (await verified.json()) as { data: { approved: boolean; job_id: string } };
    expect(verifiedBody.data.approved).toBe(true);
    expect(verifiedBody.data.job_id).toBe(job.id);

    const after = await app.request(
      'https://alertlark.test/api/v1/agent/approvals',
      { headers: { authorization: `Bearer ${ownerKey}` } },
      agentEnabledEnv(),
    );
    const afterIds = ((await after.json()) as typeof listBody).data.approvals.map(
      (approval) => approval.id,
    );
    expect(afterIds).not.toContain(created.id);
    expect(afterIds).toContain(unbound.id);

    const disabled = await app.request(
      'https://alertlark.test/api/v1/agent/approvals',
      { headers: { authorization: `Bearer ${ownerKey}` } },
      makeEnv({ AGENT_READER_ENABLED: 'false' }),
    );
    expect(disabled.status).toBe(404);
    expect(verifyUrl).toContain(created.id);
  });

  it('E10-03 VAPID ES256 push sends only a wake-up signal', async () => {
    const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
      'sign',
      'verify',
    ])) as CryptoKeyPair;
    const privateKeyJwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
    const publicKeyJwk = await crypto.subtle.exportKey('jwk', pair.publicKey);
    const config: VapidConfig = {
      publicKey: 'test-vapid-public-key',
      privateKeyJwk,
      subject: 'mailto:test@example.com',
    };
    expect(getVapidConfig(makeEnv())).toBeNull();
    expect(
      getVapidConfig(
        makeEnv({
          AGENT_VAPID_PUBLIC_KEY: config.publicKey,
          AGENT_VAPID_PRIVATE_KEY: JSON.stringify(config.privateKeyJwk),
          AGENT_VAPID_SUBJECT: config.subject,
        }),
      )?.subject,
    ).toBe(config.subject);
    const now = 1_800_000_000_000;
    const endpoint = 'https://fcm.googleapis.com/fcm/send/abc123';
    const authorization = await createVapidAuthorization(config, endpoint, now);
    expect(authorization.startsWith('vapid t=')).toBe(true);
    expect(authorization).toContain('k=test-vapid-public-key');
    const jwt = authorization.slice('vapid t='.length).split(', k=')[0]!;
    const [headerPart, payloadPart, signaturePart] = jwt.split('.');
    expect(headerPart).toBeTruthy();
    expect(payloadPart).toBeTruthy();
    expect(signaturePart).toBeTruthy();
    const header = JSON.parse(decodeBase64UrlText(headerPart!)) as {
      alg: string;
    };
    const payload = JSON.parse(decodeBase64UrlText(payloadPart!)) as {
      aud: string;
      exp: number;
      sub: string;
    };
    expect(header.alg).toBe('ES256');
    expect(payload.aud).toBe('https://fcm.googleapis.com');
    expect(payload.exp).toBe(Math.floor(now / 1000) + 12 * 3600);
    expect(payload.sub).toBe('mailto:test@example.com');
    const verifyKey = await crypto.subtle.importKey(
      'jwk',
      publicKeyJwk,
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['verify'],
    );
    const signature = Uint8Array.from(decodeBase64UrlText(signaturePart!), (char) =>
      char.charCodeAt(0),
    );
    const valid = await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      verifyKey,
      signature,
      new TextEncoder().encode(`${headerPart}.${payloadPart}`),
    );
    expect(valid).toBe(true);
    await expect(signVapidJwt(config, 'https://fcm.googleapis.com', now)).resolves.toContain('.');

    let seenInit: RequestInit | undefined;
    let seenUrl = '';
    const status = await sendAgentPushWake(
      { id: 'push_1', endpoint, p256dh: 'p'.repeat(32), auth_secret: 'a'.repeat(16) },
      config,
      async (url, init) => {
        seenUrl = url;
        seenInit = init;
        return new Response('', { status: 201 });
      },
      now,
    );
    expect(status).toBe(201);
    expect(seenUrl).toBe(endpoint);
    expect(seenInit?.body).toBeUndefined();
    expect((seenInit?.headers as Record<string, string>).TTL).toBe('60');
    expect((seenInit?.headers as Record<string, string>).Authorization).toContain('vapid t=');

    const { userId, key } = await agentKey();
    const saved = await app.request(
      'https://alertlark.test/api/v1/agent/push-subscriptions',
      {
        method: 'POST',
        headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          endpoint,
          p256dh: 'B'.repeat(40),
          auth_secret: 'A'.repeat(16),
        }),
      },
      agentEnabledEnv(),
    );
    expect(saved.status).toBe(201);
    const savedBody = (await saved.json()) as { data: { id: string; active: boolean } };
    expect(savedBody.data.active).toBe(true);
    const row = await env.DB.prepare(
      'SELECT endpoint FROM agent_push_subscriptions WHERE user_id = ?',
    )
      .bind(userId)
      .first<{ endpoint: string }>();
    expect(row?.endpoint).toBe(endpoint);

    const local = await app.request(
      'https://alertlark.test/api/v1/agent/push-subscriptions',
      {
        method: 'POST',
        headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          endpoint: 'https://127.0.0.1/push',
          p256dh: 'B'.repeat(40),
          auth_secret: 'A'.repeat(16),
        }),
      },
      agentEnabledEnv(),
    );
    expect(local.status).toBe(400);

    // Direct store helper validates endpoint SSRF too.
    await expect(
      saveAgentPushSubscription(env.DB, userId, {
        endpoint: 'http://example.com/push',
        p256dh: 'B'.repeat(40),
        authSecret: 'A'.repeat(16),
      }),
    ).rejects.toMatchObject({ code: 'invalid_push_endpoint' });
  });

  it('E10-04 ntfy is opt-in, high entropy, secret-free and needs consent for fallback', async () => {
    const user = await seedUser();
    const defaults = await getNtfySettings(env.DB, user.userId);
    expect(defaults).toEqual({
      enabled: false,
      topic: null,
      consentAt: null,
      fallbackToNtfy: false,
    });
    expect(canUseNtfyFallback(defaults)).toBe(false);
    expect(generateNtfyTopic()).toMatch(/^alertlark-[A-Za-z0-9_-]{32}$/);

    await expect(saveNtfySettings(env.DB, user.userId, { enabled: true })).rejects.toMatchObject({
      code: 'ntfy_consent_required',
    });
    const enabled = await saveNtfySettings(env.DB, user.userId, {
      enabled: true,
      consent: true,
      fallbackToNtfy: true,
      now: 1_000_000,
    });
    expect(enabled.enabled).toBe(true);
    expect(enabled.topic).toMatch(/^alertlark-/);
    expect(enabled.consentAt).toBe(1_000_000);
    expect(canUseNtfyFallback(enabled)).toBe(true);

    // Disabled by default means no push and no ntfy request.
    const calls: Array<{ url: string; body?: RequestInit['body'] }> = [];
    const fetcher = async (url: string, init?: RequestInit): Promise<Response> => {
      calls.push({ url, body: init?.body });
      return new Response('', { status: 200 });
    };
    const noChannel = await deliverAgentNotification({
      settings: defaults,
      subscriptions: [],
      fetcher,
      now: 1_000_000,
    });
    expect(noChannel).toEqual({ channel: 'none', delivered: false });
    expect(calls.length).toBe(0);

    // Push failure falls back to ntfy only with explicit consent + fallback flag.
    const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
      'sign',
      'verify',
    ])) as CryptoKeyPair;
    const vapidConfig: VapidConfig = {
      publicKey: 'test-vapid-public-key',
      privateKeyJwk: await crypto.subtle.exportKey('jwk', pair.privateKey),
      subject: 'mailto:test@example.com',
    };
    const fallbackCalls: Array<{ url: string; body?: RequestInit['body'] }> = [];
    const fallbackFetcher = async (url: string, init?: RequestInit): Promise<Response> => {
      fallbackCalls.push({ url, body: init?.body });
      if (url.includes('fcm.googleapis.com')) return new Response('', { status: 500 });
      return new Response('', { status: 200 });
    };
    const delivered = await deliverAgentNotification({
      settings: enabled,
      subscriptions: [
        {
          id: 'push_1',
          endpoint: 'https://fcm.googleapis.com/fcm/send/abc',
          p256dh: 'p'.repeat(32),
          auth_secret: 'a'.repeat(16),
        },
      ],
      vapidConfig,
      fetcher: fallbackFetcher,
      now: 1_000_000,
    });
    expect(delivered).toEqual({ channel: 'ntfy', delivered: true });
    expect(fallbackCalls.length).toBe(2);
    expect(String(fallbackCalls[1]?.url)).toContain(`https://ntfy.sh/${enabled.topic}`);
    expect(fallbackCalls[1]?.body).toBe(NTFY_NOTICE.message);
    expect(NTFY_NOTICE.message).toContain('not end-to-end encrypted');
    expect(NTFY_NOTICE.message).not.toMatch(/secret|password|cookie|@|http/i);

    const noFallback = await deliverAgentNotification({
      settings: { ...enabled, fallbackToNtfy: false },
      subscriptions: [],
      fetcher: fallbackFetcher,
      now: 1_000_000,
    });
    expect(noFallback).toEqual({ channel: 'none', delivered: false });

    const { userId, key } = await agentKey();
    const consentRequired = await app.request(
      'https://alertlark.test/api/v1/agent/ntfy',
      {
        method: 'PUT',
        headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
        body: JSON.stringify({ enabled: true }),
      },
      agentEnabledEnv(),
    );
    expect(consentRequired.status).toBe(400);
    const configured = await app.request(
      'https://alertlark.test/api/v1/agent/ntfy',
      {
        method: 'PUT',
        headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
        body: JSON.stringify({ enabled: true, consent: true, fallback_to_ntfy: true }),
      },
      agentEnabledEnv(),
    );
    expect(configured.status).toBe(200);
    const configuredBody = (await configured.json()) as {
      data: { enabled: boolean; topic: string; consent_at: number; fallback_to_ntfy: boolean };
    };
    expect(configuredBody.data.enabled).toBe(true);
    expect(configuredBody.data.topic).toMatch(/^alertlark-/);
    expect(configuredBody.data.fallback_to_ntfy).toBe(true);
    const stored = await getNtfySettings(env.DB, userId);
    expect(stored.enabled).toBe(true);
  });
});

describe('E15 CAPTCHA pause and notice', () => {
  it('E15-01 pauses the job, releases leases and emits a notice without solving', async () => {
    expect(detectCaptcha('<title>Just a moment</title><div class="cf-turnstile"></div>')).toBe(
      true,
    );
    expect(detectCaptcha('<html><body><h1>Normal pricing page</h1></body></html>')).toBe(false);

    const user = await seedUser();
    const deviceId = await seedDevice(user.userId);
    const job = await seedJob(user.userId, { deviceId });
    const now = Date.now();
    const leaseId = `lease_${crypto.randomUUID()}`;
    await env.DB.prepare(
      'INSERT INTO agent_leases (id, device_id, job_id, expires_at, created_at) VALUES (?, ?, ?, ?, ?)',
    )
      .bind(leaseId, deviceId, job.id, now + 60_000, now)
      .run();
    const paused = await pauseAgentJobForCaptcha(env.DB, user.userId, job.id, now + 1000);
    expect(paused).toEqual({ paused: true, jobId: job.id, notice: 'captcha_required' });
    const jobRow = await env.DB.prepare('SELECT status, last_error FROM agent_jobs WHERE id = ?')
      .bind(job.id)
      .first<{ status: string; last_error: string }>();
    expect(jobRow?.status).toBe('paused');
    expect(jobRow?.last_error).toBe('captcha_required');
    const leaseRow = await env.DB.prepare('SELECT released_at FROM agent_leases WHERE id = ?')
      .bind(leaseId)
      .first<{ released_at: number | null }>();
    expect(leaseRow?.released_at).toBe(now + 1000);

    const other = await seedUser();
    const otherJob = await seedJob(other.userId);
    expect(await pauseAgentJobForCaptcha(env.DB, user.userId, otherJob.id, now)).toBeNull();

    const { userId, key } = await agentKey();
    const apiJob = await seedJob(userId, { deviceId: await seedDevice(userId) });
    const fromHtml = await app.request(
      `https://alertlark.test/api/v1/agent/jobs/${apiJob.id}/captcha`,
      {
        method: 'POST',
        headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
        body: JSON.stringify({ page_html: '<div class="g-recaptcha"></div>' }),
      },
      agentEnabledEnv(),
    );
    expect(fromHtml.status).toBe(200);
    const bodyText = await fromHtml.text();
    expect(bodyText).toContain('captcha_required');
    expect(bodyText).toContain('paused_and_notified');
    expect(bodyText).not.toContain('solution');
    const notCaptcha = await app.request(
      `https://alertlark.test/api/v1/agent/jobs/${apiJob.id}/captcha`,
      {
        method: 'POST',
        headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
        body: JSON.stringify({ page_html: '<html><body>Hello</body></html>' }),
      },
      agentEnabledEnv(),
    );
    expect(notCaptcha.status).toBe(400);
  });
});

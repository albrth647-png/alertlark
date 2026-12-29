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

async function seedDevice(userId: string, id = `dev_${crypto.randomUUID()}`) {
  const now = Date.now();
  await env.DB.prepare(
    'INSERT INTO agent_devices (id, user_id, platform, label, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
  )
    .bind(id, userId, 'linux', 'test device', now, now)
    .run();
  return id;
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
    expect(agentReaderBetaAllowed(makeEnv({ AGENT_READER_ENABLED: 'true' }), 'usr_1')).toBe(true);
    expect(
      agentReaderBetaAllowed(
        makeEnv({ AGENT_READER_ENABLED: 'true', AGENT_READER_BETA_USER_IDS: 'usr_2' }),
        'usr_1',
      ),
    ).toBe(false);
  });

  it('E1-02 agent routes return 404 when disabled', async () => {
    const user = await seedUser();
    const key = await createApiKey(user.cookie);
    const response = await app.request(
      'https://alertlark.test/api/v1/agent/jobs',
      { headers: { authorization: `Bearer ${key}` } },
      makeEnv({ AGENT_READER_ENABLED: 'false' }),
    );
    expect(response.status).toBe(404);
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

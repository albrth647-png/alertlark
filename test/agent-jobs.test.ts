import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { SESSION_COOKIE } from '../src/modules/auth/session';
import { sha256Hex } from '../src/modules/auth/tokens';
import type { Env } from '../src/modules/shared/env';
import { createMonitor } from '../src/modules/monitors/service';
import { completeAgentJob, leaseAgentJob } from '../src/modules/agent/jobs';
import { uploadAgentVaultBackup } from '../src/modules/agent/vault-backup';
import type { B2Fetcher } from '../src/modules/agent/b2';

function makeEnv(overrides: Partial<Env> = {}): Env {
  return {
    DB: env.DB,
    APP_URL: 'https://alertlark.test',
    BETA_MODE: 'false',
    AGENT_READER_ENABLED: 'true',
    AGENT_READER_BETA_USER_IDS: '*',
    ...overrides,
  };
}

async function seedUser(plan = 'starter'): Promise<{ userId: string; cookie: string }> {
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
      body: JSON.stringify({ label: 'agent-jobs' }),
    },
    makeEnv(),
  );
  expect(response.status).toBe(201);
  const body = (await response.json()) as { data: { key: string } };
  return body.data.key;
}

async function seedDevice(userId: string, id = `dev_${crypto.randomUUID()}`): Promise<string> {
  const now = Date.now();
  await env.DB.prepare(
    'INSERT INTO agent_devices (id, user_id, platform, label, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
  )
    .bind(id, userId, 'linux', 'test device', now, now)
    .run();
  return id;
}

async function seedJob(userId: string, deviceId: string | null = null): Promise<string> {
  const now = Date.now();
  const monitor = await createMonitor(
    env.DB,
    userId,
    'starter',
    {
      name: 'Agent job monitor',
      url: 'https://example.com/agent-job',
      webhook_url: 'https://hooks.example/x',
      interval_minutes: 60,
      verify_enabled: 0,
      verify_delay_seconds: 30,
      source_type: 'web_html',
    },
    now,
  );
  const id = `job_${crypto.randomUUID()}`;
  await env.DB.prepare(
    `INSERT INTO agent_jobs (id, user_id, monitor_id, device_id, status, scheduled_for, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'pending', ?, ?, ?)`,
  )
    .bind(id, userId, monitor.id, deviceId, now, now, now)
    .run();
  return id;
}

beforeEach(async () => {
  await env.DB.prepare('DELETE FROM agent_leases').run();
  await env.DB.prepare('DELETE FROM agent_snapshots').run();
  await env.DB.prepare('DELETE FROM agent_jobs').run();
  await env.DB.prepare('DELETE FROM agent_devices').run();
  await env.DB.prepare('DELETE FROM monitors').run();
  await env.DB.prepare('DELETE FROM api_keys').run();
  await env.DB.prepare('DELETE FROM sessions').run();
  await env.DB.prepare('DELETE FROM users').run();
});

describe('E4/E5 agent job lease and completion', () => {
  it('E4-03 idle poll is 60 s and fast poll (10 s) only while a lease is active', async () => {
    const user = await seedUser();
    const key = await createApiKey(user.cookie);
    const deviceId = await seedDevice(user.userId);
    const jobId = await seedJob(user.userId);

    const idle = await app.request(
      `https://alertlark.test/api/v1/agent/jobs?device_id=${deviceId}`,
      { headers: { authorization: `Bearer ${key}` } },
      makeEnv(),
    );
    expect(idle.status).toBe(200);
    expect(((await idle.json()) as { poll_interval_ms: number }).poll_interval_ms).toBe(60_000);

    const lease = await app.request(
      `https://alertlark.test/api/v1/agent/jobs/${jobId}/lease`,
      {
        method: 'POST',
        headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
        body: JSON.stringify({ device_id: deviceId }),
      },
      makeEnv(),
    );
    expect(lease.status).toBe(201);

    const active = await app.request(
      `https://alertlark.test/api/v1/agent/jobs?device_id=${deviceId}`,
      { headers: { authorization: `Bearer ${key}` } },
      makeEnv(),
    );
    expect(((await active.json()) as { poll_interval_ms: number }).poll_interval_ms).toBe(10_000);
  });

  it('E5-04 lease -> complete stores the snapshot, marks the job done and releases the lease', async () => {
    const user = await seedUser();
    const key = await createApiKey(user.cookie);
    const deviceId = await seedDevice(user.userId);
    const jobId = await seedJob(user.userId);

    const lease = await app.request(
      `https://alertlark.test/api/v1/agent/jobs/${jobId}/lease`,
      {
        method: 'POST',
        headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
        body: JSON.stringify({ device_id: deviceId }),
      },
      makeEnv(),
    );
    expect(lease.status).toBe(201);
    const leaseBody = (await lease.json()) as { data: { lease_id: string } };

    const structured = { price: 42 };
    const contentHash = await sha256Hex(JSON.stringify(structured));
    const complete = await app.request(
      `https://alertlark.test/api/v1/agent/jobs/${jobId}/complete`,
      {
        method: 'POST',
        headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          device_id: deviceId,
          lease_id: leaseBody.data.lease_id,
          status: 'done',
          structured,
          content_hash: contentHash,
        }),
      },
      makeEnv(),
    );
    expect(complete.status).toBe(200);
    const completed = (await complete.json()) as {
      data: { status: string; snapshot_id: string; stored_in: string };
    };
    expect(completed.data.status).toBe('done');
    expect(completed.data.stored_in).toBe('d1');

    const snapshot = await env.DB.prepare(
      'SELECT structured_json, content_hash FROM agent_snapshots WHERE id = ?',
    )
      .bind(completed.data.snapshot_id)
      .first<{ structured_json: string; content_hash: string }>();
    expect(snapshot?.structured_json).toContain('"price":42');
    expect(snapshot?.content_hash).toBe(contentHash);

    const job = await env.DB.prepare('SELECT status, completed_at FROM agent_jobs WHERE id = ?')
      .bind(jobId)
      .first<{ status: string; completed_at: number | null }>();
    expect(job?.status).toBe('done');
    expect(job?.completed_at).not.toBeNull();
    const leaseRow = await env.DB.prepare('SELECT released_at FROM agent_leases WHERE job_id = ?')
      .bind(jobId)
      .first<{ released_at: number | null }>();
    expect(leaseRow?.released_at).not.toBeNull();

    const again = await app.request(
      `https://alertlark.test/api/v1/agent/jobs/${jobId}/complete`,
      {
        method: 'POST',
        headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
        body: JSON.stringify({ device_id: deviceId, status: 'done' }),
      },
      makeEnv(),
    );
    expect(again.status).toBe(409);
  });

  it('E5-05 large structured snapshot goes to B2 before D1 and rejects a conflicting lease', async () => {
    const user = await seedUser();
    const deviceId = await seedDevice(user.userId);
    const otherDevice = await seedDevice(user.userId);
    const jobId = await seedJob(user.userId);

    const lease = await leaseAgentJob(env.DB, user.userId, jobId, deviceId);
    await expect(leaseAgentJob(env.DB, user.userId, jobId, otherDevice)).rejects.toMatchObject({
      status: 409,
    });

    const puts: string[] = [];
    const fetcher: B2Fetcher = async (url, init) => {
      if (init?.method === 'PUT') puts.push(url);
      return new Response('', { status: 200 });
    };
    const big = { blob: 'x'.repeat(40_000) };
    const result = await completeAgentJob(
      env.DB,
      makeEnv({
        B2_ENDPOINT: 'https://s3.us-west-004.backblazeb2.com',
        B2_BUCKET: 'alertlark-agent',
        B2_APPLICATION_KEY_ID: 'key-id-1',
        B2_APPLICATION_KEY: 'app-key-secret',
      }),
      user.userId,
      jobId,
      {
        deviceId,
        leaseId: lease.leaseId,
        status: 'done',
        structured: big,
        contentHash: await sha256Hex(JSON.stringify(big)),
      },
      Date.now(),
      fetcher,
    );
    expect(result.storedIn).toBe('b2');
    expect(puts.length).toBe(1);
    const row = await env.DB.prepare(
      'SELECT structured_json, structured_ref FROM agent_snapshots WHERE id = ?',
    )
      .bind(result.snapshotId)
      .first<{ structured_json: string | null; structured_ref: string | null }>();
    expect(row?.structured_json).toBeNull();
    expect(row?.structured_ref).toContain('agent-snapshots/');
  });

  it('E4-04 release returns the job to pending', async () => {
    const user = await seedUser();
    const key = await createApiKey(user.cookie);
    const deviceId = await seedDevice(user.userId);
    const jobId = await seedJob(user.userId);
    const lease = await leaseAgentJob(env.DB, user.userId, jobId, deviceId);
    const response = await app.request(
      `https://alertlark.test/api/v1/agent/jobs/${jobId}/release`,
      {
        method: 'POST',
        headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
        body: JSON.stringify({ device_id: deviceId, lease_id: lease.leaseId }),
      },
      makeEnv(),
    );
    expect(response.status).toBe(200);
    const job = await env.DB.prepare('SELECT status FROM agent_jobs WHERE id = ?')
      .bind(jobId)
      .first<{ status: string }>();
    expect(job?.status).toBe('pending');
  });
});

describe('E3 encrypted vault backup to B2', () => {
  it('E3-04 uploads the encrypted envelope to B2 and rejects invalid or oversized input', async () => {
    const envWithB2 = makeEnv({
      B2_ENDPOINT: 'https://s3.us-west-004.backblazeb2.com',
      B2_BUCKET: 'alertlark-agent',
      B2_APPLICATION_KEY_ID: 'key-id-1',
      B2_APPLICATION_KEY: 'app-key-secret',
    });
    const puts: Array<{ url: string; body: string }> = [];
    const fetcher: B2Fetcher = async (url, init) => {
      if (init?.method === 'PUT') puts.push({ url, body: String(init.body ?? '') });
      return new Response('', { status: 200 });
    };
    const encryptedVault = JSON.stringify({ version: 1, envelope: { salt_hex: 'aa' } });
    const result = await uploadAgentVaultBackup(
      envWithB2,
      { userId: 'usr_1', deviceId: 'dev_1', backupId: 'backup-1', encryptedVault },
      fetcher,
    );
    expect(result.ref).toBe('agent-vault-backups/usr_1/dev_1/backup-1.json');
    expect(puts.length).toBe(1);
    expect(puts[0]!.body).toBe(encryptedVault);

    await expect(
      uploadAgentVaultBackup(
        envWithB2,
        { userId: 'usr_1', deviceId: 'dev_1', backupId: '../bad', encryptedVault },
        fetcher,
      ),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      uploadAgentVaultBackup(
        envWithB2,
        {
          userId: 'usr_1',
          deviceId: 'dev_1',
          backupId: 'backup-big',
          encryptedVault: JSON.stringify({ blob: 'x'.repeat(600 * 1024) }),
        },
        fetcher,
      ),
    ).rejects.toMatchObject({ status: 413 });
  });
});

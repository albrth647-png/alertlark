import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { SESSION_COOKIE } from '../src/modules/auth/session';
import { sha256Hex } from '../src/modules/auth/tokens';
import type { Env } from '../src/modules/shared/env';

function makeEnv(overrides: Partial<Env> = {}): Env {
  return {
    DB: env.DB,
    GITHUB_CLIENT_ID: 'test-client-id',
    GITHUB_CLIENT_SECRET: 'test-client-secret',
    APP_URL: 'https://alertlark.test',
    BETA_MODE: 'false',
    ...overrides,
  };
}

interface SeededUser {
  userId: string;
  cookie: string;
}

async function seedUser(): Promise<SeededUser> {
  const userId = `usr_${crypto.randomUUID()}`;
  const now = Date.now();
  const suffix = crypto.randomUUID().slice(0, 8);
  await env.DB.prepare(
    'INSERT INTO users (id, github_id, github_login, email, plan, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
  )
    .bind(userId, `gh_${suffix}`, `user_${suffix}`, `user_${suffix}@example.com`, 'free', now, now)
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

const baseMonitor = {
  name: 'Pricing page',
  url: 'https://client.example/pricing',
  webhook_url: 'https://hooks.example/alertlark',
  interval_minutes: 360,
};

async function createApiKey(
  cookie: string,
  label = 'test key',
): Promise<{ id: string; key: string }> {
  const response = await app.request(
    'https://alertlark.test/api/v1/api-keys',
    {
      method: 'POST',
      headers: { cookie, 'content-type': 'application/json' },
      body: JSON.stringify({ label }),
    },
    makeEnv(),
  );
  expect(response.status).toBe(201);
  const body = (await response.json()) as { data: { id: string; key: string } };
  return { id: body.data.id, key: body.data.key };
}

beforeEach(async () => {
  await env.DB.prepare('DELETE FROM monitors').run();
  await env.DB.prepare('DELETE FROM api_keys').run();
  await env.DB.prepare('DELETE FROM sessions').run();
  await env.DB.prepare('DELETE FROM users').run();
});

describe('API-01 to API-07 API keys', () => {
  it('API-01 creates a key, returns it once and stores only its hash', async () => {
    const user = await seedUser();
    const response = await app.request(
      'https://alertlark.test/api/v1/api-keys',
      {
        method: 'POST',
        headers: { cookie: user.cookie, 'content-type': 'application/json' },
        body: JSON.stringify({ label: 'CI' }),
      },
      makeEnv(),
    );
    expect(response.status).toBe(201);
    const body = (await response.json()) as {
      data: { id: string; prefix: string; label: string; key: string; created_at: number };
    };
    expect(body.data.prefix).toBe('al_live_');
    expect(body.data.key.startsWith('al_live_')).toBe(true);
    expect(body.data.label).toBe('CI');

    const row = await env.DB.prepare('SELECT key_hash FROM api_keys WHERE id = ?')
      .bind(body.data.id)
      .first<{ key_hash: string }>();
    expect(row?.key_hash).toBe(await sha256Hex(body.data.key));
  });

  it('API-02 rejects missing, invalid and revoked keys without updating last_used_at', async () => {
    const user = await seedUser();
    const { id, key } = await createApiKey(user.cookie);

    const missing = await app.request('https://alertlark.test/api/v1/monitors', {}, makeEnv());
    expect(missing.status).toBe(401);
    expect(((await missing.json()) as { error: { code: string } }).error.code).toBe('unauthorized');

    const invalid = await app.request(
      'https://alertlark.test/api/v1/monitors',
      { headers: { authorization: 'Bearer al_live_not-a-real-key' } },
      makeEnv(),
    );
    expect(invalid.status).toBe(401);

    await app.request(
      `https://alertlark.test/api/v1/api-keys/${id}`,
      { method: 'DELETE', headers: { cookie: user.cookie } },
      makeEnv(),
    );
    const revoked = await app.request(
      'https://alertlark.test/api/v1/monitors',
      { headers: { authorization: `Bearer ${key}` } },
      makeEnv(),
    );
    expect(revoked.status).toBe(401);

    const row = await env.DB.prepare('SELECT last_used_at FROM api_keys WHERE id = ?')
      .bind(id)
      .first<{ last_used_at: number | null }>();
    expect(row?.last_used_at).toBeNull();
  });

  it('API-03 authenticates a valid key and updates last_used_at', async () => {
    const user = await seedUser();
    const { key } = await createApiKey(user.cookie);
    const response = await app.request(
      'https://alertlark.test/api/v1/monitors',
      { headers: { authorization: `Bearer ${key}` } },
      makeEnv(),
    );
    expect(response.status).toBe(200);

    const row = await env.DB.prepare('SELECT last_used_at FROM api_keys WHERE key_hash = ?')
      .bind(await sha256Hex(key))
      .first<{ last_used_at: number | null }>();
    expect(typeof row?.last_used_at).toBe('number');
  });

  it('API-04 uses the error envelope for failures', async () => {
    const response = await app.request(
      'https://alertlark.test/api/v1/monitors/not-a-monitor',
      { headers: { authorization: 'Bearer al_live_invalid' } },
      makeEnv(),
    );
    expect(response.status).toBe(401);
    const body = (await response.json()) as { error: { code: string; message: string } };
    expect(typeof body.error.code).toBe('string');
    expect(typeof body.error.message).toBe('string');
  });

  it('API-05 lists keys without plaintext', async () => {
    const user = await seedUser();
    await createApiKey(user.cookie, 'first');
    const response = await app.request(
      'https://alertlark.test/api/v1/api-keys',
      { headers: { cookie: user.cookie } },
      makeEnv(),
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as { data: Array<Record<string, unknown>> };
    expect(body.data.length).toBe(1);
    expect(body.data[0]).not.toHaveProperty('key');
    expect(body.data[0]).toHaveProperty('prefix');
  });

  it('API-06 revokes an owned key and API-02 makes it unusable', async () => {
    const user = await seedUser();
    const { id, key } = await createApiKey(user.cookie);
    const revoke = await app.request(
      `https://alertlark.test/api/v1/api-keys/${id}`,
      { method: 'DELETE', headers: { cookie: user.cookie } },
      makeEnv(),
    );
    expect(revoke.status).toBe(204);

    const after = await app.request(
      'https://alertlark.test/api/v1/monitors',
      { headers: { authorization: `Bearer ${key}` } },
      makeEnv(),
    );
    expect(after.status).toBe(401);
  });

  it('API-07 returns 404 when revoking another user key', async () => {
    const owner = await seedUser();
    const other = await seedUser();
    const { id } = await createApiKey(owner.cookie);
    const response = await app.request(
      `https://alertlark.test/api/v1/api-keys/${id}`,
      { method: 'DELETE', headers: { cookie: other.cookie } },
      makeEnv(),
    );
    expect(response.status).toBe(404);
  });

  it('P5-01 rejects legacy al_test_ keys without updating last_used_at', async () => {
    const user = await seedUser();
    const legacyKey = `al_test_${crypto.randomUUID().replace(/-/g, '')}`;
    const keyId = `key_${crypto.randomUUID()}`;
    await env.DB.prepare(
      'INSERT INTO api_keys (id, user_id, prefix, key_hash, label, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    )
      .bind(
        keyId,
        user.userId,
        'al_test_',
        await sha256Hex(legacyKey),
        'legacy test key',
        Date.now(),
      )
      .run();

    const response = await app.request(
      'https://alertlark.test/api/v1/monitors',
      { headers: { authorization: `Bearer ${legacyKey}` } },
      makeEnv(),
    );
    expect(response.status).toBe(401);
    const body = (await response.json()) as { error: { code: string } };
    expect(body.error.code).toBe('unauthorized');
    const row = await env.DB.prepare('SELECT last_used_at FROM api_keys WHERE id = ?')
      .bind(keyId)
      .first<{ last_used_at: number | null }>();
    expect(row?.last_used_at).toBeNull();
  });
});

describe('API-08 to API-11 monitors', () => {
  it('API-09 creates and API-08 lists monitors through the API', async () => {
    const user = await seedUser();
    const { key } = await createApiKey(user.cookie);

    const create = await app.request(
      'https://alertlark.test/api/v1/monitors',
      {
        method: 'POST',
        headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
        body: JSON.stringify(baseMonitor),
      },
      makeEnv(),
    );
    expect(create.status).toBe(201);
    const created = (await create.json()) as { data: { id: string; webhook_secret?: string } };
    expect(created.data.id).toMatch(/^mon_/);
    expect(created.data).not.toHaveProperty('webhook_secret');

    const list = await app.request(
      'https://alertlark.test/api/v1/monitors',
      { headers: { authorization: `Bearer ${key}` } },
      makeEnv(),
    );
    expect(list.status).toBe(200);
    const listed = (await list.json()) as { data: Array<{ id: string }> };
    expect(listed.data.length).toBe(1);
    expect(listed.data[0]?.id).toBe(created.data.id);
  });

  it('API-10 reads, updates, pauses, resumes and deletes a monitor', async () => {
    const user = await seedUser();
    const { key } = await createApiKey(user.cookie);
    const create = await app.request(
      'https://alertlark.test/api/v1/monitors',
      {
        method: 'POST',
        headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
        body: JSON.stringify(baseMonitor),
      },
      makeEnv(),
    );
    const monitorId = ((await create.json()) as { data: { id: string } }).data.id;

    const get = await app.request(
      `https://alertlark.test/api/v1/monitors/${monitorId}`,
      { headers: { authorization: `Bearer ${key}` } },
      makeEnv(),
    );
    expect(get.status).toBe(200);

    const patch = await app.request(
      `https://alertlark.test/api/v1/monitors/${monitorId}`,
      {
        method: 'PATCH',
        headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
        body: JSON.stringify({ name: 'Renamed' }),
      },
      makeEnv(),
    );
    expect(patch.status).toBe(200);
    const patched = (await patch.json()) as { data: { name: string } };
    expect(patched.data.name).toBe('Renamed');

    const pause = await app.request(
      `https://alertlark.test/api/v1/monitors/${monitorId}/pause`,
      { method: 'POST', headers: { authorization: `Bearer ${key}` } },
      makeEnv(),
    );
    expect(pause.status).toBe(200);
    const paused = (await pause.json()) as { data: { active: number } };
    expect(paused.data.active).toBe(0);

    const resume = await app.request(
      `https://alertlark.test/api/v1/monitors/${monitorId}/resume`,
      { method: 'POST', headers: { authorization: `Bearer ${key}` } },
      makeEnv(),
    );
    expect(resume.status).toBe(200);
    const resumed = (await resume.json()) as { data: { active: number } };
    expect(resumed.data.active).toBe(1);

    const remove = await app.request(
      `https://alertlark.test/api/v1/monitors/${monitorId}`,
      { method: 'DELETE', headers: { authorization: `Bearer ${key}` } },
      makeEnv(),
    );
    expect(remove.status).toBe(204);
  });

  it('API-09 rejects invalid monitor data', async () => {
    const user = await seedUser();
    const { key } = await createApiKey(user.cookie);
    const response = await app.request(
      'https://alertlark.test/api/v1/monitors',
      {
        method: 'POST',
        headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          name: 'Bad',
          url: 'http://127.0.0.1/',
          webhook_url: 'https://hooks.example/x',
          interval_minutes: 360,
        }),
      },
      makeEnv(),
    );
    expect(response.status).toBe(400);
  });

  it('API-11 returns 404 for missing or foreign monitors', async () => {
    const owner = await seedUser();
    const other = await seedUser();
    const { key: ownerKey } = await createApiKey(owner.cookie);
    const { key: otherKey } = await createApiKey(other.cookie);

    const create = await app.request(
      'https://alertlark.test/api/v1/monitors',
      {
        method: 'POST',
        headers: { authorization: `Bearer ${ownerKey}`, 'content-type': 'application/json' },
        body: JSON.stringify(baseMonitor),
      },
      makeEnv(),
    );
    const monitorId = ((await create.json()) as { data: { id: string } }).data.id;

    const foreign = await app.request(
      `https://alertlark.test/api/v1/monitors/${monitorId}`,
      { headers: { authorization: `Bearer ${otherKey}` } },
      makeEnv(),
    );
    expect(foreign.status).toBe(404);

    const missing = await app.request(
      'https://alertlark.test/api/v1/monitors/mon_does_not_exist',
      { headers: { authorization: `Bearer ${ownerKey}` } },
      makeEnv(),
    );
    expect(missing.status).toBe(404);
  });
});

describe('API-12 events', () => {
  it('lists events scoped to the authenticated user', async () => {
    const owner = await seedUser();
    const other = await seedUser();
    const { key: ownerKey } = await createApiKey(owner.cookie);

    const create = await app.request(
      'https://alertlark.test/api/v1/monitors',
      {
        method: 'POST',
        headers: { authorization: `Bearer ${ownerKey}`, 'content-type': 'application/json' },
        body: JSON.stringify(baseMonitor),
      },
      makeEnv(),
    );
    const monitorId = ((await create.json()) as { data: { id: string } }).data.id;

    const now = Date.now();
    await env.DB.prepare(
      `INSERT INTO events (id, monitor_id, type, diff, status, attempts, created_at)
       VALUES (?, ?, 'change.detected', 'diff', 'pending', 0, ?)`,
    )
      .bind('evt_owner', monitorId, now)
      .run();

    const otherCreate = await app.request(
      'https://alertlark.test/api/v1/monitors',
      {
        method: 'POST',
        headers: {
          authorization: `Bearer ${await createApiKey(other.cookie).then((r) => r.key)}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify(baseMonitor),
      },
      makeEnv(),
    );
    const otherMonitorId = ((await otherCreate.json()) as { data: { id: string } }).data.id;
    await env.DB.prepare(
      `INSERT INTO events (id, monitor_id, type, diff, status, attempts, created_at)
       VALUES (?, ?, 'change.detected', 'diff', 'pending', 0, ?)`,
    )
      .bind('evt_other', otherMonitorId, now)
      .run();

    const response = await app.request(
      'https://alertlark.test/api/v1/events',
      { headers: { authorization: `Bearer ${ownerKey}` } },
      makeEnv(),
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as { data: Array<{ id: string }> };
    expect(body.data.map((event) => event.id)).toContain('evt_owner');
    expect(body.data.map((event) => event.id)).not.toContain('evt_other');

    const filtered = await app.request(
      `https://alertlark.test/api/v1/events?monitor_id=${monitorId}`,
      { headers: { authorization: `Bearer ${ownerKey}` } },
      makeEnv(),
    );
    expect(filtered.status).toBe(200);
    const filteredBody = (await filtered.json()) as { data: Array<{ id: string }> };
    expect(filteredBody.data.map((event) => event.id)).toEqual(['evt_owner']);
  });
});

import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { createMonitor } from '../src/modules/monitors/service';
import { createReport } from '../src/modules/evidence/service';
import { sha256Hex } from '../src/modules/auth/tokens';
import { SESSION_COOKIE } from '../src/modules/auth/session';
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
  apiKey: string;
  plan: string;
}

async function seedUser(plan = 'starter'): Promise<SeededUser> {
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
  const app = createApp();
  const keyResponse = await app.request(
    'https://alertlark.test/api/v1/api-keys',
    {
      method: 'POST',
      headers: { cookie: `${SESSION_COOKIE}=${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ label: 'test' }),
    },
    makeEnv(),
  );
  const keyBody = (await keyResponse.json()) as { data: { key: string } };
  return { userId, cookie: `${SESSION_COOKIE}=${token}`, apiKey: keyBody.data.key, plan };
}

const app = createApp();

async function makeMonitor(userId: string, plan = 'starter') {
  return createMonitor(
    env.DB,
    userId,
    plan,
    {
      name: 'Report monitor',
      url: 'https://example.com/page',
      selector: null,
      client_label: 'Acme',
      interval_minutes: plan === 'pro' ? 15 : plan === 'free' ? 360 : 60,
      webhook_url: 'https://hooks.example/alertlark',
      verify_enabled: 0,
      verify_delay_seconds: 30,
    },
    Date.now(),
  );
}

beforeEach(async () => {
  await env.DB.prepare('DELETE FROM evidence_reports').run();
  await env.DB.prepare('DELETE FROM webhook_deliveries').run();
  await env.DB.prepare('DELETE FROM event_feedback').run();
  await env.DB.prepare('DELETE FROM events').run();
  await env.DB.prepare('DELETE FROM change_candidates').run();
  await env.DB.prepare('DELETE FROM monitor_rules').run();
  await env.DB.prepare('DELETE FROM monitor_daily_stats').run();
  await env.DB.prepare('DELETE FROM snapshots').run();
  await env.DB.prepare('DELETE FROM monitors').run();
  await env.DB.prepare('DELETE FROM api_keys').run();
  await env.DB.prepare('DELETE FROM sessions').run();
  await env.DB.prepare('DELETE FROM users').run();
});

describe('ER-01 create', () => {
  it('ER-01 creates a report and returns a token', async () => {
    const user = await seedUser('starter');
    const monitor = await makeMonitor(user.userId, 'starter');
    const now = Date.now();
    const response = await app.request(
      'https://alertlark.test/api/v1/reports',
      {
        method: 'POST',
        headers: { authorization: `Bearer ${user.apiKey}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          title: 'Acme report',
          client_label: 'Acme',
          period_start: now - 7 * 24 * 60 * 60 * 1000,
          period_end: now,
        }),
      },
      makeEnv(),
    );
    expect(response.status).toBe(201);
    const body = (await response.json()) as { data: { token: string; report: { id: string } } };
    expect(typeof body.data.token).toBe('string');
    expect(body.data.token.length).toBeGreaterThan(20);
    // Public read
    const publicResponse = await app.request(
      `https://alertlark.test/r/${body.data.token}`,
      {},
      makeEnv(),
    );
    expect(publicResponse.status).toBe(200);
    const html = await publicResponse.text();
    expect(html).toContain('Acme report');
    expect(html).toContain(monitor.name);
  });
});

describe('ER-02 plan and quota', () => {
  it('ER-02 free user cannot create a report', async () => {
    const user = await seedUser('free');
    await makeMonitor(user.userId, 'free');
    const now = Date.now();
    const response = await app.request(
      'https://alertlark.test/api/v1/reports',
      {
        method: 'POST',
        headers: { authorization: `Bearer ${user.apiKey}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          title: 'Free report',
          period_start: now - 1000,
          period_end: now,
        }),
      },
      makeEnv(),
    );
    expect(response.status).toBe(403);
    const body = (await response.json()) as { error: { code: string } };
    expect(body.error.code).toBe('plan_limit');
  });

  it('ER-02 quota exceeded returns report_limit', async () => {
    const user = await seedUser('starter');
    await makeMonitor(user.userId, 'starter');
    const now = Date.now();
    for (let i = 0; i < 10; i += 1) {
      const response = await app.request(
        'https://alertlark.test/api/v1/reports',
        {
          method: 'POST',
          headers: { authorization: `Bearer ${user.apiKey}`, 'content-type': 'application/json' },
          body: JSON.stringify({
            title: `Report ${i}`,
            period_start: now - 1000,
            period_end: now,
          }),
        },
        makeEnv(),
      );
      expect(response.status).toBe(201);
    }
    const over = await app.request(
      'https://alertlark.test/api/v1/reports',
      {
        method: 'POST',
        headers: { authorization: `Bearer ${user.apiKey}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          title: 'Over quota',
          period_start: now - 1000,
          period_end: now,
        }),
      },
      makeEnv(),
    );
    expect(over.status).toBe(403);
    const body = (await over.json()) as { error: { code: string } };
    expect(body.error.code).toBe('report_limit');
  });
});

describe('ER-03 invalid input', () => {
  it('ER-03 rejects invalid period', async () => {
    const user = await seedUser('starter');
    await makeMonitor(user.userId, 'starter');
    const now = Date.now();
    const response = await app.request(
      'https://alertlark.test/api/v1/reports',
      {
        method: 'POST',
        headers: { authorization: `Bearer ${user.apiKey}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          title: 'Bad period',
          period_start: now,
          period_end: now - 1000,
        }),
      },
      makeEnv(),
    );
    expect(response.status).toBe(400);
    const body = (await response.json()) as { error: { code: string } };
    expect(body.error.code).toBe('invalid_report');
  });

  it('ER-03 rejects no matching monitor', async () => {
    const user = await seedUser('starter');
    await makeMonitor(user.userId, 'starter');
    const now = Date.now();
    const response = await app.request(
      'https://alertlark.test/api/v1/reports',
      {
        method: 'POST',
        headers: { authorization: `Bearer ${user.apiKey}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          title: 'No monitor',
          client_label: 'DoesNotExist',
          period_start: now - 1000,
          period_end: now,
        }),
      },
      makeEnv(),
    );
    expect(response.status).toBe(400);
    const body = (await response.json()) as { error: { code: string } };
    expect(body.error.code).toBe('invalid_report');
  });
});

describe('P4 evidence report contract', () => {
  const DAY = 24 * 60 * 60 * 1000;

  it('P4-01 accepts a 120-character title and rejects 121 with invalid_report', async () => {
    const user = await seedUser('starter');
    await makeMonitor(user.userId, 'starter');
    const now = Date.now();
    const accepted = await app.request(
      'https://alertlark.test/api/v1/reports',
      {
        method: 'POST',
        headers: { authorization: `Bearer ${user.apiKey}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          title: 'a'.repeat(120),
          period_start: now - 1000,
          period_end: now,
        }),
      },
      makeEnv(),
    );
    expect(accepted.status).toBe(201);
    const acceptedBody = (await accepted.json()) as {
      data: { report: { title: string } };
    };
    expect(acceptedBody.data.report.title).toHaveLength(120);

    const rejected = await app.request(
      'https://alertlark.test/api/v1/reports',
      {
        method: 'POST',
        headers: { authorization: `Bearer ${user.apiKey}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          title: 'b'.repeat(121),
          period_start: now - 1000,
          period_end: now,
        }),
      },
      makeEnv(),
    );
    expect(rejected.status).toBe(400);
    const rejectedBody = (await rejected.json()) as { error: { code: string; message: string } };
    expect(rejectedBody.error.code).toBe('invalid_report');
    expect(rejectedBody.error.message).toContain('120');
  });

  it('P4-02 enforces Starter 90-day and Pro 365-day period boundaries', async () => {
    const now = Date.UTC(2026, 11, 25, 12, 0, 0);
    for (const { plan, retentionDays } of [
      { plan: 'starter', retentionDays: 90 },
      { plan: 'pro', retentionDays: 365 },
    ] as const) {
      const user = await seedUser(plan);
      await makeMonitor(user.userId, plan);
      const accepted = await createReport(
        env.DB,
        user.userId,
        plan,
        {
          title: `${plan} boundary`,
          period_start: now - retentionDays * DAY,
          period_end: now,
        },
        now,
      );
      expect(accepted.report.title).toBe(`${plan} boundary`);

      await expect(
        createReport(
          env.DB,
          user.userId,
          plan,
          {
            title: `${plan} too old`,
            period_start: now - retentionDays * DAY - 1,
            period_end: now,
          },
          now,
        ),
      ).rejects.toMatchObject({ status: 422, code: 'period_out_of_retention' });

      await expect(
        createReport(
          env.DB,
          user.userId,
          plan,
          {
            title: `${plan} inverted`,
            period_start: now - retentionDays * DAY - 1,
            period_end: now - retentionDays * DAY - 2,
          },
          now,
        ),
      ).rejects.toMatchObject({ status: 400, code: 'invalid_report' });
    }
  });

  it('P4-03 returns API 422 period_out_of_retention for an old period', async () => {
    const user = await seedUser('starter');
    await makeMonitor(user.userId, 'starter');
    const now = Date.now();
    const response = await app.request(
      'https://alertlark.test/api/v1/reports',
      {
        method: 'POST',
        headers: { authorization: `Bearer ${user.apiKey}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          title: 'Too old',
          period_start: now - 91 * DAY,
          period_end: now,
        }),
      },
      makeEnv(),
    );
    expect(response.status).toBe(422);
    const body = (await response.json()) as { error: { code: string } };
    expect(body.error.code).toBe('period_out_of_retention');
  });

  it('P4-04 exposes maxlength 120 in the web form and shows retention errors', async () => {
    const user = await seedUser('starter');
    await makeMonitor(user.userId, 'starter');
    const page = await app.request(
      'https://alertlark.test/app/reports',
      { headers: { cookie: user.cookie } },
      makeEnv(),
    );
    expect(page.status).toBe(200);
    expect(await page.text()).toContain('name="title" type="text" required maxlength="120"');

    const oldDate = new Date(Date.now() - 120 * DAY).toISOString().slice(0, 10);
    const today = new Date().toISOString().slice(0, 10);
    const response = await app.request(
      'https://alertlark.test/app/reports',
      {
        method: 'POST',
        headers: { cookie: user.cookie, 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          title: 'Too old web report',
          period_start: oldDate,
          period_end: today,
        }).toString(),
      },
      makeEnv(),
    );
    expect(response.status).toBe(422);
    expect(await response.text()).toContain('retention');
  });
});

describe('ER-04 public headers', () => {
  it('ER-04 serves public report with no-store and noindex', async () => {
    const user = await seedUser('starter');
    await makeMonitor(user.userId, 'starter');
    const now = Date.now();
    const created = await app.request(
      'https://alertlark.test/api/v1/reports',
      {
        method: 'POST',
        headers: { authorization: `Bearer ${user.apiKey}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          title: 'Header report',
          period_start: now - 1000,
          period_end: now,
        }),
      },
      makeEnv(),
    );
    const body = (await created.json()) as { data: { token: string } };
    const response = await app.request(
      `https://alertlark.test/r/${body.data.token}`,
      {},
      makeEnv(),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toContain('no-store');
    expect(response.headers.get('x-robots-tag')).toContain('noindex');
    expect(response.headers.get('referrer-policy')).toBe('no-referrer');
  });
});

describe('ER-05 and ER-06 token access', () => {
  it('ER-05 returns 404 for invalid token', async () => {
    const response = await app.request('https://alertlark.test/r/not-a-real-token', {}, makeEnv());
    expect(response.status).toBe(404);
  });

  it('ER-06 revoke invalidates token', async () => {
    const user = await seedUser('starter');
    await makeMonitor(user.userId, 'starter');
    const now = Date.now();
    const created = await app.request(
      'https://alertlark.test/api/v1/reports',
      {
        method: 'POST',
        headers: { authorization: `Bearer ${user.apiKey}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          title: 'Revoke report',
          period_start: now - 1000,
          period_end: now,
        }),
      },
      makeEnv(),
    );
    const body = (await created.json()) as { data: { token: string; report: { id: string } } };
    const revoke = await app.request(
      `https://alertlark.test/api/v1/reports/${body.data.report.id}/revoke`,
      {
        method: 'POST',
        headers: { authorization: `Bearer ${user.apiKey}` },
      },
      makeEnv(),
    );
    expect(revoke.status).toBe(204);
    const publicResponse = await app.request(
      `https://alertlark.test/r/${body.data.token}`,
      {},
      makeEnv(),
    );
    expect(publicResponse.status).toBe(404);
  });
});

describe('ER-07 list', () => {
  it('ER-07 lists reports with status', async () => {
    const user = await seedUser('starter');
    await makeMonitor(user.userId, 'starter');
    const now = Date.now();
    await app.request(
      'https://alertlark.test/api/v1/reports',
      {
        method: 'POST',
        headers: { authorization: `Bearer ${user.apiKey}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          title: 'Listed report',
          period_start: now - 1000,
          period_end: now,
        }),
      },
      makeEnv(),
    );
    const response = await app.request(
      'https://alertlark.test/api/v1/reports',
      { headers: { authorization: `Bearer ${user.apiKey}` } },
      makeEnv(),
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as { data: Array<{ title: string }> };
    expect(body.data.length).toBe(1);
    expect(body.data[0]?.title).toBe('Listed report');
  });
});

describe('ER-09 payload', () => {
  it('ER-09 payload includes expected sections', async () => {
    const user = await seedUser('starter');
    await makeMonitor(user.userId, 'starter');
    const now = Date.now();
    const created = await app.request(
      'https://alertlark.test/api/v1/reports',
      {
        method: 'POST',
        headers: { authorization: `Bearer ${user.apiKey}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          title: 'Payload report',
          period_start: now - 1000,
          period_end: now,
        }),
      },
      makeEnv(),
    );
    const body = (await created.json()) as { data: { token: string } };
    const response = await app.request(
      `https://alertlark.test/r/${body.data.token}`,
      {},
      makeEnv(),
    );
    const html = await response.text();
    expect(html).toContain('Coverage');
    expect(html).toContain('Verified changes');
    expect(html).toContain('Health incidents');
    expect(html).toContain('Noise');
    expect(html).toContain('Webhooks');
  });
});

describe('ER-10 zero changes', () => {
  it('ER-10 includes value message when no changes', async () => {
    const user = await seedUser('starter');
    await makeMonitor(user.userId, 'starter');
    const now = Date.now();
    const created = await app.request(
      'https://alertlark.test/api/v1/reports',
      {
        method: 'POST',
        headers: { authorization: `Bearer ${user.apiKey}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          title: 'Zero changes',
          period_start: now - 1000,
          period_end: now,
        }),
      },
      makeEnv(),
    );
    const body = (await created.json()) as { data: { token: string } };
    const response = await app.request(
      `https://alertlark.test/r/${body.data.token}`,
      {},
      makeEnv(),
    );
    const html = await response.text();
    expect(html).toContain('baseline stability');
  });
});

describe('ER-11 paused monitors in reports', () => {
  it('ER-11 includes paused monitors selected for the period', async () => {
    const user = await seedUser('starter');
    const monitor = await makeMonitor(user.userId, 'starter');
    await env.DB.prepare('UPDATE monitors SET active = 0 WHERE id = ?').bind(monitor.id).run();
    const now = Date.now();
    const created = await app.request(
      'https://alertlark.test/api/v1/reports',
      {
        method: 'POST',
        headers: { authorization: `Bearer ${user.apiKey}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          title: 'Paused monitor report',
          period_start: now - 1000,
          period_end: now,
          monitor_ids: [monitor.id],
        }),
      },
      makeEnv(),
    );
    expect(created.status).toBe(201);
    const body = (await created.json()) as { data: { report: { id: string } } };
    const row = await env.DB.prepare('SELECT payload FROM evidence_reports WHERE id = ?')
      .bind(body.data.report.id)
      .first<{ payload: string }>();
    const payload = JSON.parse(row!.payload) as { monitors: Array<{ id: string }> };
    expect(payload.monitors.some((item) => item.id === monitor.id)).toBe(true);
  });
});

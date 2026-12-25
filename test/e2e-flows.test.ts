import { env, SELF } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { SESSION_COOKIE } from '../src/modules/auth/session';
import { sha256Hex } from '../src/modules/auth/tokens';
import { runScheduledTick } from '../src/modules/checker';
import type { Env } from '../src/modules/shared/env';

function makeEnv(overrides: Partial<Env> = {}): Env {
  return {
    DB: env.DB,
    GITHUB_CLIENT_ID: 'test-client-id',
    GITHUB_CLIENT_SECRET: 'test-client-secret',
    APP_URL: 'https://alertlark.test',
    BETA_MODE: 'false',
    EVIDENCE_REPORTS_ENABLED: 'true',
    ...overrides,
  };
}

async function seedStarterUser(): Promise<{ userId: string; cookie: string; email: string }> {
  const userId = `usr_${crypto.randomUUID()}`;
  const suffix = crypto.randomUUID().slice(0, 8);
  const email = `owner_${suffix}@example.com`;
  const now = Date.now();
  await env.DB.prepare(
    'INSERT INTO users (id, github_id, github_login, email, plan, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
  )
    .bind(userId, `gh_${suffix}`, `owner_${suffix}`, email, 'starter', now, now)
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
  return { userId, cookie: `${SESSION_COOKIE}=${token}`, email };
}

async function postForm(
  app: ReturnType<typeof createApp>,
  path: string,
  cookie: string,
  data: Record<string, string>,
): Promise<Response> {
  return app.request(
    `https://alertlark.test${path}`,
    {
      method: 'POST',
      headers: {
        cookie,
        'content-type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams(data).toString(),
    },
    makeEnv(),
  );
}

const app = createApp();

beforeEach(async () => {
  await env.DB.prepare('DELETE FROM audit_logs').run();
  await env.DB.prepare('DELETE FROM evidence_reports').run();
  await env.DB.prepare('DELETE FROM webhook_deliveries').run();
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

describe('E2E-01 HTTP smoke: public pages', () => {
  it('E2E-01 serves every public page and redirects protected pages to the landing', async () => {
    for (const path of ['/', '/sample-report', '/terms', '/privacy', '/refund-policy']) {
      const response = await SELF.fetch(`https://alertlark.test${path}`);
      // SELF cover the asset/static routes in workerd; status and HTML shape are enough here.
      expect(response.status, path).toBe(200);
      expect(response.headers.get('content-type'), path).toContain('text/html');
    }
    for (const path of ['/app', '/app/reports', '/app/settings', '/app/billing']) {
      const response = await SELF.fetch(`https://alertlark.test${path}`, { redirect: 'manual' });
      expect([302, 303], path).toContain(response.status);
    }
    const admin = await SELF.fetch('https://alertlark.test/admin', { redirect: 'manual' });
    expect([200, 503]).toContain(admin.status);
  });
});

describe('E2E-02 HTTP smoke: monitor to verified alert to Evidence Report', () => {
  it('E2E-02 walks create monitor, check, alert, report, public view and revoke through HTTP', async () => {
    const user = await seedStarterUser();
    const headers = { cookie: user.cookie };

    const dashboard = await app.request('https://alertlark.test/app', { headers }, makeEnv());
    expect(dashboard.status).toBe(200);
    expect(await dashboard.text()).toContain('Welcome back.');

    const created = await postForm(app, '/app/monitors', user.cookie, {
      name: 'Pricing page',
      client_label: 'Acme',
      url: 'https://client.example/pricing',
      selector: '',
      interval_minutes: '60',
      webhook_url: 'https://hooks.example/alertlark',
      verify_enabled: '0',
      verify_delay_seconds: '30',
    });
    expect(created.status).toBe(303);
    const monitorId =
      (
        await env.DB.prepare('SELECT id FROM monitors WHERE user_id = ?')
          .bind(user.userId)
          .first<{ id: string }>()
      )?.id ?? '';
    expect(monitorId).toMatch(/^mon_/);

    let page = '<html><body><h1>Pricing</h1><p>Starter $19</p></body></html>';
    const sentBodies: string[] = [];
    const fetcher = async (url: string, init?: RequestInit): Promise<Response> => {
      if (url.includes('hooks.example')) {
        sentBodies.push(typeof init?.body === 'string' ? init.body : '');
        return new Response('', { status: 200 });
      }
      return new Response(page, { status: 200, headers: { 'content-type': 'text/html' } });
    };

    await env.DB.prepare('UPDATE monitors SET next_check_at = 0').run();
    await runScheduledTick(env.DB, Date.now(), fetcher);
    expect(sentBodies).toHaveLength(0);

    page = '<html><body><h1>Pricing</h1><p>Starter $24</p></body></html>';
    await env.DB.prepare('UPDATE monitors SET next_check_at = 0').run();
    await runScheduledTick(env.DB, Date.now(), fetcher);
    expect(sentBodies).toHaveLength(1);
    expect(sentBodies[0]).toContain('change.detected');

    const detail = await app.request(
      `https://alertlark.test/app/monitors/${monitorId}`,
      { headers },
      makeEnv(),
    );
    expect(detail.status).toBe(200);
    expect(await detail.text()).toContain('Starter $24');

    const today = new Date().toISOString().slice(0, 10);
    const start = new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10);
    const reportResponse = await postForm(app, '/app/reports', user.cookie, {
      title: 'Q4 pricing changes',
      client_label: 'Acme',
      period_start: start,
      period_end: today,
      expires_in_days: '30',
    });
    expect(reportResponse.status).toBe(200);
    const reportHtml = await reportResponse.text();
    const tokenMatch = reportHtml.match(/\/r\/([A-Za-z0-9_-]+)/);
    expect(tokenMatch?.[1]).toBeTruthy();
    const reportId =
      (
        await env.DB.prepare('SELECT id FROM evidence_reports WHERE user_id = ?')
          .bind(user.userId)
          .first<{ id: string }>()
      )?.id ?? '';
    expect(reportId).toMatch(/^rep_/);

    const publicReport = await app.request(
      `https://alertlark.test/r/${tokenMatch![1]}`,
      {},
      makeEnv(),
    );
    expect(publicReport.status).toBe(200);
    const publicHtml = await publicReport.text();
    expect(publicHtml).toContain('Q4 pricing changes');
    expect(publicHtml).not.toContain(user.email);

    const revoked = await postForm(app, `/app/reports/${reportId}/revoke`, user.cookie, {});
    expect(revoked.status).toBe(303);
    const afterRevoke = await app.request(
      `https://alertlark.test/r/${tokenMatch![1]}`,
      {},
      makeEnv(),
    );
    expect(afterRevoke.status).toBe(404);
  });
});

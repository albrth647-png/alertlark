import { env, SELF } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { resetAdminLoginLimiter } from '../src/modules/admin/auth';
import type { GitHubClient } from '../src/modules/auth/github';
import { SESSION_COOKIE, STATE_COOKIE } from '../src/modules/auth/session';
import { sha256Hex } from '../src/modules/auth/tokens';
import { runScheduledTick } from '../src/modules/checker';
import type { Fetcher } from '../src/modules/checker/fetch';
import type { Env } from '../src/modules/shared/env';
import {
  signPayGateUrl,
  TEST_PAYGATE_PUBLIC_KEY_PEM,
  TEST_PAYGATE_WALLET,
} from './paygate-fixtures';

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

async function seedStarterUser(
  plan: 'free' | 'starter' | 'pro' = 'starter',
): Promise<{ userId: string; cookie: string; email: string }> {
  const userId = `usr_${crypto.randomUUID()}`;
  const suffix = crypto.randomUUID().slice(0, 8);
  const email = `owner_${suffix}@example.com`;
  const now = Date.now();
  await env.DB.prepare(
    'INSERT INTO users (id, github_id, github_login, email, plan, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
  )
    .bind(userId, `gh_${suffix}`, `owner_${suffix}`, email, plan, now, now)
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

function setCookies(response: Response): string[] {
  const headers = response.headers as Headers & { getSetCookie?: () => string[] };
  if (typeof headers.getSetCookie === 'function') return headers.getSetCookie();
  const raw = response.headers.get('set-cookie');
  return raw ? [raw] : [];
}

function cookieValue(response: Response, name: string): string | undefined {
  for (const cookie of setCookies(response)) {
    const [pair] = cookie.split(';');
    const separator = pair!.indexOf('=');
    if (separator > 0 && pair!.slice(0, separator).trim() === name) {
      return pair!.slice(separator + 1).trim();
    }
  }
  return undefined;
}

const app = createApp();

beforeEach(async () => {
  resetAdminLoginLimiter();
  await env.DB.prepare('DELETE FROM rate_limits').run();
  await env.DB.prepare('DELETE FROM oauth_states').run();
  await env.DB.prepare('DELETE FROM orders').run();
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
  await env.DB.prepare('DELETE FROM waitlist').run();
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

describe('E2E-03 HTTP smoke: GitHub OAuth sign-in and sign-out', () => {
  it('E2E-03 signs in through the OAuth callback, loads the dashboard and signs out', async () => {
    const github: GitHubClient = {
      exchangeCode: async () => 'e2e-gh-token',
      getUser: async () => ({ id: 99001, login: 'e2e-agency', email: 'e2e@example.com' }),
      getEmails: async () => [{ email: 'e2e@example.com', primary: true, verified: true }],
    };
    const authApp = createApp({ github });

    const start = await authApp.request('https://alertlark.test/auth/github', {}, makeEnv());
    expect(start.status).toBe(302);
    const location = new URL(start.headers.get('location')!);
    const state = location.searchParams.get('state')!;
    const stateCookie = cookieValue(start, STATE_COOKIE)!;
    expect(state).toBeTruthy();
    expect(stateCookie).toBeTruthy();

    const callback = await authApp.request(
      `https://alertlark.test/auth/github/callback?code=e2e-code&state=${encodeURIComponent(state)}`,
      { headers: { cookie: `${STATE_COOKIE}=${stateCookie}` } },
      makeEnv(),
    );
    expect(callback.status).toBe(302);
    expect(callback.headers.get('location')).toBe('/app');
    const sessionToken = cookieValue(callback, SESSION_COOKIE)!;
    expect(sessionToken).toBeTruthy();

    const dashboard = await authApp.request(
      'https://alertlark.test/app',
      { headers: { cookie: `${SESSION_COOKIE}=${sessionToken}` } },
      makeEnv(),
    );
    expect(dashboard.status).toBe(200);
    expect(await dashboard.text()).toContain('e2e-agency');

    const logout = await postForm(authApp, '/auth/logout', `${SESSION_COOKIE}=${sessionToken}`, {});
    expect(logout.status).toBe(302);
    expect(logout.headers.get('location')).toBe('/');
    const afterLogout = await authApp.request(
      'https://alertlark.test/app',
      { headers: { cookie: `${SESSION_COOKIE}=${sessionToken}` } },
      makeEnv(),
    );
    expect(afterLogout.status).toBe(302);
  });
});

describe('E2E-04 HTTP smoke: monitor edit, pause, resume and delete', () => {
  it('E2E-04 edits, pauses, resumes and deletes a monitor over HTTP', async () => {
    const user = await seedStarterUser();
    const created = await postForm(app, '/app/monitors', user.cookie, {
      name: 'Original pricing page',
      client_label: 'Acme',
      url: 'https://client.example/pricing',
      selector: '',
      interval_minutes: '60',
      webhook_url: 'https://hooks.example/alertlark',
      verify_enabled: '0',
      verify_delay_seconds: '60',
    });
    expect(created.status).toBe(303);
    const monitorId =
      (
        await env.DB.prepare('SELECT id FROM monitors WHERE user_id = ?')
          .bind(user.userId)
          .first<{ id: string }>()
      )?.id ?? '';
    expect(monitorId).toMatch(/^mon_/);

    const edited = await postForm(app, `/app/monitors/${monitorId}`, user.cookie, {
      name: 'Updated pricing page',
      client_label: 'Acme',
      url: 'https://client.example/pricing',
      selector: '',
      interval_minutes: '120',
      webhook_url: 'https://hooks.example/alertlark',
      verify_enabled: '0',
      verify_delay_seconds: '45',
      webhook_max_attempts: '2',
      webhook_retry_base_seconds: '30',
    });
    expect(edited.status).toBe(303);
    const updated = await env.DB.prepare(
      'SELECT name, interval_minutes, verify_delay_seconds, webhook_max_attempts, webhook_retry_base_seconds FROM monitors WHERE id = ?',
    )
      .bind(monitorId)
      .first<{
        name: string;
        interval_minutes: number;
        verify_delay_seconds: number;
        webhook_max_attempts: number;
        webhook_retry_base_seconds: number;
      }>();
    expect(updated).toEqual({
      name: 'Updated pricing page',
      interval_minutes: 120,
      verify_delay_seconds: 45,
      webhook_max_attempts: 2,
      webhook_retry_base_seconds: 30,
    });

    const pause = await postForm(app, `/app/monitors/${monitorId}/pause`, user.cookie, {});
    expect(pause.status).toBe(303);
    const paused = await env.DB.prepare('SELECT active FROM monitors WHERE id = ?')
      .bind(monitorId)
      .first<{ active: number }>();
    expect(paused?.active).toBe(0);

    const resume = await postForm(app, `/app/monitors/${monitorId}/resume`, user.cookie, {});
    expect(resume.status).toBe(303);
    const resumed = await env.DB.prepare('SELECT active FROM monitors WHERE id = ?')
      .bind(monitorId)
      .first<{ active: number }>();
    expect(resumed?.active).toBe(1);

    const removed = await postForm(app, `/app/monitors/${monitorId}/delete`, user.cookie, {});
    expect(removed.status).toBe(303);
    const remaining = await env.DB.prepare('SELECT COUNT(*) AS total FROM monitors WHERE id = ?')
      .bind(monitorId)
      .first<{ total: number }>();
    expect(remaining?.total).toBe(0);
  });
});

describe('E2E-05 HTTP smoke: Noise Guard preview and ignore without an alert', () => {
  it('E2E-05 previews and ignores a noisy candidate over HTTP without change.detected', async () => {
    const user = await seedStarterUser();
    const created = await postForm(app, '/app/monitors', user.cookie, {
      name: 'Pricing noise',
      client_label: 'Acme',
      url: 'https://client.example/pricing',
      selector: '',
      interval_minutes: '60',
      webhook_url: 'https://hooks.example/alertlark',
      verify_enabled: '1',
      verify_delay_seconds: '30',
    });
    expect(created.status).toBe(303);
    const monitorId =
      (
        await env.DB.prepare('SELECT id FROM monitors WHERE user_id = ?')
          .bind(user.userId)
          .first<{ id: string }>()
      )?.id ?? '';

    let page = '<html><body><h1>Pricing</h1><p>Starter $19</p><p>Cookie banner</p></body></html>';
    const fetcher: Fetcher = async () =>
      new Response(page, { status: 200, headers: { 'content-type': 'text/html' } });
    const baseTime = Date.now();
    await env.DB.prepare('UPDATE monitors SET next_check_at = 0').run();
    await runScheduledTick(env.DB, baseTime, fetcher);
    expect(
      (
        await env.DB.prepare('SELECT COUNT(*) AS total FROM snapshots WHERE monitor_id = ?')
          .bind(monitorId)
          .first<{ total: number }>()
      )?.total,
    ).toBe(1);

    page = '<html><body><h1>Pricing</h1><p>Starter $24</p><p>Cookie banner</p></body></html>';
    await env.DB.prepare('UPDATE monitors SET next_check_at = 0').run();
    await runScheduledTick(env.DB, baseTime + 1000, fetcher);
    const candidate = await env.DB.prepare(
      'SELECT id, status FROM change_candidates WHERE monitor_id = ? ORDER BY detected_at DESC LIMIT 1',
    )
      .bind(monitorId)
      .first<{ id: string; status: string }>();
    expect(candidate?.status).toBe('pending');

    const preview = await postForm(app, `/app/monitors/${monitorId}/ignore/preview`, user.cookie, {
      text: 'Cookie banner',
    });
    expect(preview.status).toBe(200);
    expect(await preview.text()).toContain('Preview filtered text');

    const ignored = await postForm(app, `/app/monitors/${monitorId}/ignore`, user.cookie, {
      text: 'Cookie banner',
    });
    expect(ignored.status).toBe(303);
    expect(ignored.headers.get('location')).toBe(`/app/monitors/${monitorId}?notice=ignore-ok`);
    const baseline = await env.DB.prepare(
      'SELECT reason FROM snapshots WHERE monitor_id = ? ORDER BY captured_at DESC LIMIT 1',
    )
      .bind(monitorId)
      .first<{ reason: string }>();
    expect(baseline?.reason).toBe('noise_rule');
    const resolved = await env.DB.prepare('SELECT status FROM change_candidates WHERE id = ?')
      .bind(candidate!.id)
      .first<{ status: string }>();
    expect(resolved?.status).toBe('superseded');
    const events = await env.DB.prepare(
      "SELECT COUNT(*) AS total FROM events WHERE monitor_id = ? AND type = 'change.detected'",
    )
      .bind(monitorId)
      .first<{ total: number }>();
    expect(events?.total).toBe(0);
  });
});

describe('E2E-06 HTTP smoke: settings API key lifecycle', () => {
  it('E2E-06 creates, uses and revokes an API key through settings', async () => {
    const user = await seedStarterUser('free');
    const settings = await app.request(
      'https://alertlark.test/app/settings',
      { headers: { cookie: user.cookie } },
      makeEnv(),
    );
    expect(settings.status).toBe(200);
    expect(await settings.text()).toContain('Create API key');

    const created = await postForm(app, '/app/settings/api-keys', user.cookie, {
      label: 'E2E scripts',
    });
    expect(created.status).toBe(201);
    const createdHtml = await created.text();
    const key = createdHtml.match(/al_live_[A-Za-z0-9]+/)?.[0];
    expect(key).toBeTruthy();

    const api = await app.request(
      'https://alertlark.test/api/v1/monitors',
      { headers: { authorization: `Bearer ${key}` } },
      makeEnv(),
    );
    expect(api.status).toBe(200);
    const keyRow = await env.DB.prepare('SELECT id FROM api_keys WHERE user_id = ?')
      .bind(user.userId)
      .first<{ id: string }>();
    expect(keyRow?.id).toMatch(/^key_/);

    const revoked = await postForm(
      app,
      `/app/settings/api-keys/${keyRow!.id}/revoke`,
      user.cookie,
      {},
    );
    expect(revoked.status).toBe(303);
    expect(revoked.headers.get('location')).toBe('/app/settings?notice=key-revoked');
    const rejected = await app.request(
      'https://alertlark.test/api/v1/monitors',
      { headers: { authorization: `Bearer ${key}` } },
      makeEnv(),
    );
    expect(rejected.status).toBe(401);
  });
});

describe('E2E-07 HTTP smoke: admin login and dashboard', () => {
  it('E2E-07 signs in to the admin dashboard with ADMIN_TOKEN and sees diagnostics', async () => {
    const adminEnv = makeEnv({ ADMIN_TOKEN: 'admin-secret' });
    const loginPage = await app.request('https://alertlark.test/admin', {}, adminEnv);
    expect(loginPage.status).toBe(200);
    expect(await loginPage.text()).toContain('Admin sign in');

    const login = await app.request(
      'https://alertlark.test/admin/login',
      {
        method: 'POST',
        headers: {
          'content-type': 'application/x-www-form-urlencoded',
          origin: 'https://alertlark.test',
          'sec-fetch-site': 'same-origin',
        },
        body: 'token=admin-secret',
      },
      adminEnv,
    );
    expect(login.status).toBe(303);
    const cookie = (login.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
    expect(cookie).toMatch(/^al_admin=/);

    const dashboard = await app.request(
      'https://alertlark.test/admin',
      { headers: { cookie } },
      adminEnv,
    );
    expect(dashboard.status).toBe(200);
    const html = await dashboard.text();
    expect(html).toContain('Orders and diagnostics');
    expect(html).toContain('read-only');
    expect(html).not.toContain('action="/admin/activate');
  });
});

describe('E2E-08 HTTP smoke: billing order and signed callback', () => {
  it('E2E-08 creates an order and activates the plan from a signed PayGate callback', async () => {
    const paygateFetcher: Fetcher = async (url) =>
      new Response(
        JSON.stringify({
          address_in: `0x${'33'.repeat(20)}`,
          polygon_address_in: `0x${'44'.repeat(20)}`,
          callback_url: new URL(url).searchParams.get('callback'),
          ipn_token: 'e2e-ipn-token',
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    const billingApp = createApp({ paygateFetcher });
    const user = await seedStarterUser('free');
    const billingEnv = makeEnv({
      PAYMENTS_ENABLED: 'true',
      PAYGATE_API_ENDPOINT: 'https://api.paygate.test',
      PAYGATE_CHECKOUT_DOMAIN: 'https://checkout.paygate.test',
      PAYGATE_WALLET_ADDRESS: TEST_PAYGATE_WALLET,
      PAYGATE_PUBLIC_KEY: TEST_PAYGATE_PUBLIC_KEY_PEM,
    });

    const orderResponse = await billingApp.request(
      'https://alertlark.test/app/billing',
      {
        method: 'POST',
        headers: { cookie: user.cookie, 'content-type': 'application/x-www-form-urlencoded' },
        body: 'plan=starter',
      },
      billingEnv,
    );
    expect(orderResponse.status).toBe(303);
    const order = await env.DB.prepare(
      'SELECT id, provider_order_id, checkout_url, status FROM orders WHERE user_id = ?',
    )
      .bind(user.userId)
      .first<{
        id: string;
        provider_order_id: string;
        checkout_url: string;
        status: string;
      }>();
    expect(order?.status).toBe('pending');
    expect(new URL(order!.checkout_url).origin).toBe('https://checkout.paygate.test');

    const query = new URLSearchParams({
      order_id: order!.id,
      value_coin: '19.00',
      coin: 'polygon_usdc',
      txid_in: `0x${'cd'.repeat(32)}`,
      txid_out: `0x${'ef'.repeat(32)}`,
      address_in: order!.provider_order_id,
      value_forwarded_coin: '18.90',
      address_out: JSON.stringify({ [TEST_PAYGATE_WALLET]: '0.9850' }),
    });
    const callbackUrl = `https://alertlark.test/billing/paygate/callback?${query.toString()}`;
    const callback = await billingApp.request(
      callbackUrl,
      {
        headers: {
          'x-paygate-signature': await signPayGateUrl(callbackUrl),
          'x-paygate-key-id': 'v1',
        },
      },
      billingEnv,
    );
    expect(callback.status).toBe(200);
    const paid = await env.DB.prepare('SELECT status, tx_hash FROM orders WHERE id = ?')
      .bind(order!.id)
      .first<{ status: string; tx_hash: string }>();
    expect(paid?.status).toBe('paid');
    expect(paid?.tx_hash).toBe(`0x${'cd'.repeat(32)}`);
    const userRow = await env.DB.prepare('SELECT plan, plan_expires_at FROM users WHERE id = ?')
      .bind(user.userId)
      .first<{ plan: string; plan_expires_at: number | null }>();
    expect(userRow?.plan).toBe('starter');
    expect(userRow?.plan_expires_at).toBeGreaterThan(Date.now());
    const billingPage = await billingApp.request(
      'https://alertlark.test/app/billing',
      { headers: { cookie: user.cookie } },
      billingEnv,
    );
    expect(billingPage.status).toBe(200);
  });
});

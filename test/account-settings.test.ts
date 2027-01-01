import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { createApiKey } from '../src/modules/auth/api-keys';
import { sha256Hex } from '../src/modules/auth/tokens';
import { SESSION_COOKIE, STATE_COOKIE } from '../src/modules/auth/session';
import {
  createMonitor,
  deleteMonitor,
  pauseMonitor,
  resumeMonitor,
  updateMonitor,
} from '../src/modules/monitors/service';
import { createRule, deleteRule } from '../src/modules/monitors/rules';
import { createReport, revokeReport } from '../src/modules/evidence/service';
import { generateToken } from '../src/modules/shared/tokens';
import type { GitHubClient } from '../src/modules/auth/github';
import type { Env } from '../src/modules/shared/env';

function makeEnv(overrides: Partial<Env> = {}): Env {
  return {
    DB: env.DB,
    GITHUB_CLIENT_ID: 'test-client-id',
    GITHUB_CLIENT_SECRET: 'test-client-secret',
    APP_URL: 'https://alertlark.test',
    BETA_MODE: 'false',
    SUPPORT_EMAIL: 'support@example.test',
    ...overrides,
  };
}

const app = createApp();

function cookieValue(response: Response, name: string): string | undefined {
  const headers = response.headers as Headers & { getSetCookie?: () => string[] };
  const cookies =
    typeof headers.getSetCookie === 'function'
      ? headers.getSetCookie()
      : [response.headers.get('set-cookie') ?? ''];
  for (const cookie of cookies) {
    const [pair] = cookie.split(';');
    const separator = pair?.indexOf('=') ?? -1;
    if (separator > 0 && pair?.slice(0, separator).trim() === name) {
      return pair.slice(separator + 1).trim();
    }
  }
  return undefined;
}

interface SeededAccount {
  userId: string;
  email: string;
  cookie: string;
  token: string;
  apiKey: string;
  apiKeyId: string;
}

async function seedAccount(plan = 'starter'): Promise<SeededAccount> {
  const userId = `usr_${crypto.randomUUID()}`;
  const suffix = crypto.randomUUID().slice(0, 8);
  const email = `user_${suffix}@example.com`;
  const now = Date.now();
  await env.DB.prepare(
    'INSERT INTO users (id, github_id, github_login, email, plan, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
  )
    .bind(userId, `gh_${suffix}`, `user_${suffix}`, email, plan, now, now)
    .run();
  const token = generateToken(32);
  await env.DB.prepare(
    'INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)',
  )
    .bind(`ses_${crypto.randomUUID()}`, userId, await sha256Hex(token), now + 86400000, now)
    .run();
  const key = await createApiKey(env.DB, userId, 'seed', now);
  return {
    userId,
    email,
    cookie: `${SESSION_COOKIE}=${token}`,
    token,
    apiKey: key.key,
    apiKeyId: key.id,
  };
}

beforeEach(async () => {
  await env.DB.prepare('DELETE FROM audit_logs').run();
  await env.DB.prepare('DELETE FROM orders').run();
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
  await env.DB.prepare('DELETE FROM oauth_states').run();
  await env.DB.prepare('DELETE FROM waitlist').run();
});

describe('LGL-01 legal pages', () => {
  it('LGL-01 publishes terms, privacy and refund policy with required disclosures', async () => {
    for (const [path, needle] of [
      ['/terms', 'Terms of Service'],
      ['/privacy', 'Privacy Policy'],
      ['/refund-policy', 'Refund Policy'],
    ] as const) {
      const response = await app.request(`https://alertlark.test${path}`, {}, makeEnv());
      expect(response.status).toBe(200);
      expect(response.headers.get('cache-control')).toContain('public');
      const html = await response.text();
      expect(html).toContain(needle);
      expect(html).toContain('support@example.test');
      expect(html).toContain('href="/privacy"');
      expect(html).toContain('href="/terms"');
      expect(html).toContain('href="/refund-policy"');
    }

    const privacy = await (
      await app.request('https://alertlark.test/privacy', {}, makeEnv())
    ).text();
    for (const term of [
      'GitHub OAuth',
      'Cloudflare',
      'PayGate.to',
      'Evidence Report',
      '30 days',
      'delete your account',
      'train AI models',
    ]) {
      expect(privacy).toContain(term);
    }

    const terms = await (await app.request('https://alertlark.test/terms', {}, makeEnv())).text();
    for (const phrase of [
      'checks every 60 minutes or slower',
      'checks every 30 minutes or slower',
      'checks every 15 minutes or slower',
    ]) {
      expect(terms).toContain(phrase);
    }
    expect(terms).not.toContain('checks every 360 minutes');
    expect(terms).not.toContain('checks every 10 minutes');

    const refund = await (
      await app.request('https://alertlark.test/refund-policy', {}, makeEnv())
    ).text();
    expect(refund).toContain('30-day');
    expect(refund).toContain('do not charge or renew automatically');
  });

  it('P7-01 publishes waitlist retention as 90 days from signup or deletion request', async () => {
    const response = await app.request('https://alertlark.test/privacy', {}, makeEnv());
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain('90 days from signup or deletion request');
    expect(html).not.toContain('Until contacted plus 90 days');
  });

  it('uses sopothlark@gmail.com by default and honors SUPPORT_EMAIL overrides', async () => {
    const account = await seedAccount('free');
    const defaultEnv = makeEnv({ SUPPORT_EMAIL: undefined });

    const dashboard = await app.request(
      'https://alertlark.test/app',
      { headers: { cookie: account.cookie } },
      defaultEnv,
    );
    expect(dashboard.status).toBe(200);
    const dashboardHtml = await dashboard.text();
    expect(dashboardHtml).toContain('mailto:sopothlark@gmail.com');
    expect(dashboardHtml).not.toMatch(/support@alertlark\.com/i);

    for (const path of ['/', '/sample-report', '/terms', '/privacy', '/refund-policy']) {
      const response = await app.request(`https://alertlark.test${path}`, {}, defaultEnv);
      expect(response.status).toBe(200);
      const html = await response.text();
      expect(html).toContain('sopothlark@gmail.com');
      expect(html).not.toMatch(/support@alertlark\.com/i);
    }

    const overrideDashboard = await app.request(
      'https://alertlark.test/app',
      { headers: { cookie: account.cookie } },
      makeEnv(),
    );
    expect(await overrideDashboard.text()).toContain('mailto:support@example.test');
  });
});

describe('SET-01 to SET-03 settings and API keys', () => {
  it('SET-01 requires a session and shows account details', async () => {
    const unauth = await app.request('https://alertlark.test/app/settings', {}, makeEnv());
    expect(unauth.status).toBe(302);
    expect(unauth.headers.get('location')).toBe('/');

    const account = await seedAccount('free');
    const response = await app.request(
      'https://alertlark.test/app/settings',
      { headers: { cookie: account.cookie } },
      makeEnv(),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    const html = await response.text();
    expect(html).toContain(account.email);
    expect(html).toContain('Delete account');
    expect(html).toContain('Create API key');
    expect(html).toContain('action="/app/settings/account/delete"');
  });

  it('SET-02 creates a key, shows it once and stores only the hash', async () => {
    const account = await seedAccount('free');
    const response = await app.request(
      'https://alertlark.test/app/settings/api-keys',
      {
        method: 'POST',
        headers: {
          cookie: account.cookie,
          'content-type': 'application/x-www-form-urlencoded',
          origin: 'https://alertlark.test',
        },
        body: 'label=CI+scripts',
      },
      makeEnv(),
    );
    expect(response.status).toBe(201);
    expect(response.headers.get('cache-control')).toBe('no-store');
    const html = await response.text();
    const match = html.match(/al_live_[A-Za-z0-9]+/);
    expect(match).not.toBeNull();
    const createdKey = match![0];
    const row = await env.DB.prepare('SELECT key_hash, label FROM api_keys WHERE key_hash = ?')
      .bind(await sha256Hex(createdKey))
      .first<{ key_hash: string; label: string }>();
    expect(row?.label).toBe('CI scripts');
    expect(html).not.toContain('seed-key');

    const again = await app.request(
      'https://alertlark.test/app/settings',
      { headers: { cookie: account.cookie } },
      makeEnv(),
    );
    expect(await again.text()).not.toContain(createdKey);

    const audit = await env.DB.prepare(
      "SELECT COUNT(*) AS total FROM audit_logs WHERE action = 'api_key.create' AND target_id <> ?",
    )
      .bind(account.apiKeyId)
      .first<{ total: number }>();
    expect(audit?.total).toBe(1);
  });

  it('SET-03 revokes a key, blocks cross-site POSTs and blocks cross-user revocation', async () => {
    const account = await seedAccount('free');
    const other = await seedAccount('free');
    const crossSite = await app.request(
      'https://alertlark.test/app/settings/api-keys',
      {
        method: 'POST',
        headers: {
          cookie: account.cookie,
          'content-type': 'application/x-www-form-urlencoded',
          'sec-fetch-site': 'cross-site',
        },
        body: 'label=blocked',
      },
      makeEnv(),
    );
    expect(crossSite.status).toBe(403);

    const key = await createApiKey(env.DB, account.userId, 'revoke-me');
    const revoke = await app.request(
      `https://alertlark.test/app/settings/api-keys/${key.id}/revoke`,
      {
        method: 'POST',
        headers: { cookie: account.cookie, origin: 'https://alertlark.test' },
      },
      makeEnv(),
    );
    expect(revoke.status).toBe(303);
    expect(revoke.headers.get('location')).toBe('/app/settings?notice=key-revoked');
    const row = await env.DB.prepare('SELECT revoked_at FROM api_keys WHERE id = ?')
      .bind(key.id)
      .first<{ revoked_at: number | null }>();
    expect(row?.revoked_at).not.toBeNull();
    const audit = await env.DB.prepare(
      "SELECT COUNT(*) AS total FROM audit_logs WHERE action = 'api_key.revoke' AND target_id = ?",
    )
      .bind(key.id)
      .first<{ total: number }>();
    expect(audit?.total).toBe(1);

    const otherKey = await createApiKey(env.DB, other.userId, 'other-key');
    const crossUser = await app.request(
      `https://alertlark.test/app/settings/api-keys/${otherKey.id}/revoke`,
      {
        method: 'POST',
        headers: { cookie: account.cookie, origin: 'https://alertlark.test' },
      },
      makeEnv(),
    );
    expect(crossUser.status).toBe(404);
  });
});

describe('ACC-01 to ACC-03 account deletion', () => {
  async function seedAccountData(account: SeededAccount): Promise<{
    monitorId: string;
    reportToken: string;
    orderId: string;
  }> {
    const now = Date.now();
    const monitor = await createMonitor(
      env.DB,
      account.userId,
      'starter',
      {
        name: 'Client pricing',
        url: 'https://example.com/pricing',
        selector: null,
        client_label: 'Client',
        interval_minutes: 60,
        webhook_url: 'https://hooks.example/alertlark',
        verify_enabled: 1,
        verify_delay_seconds: 60,
      },
      now,
    );
    await env.DB.prepare(
      "INSERT INTO snapshots (id, monitor_id, kind, reason, content, content_hash, raw_content, raw_content_hash, captured_at) VALUES (?, ?, 'baseline', 'initial', 'a', 'h', 'a', 'h', ?)",
    )
      .bind(`snap_${crypto.randomUUID()}`, monitor.id, now)
      .run();
    await env.DB.prepare(
      "INSERT INTO events (id, monitor_id, type, diff, status, attempts, replay_count, created_at) VALUES (?, ?, 'change.detected', 'diff', 'delivered', 1, 0, ?)",
    )
      .bind(`evt_${crypto.randomUUID()}`, monitor.id, now)
      .run();
    const report = await createReport(
      env.DB,
      account.userId,
      'starter',
      {
        title: 'Monthly report',
        client_label: 'Client',
        period_start: now - 86400000,
        period_end: now,
        monitor_ids: [monitor.id],
      },
      now,
    );
    const orderId = `ord_${crypto.randomUUID()}`;
    await env.DB.prepare(
      "INSERT INTO orders (id, user_id, plan, amount_usd_cents, provider, provider_order_id, checkout_url, status, created_at) VALUES (?, ?, 'starter', 1900, 'paygate.to', ?, 'https://checkout.example/pay', 'pending', ?)",
    )
      .bind(orderId, account.userId, `0x${'33'.repeat(20)}`, now)
      .run();
    await env.DB.prepare(
      'INSERT INTO waitlist (id, email, role, main_pain, willingness_to_pay, consent_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    )
      .bind(`wl_${crypto.randomUUID()}`, account.email, 'agency', 'pain', '$19', now, now)
      .run();
    return { monitorId: monitor.id, reportToken: report.token, orderId };
  }

  it('ACC-01 rejects deletion without exact confirmation text', async () => {
    const account = await seedAccount('free');
    const response = await app.request(
      'https://alertlark.test/app/settings/account/delete',
      {
        method: 'POST',
        headers: {
          cookie: account.cookie,
          'content-type': 'application/x-www-form-urlencoded',
          origin: 'https://alertlark.test',
        },
        body: 'confirm=delete',
      },
      makeEnv(),
    );
    expect(response.status).toBe(400);
    const user = await env.DB.prepare('SELECT deleted_at FROM users WHERE id = ?')
      .bind(account.userId)
      .first<{ deleted_at: number | null }>();
    expect(user?.deleted_at).toBeNull();
  });

  it('ACC-02 deletes account, revokes access, purges data and preserves orders', async () => {
    const account = await seedAccount('free');
    const { monitorId, reportToken, orderId } = await seedAccountData(account);
    const response = await app.request(
      'https://alertlark.test/app/settings/account/delete',
      {
        method: 'POST',
        headers: {
          cookie: account.cookie,
          'content-type': 'application/x-www-form-urlencoded',
          origin: 'https://alertlark.test',
        },
        body: 'confirm=DELETE',
      },
      makeEnv(),
    );
    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toBe('/?account=deleted');
    expect(response.headers.get('set-cookie')).toContain('Max-Age=0');

    const user = await env.DB.prepare(
      'SELECT deleted_at, github_id, github_login, email, plan FROM users WHERE id = ?',
    )
      .bind(account.userId)
      .first<{
        deleted_at: number | null;
        github_id: string;
        github_login: string;
        email: string | null;
        plan: string;
      }>();
    expect(user?.deleted_at).not.toBeNull();
    expect(user?.github_id).toBe(`deleted:${account.userId}`);
    expect(user?.github_login).toBe('deleted-user');
    expect(user?.email).toBeNull();
    expect(user?.plan).toBe('free');

    const activeSessions = await env.DB.prepare(
      'SELECT COUNT(*) AS total FROM sessions WHERE user_id = ? AND revoked_at IS NULL',
    )
      .bind(account.userId)
      .first<{ total: number }>();
    expect(activeSessions?.total).toBe(0);
    const activeKeys = await env.DB.prepare(
      'SELECT COUNT(*) AS total FROM api_keys WHERE user_id = ? AND revoked_at IS NULL',
    )
      .bind(account.userId)
      .first<{ total: number }>();
    expect(activeKeys?.total).toBe(0);
    const monitors = await env.DB.prepare(
      'SELECT COUNT(*) AS total FROM monitors WHERE user_id = ?',
    )
      .bind(account.userId)
      .first<{ total: number }>();
    expect(monitors?.total).toBe(0);
    const reports = await env.DB.prepare(
      'SELECT COUNT(*) AS total FROM evidence_reports WHERE user_id = ?',
    )
      .bind(account.userId)
      .first<{ total: number }>();
    expect(reports?.total).toBe(0);
    const snapshots = await env.DB.prepare(
      'SELECT COUNT(*) AS total FROM snapshots WHERE monitor_id = ?',
    )
      .bind(monitorId)
      .first<{ total: number }>();
    expect(snapshots?.total).toBe(0);
    const events = await env.DB.prepare('SELECT COUNT(*) AS total FROM events WHERE monitor_id = ?')
      .bind(monitorId)
      .first<{ total: number }>();
    expect(events?.total).toBe(0);
    const waitlist = await env.DB.prepare('SELECT COUNT(*) AS total FROM waitlist WHERE email = ?')
      .bind(account.email)
      .first<{ total: number }>();
    expect(waitlist?.total).toBe(0);
    const order = await env.DB.prepare('SELECT id, status FROM orders WHERE id = ?')
      .bind(orderId)
      .first<{ id: string; status: string }>();
    expect(order).toEqual({ id: orderId, status: 'pending' });
    const audit = await env.DB.prepare(
      "SELECT COUNT(*) AS total FROM audit_logs WHERE action = 'account.delete' AND target_id = ?",
    )
      .bind(account.userId)
      .first<{ total: number }>();
    expect(audit?.total).toBe(1);

    const dashboard = await app.request(
      'https://alertlark.test/app',
      { headers: { cookie: account.cookie } },
      makeEnv(),
    );
    expect(dashboard.status).toBe(302);
    expect(dashboard.headers.get('location')).toBe('/');
    const api = await app.request(
      'https://alertlark.test/api/v1/monitors',
      { headers: { authorization: `Bearer ${account.apiKey}` } },
      makeEnv(),
    );
    expect(api.status).toBe(401);
    const report = await app.request(`https://alertlark.test/r/${reportToken}`, {}, makeEnv());
    expect(report.status).toBe(404);
  });

  it('ACC-03 allows re-signup with the same GitHub account after deletion', async () => {
    const account = await seedAccount('free');
    await env.DB.prepare('UPDATE users SET github_id = ? WHERE id = ?')
      .bind('987654', account.userId)
      .run();
    const deletion = await app.request(
      'https://alertlark.test/app/settings/account/delete',
      {
        method: 'POST',
        headers: {
          cookie: account.cookie,
          'content-type': 'application/x-www-form-urlencoded',
          origin: 'https://alertlark.test',
        },
        body: 'confirm=DELETE',
      },
      makeEnv(),
    );
    expect(deletion.status).toBe(303);

    const github: GitHubClient = {
      exchangeCode: async () => 'gh-token',
      getUser: async () => ({ id: 987654, login: 'returning', email: 'returning@example.com' }),
      getEmails: async () => [{ email: 'returning@example.com', primary: true, verified: true }],
    };
    const authApp = createApp({ github });
    const begin = await authApp.request('https://alertlark.test/auth/github', {}, makeEnv());
    expect(begin.status).toBe(302);
    const state = new URL(begin.headers.get('location')!).searchParams.get('state')!;
    const stateCookie = cookieValue(begin, STATE_COOKIE)!;
    const callback = await authApp.request(
      `https://alertlark.test/auth/github/callback?code=code&state=${encodeURIComponent(state)}`,
      { headers: { cookie: `${STATE_COOKIE}=${stateCookie}` } },
      makeEnv(),
    );
    expect(callback.status).toBe(302);
    expect(callback.headers.get('location')).toBe('/app');
    const token = cookieValue(callback, SESSION_COOKIE)!;

    const activeUsers = await env.DB.prepare(
      "SELECT id, github_id, email FROM users WHERE github_id = '987654' AND deleted_at IS NULL",
    ).all<{ id: string; github_id: string; email: string }>();
    expect(activeUsers.results.length).toBe(1);
    expect(activeUsers.results[0]?.email).toBe('returning@example.com');
    const loginAudit = await env.DB.prepare(
      "SELECT COUNT(*) AS total FROM audit_logs WHERE action = 'auth.login' AND target_id = ?",
    )
      .bind(activeUsers.results[0]?.id)
      .first<{ total: number }>();
    expect(loginAudit?.total).toBe(1);
    const dashboard = await authApp.request(
      'https://alertlark.test/app',
      { headers: { cookie: `${SESSION_COOKIE}=${token}` } },
      makeEnv(),
    );
    expect(dashboard.status).toBe(200);
    expect(await dashboard.text()).toContain('returning');
  });
});

describe('AUD-01 audit coverage for core actions', () => {
  it('AUD-01 records monitor, rule and report lifecycle actions', async () => {
    const account = await seedAccount('starter');
    const now = Date.now();
    const monitor = await createMonitor(
      env.DB,
      account.userId,
      'starter',
      {
        name: 'Audited monitor',
        url: 'https://example.com/page',
        selector: null,
        client_label: null,
        interval_minutes: 60,
        webhook_url: 'https://hooks.example/alertlark',
        verify_enabled: 1,
        verify_delay_seconds: 60,
      },
      now,
    );
    await updateMonitor(env.DB, account.userId, monitor.id, 'starter', { name: 'Renamed' }, now);
    await pauseMonitor(env.DB, account.userId, monitor.id, now);
    await resumeMonitor(env.DB, account.userId, monitor.id, 'starter', now);
    const rule = await createRule(
      env.DB,
      account.userId,
      monitor.id,
      { type: 'ignore_line_contains', pattern: 'cookie banner' },
      now,
    );
    await deleteRule(env.DB, account.userId, monitor.id, rule.id, now);
    const report = await createReport(
      env.DB,
      account.userId,
      'starter',
      {
        title: 'Audit report',
        period_start: now - 86400000,
        period_end: now,
        monitor_ids: [monitor.id],
      },
      now,
    );
    await revokeReport(env.DB, account.userId, report.report.id, now);

    const second = await createMonitor(
      env.DB,
      account.userId,
      'starter',
      {
        name: 'Deleted monitor',
        url: 'https://example.com/other',
        selector: null,
        client_label: null,
        interval_minutes: 60,
        webhook_url: 'https://hooks.example/alertlark',
        verify_enabled: 1,
        verify_delay_seconds: 60,
      },
      now,
    );
    await deleteMonitor(env.DB, account.userId, second.id, now);

    const actions = await env.DB.prepare(
      'SELECT DISTINCT action FROM audit_logs WHERE actor_user_id = ? ORDER BY action',
    )
      .bind(account.userId)
      .all<{ action: string }>();
    const found = new Set(actions.results.map((row) => row.action));
    for (const expected of [
      'api_key.create',
      'monitor.create',
      'monitor.update',
      'monitor.pause',
      'monitor.resume',
      'monitor.delete',
      'rule.create',
      'rule.delete',
      'report.create',
      'report.revoke',
    ]) {
      expect(found.has(expected)).toBe(true);
    }
  });
});

import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { resetAdminLoginLimiter } from '../src/modules/admin/auth';
import { createMonitor } from '../src/modules/monitors/service';
import type { Env } from '../src/modules/shared/env';

const VALID_TX_HASH = `0x${'12'.repeat(32)}`;

function makeEnv(overrides: Partial<Env> = {}): Env {
  return {
    DB: env.DB,
    GITHUB_CLIENT_ID: 'test-client-id',
    GITHUB_CLIENT_SECRET: 'test-client-secret',
    APP_URL: 'https://alertlark.test',
    BETA_MODE: 'false',
    ADMIN_TOKEN: 'admin-secret',
    PAYMENTS_ENABLED: 'false',
    ...overrides,
  };
}

const app = createApp();

async function seedOrder(): Promise<{ userId: string; orderId: string }> {
  const userId = `usr_${crypto.randomUUID()}`;
  const orderId = `ord_${crypto.randomUUID()}`;
  const now = Date.now();
  const suffix = crypto.randomUUID().slice(0, 8);
  await env.DB.prepare(
    'INSERT INTO users (id, github_id, github_login, email, plan, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
  )
    .bind(userId, `gh_${suffix}`, `user_${suffix}`, `user_${suffix}@example.com`, 'free', now, now)
    .run();
  await env.DB.prepare(
    `INSERT INTO orders (id, user_id, plan, amount_usd_cents, provider, provider_order_id, checkout_url, status, created_at)
     VALUES (?, ?, 'starter', 1900, 'paygate.to', ?, ?, 'pending', ?)`,
  )
    .bind(
      orderId,
      userId,
      `0x${'22'.repeat(20)}`,
      'https://checkout.paygate.test/pay.php?address=test',
      now,
    )
    .run();
  return { userId, orderId };
}

async function adminCookie(): Promise<string> {
  const response = await app.request(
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
    makeEnv(),
  );
  expect(response.status).toBe(303);
  const setCookie = response.headers.get('set-cookie') ?? '';
  const cookie = setCookie.split(';')[0] ?? '';
  expect(cookie).toMatch(/^al_admin=/);
  return cookie;
}

beforeEach(async () => {
  resetAdminLoginLimiter();
  await env.DB.prepare('DELETE FROM audit_logs').run();
  await env.DB.prepare('DELETE FROM evidence_reports').run();
  await env.DB.prepare('DELETE FROM orders').run();
  await env.DB.prepare('DELETE FROM webhook_deliveries').run();
  await env.DB.prepare('DELETE FROM events').run();
  await env.DB.prepare('DELETE FROM change_candidates').run();
  await env.DB.prepare('DELETE FROM monitor_rules').run();
  await env.DB.prepare('DELETE FROM snapshots').run();
  await env.DB.prepare('DELETE FROM monitor_daily_stats').run();
  await env.DB.prepare('DELETE FROM monitors').run();
  await env.DB.prepare('DELETE FROM users').run();
});

describe('ADMIN-01 admin authentication and rate limiting', () => {
  it('ADMIN-01 shows login page to unauthenticated visitors and 503 when unconfigured', async () => {
    const response = await app.request('https://alertlark.test/admin', {}, makeEnv());
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain('Admin sign in');
    expect(html).toContain('noindex, nofollow');

    const unconfigured = await app.request(
      'https://alertlark.test/admin',
      {},
      makeEnv({ ADMIN_TOKEN: undefined }),
    );
    expect(unconfigured.status).toBe(503);
  });

  it('ADMIN-02 sets secure admin cookie and audits login/logout', async () => {
    const response = await app.request(
      'https://alertlark.test/admin/login',
      {
        method: 'POST',
        headers: {
          'content-type': 'application/x-www-form-urlencoded',
          origin: 'https://alertlark.test',
        },
        body: 'token=admin-secret',
      },
      makeEnv(),
    );
    expect(response.status).toBe(303);
    const setCookie = response.headers.get('set-cookie') ?? '';
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('Secure');
    expect(setCookie).toContain('SameSite=Strict');
    expect(setCookie).toContain('Path=/admin');
    const cookie = setCookie.split(';')[0]!;

    const loginAudit = await env.DB.prepare(
      "SELECT actor_type FROM audit_logs WHERE action = 'admin.login'",
    ).first<{ actor_type: string }>();
    expect(loginAudit?.actor_type).toBe('admin');

    const logout = await app.request(
      'https://alertlark.test/admin/logout',
      {
        method: 'POST',
        headers: { cookie, origin: 'https://alertlark.test' },
      },
      makeEnv(),
    );
    expect(logout.status).toBe(303);
    expect(logout.headers.get('set-cookie')).toContain('Max-Age=0');
    const logoutAudit = await env.DB.prepare(
      "SELECT action FROM audit_logs WHERE action = 'admin.logout'",
    ).first<{ action: string }>();
    expect(logoutAudit?.action).toBe('admin.logout');
  });

  it('ADMIN-03 rate limits repeated failed logins', async () => {
    for (let attempt = 1; attempt <= 5; attempt += 1) {
      const response = await app.request(
        'https://alertlark.test/admin/login',
        {
          method: 'POST',
          headers: {
            'content-type': 'application/x-www-form-urlencoded',
            origin: 'https://alertlark.test',
            'cf-connecting-ip': '203.0.113.10',
          },
          body: 'token=wrong-token',
        },
        makeEnv(),
      );
      expect(response.status).toBe(401);
    }
    const blocked = await app.request(
      'https://alertlark.test/admin/login',
      {
        method: 'POST',
        headers: {
          'content-type': 'application/x-www-form-urlencoded',
          origin: 'https://alertlark.test',
          'cf-connecting-ip': '203.0.113.10',
        },
        body: 'token=admin-secret',
      },
      makeEnv(),
    );
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get('retry-after'))).toBeGreaterThan(0);
  });

  it('ADMIN-04 blocks cross-site admin POSTs', async () => {
    const response = await app.request(
      'https://alertlark.test/admin/login',
      {
        method: 'POST',
        headers: {
          'content-type': 'application/x-www-form-urlencoded',
          'sec-fetch-site': 'cross-site',
        },
        body: 'token=admin-secret',
      },
      makeEnv(),
    );
    expect(response.status).toBe(403);
  });
});

describe('ADMIN-05 read-only order diagnostics', () => {
  it('ADMIN-05 lists orders and verified callback proof without any manual activation route', async () => {
    const { userId, orderId } = await seedOrder();
    const cookie = await adminCookie();

    for (const [path, headers, body] of [
      [
        `/admin/orders/${orderId}/activate`,
        { 'content-type': 'application/x-www-form-urlencoded', origin: 'https://alertlark.test' },
        `tx_hash=${VALID_TX_HASH}`,
      ],
      [
        `/admin/orders/${orderId}/activate`,
        {
          cookie,
          'content-type': 'application/x-www-form-urlencoded',
          origin: 'https://alertlark.test',
        },
        `tx_hash=${VALID_TX_HASH}`,
      ],
      [
        `/api/v1/admin/orders/${orderId}/activate`,
        { 'x-admin-token': 'admin-secret', 'content-type': 'application/json' },
        JSON.stringify({ tx_hash: VALID_TX_HASH }),
      ],
    ] as Array<[string, Record<string, string>, string]>) {
      const removed = await app.request(
        `https://alertlark.test${path}`,
        { method: 'POST', headers, body },
        makeEnv(),
      );
      expect(removed.status).toBe(404);
    }

    const pending = await env.DB.prepare('SELECT status FROM orders WHERE id = ?')
      .bind(orderId)
      .first<{ status: string }>();
    expect(pending?.status).toBe('pending');

    const now = Date.now();
    await env.DB.prepare(
      `INSERT INTO audit_logs (id, actor_user_id, actor_type, action, target_type, target_id, metadata, created_at)
       VALUES (?, NULL, 'system', 'order.callback_received', 'order', ?, ?, ?)`,
    )
      .bind(
        `aud_${crypto.randomUUID()}`,
        orderId,
        JSON.stringify({
          user_id: userId,
          plan: 'starter',
          amount_usd_cents: 1900,
          source: 'callback',
          value_coin: '19.00',
          coin: 'polygon_usdc',
          txid_in: VALID_TX_HASH,
          txid_out: `0x${'34'.repeat(32)}`,
          address_in: `0x${'22'.repeat(20)}`,
          value_forwarded_coin: '18.80',
          address_out: '{"0x1111111111111111111111111111111111111111":"0.9900"}',
        }),
        now,
      )
      .run();
    await env.DB.prepare(
      "UPDATE orders SET status = 'paid', tx_hash = ?, paid_at = ?, expires_at = ? WHERE id = ?",
    )
      .bind(VALID_TX_HASH, now, now + 30 * 24 * 60 * 60 * 1000, orderId)
      .run();
    await env.DB.prepare("UPDATE users SET plan = 'starter', plan_expires_at = ? WHERE id = ?")
      .bind(now + 30 * 24 * 60 * 60 * 1000, userId)
      .run();

    const page = await app.request(
      'https://alertlark.test/admin',
      { headers: { cookie } },
      makeEnv(),
    );
    expect(page.status).toBe(200);
    const html = await page.text();
    expect(html).toContain(orderId);
    expect(html).toContain('Payments activate automatically');
    expect(html).toContain('read-only diagnostics');
    expect(html).toContain('Verified callback');
    expect(html).toContain('reported 19.00 polygon_usdc');
    expect(html).toContain('forwarded 18.80');
    expect(html).toContain(`https://polygonscan.com/tx/${VALID_TX_HASH}`);
    expect(html).not.toContain('Verify &amp; activate');
    expect(html).not.toContain('/activate');
  });
});

describe('ADMIN-06 diagnostics', () => {
  it('ADMIN-06 shows degraded/overdue monitors, stuck candidates, failed events, active reports and purge logs', async () => {
    const { userId } = await seedOrder();
    const now = Date.now();
    const create = (name: string, url: string) =>
      createMonitor(
        env.DB,
        userId,
        'starter',
        {
          name,
          url,
          selector: null,
          client_label: null,
          interval_minutes: 360,
          webhook_url: 'https://hooks.example/alertlark',
          verify_enabled: 1,
          verify_delay_seconds: 30,
        },
        now,
      );
    const degraded = await create('Degraded pricing', 'https://example.com/a');
    const overdue = await create('Overdue docs', 'https://example.com/b');
    await env.DB.prepare(
      "UPDATE monitors SET health_status = 'degraded', health_reason = 'selector_not_found' WHERE id = ?",
    )
      .bind(degraded.id)
      .run();
    await env.DB.prepare('UPDATE monitors SET next_check_at = ? WHERE id = ?')
      .bind(now - 30_000_000, overdue.id)
      .run();

    const candidateId = `cand_${crypto.randomUUID()}`;
    await env.DB.prepare(
      `INSERT INTO change_candidates (
         id, monitor_id, candidate_content, candidate_hash, candidate_raw_content,
         candidate_raw_hash, diff, detected_at, verify_after, status, verify_attempts, created_at
       ) VALUES (?, ?, 'new', 'hash', 'new', 'rawhash', '+ new', ?, ?, 'pending', 2, ?)`,
    )
      .bind(candidateId, degraded.id, now - 7200000, now - 3600000, now - 7200000)
      .run();

    const eventId = `evt_${crypto.randomUUID()}`;
    await env.DB.prepare(
      `INSERT INTO events (id, monitor_id, type, status, attempts, created_at)
       VALUES (?, ?, 'change.detected', 'failed', 3, ?)`,
    )
      .bind(eventId, degraded.id, now - 5000)
      .run();

    const reportId = `rep_${crypto.randomUUID()}`;
    await env.DB.prepare(
      `INSERT INTO evidence_reports (
         id, user_id, title, client_label, period_start, period_end, monitor_ids,
         payload, token_hash, expires_at, created_at, view_count
       ) VALUES (?, ?, 'Active client report', 'Acme', ?, ?, '[]', '{}', ?, ?, ?, 2)`,
    )
      .bind(reportId, userId, now - 1000, now, `tok_${crypto.randomUUID()}`, now + 86400000, now)
      .run();

    await env.DB.prepare(
      `INSERT INTO audit_logs (id, actor_user_id, actor_type, action, target_type, target_id, metadata, created_at)
       VALUES (?, NULL, 'system', 'maintenance.purge', 'system', 'purge', '{"events":4}', ?)`,
    )
      .bind(`aud_${crypto.randomUUID()}`, now - 1000)
      .run();

    const cookie = await adminCookie();
    const page = await app.request(
      'https://alertlark.test/admin',
      { headers: { cookie } },
      makeEnv(),
    );
    expect(page.status).toBe(200);
    const html = await page.text();
    expect(html).toContain('Diagnostics');
    expect(html).toContain('Degraded pricing');
    expect(html).toContain('selector_not_found');
    expect(html).toContain('Overdue docs');
    expect(html).toContain(candidateId);
    expect(html).toContain(eventId);
    expect(html).toContain('Active client report');
    expect(html).toContain('maintenance.purge');
  });
});

import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { resetAdminLoginLimiter } from '../src/modules/admin/auth';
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
  await env.DB.prepare('DELETE FROM orders').run();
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

describe('ADMIN-05 order activation UI', () => {
  it('ADMIN-05 lists orders, activates with valid tx hash and audits the change', async () => {
    const { userId, orderId } = await seedOrder();
    const cookie = await adminCookie();

    const page = await app.request(
      'https://alertlark.test/admin',
      { headers: { cookie } },
      makeEnv(),
    );
    expect(page.status).toBe(200);
    const html = await page.text();
    expect(html).toContain(orderId);
    expect(html).toContain('Verify & activate');

    const unauthorized = await app.request(
      `https://alertlark.test/admin/orders/${orderId}/activate`,
      {
        method: 'POST',
        headers: {
          'content-type': 'application/x-www-form-urlencoded',
          origin: 'https://alertlark.test',
        },
        body: `tx_hash=${VALID_TX_HASH}`,
      },
      makeEnv(),
    );
    expect(unauthorized.status).toBe(401);

    const invalid = await app.request(
      `https://alertlark.test/admin/orders/${orderId}/activate`,
      {
        method: 'POST',
        headers: {
          cookie,
          'content-type': 'application/x-www-form-urlencoded',
          origin: 'https://alertlark.test',
        },
        body: 'tx_hash=0xabc',
      },
      makeEnv(),
    );
    expect(invalid.status).toBe(400);

    const activated = await app.request(
      `https://alertlark.test/admin/orders/${orderId}/activate`,
      {
        method: 'POST',
        headers: {
          cookie,
          'content-type': 'application/x-www-form-urlencoded',
          origin: 'https://alertlark.test',
        },
        body: `tx_hash=${VALID_TX_HASH}`,
      },
      makeEnv(),
    );
    expect(activated.status).toBe(303);
    expect(activated.headers.get('location')).toBe('/admin?notice=activated');

    const order = await env.DB.prepare('SELECT status, tx_hash FROM orders WHERE id = ?')
      .bind(orderId)
      .first<{ status: string; tx_hash: string }>();
    expect(order?.status).toBe('paid');
    expect(order?.tx_hash).toBe(VALID_TX_HASH);
    const user = await env.DB.prepare('SELECT plan, plan_expires_at FROM users WHERE id = ?')
      .bind(userId)
      .first<{ plan: string; plan_expires_at: number }>();
    expect(user?.plan).toBe('starter');
    expect(user?.plan_expires_at).toBeGreaterThan(Date.now());

    const audits = await env.DB.prepare(
      "SELECT action FROM audit_logs WHERE target_id IN (?, ?) AND action IN ('order.activate', 'plan.change') ORDER BY action",
    )
      .bind(orderId, userId)
      .all<{ action: string }>();
    expect(audits.results.map((row) => row.action)).toEqual(['order.activate', 'plan.change']);
  });
});

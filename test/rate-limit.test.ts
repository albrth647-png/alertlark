import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { SESSION_COOKIE } from '../src/modules/auth/session';
import { sha256Hex } from '../src/modules/auth/tokens';
import { cleanupRateLimits, consumeRateLimit } from '../src/modules/shared/rate-limit';
import type { Fetcher } from '../src/modules/checker/fetch';
import type { Env } from '../src/modules/shared/env';
import { TEST_PAYGATE_PUBLIC_KEY_PEM, TEST_PAYGATE_WALLET } from './paygate-fixtures';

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

async function seedUser(plan = 'starter'): Promise<{
  userId: string;
  cookie: string;
  apiKey: string;
  email: string;
}> {
  const userId = `usr_${crypto.randomUUID()}`;
  const suffix = crypto.randomUUID().slice(0, 8);
  const email = `rl_${suffix}@example.com`;
  const now = Date.now();
  await env.DB.prepare(
    'INSERT INTO users (id, github_id, github_login, email, plan, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
  )
    .bind(userId, `gh_${suffix}`, `rl_${suffix}`, email, plan, now, now)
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
  const keyToken = `al_live_${crypto.randomUUID().replace(/-/g, '')}`;
  await env.DB.prepare(
    'INSERT INTO api_keys (id, user_id, prefix, key_hash, label, created_at) VALUES (?, ?, ?, ?, ?, ?)',
  )
    .bind(
      `key_${crypto.randomUUID()}`,
      userId,
      'al_live_',
      await sha256Hex(keyToken),
      'rate-limit',
      now,
    )
    .run();
  return { userId, cookie: `${SESSION_COOKIE}=${token}`, apiKey: keyToken, email };
}

beforeEach(async () => {
  await env.DB.prepare('DELETE FROM rate_limits').run();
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

const app = createApp();

describe('RL-01 waitlist rate limit', () => {
  it('RL-01 returns 429 with Retry-After after 10 waitlist submissions per IP for JSON and forms', async () => {
    const ip = '203.0.113.5';
    for (let index = 0; index < 10; index += 1) {
      const response = await app.request(
        'https://alertlark.test/waitlist',
        {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'cf-connecting-ip': ip },
          body: JSON.stringify({
            email: `json_${index}@example.com`,
            role: 'developer',
            main_pain: 'Noise',
            willingness_to_pay: '$19',
            consent: true,
          }),
        },
        makeEnv(),
      );
      expect(response.status).toBe(200);
    }
    const blockedJson = await app.request(
      'https://alertlark.test/waitlist',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'cf-connecting-ip': ip },
        body: JSON.stringify({
          email: 'json_blocked@example.com',
          role: 'developer',
          main_pain: 'Noise',
          willingness_to_pay: '$19',
          consent: true,
        }),
      },
      makeEnv(),
    );
    expect(blockedJson.status).toBe(429);
    expect(blockedJson.headers.get('RateLimit-Limit')).toBe('10');
    expect(Number(blockedJson.headers.get('retry-after'))).toBeGreaterThan(0);
    const payload = (await blockedJson.json()) as { error: { code: string } };
    expect(payload.error.code).toBe('rate_limited');

    const formIp = '203.0.113.6';
    for (let index = 0; index < 10; index += 1) {
      const form = await app.request(
        'https://alertlark.test/waitlist',
        {
          method: 'POST',
          headers: {
            'content-type': 'application/x-www-form-urlencoded',
            'cf-connecting-ip': formIp,
          },
          body: new URLSearchParams({
            email: `form_${index}@example.com`,
            role: 'developer',
            main_pain: 'Noise',
            willingness_to_pay: '$19',
            consent: 'on',
          }).toString(),
        },
        makeEnv(),
      );
      expect(form.status).toBe(303);
    }
    const blockedForm = await app.request(
      'https://alertlark.test/waitlist',
      {
        method: 'POST',
        headers: {
          'content-type': 'application/x-www-form-urlencoded',
          'cf-connecting-ip': formIp,
        },
        body: new URLSearchParams({
          email: 'form_blocked@example.com',
          role: 'developer',
          main_pain: 'Noise',
          willingness_to_pay: '$19',
          consent: 'on',
        }).toString(),
      },
      makeEnv(),
    );
    expect(blockedForm.status).toBe(429);
    expect(blockedForm.headers.get('content-type')).toContain('text/html');
    expect(Number(blockedForm.headers.get('retry-after'))).toBeGreaterThan(0);

    const blockedRow = await env.DB.prepare(
      "SELECT COUNT(*) AS total FROM waitlist WHERE email = 'json_blocked@example.com' OR email = 'form_blocked@example.com'",
    ).first<{ total: number }>();
    expect(blockedRow?.total).toBe(0);
  });
});

describe('RL-02 login rate limit', () => {
  it('RL-02 returns 429 after 20 GitHub sign-in starts per IP without blocking another IP', async () => {
    const ip = '203.0.113.7';
    for (let index = 0; index < 20; index += 1) {
      const response = await app.request(
        'https://alertlark.test/auth/github',
        { headers: { 'cf-connecting-ip': ip } },
        makeEnv(),
      );
      expect(response.status).toBe(302);
    }
    const blocked = await app.request(
      'https://alertlark.test/auth/github',
      { headers: { 'cf-connecting-ip': ip } },
      makeEnv(),
    );
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get('retry-after'))).toBeGreaterThan(0);

    const otherIp = await app.request(
      'https://alertlark.test/auth/github',
      { headers: { 'cf-connecting-ip': '203.0.113.8' } },
      makeEnv(),
    );
    expect(otherIp.status).toBe(302);
  });
});

describe('RL-03 order creation rate limit', () => {
  it('RL-03 returns 429 after 8 orders per user in the window and stores no extra order', async () => {
    let callCount = 0;
    const paygateFetcher: Fetcher = async () => {
      callCount += 1;
      const addressByte = (callCount + 10).toString(16).padStart(2, '0').slice(-2);
      const polygonByte = (callCount + 70).toString(16).padStart(2, '0').slice(-2);
      return new Response(
        JSON.stringify({
          address_in: `0x${addressByte.repeat(20)}`,
          polygon_address_in: `0x${polygonByte.repeat(20)}`,
          ipn_token: 'test-ipn-token',
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    };
    const billingApp = createApp({ paygateFetcher });
    const user = await seedUser('free');
    const billingEnv = makeEnv({
      PAYMENTS_ENABLED: 'true',
      PAYGATE_API_ENDPOINT: 'https://api.paygate.test',
      PAYGATE_CHECKOUT_DOMAIN: 'https://checkout.paygate.test',
      PAYGATE_WALLET_ADDRESS: TEST_PAYGATE_WALLET,
      PAYGATE_PUBLIC_KEY: TEST_PAYGATE_PUBLIC_KEY_PEM,
    });
    for (let index = 0; index < 8; index += 1) {
      const response = await billingApp.request(
        'https://alertlark.test/app/billing',
        {
          method: 'POST',
          headers: {
            cookie: user.cookie,
            'content-type': 'application/x-www-form-urlencoded',
          },
          body: 'plan=starter',
        },
        billingEnv,
      );
      expect(response.status).toBe(303);
    }
    const blocked = await billingApp.request(
      'https://alertlark.test/app/billing',
      {
        method: 'POST',
        headers: { cookie: user.cookie, 'content-type': 'application/x-www-form-urlencoded' },
        body: 'plan=starter',
      },
      billingEnv,
    );
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get('retry-after'))).toBeGreaterThan(0);
    expect(callCount).toBe(8);
    const orders = await env.DB.prepare('SELECT COUNT(*) AS total FROM orders WHERE user_id = ?')
      .bind(user.userId)
      .first<{ total: number }>();
    expect(orders?.total).toBe(8);
  });
});

describe('RL-04 API rate limit', () => {
  it('RL-04 returns a 429 JSON envelope after 60 API requests per user per minute', async () => {
    // Avoid a fixed-window rollover between the 60 requests and the 61st check.
    const remaining = 60000 - (Date.now() % 60000);
    if (remaining < 10000) await new Promise((resolve) => setTimeout(resolve, remaining + 100));
    const user = await seedUser('starter');
    for (let index = 0; index < 60; index += 1) {
      const response = await app.request(
        'https://alertlark.test/api/v1/monitors',
        { headers: { authorization: `Bearer ${user.apiKey}` } },
        makeEnv(),
      );
      expect(response.status).toBe(200);
    }
    const blocked = await app.request(
      'https://alertlark.test/api/v1/monitors',
      { headers: { authorization: `Bearer ${user.apiKey}` } },
      makeEnv(),
    );
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get('RateLimit-Limit')).toBe('60');
    expect(Number(blocked.headers.get('retry-after'))).toBeGreaterThan(0);
    const payload = (await blocked.json()) as { error: { code: string; message: string } };
    expect(payload.error.code).toBe('rate_limited');
    expect(typeof payload.error.message).toBe('string');

    const otherUser = await seedUser('starter');
    const allowed = await app.request(
      'https://alertlark.test/api/v1/monitors',
      { headers: { authorization: `Bearer ${otherUser.apiKey}` } },
      makeEnv(),
    );
    expect(allowed.status).toBe(200);
  });
});

describe('RL-05 distributed counter and RL-06 cleanup', () => {
  it('RL-05 shares the counter across separate app instances through D1', async () => {
    const firstApp = createApp();
    const secondApp = createApp();
    const ip = '203.0.113.9';
    const submit = (target: ReturnType<typeof createApp>, index: number) =>
      target.request(
        'https://alertlark.test/waitlist',
        {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'cf-connecting-ip': ip },
          body: JSON.stringify({
            email: `distributed_${index}@example.com`,
            role: 'developer',
            main_pain: 'Noise',
            willingness_to_pay: '$19',
            consent: true,
          }),
        },
        makeEnv(),
      );
    for (let index = 0; index < 5; index += 1) {
      expect((await submit(firstApp, index)).status).toBe(200);
    }
    for (let index = 5; index < 10; index += 1) {
      expect((await submit(secondApp, index)).status).toBe(200);
    }
    const blocked = await submit(firstApp, 10);
    expect(blocked.status).toBe(429);
  });

  it('RL-06 deletes expired buckets and keeps active ones', async () => {
    const now = 10_000_000;
    await consumeRateLimit(env.DB, 'waitlist', 'cleanup-active', now);
    await env.DB.prepare(
      'INSERT INTO rate_limits (bucket_key, window_start, count, expires_at) VALUES (?, ?, ?, ?)',
    )
      .bind('waitlist:cleanup-expired', 1, 1, now - 1)
      .run();
    const deleted = await cleanupRateLimits(env.DB, now);
    expect(deleted).toBe(1);
    const activeBucket = `waitlist:${await sha256Hex('waitlist:cleanup-active')}`;
    const rows = await env.DB.prepare(
      "SELECT bucket_key FROM rate_limits WHERE bucket_key IN (?, 'waitlist:cleanup-expired')",
    )
      .bind(activeBucket)
      .all<{ bucket_key: string }>();
    expect(rows.results.map((row) => row.bucket_key)).toEqual([activeBucket]);
    const raw = await env.DB.prepare(
      "SELECT COUNT(*) AS total FROM rate_limits WHERE bucket_key LIKE '%cleanup-active%'",
    ).first<{ total: number }>();
    expect(raw?.total).toBe(0);
  });

  it('RL-07 keeps legitimate users working within limits and isolates buckets by IP and user', async () => {
    // Waitlist: two different IPs can submit within the limit.
    for (const [index, ip] of ['203.0.113.20', '203.0.113.21'].entries()) {
      const response = await app.request(
        'https://alertlark.test/waitlist',
        {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'cf-connecting-ip': ip },
          body: JSON.stringify({
            email: `legit_${index}@example.com`,
            role: 'developer',
            main_pain: 'Noise',
            willingness_to_pay: '$19',
            consent: true,
          }),
        },
        makeEnv(),
      );
      expect(response.status).toBe(200);
    }

    // Login: a second IP keeps starting OAuth while the first stays under its own bucket.
    for (const ip of ['203.0.113.22', '203.0.113.23']) {
      const response = await app.request(
        'https://alertlark.test/auth/github',
        { headers: { 'cf-connecting-ip': ip } },
        makeEnv(),
      );
      expect(response.status).toBe(302);
    }

    // Avoid a fixed-window rollover between filling a bucket and checking it.
    const waitForFreshMinute = async () => {
      const remaining = 60000 - (Date.now() % 60000);
      if (remaining < 5000) await new Promise((resolve) => setTimeout(resolve, remaining + 100));
    };

    // API: exhausting one user's bucket does not block a second user.
    await waitForFreshMinute();
    const firstUser = await seedUser('starter');
    const secondUser = await seedUser('starter');
    for (let index = 0; index < 60; index += 1) {
      await consumeRateLimit(env.DB, 'api', firstUser.userId);
    }
    const blocked = await app.request(
      'https://alertlark.test/api/v1/monitors',
      { headers: { authorization: `Bearer ${firstUser.apiKey}` } },
      makeEnv(),
    );
    expect(blocked.status).toBe(429);
    const otherUserResponse = await app.request(
      'https://alertlark.test/api/v1/monitors',
      { headers: { authorization: `Bearer ${secondUser.apiKey}` } },
      makeEnv(),
    );
    expect(otherUserResponse.status).toBe(200);

    // Orders: exhausting one user's order bucket does not block another user.
    const billingFetcher: Fetcher = async (url) => {
      const callback = new URL(url).searchParams.get('callback');
      return new Response(
        JSON.stringify({
          address_in: `0x${crypto.randomUUID().replace(/-/g, '').padEnd(40, '0').slice(0, 40)}`,
          polygon_address_in: `0x${crypto.randomUUID().replace(/-/g, '').padEnd(40, '1').slice(0, 40)}`,
          callback_url: callback,
          ipn_token: 'test-ipn-token',
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    };
    const billingApp = createApp({ paygateFetcher: billingFetcher });
    const billingEnv = makeEnv({
      PAYMENTS_ENABLED: 'true',
      PAYGATE_API_ENDPOINT: 'https://api.paygate.test',
      PAYGATE_CHECKOUT_DOMAIN: 'https://checkout.paygate.test',
      PAYGATE_WALLET_ADDRESS: TEST_PAYGATE_WALLET,
      PAYGATE_PUBLIC_KEY: TEST_PAYGATE_PUBLIC_KEY_PEM,
    });
    await waitForFreshMinute();
    const firstBuyer = await seedUser('free');
    const secondBuyer = await seedUser('free');
    for (let index = 0; index < 8; index += 1) {
      await consumeRateLimit(env.DB, 'order', firstBuyer.userId);
    }
    const blockedOrder = await billingApp.request(
      'https://alertlark.test/app/billing',
      {
        method: 'POST',
        headers: { cookie: firstBuyer.cookie, 'content-type': 'application/x-www-form-urlencoded' },
        body: 'plan=starter',
      },
      billingEnv,
    );
    expect(blockedOrder.status).toBe(429);
    const otherBuyer = await billingApp.request(
      'https://alertlark.test/app/billing',
      {
        method: 'POST',
        headers: {
          cookie: secondBuyer.cookie,
          'content-type': 'application/x-www-form-urlencoded',
        },
        body: 'plan=starter',
      },
      billingEnv,
    );
    expect(otherBuyer.status).toBe(303);
  });
});

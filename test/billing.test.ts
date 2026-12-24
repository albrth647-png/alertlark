import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { createMonitor } from '../src/modules/monitors/service';
import { sha256Hex } from '../src/modules/auth/tokens';
import { SESSION_COOKIE } from '../src/modules/auth/session';
import { expirePlans, purgeExpiredData } from '../src/modules/billing/service';
import type { Fetcher } from '../src/modules/checker/fetch';
import type { Env } from '../src/modules/shared/env';
import {
  signPayGateUrl,
  TEST_PAYGATE_PUBLIC_KEY_PEM,
  TEST_PAYGATE_WALLET,
} from './paygate-fixtures';

let paygateCallCount = 0;
const paygateCalls: string[] = [];
const paygateFetcher: Fetcher = async (url) => {
  paygateCalls.push(url);
  paygateCallCount += 1;
  const addressByte = (paygateCallCount + 1).toString(16).padStart(2, '0').slice(-2);
  const polygonByte = (paygateCallCount + 64).toString(16).padStart(2, '0').slice(-2);
  return new Response(
    JSON.stringify({
      address_in: `0x${addressByte.repeat(20)}`,
      polygon_address_in: `0x${polygonByte.repeat(20)}`,
      callback_url: new URL(url).searchParams.get('callback'),
      ipn_token: 'test-ipn-token',
    }),
    { status: 200, headers: { 'content-type': 'application/json' } },
  );
};

function makeEnv(overrides: Partial<Env> = {}): Env {
  return {
    DB: env.DB,
    GITHUB_CLIENT_ID: 'test-client-id',
    GITHUB_CLIENT_SECRET: 'test-client-secret',
    APP_URL: 'https://alertlark.test',
    BETA_MODE: 'false',
    ADMIN_TOKEN: 'admin-secret',
    PAYMENTS_ENABLED: 'true',
    PAYGATE_API_ENDPOINT: 'https://api.paygate.test',
    PAYGATE_CHECKOUT_DOMAIN: 'https://checkout.paygate.test',
    PAYGATE_WALLET_ADDRESS: TEST_PAYGATE_WALLET,
    PAYGATE_PUBLIC_KEY: TEST_PAYGATE_PUBLIC_KEY_PEM,
    ...overrides,
  };
}

const VALID_TX_HASH = `0x${'ab'.repeat(32)}`;
const SECOND_TX_HASH = `0x${'cd'.repeat(32)}`;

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

const app = createApp({ paygateFetcher });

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
});

describe('BILL-01 payments disabled', () => {
  it('BILL-01 hides billing when payments disabled', async () => {
    const user = await seedUser('free');
    const response = await app.request(
      'https://alertlark.test/app/billing',
      { headers: { cookie: user.cookie } },
      makeEnv({ PAYMENTS_ENABLED: 'false' }),
    );
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain('Payments are disabled');
    // create order should fail
    const create = await app.request(
      'https://alertlark.test/app/billing',
      {
        method: 'POST',
        headers: { cookie: user.cookie, 'content-type': 'application/x-www-form-urlencoded' },
        body: 'plan=starter',
      },
      makeEnv({ PAYMENTS_ENABLED: 'false' }),
    );
    expect(create.status).toBe(400);
  });
});

describe('BILL-02 and BILL-03 create order', () => {
  it('BILL-02 creates a pending order', async () => {
    const user = await seedUser('free');
    const response = await app.request(
      'https://alertlark.test/app/billing',
      {
        method: 'POST',
        headers: { cookie: user.cookie, 'content-type': 'application/x-www-form-urlencoded' },
        body: 'plan=starter',
      },
      makeEnv(),
    );
    expect(response.status).toBe(303);
    const row = await env.DB.prepare(
      'SELECT id, status, plan, amount_usd_cents, checkout_url, provider_order_id FROM orders WHERE user_id = ?',
    )
      .bind(user.userId)
      .first<{
        id: string;
        status: string;
        plan: string;
        amount_usd_cents: number;
        checkout_url: string;
        provider_order_id: string | null;
      }>();
    expect(row?.status).toBe('pending');
    expect(row?.plan).toBe('starter');
    expect(row?.amount_usd_cents).toBe(1900);
    expect(row?.provider_order_id).toMatch(/^0x[a-f0-9]{40}$/);
    const checkout = new URL(row!.checkout_url!);
    expect(checkout.origin).toBe('https://checkout.paygate.test');
    expect(checkout.pathname).toBe('/pay.php');
    expect(checkout.searchParams.get('address')).toMatch(/^0x[a-f0-9]{40}$/);
    expect(checkout.searchParams.get('amount')).toBe('19.00');
    expect(checkout.searchParams.get('currency')).toBe('USD');
    expect(checkout.searchParams.get('domain')).toBe('checkout.paygate.test');
    expect(checkout.searchParams.get('email')).toContain('@example.com');

    const walletCall = new URL(paygateCalls.at(-1)!);
    expect(`${walletCall.origin}${walletCall.pathname}`).toBe(
      'https://api.paygate.test/control/wallet.php',
    );
    expect(walletCall.searchParams.get('address')).toBe(TEST_PAYGATE_WALLET);
    expect(walletCall.searchParams.get('callback')).toBe(
      `https://alertlark.test/billing/paygate/callback?order_id=${encodeURIComponent(row!.id)}`,
    );
  });

  it('BILL-03 billing page shows checkout link', async () => {
    const user = await seedUser('free');
    await app.request(
      'https://alertlark.test/app/billing',
      {
        method: 'POST',
        headers: { cookie: user.cookie, 'content-type': 'application/x-www-form-urlencoded' },
        body: 'plan=starter',
      },
      makeEnv(),
    );
    const response = await app.request(
      'https://alertlark.test/app/billing',
      { headers: { cookie: user.cookie } },
      makeEnv(),
    );
    const html = await response.text();
    expect(html).toContain('Open checkout');
  });
});

describe('BILL-04 and BILL-05 activation', () => {
  it('BILL-04 activates an order', async () => {
    const user = await seedUser('free');
    await app.request(
      'https://alertlark.test/app/billing',
      {
        method: 'POST',
        headers: { cookie: user.cookie, 'content-type': 'application/x-www-form-urlencoded' },
        body: 'plan=starter',
      },
      makeEnv(),
    );
    const order = await env.DB.prepare('SELECT id FROM orders WHERE user_id = ?')
      .bind(user.userId)
      .first<{ id: string }>();
    const response = await app.request(
      `https://alertlark.test/api/v1/admin/orders/${order!.id}/activate`,
      {
        method: 'POST',
        headers: { 'x-admin-token': 'admin-secret', 'content-type': 'application/json' },
        body: JSON.stringify({ tx_hash: VALID_TX_HASH }),
      },
      makeEnv(),
    );
    expect(response.status).toBe(200);
    const plan = await env.DB.prepare('SELECT plan, plan_expires_at FROM users WHERE id = ?')
      .bind(user.userId)
      .first<{ plan: string; plan_expires_at: number }>();
    expect(plan?.plan).toBe('starter');
    expect(plan?.plan_expires_at).toBeGreaterThan(Date.now());
  });

  it('BILL-05 rejects double activation', async () => {
    const user = await seedUser('free');
    await app.request(
      'https://alertlark.test/app/billing',
      {
        method: 'POST',
        headers: { cookie: user.cookie, 'content-type': 'application/x-www-form-urlencoded' },
        body: 'plan=starter',
      },
      makeEnv(),
    );
    const order = await env.DB.prepare('SELECT id FROM orders WHERE user_id = ?')
      .bind(user.userId)
      .first<{ id: string }>();
    await app.request(
      `https://alertlark.test/api/v1/admin/orders/${order!.id}/activate`,
      {
        method: 'POST',
        headers: { 'x-admin-token': 'admin-secret', 'content-type': 'application/json' },
        body: JSON.stringify({ tx_hash: VALID_TX_HASH }),
      },
      makeEnv(),
    );
    const second = await app.request(
      `https://alertlark.test/api/v1/admin/orders/${order!.id}/activate`,
      {
        method: 'POST',
        headers: { 'x-admin-token': 'admin-secret', 'content-type': 'application/json' },
        body: JSON.stringify({ tx_hash: SECOND_TX_HASH }),
      },
      makeEnv(),
    );
    expect(second.status).toBe(409);
  });
});

describe('BILL-11 and BILL-12 PayGate callback verification', () => {
  async function createProOrder(
    user: SeededUser,
  ): Promise<{ id: string; provider_order_id: string }> {
    await app.request(
      'https://alertlark.test/app/billing',
      {
        method: 'POST',
        headers: { cookie: user.cookie, 'content-type': 'application/x-www-form-urlencoded' },
        body: 'plan=pro',
      },
      makeEnv(),
    );
    const order = await env.DB.prepare('SELECT id, provider_order_id FROM orders WHERE user_id = ?')
      .bind(user.userId)
      .first<{ id: string; provider_order_id: string }>();
    expect(order).not.toBeNull();
    return order!;
  }

  function callbackUrl(order: { id: string; provider_order_id: string }): string {
    const query = new URLSearchParams({
      order_id: order.id,
      value_coin: '49.00',
      coin: 'usdc',
      txid_in: VALID_TX_HASH,
      txid_out: SECOND_TX_HASH,
      address_in: order.provider_order_id,
      value_forwarded_coin: '48.50',
    });
    return `https://alertlark.test/billing/paygate/callback?${query.toString()}`;
  }

  it('BILL-11 marks callback_received only with a valid RSA signature and never activates', async () => {
    const user = await seedUser('free');
    const order = await createProOrder(user);
    const url = callbackUrl(order);
    const signature = await signPayGateUrl(url);
    const response = await app.request(
      url,
      { headers: { 'x-paygate-signature': signature, 'x-paygate-key-id': 'v1' } },
      makeEnv(),
    );
    expect(response.status).toBe(200);
    const row = await env.DB.prepare('SELECT status FROM orders WHERE id = ?')
      .bind(order.id)
      .first<{ status: string }>();
    expect(row?.status).toBe('callback_received');
    const userRow = await env.DB.prepare('SELECT plan FROM users WHERE id = ?')
      .bind(user.userId)
      .first<{ plan: string }>();
    expect(userRow?.plan).toBe('free');
    const audit = await env.DB.prepare(
      "SELECT action FROM audit_logs WHERE target_id = ? AND action = 'order.callback_received'",
    )
      .bind(order.id)
      .first<{ action: string }>();
    expect(audit?.action).toBe('order.callback_received');
  });

  it('BILL-12 rejects invalid signatures, missing key ids and mismatched addresses', async () => {
    const user = await seedUser('free');
    const order = await createProOrder(user);
    const url = callbackUrl(order);
    const signature = await signPayGateUrl(url);

    const badSignature = await app.request(
      url,
      { headers: { 'x-paygate-signature': 'AAAA', 'x-paygate-key-id': 'v1' } },
      makeEnv(),
    );
    expect(badSignature.status).toBe(403);

    const badKeyId = await app.request(
      url,
      { headers: { 'x-paygate-signature': signature, 'x-paygate-key-id': 'v2' } },
      makeEnv(),
    );
    expect(badKeyId.status).toBe(403);

    const tamperedUrl = `${url}&extra=tampered`;
    const tampered = await app.request(
      tamperedUrl,
      { headers: { 'x-paygate-signature': signature, 'x-paygate-key-id': 'v1' } },
      makeEnv(),
    );
    expect(tampered.status).toBe(403);

    const mismatchUrl = callbackUrl({
      id: order.id,
      provider_order_id: `0x${'99'.repeat(20)}`,
    });
    const mismatchSignature = await signPayGateUrl(mismatchUrl);
    const mismatch = await app.request(
      mismatchUrl,
      { headers: { 'x-paygate-signature': mismatchSignature, 'x-paygate-key-id': 'v1' } },
      makeEnv(),
    );
    expect(mismatch.status).toBe(400);

    const row = await env.DB.prepare('SELECT status FROM orders WHERE id = ?')
      .bind(order.id)
      .first<{ status: string }>();
    expect(row?.status).toBe('pending');
    const userRow = await env.DB.prepare('SELECT plan FROM users WHERE id = ?')
      .bind(user.userId)
      .first<{ plan: string }>();
    expect(userRow?.plan).toBe('free');
  });

  it('BILL-13 rejects invalid transaction hashes during activation', async () => {
    const user = await seedUser('free');
    const order = await createProOrder(user);
    const response = await app.request(
      `https://alertlark.test/api/v1/admin/orders/${order.id}/activate`,
      {
        method: 'POST',
        headers: { 'x-admin-token': 'admin-secret', 'content-type': 'application/json' },
        body: JSON.stringify({ tx_hash: '0xabc' }),
      },
      makeEnv(),
    );
    expect(response.status).toBe(400);
    const row = await env.DB.prepare('SELECT status FROM orders WHERE id = ?')
      .bind(order.id)
      .first<{ status: string }>();
    expect(row?.status).toBe('pending');
  });

  it('BILL-14 handles duplicate and post-payment callbacks idempotently', async () => {
    const user = await seedUser('free');
    const order = await createProOrder(user);
    const url = callbackUrl(order);
    const signature = await signPayGateUrl(url);
    const headers = { 'x-paygate-signature': signature, 'x-paygate-key-id': 'v1' };

    const first = await app.request(url, { headers }, makeEnv());
    expect(first.status).toBe(200);
    const duplicate = await app.request(url, { headers }, makeEnv());
    expect(duplicate.status).toBe(200);
    const callbackAuditCount = await env.DB.prepare(
      "SELECT COUNT(*) AS total FROM audit_logs WHERE target_id = ? AND action = 'order.callback_received'",
    )
      .bind(order.id)
      .first<{ total: number }>();
    expect(callbackAuditCount?.total).toBe(1);

    const activate = await app.request(
      `https://alertlark.test/api/v1/admin/orders/${order.id}/activate`,
      {
        method: 'POST',
        headers: { 'x-admin-token': 'admin-secret', 'content-type': 'application/json' },
        body: JSON.stringify({ tx_hash: VALID_TX_HASH }),
      },
      makeEnv(),
    );
    expect(activate.status).toBe(200);
    const postPaid = await app.request(url, { headers }, makeEnv());
    expect(postPaid.status).toBe(200);
    const row = await env.DB.prepare('SELECT status, tx_hash FROM orders WHERE id = ?')
      .bind(order.id)
      .first<{ status: string; tx_hash: string }>();
    expect(row?.status).toBe('paid');
    expect(row?.tx_hash).toBe(VALID_TX_HASH);
    const userRow = await env.DB.prepare('SELECT plan FROM users WHERE id = ?')
      .bind(user.userId)
      .first<{ plan: string }>();
    expect(userRow?.plan).toBe('pro');
    const secondCount = await env.DB.prepare(
      "SELECT COUNT(*) AS total FROM audit_logs WHERE target_id = ? AND action = 'order.callback_received'",
    )
      .bind(order.id)
      .first<{ total: number }>();
    expect(secondCount?.total).toBe(1);
  });

  it('BILL-15 rejects unknown orders and missing order ids after signature verification', async () => {
    const user = await seedUser('free');
    const order = await createProOrder(user);

    const unknownUrl = callbackUrl(order).replace(order.id, 'ord_unknown');
    const unknown = await app.request(
      unknownUrl,
      {
        headers: {
          'x-paygate-signature': await signPayGateUrl(unknownUrl),
          'x-paygate-key-id': 'v1',
        },
      },
      makeEnv(),
    );
    expect(unknown.status).toBe(404);

    const missingIdUrl =
      'https://alertlark.test/billing/paygate/callback?value_coin=49.00&coin=usdc';
    const missing = await app.request(
      missingIdUrl,
      {
        headers: {
          'x-paygate-signature': await signPayGateUrl(missingIdUrl),
          'x-paygate-key-id': 'v1',
        },
      },
      makeEnv(),
    );
    expect(missing.status).toBe(400);

    const row = await env.DB.prepare('SELECT status FROM orders WHERE id = ?')
      .bind(order.id)
      .first<{ status: string }>();
    expect(row?.status).toBe('pending');
  });
});

describe('BILL-06 expiry', () => {
  it('BILL-06 expires plan and pauses monitors', async () => {
    const user = await seedUser('starter');
    // create 3 monitors
    for (let i = 0; i < 3; i += 1) {
      await createMonitor(
        env.DB,
        user.userId,
        'starter',
        {
          name: `M${i}`,
          url: 'https://example.com/page',
          selector: null,
          client_label: null,
          interval_minutes: 60,
          webhook_url: 'https://hooks.example/alertlark',
          verify_enabled: 0,
          verify_delay_seconds: 30,
        },
        Date.now(),
      );
    }
    await env.DB.prepare('UPDATE users SET plan_expires_at = ? WHERE id = ?')
      .bind(Date.now() - 1000, user.userId)
      .run();
    const result = await expirePlans(env.DB, Date.now());
    expect(result.expiredUsers).toBe(1);
    const plan = await env.DB.prepare('SELECT plan FROM users WHERE id = ?')
      .bind(user.userId)
      .first<{ plan: string }>();
    expect(plan?.plan).toBe('free');
    const active = await env.DB.prepare(
      'SELECT COUNT(*) AS c FROM monitors WHERE user_id = ? AND active = 1',
    )
      .bind(user.userId)
      .first<{ c: number }>();
    expect(active?.c).toBe(2);
  });
});

describe('BILL-07 and BILL-08 purge', () => {
  it('BILL-07 purges old events', async () => {
    const user = await seedUser('free');
    const monitor = await createMonitor(
      env.DB,
      user.userId,
      'free',
      {
        name: 'M',
        url: 'https://example.com/page',
        selector: null,
        client_label: null,
        interval_minutes: 360,
        webhook_url: 'https://hooks.example/alertlark',
        verify_enabled: 0,
        verify_delay_seconds: 30,
      },
      Date.now(),
    );
    const old = Date.now() - 30 * 24 * 60 * 60 * 1000;
    await env.DB.prepare(
      "INSERT INTO events (id, monitor_id, type, diff, status, attempts, created_at) VALUES (?, ?, 'change.detected', 'x', 'delivered', 0, ?)",
    )
      .bind(`evt_${crypto.randomUUID()}`, monitor.id, old)
      .run();
    await purgeExpiredData(env.DB, Date.now());
    const count = await env.DB.prepare('SELECT COUNT(*) AS c FROM events WHERE monitor_id = ?')
      .bind(monitor.id)
      .first<{ c: number }>();
    expect(count?.c).toBe(0);
  });

  it('BILL-08 preserves baseline snapshot', async () => {
    const user = await seedUser('free');
    const now = Date.now();
    const monitor = await createMonitor(
      env.DB,
      user.userId,
      'free',
      {
        name: 'M',
        url: 'https://example.com/page',
        selector: null,
        client_label: null,
        interval_minutes: 360,
        webhook_url: 'https://hooks.example/alertlark',
        verify_enabled: 0,
        verify_delay_seconds: 30,
      },
      now,
    );
    const old = now - 30 * 24 * 60 * 60 * 1000;
    const snapId = `snap_${crypto.randomUUID()}`;
    await env.DB.prepare(
      "INSERT INTO snapshots (id, monitor_id, kind, reason, content, content_hash, raw_content, raw_content_hash, captured_at) VALUES (?, ?, 'baseline', 'initial', 'x', 'h', 'x', 'h', ?)",
    )
      .bind(snapId, monitor.id, old)
      .run();
    await env.DB.prepare('UPDATE monitors SET baseline_snapshot_id = ? WHERE id = ?')
      .bind(snapId, monitor.id)
      .run();
    await purgeExpiredData(env.DB, now);
    const row = await env.DB.prepare('SELECT id FROM snapshots WHERE id = ?')
      .bind(snapId)
      .first<{ id: string }>();
    expect(row?.id).toBe(snapId);
  });
});

describe('BILL-09 playbooks', () => {
  it('BILL-09 lists playbooks', async () => {
    const user = await seedUser('free');
    const response = await app.request(
      'https://alertlark.test/app/playbooks',
      { headers: { cookie: user.cookie } },
      makeEnv(),
    );
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain('Starter playbooks');
    expect(html).toContain('Client Critical Pages');
  });
});

describe('BILL-10 retention alignment', () => {
  it('BILL-10 purges resolved candidates after 7 days and keeps recent ones', async () => {
    const user = await seedUser('free');
    const monitor = await createMonitor(
      env.DB,
      user.userId,
      'free',
      {
        name: 'Retention',
        url: 'https://example.com/page',
        selector: null,
        client_label: null,
        interval_minutes: 360,
        webhook_url: 'https://hooks.example/alertlark',
        verify_enabled: 0,
        verify_delay_seconds: 30,
      },
      Date.now(),
    );
    const now = Date.now();
    const oldCreated = now - 30 * 24 * 60 * 60 * 1000;
    const oldResolved = now - 8 * 24 * 60 * 60 * 1000;
    const recentResolved = now - 2 * 24 * 60 * 60 * 1000;
    const insertCandidate = async (id: string, resolvedAt: number) => {
      await env.DB.prepare(
        `INSERT INTO change_candidates (
           id, monitor_id, candidate_content, candidate_hash, candidate_raw_content,
           candidate_raw_hash, diff, detected_at, verify_after, status, verify_attempts,
           resolved_at, created_at
         ) VALUES (?, ?, 'a', 'h', 'a', 'h', 'd', ?, ?, 'transient', 1, ?, ?)`,
      )
        .bind(id, monitor.id, oldCreated, oldCreated, resolvedAt, oldCreated)
        .run();
    };
    await insertCandidate('cand_old', oldResolved);
    await insertCandidate('cand_recent', recentResolved);
    await purgeExpiredData(env.DB, now);
    const rows = await env.DB.prepare(
      'SELECT id FROM change_candidates WHERE monitor_id = ? ORDER BY id',
    )
      .bind(monitor.id)
      .all<{ id: string }>();
    expect(rows.results.map((row) => row.id)).toEqual(['cand_recent']);
  });

  it('BILL-10 applies session, API key and waitlist retention windows', async () => {
    const user = await seedUser('free');
    const now = Date.now();
    const day = 24 * 60 * 60 * 1000;
    const userId = user.userId;
    const insertSession = async (id: string, expiresAt: number, revokedAt: number | null) => {
      await env.DB.prepare(
        'INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at, revoked_at) VALUES (?, ?, ?, ?, ?, ?)',
      )
        .bind(id, userId, `hash_${id}`, expiresAt, now - 40 * day, revokedAt)
        .run();
    };
    await insertSession('ses_expired_recent', now - 2 * day, null);
    await insertSession('ses_revoked_old', now + day, now - 8 * day);
    await env.DB.prepare(
      'INSERT INTO api_keys (id, user_id, prefix, key_hash, label, created_at, revoked_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    )
      .bind(
        'key_revoked_recent',
        userId,
        'al_live_',
        `kh_${crypto.randomUUID()}`,
        null,
        now - 40 * day,
        now - 10 * day,
      )
      .run();
    await env.DB.prepare(
      'INSERT INTO api_keys (id, user_id, prefix, key_hash, label, created_at, revoked_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    )
      .bind(
        'key_revoked_old',
        userId,
        'al_live_',
        `kh_${crypto.randomUUID()}`,
        null,
        now - 50 * day,
        now - 31 * day,
      )
      .run();
    await env.DB.prepare(
      'INSERT INTO waitlist (id, email, role, main_pain, willingness_to_pay, consent_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    )
      .bind(
        `wl_${crypto.randomUUID()}`,
        `old_${crypto.randomUUID()}@example.com`,
        'agency',
        'pain',
        '$19',
        now - 100 * day,
        now - 100 * day,
      )
      .run();
    await env.DB.prepare(
      'INSERT INTO waitlist (id, email, role, main_pain, willingness_to_pay, consent_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    )
      .bind(
        `wl_${crypto.randomUUID()}`,
        `new_${crypto.randomUUID()}@example.com`,
        'agency',
        'pain',
        '$19',
        now - day,
        now - day,
      )
      .run();

    await purgeExpiredData(env.DB, now);

    const sessions = await env.DB.prepare('SELECT id FROM sessions WHERE user_id = ? ORDER BY id')
      .bind(userId)
      .all<{ id: string }>();
    expect(sessions.results.map((row) => row.id)).toContain('ses_expired_recent');
    expect(sessions.results.map((row) => row.id)).not.toContain('ses_revoked_old');

    const keys = await env.DB.prepare('SELECT id FROM api_keys WHERE user_id = ? ORDER BY id')
      .bind(userId)
      .all<{ id: string }>();
    expect(keys.results.map((row) => row.id)).toContain('key_revoked_recent');
    expect(keys.results.map((row) => row.id)).not.toContain('key_revoked_old');

    const waitlist = await env.DB.prepare('SELECT COUNT(*) AS c FROM waitlist WHERE created_at < ?')
      .bind(now - 95 * day)
      .first<{ c: number }>();
    expect(waitlist?.c).toBe(0);
  });
});

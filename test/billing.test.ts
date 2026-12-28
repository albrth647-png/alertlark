import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { createMonitor } from '../src/modules/monitors/service';
import { sha256Hex } from '../src/modules/auth/tokens';
import { SESSION_COOKIE } from '../src/modules/auth/session';
import { expirePlans, purgeExpiredData } from '../src/modules/billing/service';
import { getPayGateConfig } from '../src/modules/billing/paygate';
import { reconcilePendingOrders } from '../src/modules/billing/reconcile';
import type { Fetcher } from '../src/modules/checker/fetch';
import type { Env } from '../src/modules/shared/env';
import {
  generatePayGateTestKeyPair,
  signPayGateUrl,
  signPayGateUrlWithKey,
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
  paygateCallCount = 0;
  paygateCalls.length = 0;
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
      'SELECT id, status, plan, amount_usd_cents, checkout_url, provider_order_id, ipn_token FROM orders WHERE user_id = ?',
    )
      .bind(user.userId)
      .first<{
        id: string;
        status: string;
        plan: string;
        amount_usd_cents: number;
        checkout_url: string;
        provider_order_id: string | null;
        ipn_token: string | null;
      }>();
    expect(row?.status).toBe('pending');
    expect(row?.plan).toBe('starter');
    expect(row?.amount_usd_cents).toBe(1900);
    expect(row?.provider_order_id).toMatch(/^0x[a-f0-9]{40}$/);
    expect(row?.ipn_token).toBe('test-ipn-token');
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

describe('BILL-04 and BILL-05 automatic activation', () => {
  async function createAndCallback(
    plan: 'starter' | 'pro',
    txHash: string,
  ): Promise<{ userId: string; orderId: string }> {
    const user = await seedUser('free');
    await app.request(
      'https://alertlark.test/app/billing',
      {
        method: 'POST',
        headers: { cookie: user.cookie, 'content-type': 'application/x-www-form-urlencoded' },
        body: `plan=${plan}`,
      },
      makeEnv(),
    );
    const order = await env.DB.prepare('SELECT id, provider_order_id FROM orders WHERE user_id = ?')
      .bind(user.userId)
      .first<{ id: string; provider_order_id: string }>();
    const query = new URLSearchParams({
      order_id: order!.id,
      value_coin: plan === 'pro' ? '49.00' : '19.00',
      coin: 'polygon_usdc',
      txid_in: txHash,
      txid_out: SECOND_TX_HASH,
      address_in: order!.provider_order_id,
      value_forwarded_coin: plan === 'pro' ? '48.50' : '18.90',
      address_out: JSON.stringify({ [TEST_PAYGATE_WALLET]: '0.9850' }),
    });
    const url = `https://alertlark.test/billing/paygate/callback?${query.toString()}`;
    const response = await app.request(
      url,
      {
        headers: {
          'x-paygate-signature': await signPayGateUrl(url),
          'x-paygate-key-id': 'v1',
        },
      },
      makeEnv(),
    );
    expect(response.status).toBe(200);
    return { userId: user.userId, orderId: order!.id };
  }

  it('BILL-04 activates an order automatically from a verified signed callback', async () => {
    const { userId, orderId } = await createAndCallback('starter', VALID_TX_HASH);
    const order = await env.DB.prepare(
      'SELECT status, tx_hash, paid_at, expires_at FROM orders WHERE id = ?',
    )
      .bind(orderId)
      .first<{
        status: string;
        tx_hash: string;
        paid_at: number;
        expires_at: number;
      }>();
    expect(order?.status).toBe('paid');
    expect(order?.tx_hash).toBe(VALID_TX_HASH);
    expect(order?.paid_at).toBeGreaterThan(0);
    expect(order?.expires_at).toBeGreaterThan(order!.paid_at);
    const plan = await env.DB.prepare('SELECT plan, plan_expires_at FROM users WHERE id = ?')
      .bind(userId)
      .first<{ plan: string; plan_expires_at: number }>();
    expect(plan?.plan).toBe('starter');
    expect(plan?.plan_expires_at).toBe(order?.expires_at);
    const audits = await env.DB.prepare(
      "SELECT action, actor_type FROM audit_logs WHERE target_id IN (?, ?) AND action IN ('order.activate', 'plan.change', 'order.callback_received') ORDER BY action",
    )
      .bind(orderId, userId)
      .all<{ action: string; actor_type: string }>();
    expect(audits.results.map((row) => row.action)).toEqual([
      'order.activate',
      'order.callback_received',
      'plan.change',
    ]);
    expect(audits.results.every((row) => row.actor_type === 'system')).toBe(true);
  });

  it('BILL-05 duplicate activation is idempotent and never extends twice', async () => {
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
    const order = await env.DB.prepare('SELECT id, provider_order_id FROM orders WHERE user_id = ?')
      .bind(user.userId)
      .first<{ id: string; provider_order_id: string }>();
    const query = new URLSearchParams({
      order_id: order!.id,
      value_coin: '19.00',
      coin: 'polygon_usdc',
      txid_in: VALID_TX_HASH,
      txid_out: SECOND_TX_HASH,
      address_in: order!.provider_order_id,
      value_forwarded_coin: '18.90',
    });
    const url = `https://alertlark.test/billing/paygate/callback?${query.toString()}`;
    const headers = { 'x-paygate-signature': await signPayGateUrl(url), 'x-paygate-key-id': 'v1' };
    const first = await app.request(url, { headers }, makeEnv());
    expect(first.status).toBe(200);
    const afterFirst = await env.DB.prepare('SELECT plan, plan_expires_at FROM users WHERE id = ?')
      .bind(user.userId)
      .first<{ plan: string; plan_expires_at: number }>();
    const duplicate = await app.request(url, { headers }, makeEnv());
    expect(duplicate.status).toBe(200);
    const afterSecond = await env.DB.prepare('SELECT plan, plan_expires_at FROM users WHERE id = ?')
      .bind(user.userId)
      .first<{ plan: string; plan_expires_at: number }>();
    expect(afterSecond?.plan).toBe('starter');
    expect(afterSecond?.plan_expires_at).toBe(afterFirst?.plan_expires_at);
    const activated = await env.DB.prepare(
      "SELECT COUNT(*) AS total FROM audit_logs WHERE target_id = ? AND action = 'order.activate'",
    )
      .bind(order!.id)
      .first<{ total: number }>();
    expect(activated?.total).toBe(1);
    const planChanges = await env.DB.prepare(
      "SELECT COUNT(*) AS total FROM audit_logs WHERE target_id = ? AND action = 'plan.change'",
    )
      .bind(user.userId)
      .first<{ total: number }>();
    expect(planChanges?.total).toBe(1);
  });
});

describe('BILL-11 to BILL-21 hosted payment verification and subscription lifecycle', () => {
  const PLAN_MS = 30 * 24 * 60 * 60 * 1000;
  const THIRD_TX_HASH = `0x${'ef'.repeat(32)}`;

  interface TestOrder {
    id: string;
    provider_order_id: string;
  }

  async function createPlanOrder(
    user: SeededUser,
    plan: 'starter' | 'pro',
    envOverrides: Partial<Env> = {},
  ): Promise<TestOrder> {
    const response = await app.request(
      'https://alertlark.test/app/billing',
      {
        method: 'POST',
        headers: { cookie: user.cookie, 'content-type': 'application/x-www-form-urlencoded' },
        body: `plan=${plan}`,
      },
      makeEnv(envOverrides),
    );
    expect(response.status).toBe(303);
    const order = await env.DB.prepare(
      'SELECT id, provider_order_id FROM orders WHERE user_id = ? ORDER BY rowid DESC LIMIT 1',
    )
      .bind(user.userId)
      .first<TestOrder>();
    expect(order).not.toBeNull();
    return order!;
  }

  function buildCallbackUrl(order: TestOrder, overrides: Record<string, string> = {}): string {
    const params = new URLSearchParams({
      order_id: order.id,
      value_coin: '19.00',
      coin: 'polygon_usdc',
      txid_in: VALID_TX_HASH,
      txid_out: SECOND_TX_HASH,
      address_in: order.provider_order_id,
      value_forwarded_coin: '18.80',
      address_out: JSON.stringify({ [TEST_PAYGATE_WALLET]: '0.9900' }),
      ...overrides,
    });
    return `https://alertlark.test/billing/paygate/callback?${params.toString()}`;
  }

  async function sendCallback(
    url: string,
    options: { signature?: string; keyId?: string | null; envOverrides?: Partial<Env> } = {},
  ): Promise<Response> {
    const headers: Record<string, string> = {};
    headers['x-paygate-signature'] = options.signature ?? (await signPayGateUrl(url));
    if (options.keyId !== null) headers['x-paygate-key-id'] = options.keyId ?? 'v1';
    return app.request(url, { headers }, makeEnv(options.envOverrides));
  }

  async function readPlan(userId: string): Promise<{ plan: string; plan_expires_at: number }> {
    const row = await env.DB.prepare('SELECT plan, plan_expires_at FROM users WHERE id = ?')
      .bind(userId)
      .first<{ plan: string; plan_expires_at: number }>();
    expect(row).not.toBeNull();
    return row!;
  }

  async function auditMetadata(
    targetId: string,
    action: string,
  ): Promise<Array<Record<string, unknown>>> {
    const rows = await env.DB.prepare(
      'SELECT metadata FROM audit_logs WHERE target_id = ? AND action = ? ORDER BY created_at ASC',
    )
      .bind(targetId, action)
      .all<{ metadata: string }>();
    return rows.results.map((row) => JSON.parse(row.metadata) as Record<string, unknown>);
  }

  it('BILL-11 activates automatically from a valid signed callback with card settlement tolerance and stored proof fields', async () => {
    const user = await seedUser('free');
    const order = await createPlanOrder(user, 'pro');
    const addressOut = JSON.stringify({ [TEST_PAYGATE_WALLET]: '0.9900' });
    const response = await sendCallback(
      buildCallbackUrl(order, {
        value_coin: '29.40',
        value_forwarded_coin: '29.00',
        address_out: addressOut,
      }),
    );
    expect(response.status).toBe(200);
    expect(await response.text()).toBe('ok');

    const row = await env.DB.prepare(
      'SELECT status, tx_hash, paid_at, expires_at FROM orders WHERE id = ?',
    )
      .bind(order.id)
      .first<{ status: string; tx_hash: string; paid_at: number; expires_at: number }>();
    expect(row?.status).toBe('paid');
    expect(row?.tx_hash).toBe(VALID_TX_HASH);
    expect(row!.expires_at - row!.paid_at).toBe(PLAN_MS);

    const plan = await readPlan(user.userId);
    expect(plan.plan).toBe('pro');
    expect(plan.plan_expires_at).toBe(row?.expires_at);

    const metadata = await auditMetadata(order.id, 'order.callback_received');
    expect(metadata).toHaveLength(1);
    expect(metadata[0]).toMatchObject({
      source: 'callback',
      value_coin: '29.40',
      coin: 'polygon_usdc',
      txid_in: VALID_TX_HASH,
      txid_out: SECOND_TX_HASH,
      address_in: order.provider_order_id,
      value_forwarded_coin: '29.00',
      address_out: addressOut,
      provider_order_id: order.provider_order_id,
    });
  });

  it('BILL-12 rejects invalid signatures, missing key ids, tampered query bytes and mismatched addresses', async () => {
    const user = await seedUser('free');
    const order = await createPlanOrder(user, 'pro');
    const url = buildCallbackUrl(order, { value_coin: '49.00' });
    const signature = await signPayGateUrl(url);

    const badSignature = await sendCallback(url, { signature: 'AAAA' });
    expect(badSignature.status).toBe(403);

    const missingSignature = await sendCallback(url, { signature: '', keyId: 'v1' });
    expect(missingSignature.status).toBe(403);

    const missingKeyId = await sendCallback(url, { keyId: null });
    expect(missingKeyId.status).toBe(403);

    const badKeyId = await sendCallback(url, { signature, keyId: 'v2' });
    expect(badKeyId.status).toBe(403);

    const tampered = await sendCallback(`${url}&extra=tampered`, { signature });
    expect(tampered.status).toBe(403);

    const mismatchUrl = buildCallbackUrl(
      { id: order.id, provider_order_id: `0x${'99'.repeat(20)}` },
      { value_coin: '49.00' },
    );
    const mismatch = await sendCallback(mismatchUrl);
    expect(mismatch.status).toBe(400);

    const row = await env.DB.prepare('SELECT status FROM orders WHERE id = ?')
      .bind(order.id)
      .first<{ status: string }>();
    expect(row?.status).toBe('pending');
    const plan = await readPlan(user.userId);
    expect(plan.plan).toBe('free');
  });

  it('BILL-13 rejects invalid tx hashes, unsupported coins and insufficient amounts; manual activation endpoints are gone', async () => {
    const user = await seedUser('free');
    const order = await createPlanOrder(user, 'pro');

    const invalidTx = await sendCallback(buildCallbackUrl(order, { txid_in: '0xabc' }));
    expect(invalidTx.status).toBe(400);

    const unsupportedCoin = await sendCallback(buildCallbackUrl(order, { coin: 'ethereum_usdc' }));
    expect(unsupportedCoin.status).toBe(422);

    const underpaid = await sendCallback(buildCallbackUrl(order, { value_coin: '29.39' }));
    expect(underpaid.status).toBe(422);

    const missingAmount = await sendCallback(buildCallbackUrl(order, { value_coin: '' }));
    expect(missingAmount.status).toBe(422);

    const legacyWeb = await app.request(
      `https://alertlark.test/admin/orders/${order.id}/activate`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: `tx_hash=${VALID_TX_HASH}`,
      },
      makeEnv(),
    );
    expect(legacyWeb.status).toBe(404);

    const legacyApi = await app.request(
      `https://alertlark.test/api/v1/admin/orders/${order.id}/activate`,
      {
        method: 'POST',
        headers: { 'x-admin-token': 'admin-secret', 'content-type': 'application/json' },
        body: JSON.stringify({ tx_hash: VALID_TX_HASH }),
      },
      makeEnv(),
    );
    expect(legacyApi.status).toBe(404);

    const row = await env.DB.prepare('SELECT status FROM orders WHERE id = ?')
      .bind(order.id)
      .first<{ status: string }>();
    expect(row?.status).toBe('pending');
    const plan = await readPlan(user.userId);
    expect(plan.plan).toBe('free');
    const rejected = await env.DB.prepare(
      "SELECT COUNT(*) AS total FROM audit_logs WHERE target_id = ? AND action = 'order.callback_rejected'",
    )
      .bind(order.id)
      .first<{ total: number }>();
    expect(rejected?.total).toBe(4);
  });

  it('BILL-14 handles duplicate callbacks idempotently and rejects a tx hash reused on another order', async () => {
    const userA = await seedUser('free');
    const orderA = await createPlanOrder(userA, 'starter');
    const urlA = buildCallbackUrl(orderA);
    expect((await sendCallback(urlA)).status).toBe(200);
    expect((await sendCallback(urlA)).status).toBe(200);
    const postPaid = await sendCallback(buildCallbackUrl(orderA, { txid_in: THIRD_TX_HASH }));
    expect(postPaid.status).toBe(200);

    const rowA = await env.DB.prepare('SELECT status, tx_hash FROM orders WHERE id = ?')
      .bind(orderA.id)
      .first<{ status: string; tx_hash: string }>();
    expect(rowA?.status).toBe('paid');
    expect(rowA?.tx_hash).toBe(VALID_TX_HASH);
    expect(await auditMetadata(orderA.id, 'order.activate')).toHaveLength(1);
    expect(await auditMetadata(userA.userId, 'plan.change')).toHaveLength(1);
    expect(await auditMetadata(orderA.id, 'order.callback_received')).toHaveLength(1);

    const userB = await seedUser('free');
    const orderB = await createPlanOrder(userB, 'starter');
    const reused = await sendCallback(buildCallbackUrl(orderB));
    expect(reused.status).toBe(409);
    const rowB = await env.DB.prepare('SELECT status, tx_hash FROM orders WHERE id = ?')
      .bind(orderB.id)
      .first<{ status: string; tx_hash: string | null }>();
    expect(rowB?.status).toBe('pending');
    expect(rowB?.tx_hash).toBeNull();
    expect((await readPlan(userB.userId)).plan).toBe('free');
    const rejected = await auditMetadata(orderB.id, 'order.callback_rejected');
    expect(rejected).toHaveLength(1);
    expect(rejected[0]).toMatchObject({ reason: 'duplicate_tx', txid_in: VALID_TX_HASH });
  });

  it('BILL-15 rejects unknown orders and missing order ids after signature verification', async () => {
    const user = await seedUser('free');
    const order = await createPlanOrder(user, 'pro');

    const unknownUrl = buildCallbackUrl({ ...order, id: 'ord_unknown' }, { value_coin: '49.00' });
    const unknown = await sendCallback(unknownUrl);
    expect(unknown.status).toBe(404);

    const missingIdUrl =
      'https://alertlark.test/billing/paygate/callback?value_coin=49.00&coin=polygon_usdc';
    const missing = await sendCallback(missingIdUrl);
    expect(missing.status).toBe(400);

    const row = await env.DB.prepare('SELECT status FROM orders WHERE id = ?')
      .bind(order.id)
      .first<{ status: string }>();
    expect(row?.status).toBe('pending');
  });

  it('BILL-16 renews an active period by extending from the current expiry by 30 days', async () => {
    const user = await seedUser('free');
    const firstOrder = await createPlanOrder(user, 'starter');
    expect((await sendCallback(buildCallbackUrl(firstOrder))).status).toBe(200);
    const firstPlan = await readPlan(user.userId);

    const secondOrder = await createPlanOrder(user, 'starter');
    expect(
      (await sendCallback(buildCallbackUrl(secondOrder, { txid_in: SECOND_TX_HASH }))).status,
    ).toBe(200);
    const secondPlan = await readPlan(user.userId);

    expect(secondPlan.plan).toBe('starter');
    expect(secondPlan.plan_expires_at - firstPlan.plan_expires_at).toBe(PLAN_MS);
    const changes = await auditMetadata(user.userId, 'plan.change');
    expect(changes.map((entry) => entry.extension_kind)).toEqual(['new', 'renewal']);
  });

  it('BILL-17 upgrades an active Starter period to Pro and adds 30 days from the current expiry', async () => {
    const now = Date.now();
    const existingExpiry = now + 5 * 24 * 60 * 60 * 1000;
    const user = await seedUser('starter');
    await env.DB.prepare('UPDATE users SET plan_expires_at = ? WHERE id = ?')
      .bind(existingExpiry, user.userId)
      .run();
    const order = await createPlanOrder(user, 'pro');
    expect((await sendCallback(buildCallbackUrl(order, { value_coin: '49.00' }))).status).toBe(200);

    const plan = await readPlan(user.userId);
    expect(plan.plan).toBe('pro');
    expect(plan.plan_expires_at).toBe(existingExpiry + PLAN_MS);
    const changes = await auditMetadata(user.userId, 'plan.change');
    expect(changes[0]).toMatchObject({
      previous_plan: 'starter',
      previous_expires_at: existingExpiry,
      plan: 'pro',
      purchased_plan: 'pro',
      extension_kind: 'upgrade',
    });
  });

  it('BILL-18 keeps Pro active when Starter is purchased during an active Pro period', async () => {
    const now = Date.now();
    const existingExpiry = now + 10 * 24 * 60 * 60 * 1000;
    const user = await seedUser('pro');
    await env.DB.prepare('UPDATE users SET plan_expires_at = ? WHERE id = ?')
      .bind(existingExpiry, user.userId)
      .run();
    const order = await createPlanOrder(user, 'starter');
    expect((await sendCallback(buildCallbackUrl(order))).status).toBe(200);

    const plan = await readPlan(user.userId);
    expect(plan.plan).toBe('pro');
    expect(plan.plan_expires_at).toBe(existingExpiry + PLAN_MS);
    const changes = await auditMetadata(user.userId, 'plan.change');
    expect(changes[0]).toMatchObject({
      plan: 'pro',
      purchased_plan: 'starter',
      extension_kind: 'downgrade_kept_higher',
    });
  });

  it('BILL-19 starts a new 30-day period from payment time when the previous paid period already expired', async () => {
    const now = Date.now();
    const oldExpiry = now - 5 * 24 * 60 * 60 * 1000;
    const user = await seedUser('starter');
    await env.DB.prepare('UPDATE users SET plan_expires_at = ? WHERE id = ?')
      .bind(oldExpiry, user.userId)
      .run();
    const order = await createPlanOrder(user, 'starter');
    expect((await sendCallback(buildCallbackUrl(order))).status).toBe(200);

    const row = await env.DB.prepare('SELECT paid_at, expires_at FROM orders WHERE id = ?')
      .bind(order.id)
      .first<{ paid_at: number; expires_at: number }>();
    expect(row!.expires_at - oldExpiry).toBeGreaterThan(PLAN_MS);
    expect(row!.expires_at - row!.paid_at).toBe(PLAN_MS);
    const plan = await readPlan(user.userId);
    expect(plan.plan).toBe('starter');
    expect(plan.plan_expires_at).toBe(row!.expires_at);
    const changes = await auditMetadata(user.userId, 'plan.change');
    expect(changes[0]).toMatchObject({
      previous_expires_at: oldExpiry,
      extension_kind: 'new',
    });
  });

  it('BILL-20 activates once under concurrent duplicate callbacks', async () => {
    const user = await seedUser('free');
    const order = await createPlanOrder(user, 'starter');
    const url = buildCallbackUrl(order);
    const signature = await signPayGateUrl(url);
    const responses = await Promise.all([
      sendCallback(url, { signature }),
      sendCallback(url, { signature }),
    ]);
    expect(responses.map((response) => response.status)).toEqual([200, 200]);
    const row = await env.DB.prepare('SELECT status, paid_at, expires_at FROM orders WHERE id = ?')
      .bind(order.id)
      .first<{ status: string; paid_at: number; expires_at: number }>();
    expect(row?.status).toBe('paid');
    expect(row!.expires_at - row!.paid_at).toBe(PLAN_MS);
    expect(await auditMetadata(order.id, 'order.activate')).toHaveLength(1);
    expect(await auditMetadata(user.userId, 'plan.change')).toHaveLength(1);
  });

  it('BILL-21 reconciles a delayed payment through the throttled status fallback', async () => {
    const user = await seedUser('free');
    const order = await createPlanOrder(user, 'starter');
    const config = getPayGateConfig(makeEnv());
    expect(config).not.toBeNull();
    const requested: string[] = [];
    let paid = false;
    const statusFetcher: Fetcher = async (url) => {
      requested.push(String(url));
      return new Response(
        JSON.stringify({
          status: paid ? 'paid' : 'unpaid',
          value_coin: '18.80',
          coin: 'polygon_usdc',
          txid_out: paid ? THIRD_TX_HASH : null,
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    };

    const tooEarly = await reconcilePendingOrders(env.DB, config!, Date.now(), statusFetcher);
    expect(tooEarly).toEqual({ checked: 0, activated: 0 });
    expect(requested).toHaveLength(0);

    const reconcileAt = Date.now() + 3 * 60 * 1000;
    const unpaid = await reconcilePendingOrders(env.DB, config!, reconcileAt, statusFetcher);
    expect(unpaid).toEqual({ checked: 1, activated: 0 });
    expect(requested).toHaveLength(1);
    const statusUrl = new URL(requested[0]!);
    expect(`${statusUrl.origin}${statusUrl.pathname}`).toBe(
      'https://api.paygate.test/control/payment-status.php',
    );
    expect(statusUrl.searchParams.get('ipn_token')).toBe('test-ipn-token');

    paid = true;
    const reconcileLater = await reconcilePendingOrders(
      env.DB,
      config!,
      reconcileAt + 11 * 60 * 1000,
      statusFetcher,
    );
    expect(reconcileLater).toEqual({ checked: 1, activated: 1 });
    const row = await env.DB.prepare(
      'SELECT status, tx_hash, paid_at, expires_at FROM orders WHERE id = ?',
    )
      .bind(order.id)
      .first<{ status: string; tx_hash: string; paid_at: number; expires_at: number }>();
    expect(row?.status).toBe('paid');
    expect(row?.tx_hash).toBe(THIRD_TX_HASH);
    const plan = await readPlan(user.userId);
    expect(plan.plan).toBe('starter');
    expect(plan.plan_expires_at).toBe(row?.expires_at);
    const verified = await auditMetadata(order.id, 'order.status_verified');
    expect(verified).toHaveLength(1);
    expect(verified[0]).toMatchObject({ source: 'payment_status', txid_out: THIRD_TX_HASH });

    const afterPaid = await reconcilePendingOrders(
      env.DB,
      config!,
      reconcileAt + 30 * 60 * 1000,
      statusFetcher,
    );
    expect(afterPaid).toEqual({ checked: 0, activated: 0 });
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
    expect(active?.c).toBe(1);
    const paused = await env.DB.prepare(
      'SELECT COUNT(*) AS c FROM monitors WHERE user_id = ? AND active = 0',
    )
      .bind(user.userId)
      .first<{ c: number }>();
    expect(paused?.c).toBe(2);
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
    const recentWaitlist = await env.DB.prepare(
      'SELECT COUNT(*) AS c FROM waitlist WHERE created_at > ?',
    )
      .bind(now - 2 * day)
      .first<{ c: number }>();
    expect(recentWaitlist?.c).toBe(1);
  });
});

describe('PGKEY-01 to PGKEY-03 PayGate signing keyring', () => {
  async function createOrder(
    user: SeededUser,
    envOverrides: Partial<Env>,
  ): Promise<{
    id: string;
    provider_order_id: string;
  }> {
    const response = await app.request(
      'https://alertlark.test/app/billing',
      {
        method: 'POST',
        headers: { cookie: user.cookie, 'content-type': 'application/x-www-form-urlencoded' },
        body: 'plan=pro',
      },
      makeEnv(envOverrides),
    );
    expect(response.status).toBe(303);
    const order = await env.DB.prepare(
      'SELECT id, provider_order_id FROM orders WHERE user_id = ? ORDER BY rowid DESC LIMIT 1',
    )
      .bind(user.userId)
      .first<{ id: string; provider_order_id: string }>();
    expect(order).not.toBeNull();
    return order!;
  }

  function callbackUrl(order: { id: string; provider_order_id: string }, txHash: string): string {
    const params = new URLSearchParams({
      order_id: order.id,
      value_coin: '49.00',
      coin: 'polygon_usdc',
      txid_in: txHash,
      txid_out: `0x${'12'.repeat(32)}`,
      address_in: order.provider_order_id,
      value_forwarded_coin: '48.50',
      address_out: JSON.stringify({ [TEST_PAYGATE_WALLET]: '0.9900' }),
    });
    return `https://alertlark.test/billing/paygate/callback?${params.toString()}`;
  }

  it('PGKEY-01 accepts a signature made with the previous key id during rotation and rejects a wrong key id', async () => {
    const previous = await generatePayGateTestKeyPair();
    const envOverrides: Partial<Env> = {
      PAYGATE_PUBLIC_KEY_PREVIOUS: previous.publicKeyPem,
      PAYGATE_PUBLIC_KEY_ID_PREVIOUS: 'v0',
    };
    const config = getPayGateConfig(makeEnv(envOverrides));
    expect(config?.publicKeys.v1).toBe(TEST_PAYGATE_PUBLIC_KEY_PEM);
    expect(config?.publicKeys.v0).toBe(previous.publicKeyPem);

    const user = await seedUser('free');
    const order = await createOrder(user, envOverrides);
    const url = callbackUrl(order, `0x${'0a'.repeat(32)}`);
    const previousSignature = await signPayGateUrlWithKey(previous.privateKey, url);

    const mismatchedId = await app.request(
      url,
      { headers: { 'x-paygate-signature': previousSignature, 'x-paygate-key-id': 'v1' } },
      makeEnv(envOverrides),
    );
    expect(mismatchedId.status).toBe(403);

    const unknownId = await app.request(
      url,
      { headers: { 'x-paygate-signature': previousSignature, 'x-paygate-key-id': 'v9' } },
      makeEnv(envOverrides),
    );
    expect(unknownId.status).toBe(403);

    const pending = await env.DB.prepare('SELECT status FROM orders WHERE id = ?')
      .bind(order.id)
      .first<{ status: string }>();
    expect(pending?.status).toBe('pending');

    const accepted = await app.request(
      url,
      { headers: { 'x-paygate-signature': previousSignature, 'x-paygate-key-id': 'v0' } },
      makeEnv(envOverrides),
    );
    expect(accepted.status).toBe(200);
    expect(await accepted.text()).toBe('ok');
    const plan = await env.DB.prepare('SELECT plan FROM users WHERE id = ?')
      .bind(user.userId)
      .first<{ plan: string }>();
    expect(plan?.plan).toBe('pro');
  });

  it('PGKEY-02 still accepts the current key id when a previous key is configured and rejects unknown key ids', async () => {
    const previous = await generatePayGateTestKeyPair();
    const envOverrides: Partial<Env> = {
      PAYGATE_PUBLIC_KEY_PREVIOUS: previous.publicKeyPem,
      PAYGATE_PUBLIC_KEY_ID_PREVIOUS: 'v0',
    };
    const user = await seedUser('free');
    const order = await createOrder(user, envOverrides);
    const url = callbackUrl(order, `0x${'0b'.repeat(32)}`);
    const currentSignature = await signPayGateUrl(url);

    const unknown = await app.request(
      url,
      { headers: { 'x-paygate-signature': currentSignature, 'x-paygate-key-id': 'v9' } },
      makeEnv(envOverrides),
    );
    expect(unknown.status).toBe(403);
    const missing = await app.request(
      url,
      { headers: { 'x-paygate-signature': currentSignature } },
      makeEnv(envOverrides),
    );
    expect(missing.status).toBe(403);

    const accepted = await app.request(
      url,
      { headers: { 'x-paygate-signature': currentSignature, 'x-paygate-key-id': 'v1' } },
      makeEnv(envOverrides),
    );
    expect(accepted.status).toBe(200);
  });

  it('PGKEY-03 fails closed when the previous key configuration is incomplete, duplicated or malformed', () => {
    const base = makeEnv();
    expect(getPayGateConfig(base)?.publicKeys).toEqual({ v1: TEST_PAYGATE_PUBLIC_KEY_PEM });
    expect(
      getPayGateConfig({ ...base, PAYGATE_PUBLIC_KEY_PREVIOUS: TEST_PAYGATE_PUBLIC_KEY_PEM }),
    ).toBeNull();
    expect(getPayGateConfig({ ...base, PAYGATE_PUBLIC_KEY_ID_PREVIOUS: 'v0' })).toBeNull();
    expect(
      getPayGateConfig({
        ...base,
        PAYGATE_PUBLIC_KEY_PREVIOUS: TEST_PAYGATE_PUBLIC_KEY_PEM,
        PAYGATE_PUBLIC_KEY_ID_PREVIOUS: 'v1',
      }),
    ).toBeNull();
    expect(
      getPayGateConfig({
        ...base,
        PAYGATE_PUBLIC_KEY_PREVIOUS: 'not-a-pem',
        PAYGATE_PUBLIC_KEY_ID_PREVIOUS: 'v0',
      }),
    ).toBeNull();
    expect(
      getPayGateConfig({
        ...base,
        PAYGATE_PUBLIC_KEY_PREVIOUS: TEST_PAYGATE_PUBLIC_KEY_PEM,
        PAYGATE_PUBLIC_KEY_ID_PREVIOUS: 'bad id',
      }),
    ).toBeNull();
    expect(getPayGateConfig({ ...base, PAYGATE_PUBLIC_KEY: 'not-a-pem' })).toBeNull();
  });
});

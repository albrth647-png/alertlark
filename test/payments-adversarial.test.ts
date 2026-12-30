import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { sha256Hex } from '../src/modules/auth/tokens';
import { SESSION_COOKIE } from '../src/modules/auth/session';
import { deleteAccount } from '../src/modules/account/service';
import { DomainError } from '../src/modules/shared/errors';
import {
  createPayGateCheckout,
  getPayGateConfig,
  type PayGateConfig,
} from '../src/modules/billing/paygate';
import { reconcilePendingOrders } from '../src/modules/billing/reconcile';
import type { Fetcher } from '../src/modules/checker/fetch';
import type { Env } from '../src/modules/shared/env';
import { handlePayGateProxy, type ProxyFetcher } from '../paygate-worker/index';
import {
  TEST_PAYGATE_PUBLIC_KEY_PEM,
  TEST_PAYGATE_WALLET,
  signPayGateUrl,
} from './paygate-fixtures';

let paygateCallCount = 0;
const paygateFetcher: Fetcher = async (url) => {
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

const app = createApp({ paygateFetcher });

interface TestUser {
  userId: string;
  cookie: string;
  apiKey: string;
  email: string;
}

async function seedUser(plan = 'free'): Promise<TestUser> {
  const userId = `usr_${crypto.randomUUID()}`;
  const now = Date.now();
  const suffix = crypto.randomUUID().slice(0, 8);
  const email = `pii_${suffix}@example.com`;
  await env.DB.prepare(
    'INSERT INTO users (id, github_id, github_login, email, plan, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
  )
    .bind(userId, `gh_${suffix}`, `user_${suffix}`, email, plan, now, now)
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
  const keyResponse = await app.request(
    'https://alertlark.test/api/v1/api-keys',
    {
      method: 'POST',
      headers: { cookie: `${SESSION_COOKIE}=${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ label: 'adversarial' }),
    },
    makeEnv(),
  );
  const keyBody = (await keyResponse.json()) as { data: { key: string } };
  return {
    userId,
    cookie: `${SESSION_COOKIE}=${token}`,
    apiKey: keyBody.data.key,
    email,
  };
}

interface TestOrder {
  id: string;
  provider_order_id: string;
}

async function createOrder(
  user: TestUser,
  plan: 'starter' | 'pro' = 'starter',
): Promise<TestOrder> {
  const response = await app.request(
    'https://alertlark.test/app/billing',
    {
      method: 'POST',
      headers: { cookie: user.cookie, 'content-type': 'application/x-www-form-urlencoded' },
      body: `plan=${plan}`,
    },
    makeEnv(),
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
    txid_in: `0x${'ab'.repeat(32)}`,
    txid_out: `0x${'cd'.repeat(32)}`,
    address_in: order.provider_order_id,
    value_forwarded_coin: '18.80',
    address_out: JSON.stringify({ [TEST_PAYGATE_WALLET]: '0.9900' }),
    ...overrides,
  });
  return `https://alertlark.test/billing/paygate/callback?${params.toString()}`;
}

async function sendCallback(url: string, envOverrides: Partial<Env> = {}): Promise<Response> {
  return app.request(
    url,
    { headers: { 'x-paygate-signature': await signPayGateUrl(url), 'x-paygate-key-id': 'v1' } },
    makeEnv(envOverrides),
  );
}

beforeEach(async () => {
  paygateCallCount = 0;
  await env.DB.prepare('DELETE FROM rate_limits').run();
  await env.DB.prepare('DELETE FROM audit_logs').run();
  await env.DB.prepare('DELETE FROM orders').run();
  await env.DB.prepare('DELETE FROM api_keys').run();
  await env.DB.prepare('DELETE FROM sessions').run();
  await env.DB.prepare('DELETE FROM users').run();
});

describe('F4-PAY callback signature and canonicalization', () => {
  it('F4-PAY-01 binds the signature to the exact raw query and fails closed without writes', async () => {
    const user = await seedUser('free');
    const order = await createOrder(user);
    const auditBefore = await env.DB.prepare('SELECT COUNT(*) AS total FROM audit_logs').first<{
      total: number;
    }>();
    const url = buildCallbackUrl(order);
    const signature = (await signPayGateUrl(buildCallbackUrl(order, {}))).trim();
    const reordered = url.replace(
      /order_id=([^&]+)&value_coin=([^&]+)/,
      'value_coin=$2&order_id=$1',
    );
    const reorderedResponse = await app.request(
      reordered,
      { headers: { 'x-paygate-signature': signature, 'x-paygate-key-id': 'v1' } },
      makeEnv(),
    );
    expect(reorderedResponse.status).toBe(403);

    const extraParam = await app.request(
      `${url}&extra=1`,
      { headers: { 'x-paygate-signature': signature, 'x-paygate-key-id': 'v1' } },
      makeEnv(),
    );
    expect(extraParam.status).toBe(403);

    const badKey = await app.request(
      url,
      { headers: { 'x-paygate-signature': signature, 'x-paygate-key-id': 'bad id' } },
      makeEnv(),
    );
    expect(badKey.status).toBe(403);

    const unknownOrder = buildCallbackUrl({ ...order, id: 'ord_unknown' });
    const badSigUnknownOrder = await app.request(
      unknownOrder,
      { headers: { 'x-paygate-signature': 'AAAA', 'x-paygate-key-id': 'v1' } },
      makeEnv(),
    );
    expect(badSigUnknownOrder.status).toBe(403);

    const audit = await env.DB.prepare('SELECT COUNT(*) AS total FROM audit_logs').first<{
      total: number;
    }>();
    const row = await env.DB.prepare('SELECT status, tx_hash FROM orders WHERE id = ?')
      .bind(order.id)
      .first<{ status: string; tx_hash: string | null }>();
    expect(row?.status).toBe('pending');
    expect(row?.tx_hash).toBeNull();
    expect(audit?.total).toBe(auditBefore?.total);
  });
});

describe('F4-PAY callback validation matrix', () => {
  it('F4-PAY-02 validates amount, coin, transaction and address with normalized accepted values', async () => {
    const cases: Array<{
      label: string;
      overrides: (order: TestOrder, tx: string) => Record<string, string>;
      expectedStatus: number;
      expectPaid: boolean;
    }> = [
      {
        label: '1e2 amount',
        overrides: (_order, tx) => ({ txid_in: tx, value_coin: '1e2' }),
        expectedStatus: 422,
        expectPaid: false,
      },
      {
        label: 'negative amount',
        overrides: (_order, tx) => ({ txid_in: tx, value_coin: '-19.00' }),
        expectedStatus: 422,
        expectPaid: false,
      },
      {
        label: 'plus-prefixed amount',
        overrides: (_order, tx) => ({ txid_in: tx, value_coin: '+19.00' }),
        expectedStatus: 422,
        expectPaid: false,
      },
      {
        label: 'amount with 13 integer digits',
        overrides: (_order, tx) => ({ txid_in: tx, value_coin: '1900000000000' }),
        expectedStatus: 422,
        expectPaid: false,
      },
      {
        label: 'amount at the exact 60% threshold',
        overrides: (_order, tx) => ({ txid_in: tx, value_coin: '11.40' }),
        expectedStatus: 200,
        expectPaid: true,
      },
      {
        label: 'amount below the 60% threshold',
        overrides: (_order, tx) => ({ txid_in: tx, value_coin: '11.399999' }),
        expectedStatus: 422,
        expectPaid: false,
      },
      {
        label: 'amount with surrounding whitespace',
        overrides: (_order, tx) => ({ txid_in: tx, value_coin: ' 19.00 ' }),
        expectedStatus: 200,
        expectPaid: true,
      },
      {
        label: 'amount with 7 decimals',
        overrides: (_order, tx) => ({ txid_in: tx, value_coin: '19.0000001' }),
        expectedStatus: 422,
        expectPaid: false,
      },
      {
        label: 'amount with 6 decimals',
        overrides: (_order, tx) => ({ txid_in: tx, value_coin: '19.000000' }),
        expectedStatus: 200,
        expectPaid: true,
      },
      {
        label: 'uppercase coin and tx',
        overrides: (_order, tx) => ({
          txid_in: tx.toUpperCase().replace('0X', '0x'),
          coin: 'POLYGON_USDC',
        }),
        expectedStatus: 200,
        expectPaid: true,
      },
      {
        label: 'short transaction hash',
        overrides: () => ({ txid_in: '0xabc' }),
        expectedStatus: 400,
        expectPaid: false,
      },
      {
        label: 'uppercase matching address',
        overrides: (order, tx) => ({
          txid_in: tx,
          address_in: order.provider_order_id.toUpperCase(),
        }),
        expectedStatus: 200,
        expectPaid: true,
      },
      {
        label: 'mismatched address',
        overrides: (_order, tx) => ({
          txid_in: tx,
          address_in: `0x${'99'.repeat(20)}`,
        }),
        expectedStatus: 400,
        expectPaid: false,
      },
    ];

    let index = 0;
    for (const testCase of cases) {
      index += 1;
      const user = await seedUser('free');
      const order = await createOrder(user);
      const tx = `0x${index.toString(16).padStart(2, '0').repeat(32)}`;
      const response = await sendCallback(buildCallbackUrl(order, testCase.overrides(order, tx)));
      expect(response.status, testCase.label).toBe(testCase.expectedStatus);
      const row = await env.DB.prepare('SELECT status, tx_hash FROM orders WHERE id = ?')
        .bind(order.id)
        .first<{ status: string; tx_hash: string | null }>();
      expect(row?.status, testCase.label).toBe(testCase.expectPaid ? 'paid' : 'pending');
      if (testCase.expectPaid) {
        expect(row?.tx_hash, testCase.label).toBe(tx.toLowerCase());
      } else {
        expect(row?.tx_hash, testCase.label).toBeNull();
      }
      const plan = await env.DB.prepare('SELECT plan FROM users WHERE id = ?')
        .bind(user.userId)
        .first<{ plan: string }>();
      expect(plan?.plan, testCase.label).toBe(testCase.expectPaid ? 'starter' : 'free');
    }
  });

  it('F4-PAY-03 refuses activation after account deletion and leaves no paid grant', async () => {
    const user = await seedUser('free');
    const order = await createOrder(user);
    await deleteAccount(env.DB, user.userId);
    const response = await sendCallback(buildCallbackUrl(order));
    expect(response.status).toBe(409);
    const row = await env.DB.prepare('SELECT status, tx_hash FROM orders WHERE id = ?')
      .bind(order.id)
      .first<{ status: string; tx_hash: string | null }>();
    expect(row?.status).toBe('pending');
    expect(row?.tx_hash).toBeNull();
    const deletedUser = await env.DB.prepare(
      'SELECT plan, plan_expires_at, deleted_at FROM users WHERE id = ?',
    )
      .bind(user.userId)
      .first<{ plan: string; plan_expires_at: number | null; deleted_at: number | null }>();
    expect(deletedUser?.plan).toBe('free');
    expect(deletedUser?.plan_expires_at).toBeNull();
    expect(deletedUser?.deleted_at).not.toBeNull();
  });
});

describe('F4-PAY order creation and tenant isolation', () => {
  it('F4-PAY-04 ignores price/extra fields, rejects cross-site POSTs and isolates orders between users', async () => {
    const userA = await seedUser('free');
    const userB = await seedUser('free');

    const tampered = await app.request(
      'https://alertlark.test/app/billing',
      {
        method: 'POST',
        headers: { cookie: userA.cookie, 'content-type': 'application/x-www-form-urlencoded' },
        body: 'plan=pro&amount_usd_cents=1&plan=starter',
      },
      makeEnv(),
    );
    expect(tampered.status).toBe(303);
    const orderA = await env.DB.prepare(
      'SELECT id, plan, amount_usd_cents, checkout_url FROM orders WHERE user_id = ? ORDER BY rowid DESC LIMIT 1',
    )
      .bind(userA.userId)
      .first<{
        id: string;
        plan: string;
        amount_usd_cents: number;
        checkout_url: string;
      }>();
    expect(orderA?.plan).toBe('pro');
    expect(orderA?.amount_usd_cents).toBe(4900);
    expect(new URL(orderA!.checkout_url).searchParams.get('amount')).toBe('49.00');

    const invalidPlan = await app.request(
      'https://alertlark.test/app/billing',
      {
        method: 'POST',
        headers: { cookie: userA.cookie, 'content-type': 'application/x-www-form-urlencoded' },
        body: 'plan=enterprise',
      },
      makeEnv(),
    );
    expect(invalidPlan.status).toBe(400);

    const crossOrigin = await app.request(
      'https://alertlark.test/app/billing',
      {
        method: 'POST',
        headers: {
          cookie: userA.cookie,
          'content-type': 'application/x-www-form-urlencoded',
          origin: 'https://evil.test',
        },
        body: 'plan=starter',
      },
      makeEnv(),
    );
    expect(crossOrigin.status).toBe(403);

    const crossSiteFetch = await app.request(
      'https://alertlark.test/app/billing',
      {
        method: 'POST',
        headers: {
          cookie: userA.cookie,
          'content-type': 'application/x-www-form-urlencoded',
          'sec-fetch-site': 'cross-site',
        },
        body: 'plan=starter',
      },
      makeEnv(),
    );
    expect(crossSiteFetch.status).toBe(403);

    const orderCountA = await env.DB.prepare(
      'SELECT COUNT(*) AS total FROM orders WHERE user_id = ?',
    )
      .bind(userA.userId)
      .first<{ total: number }>();
    expect(orderCountA?.total).toBe(1);

    const listB = await app.request(
      'https://alertlark.test/api/v1/orders',
      { headers: { authorization: `Bearer ${userB.apiKey}` } },
      makeEnv(),
    );
    const listBBody = (await listB.json()) as { data: unknown[] };
    expect(listB.status).toBe(200);
    expect(listBBody.data).toHaveLength(0);

    const pageB = await app.request(
      'https://alertlark.test/app/billing',
      { headers: { cookie: userB.cookie } },
      makeEnv(),
    );
    const htmlB = await pageB.text();
    expect(htmlB).not.toContain(orderA!.id);
  });
});

describe('F4-PAY PII and operational limits', () => {
  it('F4-PAY-05 keeps email, transaction hash and order id out of application logs and audit metadata', async () => {
    const logs: string[] = [];
    const originalLog = console.log;
    console.log = (...args: unknown[]) => {
      logs.push(args.map(String).join(' '));
    };
    let user: TestUser;
    let order: TestOrder;
    let txHash: string;
    try {
      user = await seedUser('free');
      order = await createOrder(user);
      txHash = `0x${'7a'.repeat(32)}`;
      const url = buildCallbackUrl(order, { txid_in: txHash });
      expect((await sendCallback(url)).status).toBe(200);
      await app.request(
        `${url}&tampered=1`,
        { headers: { 'x-paygate-signature': 'AAAA', 'x-paygate-key-id': 'v1' } },
        makeEnv(),
      );
    } finally {
      console.log = originalLog;
    }
    const serializedLogs = logs.join('\n');
    expect(serializedLogs).not.toContain(user!.email);
    expect(serializedLogs).not.toContain(txHash!);
    expect(serializedLogs).not.toContain(order!.id);
    expect(serializedLogs).not.toContain(user!.cookie);

    const auditRows = await env.DB.prepare(
      'SELECT action, metadata FROM audit_logs WHERE target_id IN (?, ?)',
    )
      .bind(order!.id, user!.userId)
      .all<{ action: string; metadata: string }>();
    expect(auditRows.results.length).toBeGreaterThan(0);
    for (const row of auditRows.results) {
      expect(row.metadata, row.action).not.toContain(user!.email);
    }
  });

  it('F4-PAY-06 reconciles at most 8 attempts and rejects invalid paid status proofs', async () => {
    const user = await seedUser('free');
    const order = await createOrder(user);
    const config = getPayGateConfig(makeEnv()) as PayGateConfig;
    let calls = 0;
    const unpaidFetcher: Fetcher = async () => {
      calls += 1;
      return new Response(
        JSON.stringify({ status: 'unpaid', value_coin: null, coin: null, txid_out: null }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    };
    const base = (await orderCreatedTimestamp(order.id)) + 3 * 60 * 1000;
    for (let attempt = 0; attempt < 10; attempt += 1) {
      await reconcilePendingOrders(env.DB, config, base + attempt * 11 * 60 * 1000, unpaidFetcher);
    }
    expect(calls).toBe(8);
    const row = await env.DB.prepare('SELECT status, reconcile_attempts FROM orders WHERE id = ?')
      .bind(order.id)
      .first<{ status: string; reconcile_attempts: number }>();
    expect(row).toEqual({ status: 'pending', reconcile_attempts: 8 });

    const secondUser = await seedUser('free');
    const secondOrder = await createOrder(secondUser);
    const invalidPaidFetcher: Fetcher = async () =>
      new Response(
        JSON.stringify({
          status: 'paid',
          value_coin: '19.00',
          coin: 'ethereum_usdc',
          txid_out: `0x${'6b'.repeat(32)}`,
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    const reconcileAt = (await orderCreatedTimestamp(secondOrder.id)) + 3 * 60 * 1000;
    const result = await reconcilePendingOrders(env.DB, config, reconcileAt, invalidPaidFetcher);
    expect(result).toEqual({ checked: 1, activated: 0 });
    const rejected = await env.DB.prepare(
      "SELECT metadata FROM audit_logs WHERE target_id = ? AND action = 'order.status_rejected'",
    )
      .bind(secondOrder.id)
      .first<{ metadata: string }>();
    expect(JSON.parse(rejected!.metadata)).toMatchObject({ reason: 'unsupported_coin' });
    const secondRow = await env.DB.prepare('SELECT status FROM orders WHERE id = ?')
      .bind(secondOrder.id)
      .first<{ status: string }>();
    expect(secondRow?.status).toBe('pending');
  });
});

async function orderCreatedTimestamp(orderId: string): Promise<number> {
  const row = await env.DB.prepare('SELECT created_at FROM orders WHERE id = ?')
    .bind(orderId)
    .first<{ created_at: number }>();
  return row!.created_at;
}

describe('F4-PAY provider response validation and proxy domain enforcement', () => {
  it('F4-PAY-07 fails closed on malformed provider checkout responses', async () => {
    const config = getPayGateConfig(makeEnv());
    expect(config).not.toBeNull();
    const request = {
      orderId: 'ord_test',
      amountCents: 1900,
      email: 'buyer@example.com',
      callbackUrl: 'https://alertlark.test/billing/paygate/callback?order_id=ord_test',
    };
    const invalidPolygon: Fetcher = async () =>
      new Response(
        JSON.stringify({
          address_in: `0x${'01'.repeat(20)}`,
          polygon_address_in: 'not-an-address',
          ipn_token: 'token',
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    await expect(createPayGateCheckout(config!, request, invalidPolygon)).rejects.toMatchObject({
      status: 502,
      code: 'paygate_error',
    });

    const injectedAddress: Fetcher = async () =>
      new Response(
        JSON.stringify({
          address_in: `0x${'01'.repeat(20)}&domain=evil.example`,
          polygon_address_in: `0x${'02'.repeat(20)}`,
          ipn_token: 'token',
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    await expect(createPayGateCheckout(config!, request, injectedAddress)).rejects.toMatchObject({
      status: 502,
      code: 'paygate_error',
    });

    const invalidJson: Fetcher = async () => new Response('not-json', { status: 200 });
    await expect(createPayGateCheckout(config!, request, invalidJson)).rejects.toBeInstanceOf(
      DomainError,
    );

    const ok: Fetcher = async (url) =>
      new Response(
        JSON.stringify({
          address_in: `0x${'03'.repeat(20)}`,
          polygon_address_in: `0x${'04'.repeat(20)}`,
          callback_url: new URL(url).searchParams.get('callback'),
          ipn_token: 'bad token with spaces',
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    const checkout = await createPayGateCheckout(config!, request, ok);
    expect(checkout.providerOrderId).toBe(`0x${'04'.repeat(20)}`);
    expect(checkout.ipnToken).toBeNull();
    const checkoutUrl = new URL(checkout.checkoutUrl);
    expect(checkoutUrl.origin).toBe('https://checkout.paygate.test');
    expect(checkoutUrl.searchParams.get('email')).toBe('buyer@example.com');
    expect(checkoutUrl.searchParams.get('domain')).toBe('checkout.paygate.test');
  });

  it('F4-PAY-08 strips caller-supplied domain variants and preserves the enforced checkout domain', async () => {
    const proxyEnv = {
      PAYGATE_API_ENDPOINT: 'https://api-example.paygate.to',
      PAYGATE_CHECKOUT_DOMAIN: 'checkout.alertlark.test',
    };
    const captured: string[] = [];
    const fetcher: ProxyFetcher = async (input) => {
      captured.push(String(input));
      return new Response('<html>hosted</html>', {
        status: 200,
        headers: { 'content-type': 'text/html' },
      });
    };
    const variants = [
      'address=x&domain=evil.test',
      'address=x&DOMAIN=evil.test',
      'address=x&%64omain=evil.test',
      'address=x&dom%61in=evil.test',
      'address=x&domain=evil.test&domain=other.test',
      'address=x&domain=evil.test&encoded=%2F%20%2B',
    ];
    for (const query of variants) {
      const response = await handlePayGateProxy(
        new Request(`https://checkout.alertlark.test/pay.php?${query}`, {
          headers: { 'pgto-ipcountry': 'US' },
        }),
        proxyEnv,
        fetcher,
      );
      expect(response.status).toBe(200);
    }
    expect(captured).toHaveLength(variants.length);
    for (const forwarded of captured) {
      const url = new URL(forwarded);
      expect(url.origin).toBe('https://api-example.paygate.to');
      expect(url.searchParams.getAll('domain')).toEqual(['checkout.alertlark.test']);
      expect(forwarded).not.toContain('evil.test');
    }
    expect(new URL(captured.at(-1)!).searchParams.get('encoded')).toBe('/ +');

    const processCaptured: string[] = [];
    await handlePayGateProxy(
      new Request(
        'https://checkout.alertlark.test/process-payment.php?address=x&domain=evil.test',
        { headers: { 'pgto-ipcountry': 'US' } },
      ),
      proxyEnv,
      async (input, init) => {
        processCaptured.push(String(input));
        const headers = new Headers(init?.headers);
        expect(headers.get('PGTO-IPCountry')).toBe('XX');
        return new Response('ok');
      },
    );
    const processUrl = new URL(processCaptured[0]!);
    expect(processUrl.pathname).toBe('/process-payment.php');
    expect(processUrl.searchParams.has('domain')).toBe(false);
  });
});

describe('F4-PAY known gaps (AUD-15..18) documented adversarially', () => {
  it('F4-PAY-09 (AUD-15) malformed key ids never bypass authentication or write order state', async () => {
    const user = await seedUser('free');
    const order = await createOrder(user);
    const url = buildCallbackUrl(order);
    const auditBefore = await env.DB.prepare('SELECT COUNT(*) AS total FROM audit_logs').first<{
      total: number;
    }>();
    for (const keyId of ['__proto__', 'constructor', 'toString']) {
      await app.request(
        url,
        {
          headers: {
            'x-paygate-signature': await signPayGateUrl(url),
            'x-paygate-key-id': keyId,
          },
        },
        makeEnv(),
      );
    }
    const row = await env.DB.prepare('SELECT status, tx_hash FROM orders WHERE id = ?')
      .bind(order.id)
      .first<{ status: string; tx_hash: string | null }>();
    expect(row).toEqual({ status: 'pending', tx_hash: null });
    const plan = await env.DB.prepare('SELECT plan FROM users WHERE id = ?')
      .bind(user.userId)
      .first<{ plan: string }>();
    expect(plan?.plan).toBe('free');
    const audit = await env.DB.prepare('SELECT COUNT(*) AS total FROM audit_logs').first<{
      total: number;
    }>();
    expect(audit?.total).toBe(auditBefore?.total);
  });

  it.fails(
    'F4-PAY-10 (AUD-15) rejects reserved key ids with 403 instead of an unhandled 500',
    async () => {
      const user = await seedUser('free');
      const order = await createOrder(user);
      const url = buildCallbackUrl(order);
      const response = await app.request(
        url,
        {
          headers: {
            'x-paygate-signature': await signPayGateUrl(url),
            'x-paygate-key-id': '__proto__',
          },
        },
        makeEnv(),
      );
      expect(response.status).toBe(403);
    },
  );

  it.fails('F4-PAY-11 (AUD-16) PAYMENTS_ENABLED=false blocks callback activation', async () => {
    const user = await seedUser('free');
    const order = await createOrder(user);
    const response = await sendCallback(buildCallbackUrl(order), { PAYMENTS_ENABLED: 'false' });
    expect(response.status).not.toBe(200);
    const row = await env.DB.prepare('SELECT status, tx_hash FROM orders WHERE id = ?')
      .bind(order.id)
      .first<{ status: string; tx_hash: string | null }>();
    expect(row).toEqual({ status: 'pending', tx_hash: null });
    const plan = await env.DB.prepare('SELECT plan FROM users WHERE id = ?')
      .bind(user.userId)
      .first<{ plan: string }>();
    expect(plan?.plan).toBe('free');
  });

  it.fails(
    'F4-PAY-12 (AUD-17) account deletion removes the buyer email from retained order URLs',
    async () => {
      const user = await seedUser('free');
      const order = await createOrder(user);
      await deleteAccount(env.DB, user.userId);
      const row = await env.DB.prepare('SELECT checkout_url FROM orders WHERE id = ?')
        .bind(order.id)
        .first<{ checkout_url: string | null }>();
      const checkoutUrl = row?.checkout_url ?? '';
      if (checkoutUrl) {
        expect(new URL(checkoutUrl).searchParams.get('email')).toBeNull();
      }
      expect(checkoutUrl).not.toContain(user.email);
      expect(checkoutUrl).not.toContain(encodeURIComponent(user.email));
    },
  );

  it.fails(
    'F4-PAY-13 (AUD-18) proxy does not relay non-checkout API paths or methods',
    async () => {
      let forwarded = 0;
      const response = await handlePayGateProxy(
        new Request('https://checkout.alertlark.test/control/wallet.php?address=x', {
          method: 'POST',
          headers: { 'content-type': 'application/x-www-form-urlencoded' },
          body: 'address=x',
        }),
        {
          PAYGATE_API_ENDPOINT: 'https://api-example.paygate.to',
          PAYGATE_CHECKOUT_DOMAIN: 'checkout.alertlark.test',
        },
        async () => {
          forwarded += 1;
          return new Response('{"address_in":"x"}', { status: 200 });
        },
      );
      expect(forwarded).toBe(0);
      expect([404, 405]).toContain(response.status);
    },
  );

  it.fails('F4-PAY-14 (AUD-18) proxy strips client cookies and authorization headers', async () => {
    let forwardedHeaders: Headers | null = null;
    await handlePayGateProxy(
      new Request('https://checkout.alertlark.test/pay.php?address=x', {
        headers: {
          cookie: 'al_session=secret',
          authorization: 'Bearer secret',
          accept: 'text/html',
        },
      }),
      {
        PAYGATE_API_ENDPOINT: 'https://api-example.paygate.to',
        PAYGATE_CHECKOUT_DOMAIN: 'checkout.alertlark.test',
      },
      async (_input, init) => {
        forwardedHeaders = new Headers(init?.headers);
        return new Response('<html>hosted</html>', {
          status: 200,
          headers: { 'content-type': 'text/html' },
        });
      },
    );
    expect(forwardedHeaders).not.toBeNull();
    expect(forwardedHeaders!.get('cookie')).toBeNull();
    expect(forwardedHeaders!.get('authorization')).toBeNull();
    expect(forwardedHeaders!.get('accept')).toBe('text/html');
  });

  it.fails(
    'F4-PAY-15 (AUD-18) proxy drops malformed domain variants before forwarding',
    async () => {
      let forwardedUrl = '';
      await handlePayGateProxy(
        new Request(
          'https://checkout.alertlark.test/pay.php?address=x&domain%5B%5D=evil.test&domain%00=evil.test',
        ),
        {
          PAYGATE_API_ENDPOINT: 'https://api-example.paygate.to',
          PAYGATE_CHECKOUT_DOMAIN: 'checkout.alertlark.test',
        },
        async (input) => {
          forwardedUrl = String(input);
          return new Response('<html>hosted</html>', { status: 200 });
        },
      );
      expect(forwardedUrl).not.toContain('evil.test');
      expect(new URL(forwardedUrl).searchParams.getAll('domain')).toEqual([
        'checkout.alertlark.test',
      ]);
    },
  );

  it.fails(
    'F4-PAY-16 (AUD-18) proxy avoids wildcard CORS and sets no-store on redirects',
    async () => {
      const proxyEnv = {
        PAYGATE_API_ENDPOINT: 'https://api-example.paygate.to',
        PAYGATE_CHECKOUT_DOMAIN: 'checkout.alertlark.test',
      };
      const ok = await handlePayGateProxy(
        new Request('https://checkout.alertlark.test/pay.php?address=x'),
        proxyEnv,
        async () => new Response('<html>hosted</html>', { status: 200 }),
      );
      expect(ok.headers.get('access-control-allow-origin')).not.toBe('*');

      const redirect = await handlePayGateProxy(
        new Request('https://checkout.alertlark.test/process-payment.php?address=x'),
        proxyEnv,
        async () =>
          new Response(null, {
            status: 302,
            headers: { location: 'https://provider.example/pay' },
          }),
      );
      expect(redirect.status).toBe(302);
      expect(redirect.headers.get('cache-control')).toBe('no-store');
    },
  );
});

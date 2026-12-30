import type { Context } from 'hono';
import type { AppEnv } from '../shared/env';
import type { Fetcher } from '../checker/fetch';
import { DomainError } from '../shared/errors';
import { escapeHtml } from '../shared/html';
import { getRequestUser } from '../auth/session';
import { renderAuthPage } from '../auth/routes';
import {
  applyPayGateCallback,
  createOrder,
  getSubscriptionStatus,
  listOrders,
  newOrderId,
  paymentsEnabled,
} from '../billing/service';
import {
  createPayGateCheckout,
  getPayGateConfig,
  verifyPayGateSignatureWithKeyring,
} from '../billing/paygate';
import { getPlanLimits, type PlanId } from '../shared/plans';
import { planLimitsForPlan } from '../monitors/service';
import { checkRateLimit } from '../shared/rate-limit';

const MAX_FORM_BYTES = 16 * 1024;
const DEFAULT_APP_URL = 'https://alertlark.relvidra.workers.dev';

function errorPage(
  c: Context<AppEnv>,
  title: string,
  message: string,
  status: 400 | 403 | 422 | 429 | 502 | 503 = 400,
): Response {
  c.header('Cache-Control', 'no-store');
  return c.html(
    renderAuthPage({ title, message, action: { href: '/app/billing', label: 'Back to billing' } }),
    status,
  );
}

function appOrigin(c: Context<AppEnv>): string {
  // Always use the configured public origin: PayGate signs the exact callback URL
  // registered at wallet creation, so rebuilding it from request headers is unsafe.
  const configured = c.env.APP_URL ?? DEFAULT_APP_URL;
  try {
    return new URL(configured).origin;
  } catch {
    return new URL(DEFAULT_APP_URL).origin;
  }
}

async function parseFormBody(c: Context<AppEnv>): Promise<Record<string, string> | null> {
  const contentType = (c.req.header('content-type') ?? '').toLowerCase();
  if (!contentType.includes('application/x-www-form-urlencoded')) return null;
  const raw = await c.req.text();
  if (raw.length > MAX_FORM_BYTES) return null;
  const params = new URLSearchParams(raw);
  const data: Record<string, string> = {};
  for (const [key, value] of params) {
    if (!(key in data)) data[key] = value;
  }
  return data;
}

export async function handleBillingPage(c: Context<AppEnv>): Promise<Response> {
  const user = await getRequestUser(c);
  if (!user) return c.redirect('/', 302);
  const enabled = paymentsEnabled(c.env.PAYMENTS_ENABLED);
  const orders = await listOrders(c.env.DB, user.id);
  const subscription = await getSubscriptionStatus(c.env.DB, user.id);
  const plan = subscription.plan;
  const limits = planLimitsForPlan(plan);
  const notice = c.req.query('notice');
  c.header('Cache-Control', 'no-store');

  const expiryDate =
    subscription.planExpiresAt && plan !== 'free'
      ? new Date(subscription.planExpiresAt).toISOString().slice(0, 10)
      : null;
  const subscriptionLine = expiryDate
    ? `Active until ${expiryDate}. Renewing before or after expiry adds 30 days automatically as soon as payment is confirmed.`
    : 'No paid period is active.';

  const orderRows = orders
    .map((order) => {
      const checkout =
        order.status === 'pending' && order.checkout_url
          ? `<a class="btn btn-primary btn-sm" href="${escapeHtml(order.checkout_url)}" target="_blank" rel="noopener noreferrer">Open checkout</a>`
          : '';
      return `<tr>
        <td>${escapeHtml(order.id)}</td>
        <td>${escapeHtml(order.plan)}</td>
        <td>$${(order.amount_usd_cents / 100).toFixed(2)}</td>
        <td>${escapeHtml(order.status)}</td>
        <td>${order.expires_at ? new Date(order.expires_at).toISOString().slice(0, 10) : '—'}</td>
        <td>${checkout}</td>
      </tr>`;
    })
    .join('');

  return c.html(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Billing — AlertLark</title>
    <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
    <link rel="stylesheet" href="/assets/app.css" />
  </head>
  <body>
    <a class="skip-link" href="#main">Skip to content</a>
    <main id="main" class="container section">
      <p class="eyebrow">Dashboard</p>
      <h1>Billing</h1>
      <p class="section-lead">Current plan: ${escapeHtml(limits.name)} (${escapeHtml(plan)}).</p>
      <p class="report-meta">${escapeHtml(subscriptionLine)}</p>
      ${
        notice === 'order-created'
          ? '<p class="sample-banner" role="status">Order created. Open the PayGate checkout link below to pay by card. Your plan activates automatically as soon as PayGate confirms the payment; no manual review is needed.</p>'
          : ''
      }
      ${
        enabled
          ? ''
          : '<p class="report-meta" role="status">Payments are disabled in this environment. No orders can be created.</p>'
      }
      ${
        enabled
          ? `<section class="report-window" aria-labelledby="create-order-title">
              <h2 id="create-order-title">Create order</h2>
              <p class="report-meta">Checkout is hosted by PayGate.to. AlertLark never receives or stores card details. A confirmed payment activates or extends your plan automatically for 30 days. PayGate does not store your card for recurring charges, so each renewal is a new payment.</p>
              <form method="post" action="/app/billing" class="stack-form">
                <label class="field"><span>Plan</span>
                  <select name="plan">
                    <option value="starter">Starter — $19/month</option>
                    <option value="pro">Pro — $49/month</option>
                  </select>
                </label>
                <button class="btn btn-primary" type="submit">Create order and open checkout</button>
              </form>
            </section>`
          : ''
      }
      <section class="report-window" aria-labelledby="orders-title">
        <h2 id="orders-title">Orders</h2>
        ${
          orderRows.length
            ? `<div class="table-wrap"><table class="report-table"><thead><tr><th>Order</th><th>Plan</th><th>Amount</th><th>Status</th><th>Expires</th><th></th></tr></thead><tbody>${orderRows}</tbody></table></div>`
            : '<p class="report-meta">No orders yet.</p>'
        }
      </section>
      <p><a href="/app">Back to dashboard</a> · <a href="/app/playbooks">Playbooks</a> · <a href="/app/settings">Settings</a> · <a href="/terms">Terms</a> · <a href="/privacy">Privacy</a> · <a href="/refund-policy">Refund policy</a></p>
    </main>
  </body>
</html>`);
}

export async function handleCreateOrder(
  c: Context<AppEnv>,
  paygateFetcher: Fetcher = fetch,
): Promise<Response> {
  const user = await getRequestUser(c);
  if (!user) return c.redirect('/', 302);
  const limit = await checkRateLimit(c, 'order', user.id);
  if (!limit.allowed) {
    return errorPage(c, 'Too many requests', 'Too many orders were created. Try again later.', 429);
  }
  if (!paymentsEnabled(c.env.PAYMENTS_ENABLED)) {
    return errorPage(c, 'Payments disabled', 'Payments are disabled in this environment.');
  }
  const config = getPayGateConfig(c.env);
  if (!config) {
    return errorPage(
      c,
      'Payments unavailable',
      'Payments are not configured in this environment.',
      503,
    );
  }
  const form = await parseFormBody(c);
  if (!form) {
    return errorPage(c, 'Invalid form', 'Submit the billing form as form data.');
  }
  const plan = (form.plan ?? '').trim();
  if (plan !== 'starter' && plan !== 'pro') {
    return errorPage(c, 'Order not created', 'Choose Starter or Pro.');
  }
  if (!user.email) {
    return errorPage(
      c,
      'Email required',
      'A verified email is required before creating a payment order.',
      422,
    );
  }
  const limits = getPlanLimits(plan as PlanId);
  const orderId = newOrderId();
  const callbackUrl = `${appOrigin(c)}/billing/paygate/callback?order_id=${encodeURIComponent(orderId)}`;
  const now = Date.now();
  try {
    const checkout = await createPayGateCheckout(
      config,
      {
        orderId,
        amountCents: limits.priceUsd * 100,
        email: user.email,
        callbackUrl,
      },
      paygateFetcher,
    );
    await createOrder(c.env.DB, user.id, plan, checkout.checkoutUrl, now, {
      id: orderId,
      providerOrderId: checkout.providerOrderId,
      ipnToken: checkout.ipnToken,
    });
    return c.redirect('/app/billing?notice=order-created', 303);
  } catch (error) {
    if (error instanceof DomainError) {
      const status =
        error.status === 502 || error.status === 503
          ? error.status
          : error.status === 422
            ? 422
            : 400;
      return errorPage(c, 'Order not created', error.message, status);
    }
    throw error;
  }
}

export async function handlePayGateCallback(c: Context<AppEnv>): Promise<Response> {
  c.header('Cache-Control', 'no-store');
  const config = getPayGateConfig(c.env);
  if (!config) {
    return c.text('Forbidden', 403);
  }

  const rawUrl = c.req.raw.url;
  const queryIndex = rawUrl.indexOf('?');
  const rawQuery = queryIndex >= 0 ? rawUrl.slice(queryIndex + 1) : '';
  const signature = c.req.header('x-paygate-signature') ?? '';
  const keyId = c.req.header('x-paygate-key-id');
  const signedUrl = `${appOrigin(c)}/billing/paygate/callback${rawQuery ? `?${rawQuery}` : ''}`;
  const valid = await verifyPayGateSignatureWithKeyring(
    config.publicKeys,
    signedUrl,
    signature,
    keyId,
  );
  if (!valid) {
    return c.text('Forbidden', 403);
  }
  if (!paymentsEnabled(c.env.PAYMENTS_ENABLED)) {
    return c.text('Payments disabled', 503);
  }

  const orderId = (c.req.query('order_id') ?? '').trim();
  if (!orderId || orderId.length > 100) {
    return c.text('Invalid order', 400);
  }

  try {
    const result = await applyPayGateCallback(
      c.env.DB,
      orderId,
      {
        valueCoin: c.req.query('value_coin') ?? null,
        coin: c.req.query('coin') ?? null,
        txidIn: c.req.query('txid_in') ?? null,
        txidOut: c.req.query('txid_out') ?? null,
        addressIn: c.req.query('address_in') ?? null,
        valueForwardedCoin: c.req.query('value_forwarded_coin') ?? null,
        addressOut: c.req.query('address_out') ?? null,
      },
      Date.now(),
    );
    if (!result.order) {
      return c.text('Order not found', 404);
    }
    return c.text('ok', 200);
  } catch (error) {
    if (error instanceof DomainError) {
      const status =
        error.status === 400 ||
        error.status === 403 ||
        error.status === 404 ||
        error.status === 409 ||
        error.status === 422
          ? error.status
          : 500;
      return c.text(error.message, status);
    }
    throw error;
  }
}

import type { Context } from 'hono';
import type { AppEnv } from '../shared/env';
import { DomainError } from '../shared/errors';
import { escapeHtml } from '../shared/html';
import { getRequestUser } from '../auth/session';
import { renderAuthPage } from '../auth/routes';
import { paymentsEnabled, listOrders, createOrder } from '../billing/service';
import { getUserPlan } from '../auth/api-keys';
import { planLimitsForPlan } from '../monitors/service';

const MAX_FORM_BYTES = 16 * 1024;

function errorPage(c: Context<AppEnv>, title: string, message: string): Response {
  c.header('Cache-Control', 'no-store');
  return c.html(
    renderAuthPage({ title, message, action: { href: '/app/billing', label: 'Back to billing' } }),
    400,
  );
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
  const plan = await getUserPlan(c.env.DB, user.id);
  const limits = planLimitsForPlan(plan);
  c.header('Cache-Control', 'no-store');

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
    <main class="container section">
      <p class="eyebrow">Dashboard</p>
      <h1>Billing</h1>
      <p class="section-lead">Current plan: ${escapeHtml(limits.name)} (${escapeHtml(plan)}).</p>
      ${
        enabled
          ? ''
          : '<p class="report-meta" role="status">Payments are disabled in this environment. No orders can be created.</p>'
      }
      ${
        enabled
          ? `<section class="report-window" aria-labelledby="create-order-title">
              <h2 id="create-order-title">Create order</h2>
              <form method="post" action="/app/billing" class="stack-form">
                <label class="field"><span>Plan</span>
                  <select name="plan">
                    <option value="starter">Starter — $19/month</option>
                    <option value="pro">Pro — $49/month</option>
                  </select>
                </label>
                <button class="btn btn-primary" type="submit">Create order</button>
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
      <p><a href="/app">Back to dashboard</a> · <a href="/app/playbooks">Playbooks</a></p>
    </main>
  </body>
</html>`);
}

export async function handleCreateOrder(c: Context<AppEnv>): Promise<Response> {
  const user = await getRequestUser(c);
  if (!user) return c.redirect('/', 302);
  if (!paymentsEnabled(c.env.PAYMENTS_ENABLED)) {
    return errorPage(c, 'Payments disabled', 'Payments are disabled in this environment.');
  }
  const form = await parseFormBody(c);
  if (!form) {
    return errorPage(c, 'Invalid form', 'Submit the billing form as form data.');
  }
  const plan = (form.plan ?? '').trim();
  const checkoutBase = c.env.PAYGATE_API_BASE ?? 'https://paygate.to';
  const tempId = `ord_pending`;
  const checkoutUrl = `${checkoutBase.replace(/\/$/, '')}/checkout/${tempId}`;
  try {
    const order = await createOrder(c.env.DB, user.id, plan, checkoutUrl, Date.now());
    // Fix checkout URL to include real order id.
    await c.env.DB.prepare('UPDATE orders SET checkout_url = ? WHERE id = ?')
      .bind(`${checkoutBase.replace(/\/$/, '')}/checkout/${order.id}`, order.id)
      .run();
    return c.redirect('/app/billing', 303);
  } catch (error) {
    if (error instanceof DomainError) {
      return errorPage(c, 'Order not created', error.message);
    }
    throw error;
  }
}

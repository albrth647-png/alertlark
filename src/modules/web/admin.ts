import type { Context } from 'hono';
import type { AppEnv } from '../shared/env';
import { DomainError } from '../shared/errors';
import { escapeHtml } from '../shared/html';
import { writeAuditLog } from '../shared/audit';
import { activateOrder, type OrderRow } from '../billing/service';
import {
  adminClientKey,
  adminSessionValue,
  checkAdminLoginAllowed,
  clearAdminCookie,
  clearAdminLoginFailures,
  isAdminAuthenticated,
  recordAdminLoginFailure,
  setAdminCookie,
  verifyAdminToken,
} from '../admin/auth';

const MAX_LOGIN_BODY_BYTES = 8 * 1024;

interface CallbackInfo {
  value_coin?: string | null;
  coin?: string | null;
  txid_in?: string | null;
  txid_out?: string | null;
  address_in?: string | null;
}

function layout(title: string, body: string): string {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="robots" content="noindex, nofollow" />
    <title>${escapeHtml(title)} — AlertLark Admin</title>
    <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
    <link rel="stylesheet" href="/assets/app.css" />
  </head>
  <body>
    <main class="container section">
      ${body}
    </main>
  </body>
</html>`;
}

function renderLogin(error?: string, status?: string): string {
  return layout(
    'Admin sign in',
    `<p class="eyebrow">Admin</p>
      <h1>Admin sign in</h1>
      ${error ? `<p class="sample-banner" role="alert">${escapeHtml(error)}</p>` : ''}
      ${status ? `<p class="sample-banner" role="status">${escapeHtml(status)}</p>` : ''}
      <form method="post" action="/admin/login" class="stack-form">
        <label class="field"><span>Admin token</span>
          <input type="password" name="token" autocomplete="current-password" required />
        </label>
        <button class="btn btn-primary" type="submit">Sign in</button>
      </form>`,
  );
}

async function parseForm(c: Context<AppEnv>): Promise<Record<string, string> | null> {
  const contentType = (c.req.header('content-type') ?? '').toLowerCase();
  if (!contentType.includes('application/x-www-form-urlencoded')) return null;
  const raw = await c.req.text();
  if (raw.length > MAX_LOGIN_BODY_BYTES) return null;
  const params = new URLSearchParams(raw);
  const data: Record<string, string> = {};
  for (const [key, value] of params) {
    if (!(key in data)) data[key] = value;
  }
  return data;
}

function safePolygonscanTx(value: string | null): string {
  if (!value || !/^0x[a-fA-F0-9]{64}$/.test(value)) return '—';
  const escaped = escapeHtml(value);
  return `<a href="https://polygonscan.com/tx/${escaped}" rel="noopener noreferrer" target="_blank">${escaped}</a>`;
}

function safePolygonscanAddress(value: string | null): string {
  if (!value || !/^0x[a-fA-F0-9]{40}$/.test(value)) return '—';
  const escaped = escapeHtml(value);
  return `<a href="https://polygonscan.com/address/${escaped}" rel="noopener noreferrer" target="_blank">${escaped}</a>`;
}

async function loadOrdersWithCallbacks(
  c: Context<AppEnv>,
): Promise<Array<{ order: OrderRow; callback: CallbackInfo | null }>> {
  const orders = await c.env.DB.prepare(
    'SELECT id, user_id, plan, amount_usd_cents, provider, provider_order_id, checkout_url, status, tx_hash, created_at, paid_at, expires_at FROM orders ORDER BY created_at DESC LIMIT 100',
  ).all<OrderRow>();
  const logs = await c.env.DB.prepare(
    "SELECT target_id, metadata FROM audit_logs WHERE action = 'order.callback_received' ORDER BY created_at DESC LIMIT 200",
  ).all<{ target_id: string; metadata: string }>();
  const callbacks = new Map<string, CallbackInfo>();
  for (const row of logs.results) {
    if (callbacks.has(row.target_id)) continue;
    try {
      const parsed = JSON.parse(row.metadata) as CallbackInfo;
      callbacks.set(row.target_id, parsed);
    } catch {
      callbacks.set(row.target_id, {});
    }
  }
  return orders.results.map((order) => ({
    order,
    callback: callbacks.get(order.id) ?? null,
  }));
}

interface AdminDiagnostics {
  attentionMonitors: Array<{
    id: string;
    name: string;
    health_status: string;
    health_reason: string | null;
    next_check_at: number | null;
    last_checked_at: number | null;
    github_login: string | null;
  }>;
  stuckCandidates: Array<{
    id: string;
    monitor_id: string;
    name: string;
    detected_at: number;
    verify_after: number;
    verify_attempts: number;
  }>;
  failedEvents: Array<{
    id: string;
    monitor_id: string;
    name: string;
    type: string;
    attempts: number;
    created_at: number;
  }>;
  activeReports: Array<{
    id: string;
    title: string;
    client_label: string | null;
    user_id: string;
    expires_at: number;
    view_count: number;
    created_at: number;
  }>;
  maintenance: Array<{
    action: string;
    actor_type: string;
    target_id: string | null;
    metadata: string | null;
    created_at: number;
  }>;
}

function formatAdminTime(ms: number | null): string {
  if (!ms) return '—';
  return `${new Date(ms).toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

async function loadDiagnostics(c: Context<AppEnv>): Promise<AdminDiagnostics> {
  const now = Date.now();
  const [monitors, candidates, events, reports, maintenance] = await Promise.all([
    c.env.DB.prepare(
      `SELECT m.id, m.name, m.health_status, m.health_reason, m.next_check_at, m.last_checked_at,
              u.github_login
         FROM monitors m
         LEFT JOIN users u ON u.id = m.user_id
        WHERE m.health_status = 'degraded'
           OR (m.active = 1 AND m.next_check_at IS NOT NULL
               AND m.next_check_at + (m.interval_minutes * 60000) + 300000 < ?)
        ORDER BY m.updated_at DESC
        LIMIT 50`,
    )
      .bind(now)
      .all<AdminDiagnostics['attentionMonitors'][number]>(),
    c.env.DB.prepare(
      `SELECT c.id, c.monitor_id, m.name, c.detected_at, c.verify_after, c.verify_attempts
         FROM change_candidates c
         JOIN monitors m ON m.id = c.monitor_id
        WHERE c.status = 'pending'
          AND (c.verify_attempts >= 2 OR c.verify_after < ?)
        ORDER BY c.detected_at ASC
        LIMIT 50`,
    )
      .bind(now - 3600000)
      .all<AdminDiagnostics['stuckCandidates'][number]>(),
    c.env.DB.prepare(
      `SELECT e.id, e.monitor_id, m.name, e.type, e.attempts, e.created_at
         FROM events e
         JOIN monitors m ON m.id = e.monitor_id
        WHERE e.status = 'failed'
        ORDER BY e.created_at DESC
        LIMIT 50`,
    ).all<AdminDiagnostics['failedEvents'][number]>(),
    c.env.DB.prepare(
      `SELECT id, title, client_label, user_id, expires_at, view_count, created_at
         FROM evidence_reports
        WHERE revoked_at IS NULL AND expires_at > ?
        ORDER BY created_at DESC
        LIMIT 50`,
    )
      .bind(now)
      .all<AdminDiagnostics['activeReports'][number]>(),
    c.env.DB.prepare(
      `SELECT action, actor_type, target_id, metadata, created_at
         FROM audit_logs
        WHERE action IN ('maintenance.purge', 'account.delete')
        ORDER BY created_at DESC
        LIMIT 20`,
    ).all<AdminDiagnostics['maintenance'][number]>(),
  ]);
  return {
    attentionMonitors: monitors.results,
    stuckCandidates: candidates.results,
    failedEvents: events.results,
    activeReports: reports.results,
    maintenance: maintenance.results,
  };
}

function renderDiagnostics(diagnostics: AdminDiagnostics): string {
  const monitorRows = diagnostics.attentionMonitors
    .map(
      (row) => `<tr>
        <td><code>${escapeHtml(row.id)}</code></td>
        <td>${escapeHtml(row.name)}<br><span class="report-meta">${escapeHtml(row.github_login ?? 'deleted user')}</span></td>
        <td>${escapeHtml(row.health_status)}${row.health_reason ? ` <span class="report-meta">(${escapeHtml(row.health_reason)})</span>` : ''}</td>
        <td>${formatAdminTime(row.last_checked_at)}</td>
        <td>${formatAdminTime(row.next_check_at)}</td>
      </tr>`,
    )
    .join('');
  const candidateRows = diagnostics.stuckCandidates
    .map(
      (row) => `<tr>
        <td><code>${escapeHtml(row.id)}</code></td>
        <td>${escapeHtml(row.name)} <span class="report-meta">${escapeHtml(row.monitor_id)}</span></td>
        <td>${row.verify_attempts}</td>
        <td>${formatAdminTime(row.detected_at)}</td>
        <td>${formatAdminTime(row.verify_after)}</td>
      </tr>`,
    )
    .join('');
  const eventRows = diagnostics.failedEvents
    .map(
      (row) => `<tr>
        <td><code>${escapeHtml(row.id)}</code></td>
        <td>${escapeHtml(row.name)} <span class="report-meta">${escapeHtml(row.monitor_id)}</span></td>
        <td>${escapeHtml(row.type)}</td>
        <td>${row.attempts}</td>
        <td>${formatAdminTime(row.created_at)}</td>
      </tr>`,
    )
    .join('');
  const reportRows = diagnostics.activeReports
    .map(
      (row) => `<tr>
        <td><code>${escapeHtml(row.id)}</code></td>
        <td>${escapeHtml(row.title)}${row.client_label ? ` <span class="report-meta">(${escapeHtml(row.client_label)})</span>` : ''}</td>
        <td><span class="report-meta">${escapeHtml(row.user_id)}</span></td>
        <td>${row.view_count}</td>
        <td>${formatAdminTime(row.expires_at)}</td>
      </tr>`,
    )
    .join('');
  const maintenanceRows = diagnostics.maintenance
    .map(
      (row) => `<tr>
        <td>${escapeHtml(row.action)}</td>
        <td>${escapeHtml(row.actor_type)}</td>
        <td>${formatAdminTime(row.created_at)}</td>
        <td><code>${escapeHtml(row.metadata ?? '{}')}</code></td>
      </tr>`,
    )
    .join('');
  return `<section class="report-window" aria-labelledby="diagnostics-title">
      <h2 id="diagnostics-title">Diagnostics</h2>
      <h3>Degraded or overdue monitors (${diagnostics.attentionMonitors.length})</h3>
      ${
        monitorRows
          ? `<div class="table-wrap"><table class="report-table"><thead><tr><th>Monitor</th><th>Owner</th><th>Health / reason</th><th>Last check</th><th>Next check</th></tr></thead><tbody>${monitorRows}</tbody></table></div>`
          : '<p class="report-meta">None.</p>'
      }
      <h3>Stuck pending candidates (${diagnostics.stuckCandidates.length})</h3>
      ${
        candidateRows
          ? `<div class="table-wrap"><table class="report-table"><thead><tr><th>Candidate</th><th>Monitor</th><th>Verify attempts</th><th>Detected</th><th>Verify after</th></tr></thead><tbody>${candidateRows}</tbody></table></div>`
          : '<p class="report-meta">None.</p>'
      }
      <h3>Failed events (${diagnostics.failedEvents.length})</h3>
      ${
        eventRows
          ? `<div class="table-wrap"><table class="report-table"><thead><tr><th>Event</th><th>Monitor</th><th>Type</th><th>Attempts</th><th>Created</th></tr></thead><tbody>${eventRows}</tbody></table></div>`
          : '<p class="report-meta">None.</p>'
      }
      <h3>Active Evidence Reports (${diagnostics.activeReports.length})</h3>
      ${
        reportRows
          ? `<div class="table-wrap"><table class="report-table"><thead><tr><th>Report</th><th>Title / client</th><th>User</th><th>Views</th><th>Expires</th></tr></thead><tbody>${reportRows}</tbody></table></div>`
          : '<p class="report-meta">None.</p>'
      }
      <h3>Recent purge and deletion logs (${diagnostics.maintenance.length})</h3>
      ${
        maintenanceRows
          ? `<div class="table-wrap"><table class="report-table"><thead><tr><th>Action</th><th>Actor</th><th>When</th><th>Metadata</th></tr></thead><tbody>${maintenanceRows}</tbody></table></div>`
          : '<p class="report-meta">None.</p>'
      }
    </section>`;
}

async function renderAdminDashboard(
  c: Context<AppEnv>,
  options: { notice?: string; error?: string } = {},
): Promise<string> {
  const [rows, diagnostics] = await Promise.all([loadOrdersWithCallbacks(c), loadDiagnostics(c)]);
  const bodyRows = rows
    .map(({ order, callback }) => {
      const activate =
        order.status === 'pending' || order.status === 'callback_received'
          ? `<form method="post" action="/admin/orders/${encodeURIComponent(order.id)}/activate" class="inline-form">
              <label class="sr-only" for="tx-${escapeHtml(order.id)}">Verified Polygon transaction hash for ${escapeHtml(order.id)}</label>
              <input id="tx-${escapeHtml(order.id)}" name="tx_hash" required pattern="0x[a-fA-F0-9]{64}" placeholder="0x… 64 hex" />
              <button class="btn btn-primary btn-sm" type="submit">Activate plan</button>
            </form>`
          : order.tx_hash
            ? safePolygonscanTx(order.tx_hash)
            : '—';
      const checkout =
        order.status === 'pending' && order.checkout_url
          ? `<a href="${escapeHtml(order.checkout_url)}" rel="noopener noreferrer" target="_blank">Open</a>`
          : '—';
      const callbackCell = callback
        ? `reported ${escapeHtml(callback.value_coin ?? '—')} ${escapeHtml(callback.coin ?? '')}<br>${safePolygonscanTx(callback.txid_in ?? null)}`
        : '—';
      return `<tr>
        <td><code>${escapeHtml(order.id)}</code><br><span class="report-meta">${escapeHtml(order.user_id)}</span></td>
        <td>${escapeHtml(order.plan)}<br><span class="report-meta">$${(order.amount_usd_cents / 100).toFixed(2)}</span></td>
        <td>${escapeHtml(order.status)}</td>
        <td>${safePolygonscanAddress(order.provider_order_id)}</td>
        <td>${checkout}</td>
        <td>${callbackCell}</td>
        <td>${new Date(order.created_at).toISOString().slice(0, 16).replace('T', ' ')} UTC</td>
        <td>${activate}</td>
      </tr>`;
    })
    .join('');

  const content = `<div class="section-head">
      <div>
        <p class="eyebrow">Admin</p>
        <h1>Orders</h1>
        <p class="report-meta">Verify the payment on-chain (amount and wallet) before activating. Callbacks alone never activate a plan.</p>
      </div>
      <form method="post" action="/admin/logout" class="inline-form"><button class="btn btn-secondary btn-sm" type="submit">Sign out</button></form>
    </div>
    ${options.notice ? `<p class="sample-banner" role="status">${escapeHtml(options.notice)}</p>` : ''}
    ${options.error ? `<p class="sample-banner" role="alert">${escapeHtml(options.error)}</p>` : ''}
    <section class="report-window" aria-labelledby="orders-title">
      <h2 id="orders-title">Recent orders</h2>
      ${
        bodyRows.length
          ? `<div class="table-wrap"><table class="report-table">
              <thead><tr><th>Order / user</th><th>Plan / amount</th><th>Status</th><th>Receiving wallet</th><th>Checkout</th><th>Callback (unverified)</th><th>Created</th><th>Verify & activate</th></tr></thead>
              <tbody>${bodyRows}</tbody>
            </table></div>`
          : '<p class="report-meta">No orders yet.</p>'
      }
    </section>
    ${renderDiagnostics(diagnostics)}
    <p><a href="/admin">Refresh</a> · <a href="/">AlertLark</a></p>`;
  return layout('Orders', content);
}

export async function handleAdminLoginPage(c: Context<AppEnv>): Promise<Response> {
  c.header('Cache-Control', 'no-store');
  if (!c.env.ADMIN_TOKEN) {
    return c.html(
      layout(
        'Admin unavailable',
        '<h1>Admin unavailable</h1><p>ADMIN_TOKEN is not configured.</p>',
      ),
      503,
    );
  }
  if (await isAdminAuthenticated(c)) {
    return c.redirect('/admin', 303);
  }
  return c.html(renderLogin(), 200);
}

export async function handleAdminLogin(c: Context<AppEnv>): Promise<Response> {
  c.header('Cache-Control', 'no-store');
  if (!c.env.ADMIN_TOKEN) {
    return c.html(
      layout(
        'Admin unavailable',
        '<h1>Admin unavailable</h1><p>ADMIN_TOKEN is not configured.</p>',
      ),
      503,
    );
  }
  const key = adminClientKey(c);
  const limit = checkAdminLoginAllowed(key);
  if (!limit.allowed) {
    c.header('Retry-After', String(limit.retryAfterSeconds));
    return c.html(
      renderLogin(`Too many attempts. Try again in ${limit.retryAfterSeconds} seconds.`),
      429,
    );
  }
  const form = await parseForm(c);
  if (!form) {
    return c.html(renderLogin('Submit the admin form as form data.'), 400);
  }
  const valid = await verifyAdminToken(form.token ?? '', c.env.ADMIN_TOKEN);
  if (!valid) {
    recordAdminLoginFailure(key);
    return c.html(renderLogin('Invalid admin token.'), 401);
  }
  clearAdminLoginFailures(key);
  const sessionValue = await adminSessionValue(c.env.ADMIN_TOKEN);
  if (!sessionValue) return c.html(renderLogin('Admin is not configured.'), 503);
  setAdminCookie(c, sessionValue);
  await writeAuditLog(c.env.DB, {
    actorType: 'admin',
    actorUserId: null,
    action: 'admin.login',
    targetType: 'admin',
    targetId: 'admin',
    metadata: {},
    now: Date.now(),
  });
  return c.redirect('/admin', 303);
}

export async function handleAdminLogout(c: Context<AppEnv>): Promise<Response> {
  clearAdminCookie(c);
  c.header('Cache-Control', 'no-store');
  if (c.env.ADMIN_TOKEN && (await isAdminAuthenticated(c))) {
    await writeAuditLog(c.env.DB, {
      actorType: 'admin',
      actorUserId: null,
      action: 'admin.logout',
      targetType: 'admin',
      targetId: 'admin',
      metadata: {},
      now: Date.now(),
    });
  }
  return c.redirect('/admin', 303);
}

export async function handleAdminPage(c: Context<AppEnv>): Promise<Response> {
  c.header('Cache-Control', 'no-store');
  if (!c.env.ADMIN_TOKEN) {
    return c.html(
      layout(
        'Admin unavailable',
        '<h1>Admin unavailable</h1><p>ADMIN_TOKEN is not configured.</p>',
      ),
      503,
    );
  }
  if (!(await isAdminAuthenticated(c))) {
    return c.html(renderLogin(), 200);
  }
  const notice = c.req.query('notice') === 'activated' ? 'Order activated and plan updated.' : '';
  return c.html(await renderAdminDashboard(c, { notice }));
}

export async function handleAdminActivateOrder(c: Context<AppEnv>): Promise<Response> {
  c.header('Cache-Control', 'no-store');
  if (!c.env.ADMIN_TOKEN) {
    return c.html(
      layout(
        'Admin unavailable',
        '<h1>Admin unavailable</h1><p>ADMIN_TOKEN is not configured.</p>',
      ),
      503,
    );
  }
  if (!(await isAdminAuthenticated(c))) {
    return c.html(renderLogin('Sign in to activate an order.'), 401);
  }
  const orderId = c.req.param('id') ?? '';
  const form = await parseForm(c);
  if (!form) {
    return c.html(
      await renderAdminDashboard(c, { error: 'Submit the activation form as form data.' }),
      400,
    );
  }
  try {
    await activateOrder(c.env.DB, orderId, form.tx_hash ?? '', Date.now());
    return c.redirect('/admin?notice=activated', 303);
  } catch (error) {
    if (error instanceof DomainError) {
      return c.html(await renderAdminDashboard(c, { error: error.message }), 400);
    }
    throw error;
  }
}

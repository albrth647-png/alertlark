import type { Context } from 'hono';
import type { AppEnv } from '../shared/env';
import { writeAuditLog } from '../shared/audit';
import { DomainError } from '../shared/errors';
import { escapeHtml } from '../shared/html';
import { getRequestUser } from '../auth/session';
import { getUserPlan } from '../auth/api-keys';
import { renderAuthPage } from '../auth/routes';
import { checkRateLimit, clientIp, rateLimitedJson } from '../shared/rate-limit';
import { listMonitors, type MonitorRow } from '../monitors/service';
import {
  createExportToken,
  isPaidExportPlan,
  listExportTokens,
  resolveExportToken,
  revokeExportToken,
  buildWacz,
  type ExportTokenView,
} from '../export/service';

const MAX_FORM_BYTES = 16 * 1024;

function errorPage(
  c: Context<AppEnv>,
  status: 400 | 403 | 404 | 415,
  title: string,
  message: string,
): Response {
  c.header('Cache-Control', 'no-store');
  return c.html(
    renderAuthPage({ title, message, action: { href: '/app/exports', label: 'Back to exports' } }),
    status,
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

function formatUtc(ms: number | null): string {
  if (!ms) return 'Never';
  return `${new Date(ms).toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

function renderTokenList(tokens: ExportTokenView[]): string {
  if (tokens.length === 0) {
    return '<p class="report-meta">No export tokens yet.</p>';
  }
  const rows = tokens
    .map((token) => {
      const revoke =
        token.status === 'active'
          ? `<form class="inline-form" method="post" action="/app/exports/${encodeURIComponent(token.id)}/revoke"><button class="btn btn-secondary btn-sm" type="submit">Revoke</button></form>`
          : '';
      return `<tr>
        <td>${escapeHtml(token.id)}</td>
        <td>${escapeHtml(token.monitor_id)}</td>
        <td>${escapeHtml(token.status)}</td>
        <td>${formatUtc(token.created_at)}</td>
        <td>${formatUtc(token.expires_at)}</td>
        <td>${revoke}</td>
      </tr>`;
    })
    .join('');
  return `<div class="table-wrap"><table class="report-table">
    <thead><tr><th>Token</th><th>Monitor</th><th>Status</th><th>Created</th><th>Expires</th><th></th></tr></thead>
    <tbody>${rows}</tbody>
  </table></div>`;
}

export async function handleExportsPage(c: Context<AppEnv>): Promise<Response> {
  const user = await getRequestUser(c);
  if (!user) return c.redirect('/', 302);
  const plan = await getUserPlan(c.env.DB, user.id);
  const tokens = await listExportTokens(c.env.DB, user.id);
  const monitors = await listMonitors(c.env.DB, user.id);
  c.header('Cache-Control', 'no-store');

  const paid = isPaidExportPlan(plan);
  const createSection = paid
    ? `<section class="report-window" aria-labelledby="create-title">
        <h2 id="create-title">Create export token</h2>
        <form method="post" action="/app/exports" class="stack-form">
          <label class="field"><span>Monitor</span>
            <select name="monitor_id" required>
              ${monitors
                .map(
                  (m: MonitorRow) =>
                    `<option value="${escapeHtml(m.id)}">${escapeHtml(m.name)}</option>`,
                )
                .join('')}
            </select>
          </label>
          <label class="field"><span>Expiry</span>
            <select name="expires_in_days">
              <option value="30" selected>30 days</option>
              <option value="90">90 days</option>
              <option value="never">Never</option>
            </select>
          </label>
          <button class="btn btn-primary" type="submit">Create export token</button>
        </form>
      </section>`
    : `<section class="report-window" aria-labelledby="plan-title">
        <h2 id="plan-title">Starter or Pro required</h2>
        <p class="section-lead">WACZ export requires Starter or Pro.</p>
      </section>`;

  return c.html(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>WACZ Export — AlertLark</title>
    <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
    <link rel="stylesheet" href="/assets/app.css" />
  </head>
  <body>
    <a class="skip-link" href="#main">Skip to content</a>
    <main id="main" class="container section">
      <p class="eyebrow">Dashboard</p>
      <h1>WACZ Export</h1>
      <p class="section-lead">Export monitor snapshots as WACZ.</p>
      ${createSection}
      <section class="report-window" aria-labelledby="tokens-title">
        <h2 id="tokens-title">Export tokens</h2>
        ${renderTokenList(tokens)}
      </section>
      <p><a href="/app">Back to dashboard</a></p>
    </main>
  </body>
</html>`);
}

export async function handleCreateExportTokenWeb(c: Context<AppEnv>): Promise<Response> {
  const user = await getRequestUser(c);
  if (!user) return c.redirect('/', 302);
  const form = await parseFormBody(c);
  if (!form) {
    return errorPage(c, 415, 'Invalid form', 'Submit the export form as form data.');
  }
  const plan = await getUserPlan(c.env.DB, user.id);
  const monitorId = (form.monitor_id ?? '').trim();
  const expiryRaw = (form.expires_in_days ?? '30').trim() || '30';
  const expiresInDays = expiryRaw === 'never' ? null : Number(expiryRaw);
  try {
    const created = await createExportToken(
      c.env.DB,
      user.id,
      plan,
      { monitor_id: monitorId, expires_in_days: expiresInDays },
      Date.now(),
    );
    const tokens = await listExportTokens(c.env.DB, user.id);
    c.header('Cache-Control', 'no-store');
    // show token once
    const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"/><title>Export token</title><link rel="stylesheet" href="/assets/app.css"/></head><body><a class="skip-link" href="#main">Skip to content</a><main id="main" class="container section"><h1>Export token created</h1><pre class="diff-snippet">${escapeHtml(created.token)}</pre>${renderTokenList(tokens)}<p><a href="/app/exports">Back</a></p></main></body></html>`;
    return c.html(html);
  } catch (error) {
    if (error instanceof DomainError) {
      return errorPage(
        c,
        error.status === 403 ? 403 : 400,
        'Export token not created',
        error.message,
      );
    }
    throw error;
  }
}

export async function handleRevokeExportTokenWeb(c: Context<AppEnv>): Promise<Response> {
  const user = await getRequestUser(c);
  if (!user) return c.redirect('/', 302);
  const tokenId = c.req.param('id') ?? '';
  await revokeExportToken(c.env.DB, user.id, tokenId, Date.now());
  return c.redirect('/app/exports', 303);
}

function publicNotFound(c: Context<AppEnv>): Response {
  return c.text('Not found', 404);
}

export async function handlePublicExport(c: Context<AppEnv>): Promise<Response> {
  c.header('Cache-Control', 'no-store');
  c.header('X-Robots-Tag', 'noindex, nofollow');
  c.header('Referrer-Policy', 'no-referrer');
  const now = Date.now();
  const rate = await checkRateLimit(c, 'export', clientIp(c), now);
  if (!rate.allowed) {
    return rateLimitedJson(c, rate);
  }
  const file = c.req.param('token') ?? '';
  const rawToken = file.replace(/\.wacz$/i, '');
  const token = await resolveExportToken(c.env.DB, rawToken, now);
  if (!token) return publicNotFound(c);
  try {
    const bytes = await buildWacz(c.env.DB, token.monitor_id, token.user_id, token.plan, now);
    await writeAuditLog(c.env.DB, {
      actorUserId: token.user_id,
      actorType: 'user',
      action: 'export.download',
      targetType: 'export_token',
      targetId: token.id,
      metadata: { monitor_id: token.monitor_id, bytes: bytes.length },
      now,
    });
    const headers = new Headers();
    headers.set('Content-Type', 'application/wacz+zip');
    headers.set('Content-Length', String(bytes.length));
    headers.set('Content-Disposition', `attachment; filename="monitor-${token.monitor_id}.wacz"`);
    headers.set('Cache-Control', 'no-store');
    headers.set('X-Robots-Tag', 'noindex, nofollow');
    headers.set('Referrer-Policy', 'no-referrer');
    return new Response(bytes as unknown as BodyInit, { status: 200, headers });
  } catch (error) {
    if (error instanceof DomainError) {
      return publicNotFound(c);
    }
    throw error;
  }
}

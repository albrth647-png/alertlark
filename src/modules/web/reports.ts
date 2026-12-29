import type { Context } from 'hono';
import type { AppEnv } from '../shared/env';
import { flagEnabled } from '../shared/env';
import { DomainError } from '../shared/errors';
import { escapeHtml } from '../shared/html';
import { getRequestUser } from '../auth/session';
import { renderAuthPage } from '../auth/routes';
import { planLimitsForPlan } from '../monitors/service';
import {
  createReport,
  getReportByToken,
  listReports,
  regenerateReport,
  revokeReport,
} from '../evidence/service';
import { getUserPlan } from '../auth/api-keys';

const MAX_FORM_BYTES = 16 * 1024;

function errorPage(
  c: Context<AppEnv>,
  status: 400 | 403 | 404 | 415 | 422,
  title: string,
  message: string,
  action = { href: '/app/reports', label: 'Back to reports' },
): Response {
  c.header('Cache-Control', 'no-store');
  return c.html(renderAuthPage({ title, message, action }), status);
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

function monthStartUtc(now: number): number {
  const date = new Date(now);
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1, 0, 0, 0, 0);
}

function formatUtc(ms: number | null): string {
  if (!ms) return 'Never';
  return `${new Date(ms).toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

function renderReportList(reports: Awaited<ReturnType<typeof listReports>>): string {
  if (reports.length === 0) {
    return '<p class="report-meta">No reports yet.</p>';
  }
  const rows = reports
    .map((report) => {
      const status = report.revoked_at
        ? 'Revoked'
        : report.expires_at <= Date.now()
          ? 'Expired'
          : 'Active';
      return `<tr>
        <td>${escapeHtml(report.title)}</td>
        <td>${escapeHtml(report.client_label ?? '—')}</td>
        <td>${formatUtc(report.period_start)} to ${formatUtc(report.period_end)}</td>
        <td>${status}</td>
        <td>${formatUtc(report.expires_at)}</td>
        <td>${report.view_count}</td>
        <td>
          ${
            status === 'Active'
              ? `<form class="inline-form" method="post" action="/app/reports/${encodeURIComponent(report.id)}/revoke"><button class="btn btn-secondary btn-sm" type="submit">Revoke</button></form>
                 <form class="inline-form" method="post" action="/app/reports/${encodeURIComponent(report.id)}/regenerate"><button class="btn btn-secondary btn-sm" type="submit">Regenerate</button></form>`
              : ''
          }
        </td>
      </tr>`;
    })
    .join('');
  return `<div class="table-wrap"><table class="report-table">
    <thead><tr><th>Title</th><th>Client</th><th>Period</th><th>Status</th><th>Expires</th><th>Views</th><th></th></tr></thead>
    <tbody>${rows}</tbody>
  </table></div>`;
}

export async function handleReportsPage(c: Context<AppEnv>): Promise<Response> {
  const user = await getRequestUser(c);
  if (!user) return c.redirect('/', 302);
  const now = Date.now();
  const reports = await listReports(c.env.DB, user.id);
  const limits = planLimitsForPlan(user.plan);
  const used = reports.filter((report) => report.created_at >= monthStartUtc(now)).length;
  const tokenToShow = c.req.query('token');
  c.header('Cache-Control', 'no-store');
  return c.html(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Reports — AlertLark</title>
    <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
    <link rel="stylesheet" href="/assets/app.css" />
  </head>
  <body>
    <a class="skip-link" href="#main">Skip to content</a>
    <main id="main" class="container section">
      <p class="eyebrow">Dashboard</p>
      <h1>Evidence Reports</h1>
      <p class="section-lead">Quota used this month: ${used} / ${limits.evidenceReportsPerMonth} (${escapeHtml(limits.name)} plan).</p>
      ${
        tokenToShow
          ? `<section class="report-window" aria-labelledby="token-title">
              <h2 id="token-title">Shareable link (shown once)</h2>
              <p class="report-meta">Copy this link now. It will not be shown again.</p>
              <pre class="diff-snippet">${escapeHtml(`${c.env.APP_URL ?? 'https://alertlark.relvidra.workers.dev'}/r/${tokenToShow}`)}</pre>
            </section>`
          : ''
      }
      <section class="report-window" aria-labelledby="create-title">
        <h2 id="create-title">Create report</h2>
        <form method="post" action="/app/reports" class="stack-form">
          <label class="field"><span>Title</span><input name="title" type="text" required maxlength="120" /></label>
          <label class="field"><span>Client label (optional filter)</span><input name="client_label" type="text" maxlength="100" /></label>
          <label class="field"><span>Period start</span><input name="period_start" type="date" required /></label>
          <label class="field"><span>Period end</span><input name="period_end" type="date" required /></label>
          <label class="field"><span>Expiry days (1-90)</span><input name="expires_in_days" type="number" min="1" max="90" value="30" /></label>
          <button class="btn btn-primary" type="submit">Create report</button>
        </form>
      </section>
      <section class="report-window" aria-labelledby="reports-title">
        <h2 id="reports-title">Reports</h2>
        ${renderReportList(reports)}
      </section>
      <p><a href="/app">Back to dashboard</a> · <a href="/app/settings">Settings</a> · <a href="/app/billing">Billing</a> · <a href="/terms">Terms</a> · <a href="/privacy">Privacy</a></p>
    </main>
  </body>
</html>`);
}

export async function handleCreateReport(c: Context<AppEnv>): Promise<Response> {
  const user = await getRequestUser(c);
  if (!user) return c.redirect('/', 302);
  if (!flagEnabled(c.env.EVIDENCE_REPORTS_ENABLED, true)) {
    return errorPage(
      c,
      403,
      'Evidence Reports disabled',
      'Evidence Reports are temporarily disabled in this environment.',
    );
  }
  const form = await parseFormBody(c);
  if (!form) {
    return errorPage(c, 415, 'Invalid form', 'Submit the report form as form data.');
  }
  const title = (form.title ?? '').trim();
  const clientLabel = (form.client_label ?? '').trim() || null;
  const startValue = form.period_start ? `${form.period_start}T00:00:00.000Z` : '';
  const endValue = form.period_end ? `${form.period_end}T23:59:59.999Z` : '';
  const periodStart = startValue ? Date.parse(startValue) : NaN;
  const periodEnd = endValue ? Date.parse(endValue) : NaN;
  const expiresInDays = form.expires_in_days ? Number(form.expires_in_days) : 30;

  const plan = await getUserPlan(c.env.DB, user.id);
  try {
    const result = await createReport(
      c.env.DB,
      user.id,
      plan,
      {
        title,
        client_label: clientLabel,
        client_label_filter: clientLabel,
        period_start: periodStart,
        period_end: periodEnd,
        expires_in_days: expiresInDays,
      },
      Date.now(),
    );
    // Show token on this page by redirecting with token in query is less ideal; render directly.
    const reports = await listReports(c.env.DB, user.id);
    const limits = planLimitsForPlan(user.plan);
    const now = Date.now();
    const used = reports.filter((report) => report.created_at >= monthStartUtc(now)).length;
    c.header('Cache-Control', 'no-store');
    return c.html(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Reports — AlertLark</title>
    <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
    <link rel="stylesheet" href="/assets/app.css" />
  </head>
  <body>
    <a class="skip-link" href="#main">Skip to content</a>
    <main id="main" class="container section">
      <p class="eyebrow">Dashboard</p>
      <h1>Evidence Reports</h1>
      <p class="section-lead">Quota used this month: ${used} / ${limits.evidenceReportsPerMonth} (${escapeHtml(limits.name)} plan).</p>
      <section class="report-window" aria-labelledby="token-title">
        <h2 id="token-title">Shareable link (shown once)</h2>
        <p class="report-meta">Copy this link now. It will not be shown again.</p>
        <pre class="diff-snippet">${escapeHtml(`${user && (c.env.APP_URL || 'https://alertlark.relvidra.workers.dev')}/r/${result.token}`)}</pre>
      </section>
      <section class="report-window" aria-labelledby="reports-title">
        <h2 id="reports-title">Reports</h2>
        ${renderReportList(reports)}
      </section>
      <p><a href="/app/reports">Create another</a> · <a href="/app">Dashboard</a></p>
    </main>
  </body>
</html>`);
  } catch (error) {
    if (error instanceof DomainError) {
      const status = error.status === 403 ? 403 : error.status === 422 ? 422 : 400;
      return errorPage(c, status, 'Report not created', error.message);
    }
    throw error;
  }
}

export async function handleRevokeReport(c: Context<AppEnv>): Promise<Response> {
  const user = await getRequestUser(c);
  if (!user) return c.redirect('/', 302);
  const reportId = c.req.param('id') ?? '';
  await revokeReport(c.env.DB, user.id, reportId, Date.now());
  return c.redirect('/app/reports', 303);
}

export async function handleRegenerateReport(c: Context<AppEnv>): Promise<Response> {
  const user = await getRequestUser(c);
  if (!user) return c.redirect('/', 302);
  if (!flagEnabled(c.env.EVIDENCE_REPORTS_ENABLED, true)) {
    return errorPage(
      c,
      403,
      'Evidence Reports disabled',
      'Evidence Reports are temporarily disabled in this environment.',
    );
  }
  const reportId = c.req.param('id') ?? '';
  const plan = await getUserPlan(c.env.DB, user.id);
  try {
    const result = await regenerateReport(c.env.DB, user.id, plan, reportId, Date.now());
    if (!result) {
      return errorPage(c, 404, 'Report not found', 'This report does not exist.');
    }
    const reports = await listReports(c.env.DB, user.id);
    c.header('Cache-Control', 'no-store');
    return c.html(`<!doctype html>
<html lang="en">
  <head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /><title>Reports — AlertLark</title><link rel="icon" href="/favicon.svg" type="image/svg+xml" /><link rel="stylesheet" href="/assets/app.css" /></head>
  <body>
    <a class="skip-link" href="#main">Skip to content</a>
    <main id="main" class="container section">
    <h1>Evidence Reports</h1>
    <section class="report-window">
      <h2>New shareable link (shown once)</h2>
      <pre class="diff-snippet">${escapeHtml(`${c.env.APP_URL ?? 'https://alertlark.relvidra.workers.dev'}/r/${result.token}`)}</pre>
    </section>
    <section class="report-window"><h2>Reports</h2>${renderReportList(reports)}</section>
    <p><a href="/app/reports">Back</a></p>
  </main></body></html>`);
  } catch (error) {
    if (error instanceof DomainError) {
      return errorPage(
        c,
        error.status === 403 ? 403 : 400,
        'Report not regenerated',
        error.message,
      );
    }
    throw error;
  }
}

export function renderPublicReport(payload: Record<string, unknown>): string {
  const monitors = Array.isArray(payload.monitors) ? payload.monitors : [];
  const verified = Array.isArray(payload.verified_changes) ? payload.verified_changes : [];
  const incidents = Array.isArray(payload.health_incidents) ? payload.health_incidents : [];
  const coverage = (payload.coverage as Record<string, unknown>) ?? {};
  const noise = (payload.noise as Record<string, unknown>) ?? {};
  const webhooks = (payload.webhooks as Record<string, unknown>) ?? {};

  const monitorRows = monitors
    .map((monitor) => {
      const m = monitor as Record<string, unknown>;
      return `<tr><td>${escapeHtml(String(m.name ?? ''))}</td><td>${escapeHtml(String(m.client_label ?? '—'))}</td></tr>`;
    })
    .join('');

  const changeRows = verified
    .map((change) => {
      const cng = change as Record<string, unknown>;
      return `<tr>
        <td>${escapeHtml(String(cng.created_at ? new Date(cng.created_at as number).toISOString().slice(0, 16).replace('T', ' ') : ''))} UTC</td>
        <td>${escapeHtml(String(cng.monitor_name ?? ''))}</td>
        <td><pre class="diff-snippet diff">${escapeHtml(String(cng.diff ?? ''))}</pre></td>
      </tr>`;
    })
    .join('');

  const incidentRows = incidents
    .map((incident) => {
      const inc = incident as Record<string, unknown>;
      return `<tr>
        <td>${escapeHtml(String(inc.created_at ? new Date(inc.created_at as number).toISOString().slice(0, 16).replace('T', ' ') : ''))} UTC</td>
        <td>${escapeHtml(String(inc.monitor_name ?? ''))}</td>
        <td>${escapeHtml(String(inc.type ?? ''))}</td>
      </tr>`;
    })
    .join('');

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(String(payload.title ?? 'Evidence Report'))} — AlertLark</title>
    <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
    <link rel="stylesheet" href="/assets/app.css" />
  </head>
  <body>
    <a class="skip-link" href="#main">Skip to content</a>
    <main id="main" class="container section">
      <p class="eyebrow">Evidence Report</p>
      <h1>${escapeHtml(String(payload.title ?? 'Evidence Report'))}</h1>
      <p class="section-lead">${escapeHtml(String(payload.client_label ?? ''))}</p>
      <p class="report-meta">Period: ${escapeHtml(formatUtc(payload.period_start as number))} to ${escapeHtml(formatUtc(payload.period_end as number))}</p>
      <p class="report-meta">Generated: ${escapeHtml(formatUtc(payload.generated_at as number))}</p>
      ${
        payload.value_message
          ? `<p class="sample-banner" role="status">${escapeHtml(String(payload.value_message))}</p>`
          : ''
      }
      <section class="report-window" aria-labelledby="coverage-title">
        <h2 id="coverage-title">Coverage</h2>
        <table class="report-table"><tbody>
          <tr><th>Checks</th><td>${escapeHtml(String(coverage.checks_total ?? 0))}</td></tr>
          <tr><th>Success</th><td>${escapeHtml(String(coverage.checks_success ?? 0))}</td></tr>
          <tr><th>Failed</th><td>${escapeHtml(String(coverage.checks_failed ?? 0))}</td></tr>
          <tr><th>Success rate</th><td>${escapeHtml(String(coverage.success_rate ?? 0))}%</td></tr>
        </tbody></table>
      </section>
      <section class="report-window" aria-labelledby="monitors-title">
        <h2 id="monitors-title">Monitors</h2>
        ${monitorRows.length ? `<table class="report-table"><thead><tr><th>Name</th><th>Client</th></tr></thead><tbody>${monitorRows}</tbody></table>` : '<p class="report-meta">No monitors.</p>'}
      </section>
      <section class="report-window" aria-labelledby="changes-title">
        <h2 id="changes-title">Verified changes</h2>
        ${changeRows.length ? `<table class="report-table"><thead><tr><th>When</th><th>Monitor</th><th>Diff</th></tr></thead><tbody>${changeRows}</tbody></table>` : '<p class="report-meta">No verified changes.</p>'}
      </section>
      <section class="report-window" aria-labelledby="health-title">
        <h2 id="health-title">Health incidents</h2>
        ${incidentRows.length ? `<table class="report-table"><thead><tr><th>When</th><th>Monitor</th><th>Type</th></tr></thead><tbody>${incidentRows}</tbody></table>` : '<p class="report-meta">No health incidents.</p>'}
      </section>
      <section class="report-window" aria-labelledby="noise-title">
        <h2 id="noise-title">Noise</h2>
        <table class="report-table"><tbody>
          <tr><th>Transient candidates</th><td>${escapeHtml(String(noise.transient_candidates ?? 0))}</td></tr>
          <tr><th>Checks filtered</th><td>${escapeHtml(String(noise.checks_noise_filtered ?? 0))}</td></tr>
          <tr><th>Feedback useful</th><td>${escapeHtml(String(noise.feedback_useful ?? 0))}</td></tr>
          <tr><th>Feedback noise</th><td>${escapeHtml(String(noise.feedback_noise ?? 0))}</td></tr>
          <tr><th>Active rules</th><td>${escapeHtml(String(noise.active_rules ?? 0))}</td></tr>
        </tbody></table>
      </section>
      <section class="report-window" aria-labelledby="webhooks-title">
        <h2 id="webhooks-title">Webhooks</h2>
        <table class="report-table"><tbody>
          <tr><th>Delivered</th><td>${escapeHtml(String(webhooks.delivered ?? 0))}</td></tr>
          <tr><th>Failed</th><td>${escapeHtml(String(webhooks.failed ?? 0))}</td></tr>
          <tr><th>Median latency (ms)</th><td>${escapeHtml(String(webhooks.median_duration_ms ?? 0))}</td></tr>
          <tr><th>Max latency (ms)</th><td>${escapeHtml(String(webhooks.max_duration_ms ?? 0))}</td></tr>
        </tbody></table>
      </section>
      ${
        payload.integrity_hash
          ? `<section class="report-window" aria-labelledby="integrity-title">
              <h2 id="integrity-title">Integrity</h2>
              <p class="report-meta">SHA-256 hash of the frozen report payload. Recompute it from the JSON payload to verify that the report has not changed.</p>
              <pre class="diff-snippet">${escapeHtml(String(payload.integrity_hash))}</pre>
            </section>`
          : ''
      }
      <p class="report-meta"><button type="button" data-print>Print this page to save as PDF.</button></p>
    </main>
  </body>
</html>`;
}

export async function handlePublicReport(c: Context<AppEnv>): Promise<Response> {
  const token = c.req.param('token') ?? '';
  if (!flagEnabled(c.env.EVIDENCE_REPORTS_ENABLED, true)) {
    c.header('Cache-Control', 'no-store');
    c.header('X-Robots-Tag', 'noindex, nofollow, noarchive');
    c.header('Referrer-Policy', 'no-referrer');
    return c.html(
      '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Not found — AlertLark</title><link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="stylesheet" href="/assets/app.css"></head><body><a class="skip-link" href="#main">Skip to content</a><main id="main" class="container section"><h1>Report not found</h1><p><a href="/">Back to AlertLark</a></p></main></body></html>',
      404,
    );
  }
  const report = await getReportByToken(c.env.DB, token, Date.now());
  if (!report) {
    c.header('Cache-Control', 'no-store');
    c.header('X-Robots-Tag', 'noindex, nofollow, noarchive');
    c.header('Referrer-Policy', 'no-referrer');
    return c.html(
      '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Not found — AlertLark</title><link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="stylesheet" href="/assets/app.css"></head><body><a class="skip-link" href="#main">Skip to content</a><main id="main" class="container section"><h1>Report not found</h1><p><a href="/">Back to AlertLark</a></p></main></body></html>',
      404,
    );
  }
  const payload = (() => {
    try {
      return JSON.parse(report.payload) as Record<string, unknown>;
    } catch {
      return {};
    }
  })();
  c.header('Cache-Control', 'no-store');
  c.header('X-Robots-Tag', 'noindex, nofollow, noarchive');
  c.header('Referrer-Policy', 'no-referrer');
  return c.html(renderPublicReport(payload));
}

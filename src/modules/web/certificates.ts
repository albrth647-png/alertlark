import type { Context } from 'hono';
import type { AppEnv } from '../shared/env';
import { flagEnabled } from '../shared/env';
import { DomainError } from '../shared/errors';
import { escapeHtml } from '../shared/html';
import { getRequestUser } from '../auth/session';
import { getUserPlan } from '../auth/api-keys';
import { planLimitsForPlan } from '../monitors/service';
import { createReport, listReports } from '../evidence/service';

const MAX_FORM_BYTES = 16 * 1024;

function errorPage(
  c: Context<AppEnv>,
  status: 400 | 403 | 404 | 415 | 422,
  title: string,
  message: string,
): Response {
  c.header('Cache-Control', 'no-store');
  return c.html(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(title)} — AlertLark</title><link rel="stylesheet" href="/assets/app.css"></head><body><a class="skip-link" href="#main">Skip to content</a><main id="main" class="container section"><h1>${escapeHtml(title)}</h1><p>${escapeHtml(message)}</p><p><a href="/app/certificates">Back to certificates</a></p></main></body></html>`,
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

function previousMonthValue(now: number): string {
  const date = new Date(now);
  const previous = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() - 1, 1));
  return `${previous.getUTCFullYear()}-${String(previous.getUTCMonth() + 1).padStart(2, '0')}`;
}

function monthBounds(month: string): { start: number; end: number } | null {
  const match = /^(\d{4})-(\d{2})$/.exec(month);
  if (!match) return null;
  const year = Number(match[1]);
  const monthIndex = Number(match[2]) - 1;
  if (monthIndex < 0 || monthIndex > 11) return null;
  const start = Date.UTC(year, monthIndex, 1, 0, 0, 0, 0);
  const end = Date.UTC(year, monthIndex + 1, 1, 0, 0, 0, 0);
  return { start, end };
}

export async function handleCertificatesPage(c: Context<AppEnv>): Promise<Response> {
  const user = await getRequestUser(c);
  if (!user) return c.redirect('/', 302);
  const now = Date.now();
  const reports = await listReports(c.env.DB, user.id);
  const used = reports.filter((report) => report.created_at >= new Date(now).setUTCDate(1)).length;
  const limits = planLimitsForPlan(user.plan);
  c.header('Cache-Control', 'no-store');
  return c.html(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Coverage certificates — AlertLark</title>
    <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
    <link rel="stylesheet" href="/assets/app.css" />
  </head>
  <body>
    <a class="skip-link" href="#main">Skip to content</a>
    <main id="main" class="container section">
      <p class="eyebrow">Dashboard</p>
      <h1>Coverage certificates</h1>
      <p class="section-lead">Generate a monthly coverage certificate from real monitoring data. The certificate is a frozen Evidence Report with an integrity hash and a shareable link.</p>
      <p class="report-meta">Quota used this month: ${used} / ${limits.evidenceReportsPerMonth} (${escapeHtml(limits.name)} plan).</p>
      <section class="report-window" aria-labelledby="create-title">
        <h2 id="create-title">Create certificate</h2>
        <form method="post" action="/app/certificates" class="stack-form">
          <label class="field"><span>Month</span><input name="month" type="month" required value="${escapeHtml(previousMonthValue(now))}" /></label>
          <button class="btn btn-primary" type="submit">Create certificate</button>
        </form>
      </section>
      <section class="report-window" aria-labelledby="reports-title">
        <h2 id="reports-title">Certificates and reports</h2>
        <p class="report-meta">Certificates are stored as Evidence Reports and appear in the reports list.</p>
        <p><a href="/app/reports">Open reports</a></p>
      </section>
      <p><a href="/app">Back to dashboard</a> · <a href="/app/reports">Reports</a> · <a href="/app/settings">Settings</a></p>
    </main>
  </body>
</html>`);
}

export async function handleCreateCertificate(c: Context<AppEnv>): Promise<Response> {
  const user = await getRequestUser(c);
  if (!user) return c.redirect('/', 302);
  if (!flagEnabled(c.env.EVIDENCE_REPORTS_ENABLED, true)) {
    return errorPage(
      c,
      403,
      'Evidence Reports disabled',
      'Coverage certificates are temporarily disabled in this environment.',
    );
  }
  const form = await parseFormBody(c);
  if (!form) {
    return errorPage(c, 415, 'Invalid form', 'Submit the certificate form as form data.');
  }
  const month = (form.month ?? '').trim();
  const bounds = monthBounds(month);
  if (!bounds) {
    return errorPage(c, 400, 'Invalid month', 'Choose a valid month.');
  }
  const plan = await getUserPlan(c.env.DB, user.id);
  try {
    const result = await createReport(
      c.env.DB,
      user.id,
      plan,
      {
        title: `Coverage Certificate - ${month}`,
        period_start: bounds.start,
        period_end: bounds.end,
        expires_in_days: 30,
      },
      Date.now(),
    );
    return c.redirect(`/app/reports?token=${encodeURIComponent(result.token)}`, 303);
  } catch (error) {
    if (error instanceof DomainError) {
      const status = error.status === 403 ? 403 : error.status === 422 ? 422 : 400;
      return errorPage(c, status, 'Certificate not created', error.message);
    }
    throw error;
  }
}

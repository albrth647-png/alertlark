import type { Context } from 'hono';
import type { AppEnv } from '../shared/env';
import { escapeHtml } from '../shared/html';
import type { PlanLimits } from '../shared/plans';
import { getSessionUser, readCookie, SESSION_COOKIE, type SessionUser } from '../auth/session';
import { listMonitors, planLimitsForPlan, type MonitorRow } from '../monitors/service';

const BRAND_MARK =
  '<svg class="brand-mark" viewBox="0 0 32 32" width="28" height="28" aria-hidden="true" focusable="false"><rect x="0.75" y="0.75" width="30.5" height="30.5" rx="8" fill="#0e1223" stroke="#334155" stroke-width="1.5"/><path d="M8 11h16" stroke="#94a3b8" stroke-width="2.4" stroke-linecap="round"/><path d="M8 16h16" stroke="#22c55e" stroke-width="2.4" stroke-linecap="round"/><path d="M16 21h8" stroke="#22c55e" stroke-width="2.4" stroke-linecap="round"/><path d="M11 19v4M9 21h4" stroke="#22c55e" stroke-width="2.4" stroke-linecap="round"/></svg>';

function formatUtc(ms: number | null): string {
  if (!ms) return 'Never';
  return `${new Date(ms).toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

function renderMonitorRows(monitors: MonitorRow[]): string {
  if (monitors.length === 0) {
    return '<p class="report-meta">No monitors yet. Create one to start watching a page.</p>';
  }
  const rows = monitors
    .map((monitor) => {
      const href = `/app/monitors/${encodeURIComponent(monitor.id)}`;
      const client = monitor.client_label
        ? `<br><span class="report-meta">${escapeHtml(monitor.client_label)}</span>`
        : '';
      return `<tr>
        <td><a href="${href}">${escapeHtml(monitor.name)}</a>${client}</td>
        <td>${monitor.active === 1 ? 'Active' : 'Paused'}</td>
        <td>${escapeHtml(monitor.health_status)}</td>
        <td>${formatUtc(monitor.last_success_at)}</td>
      </tr>`;
    })
    .join('');
  return `<table class="report-table">
    <thead>
      <tr><th>Monitor</th><th>Status</th><th>Health</th><th>Last success</th></tr>
    </thead>
    <tbody>${rows}</tbody>
  </table>`;
}

export function renderDashboardPage(
  user: SessionUser,
  monitors: MonitorRow[],
  limits: PlanLimits,
): string {
  const activeCount = monitors.filter((monitor) => monitor.active === 1).length;
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="theme-color" content="#020617" />
    <title>Dashboard — AlertLark</title>
    <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
    <link rel="stylesheet" href="/assets/app.css" />
    <script src="/assets/app.js" defer></script>
  </head>
  <body>
    <a class="skip-link" href="#main">Skip to content</a>
    <header class="site-header">
      <div class="container header-inner">
        <a class="brand" href="/app" aria-label="AlertLark dashboard">
          ${BRAND_MARK}
          <span>AlertLark</span>
        </a>
        <form class="inline-form" method="post" action="/auth/logout">
          <button class="btn btn-secondary btn-sm" type="submit">Sign out</button>
        </form>
      </div>
    </header>
    <main id="main" class="container section">
      <span class="eyebrow">Dashboard</span>
      <h1>Welcome back.</h1>
      <p class="section-lead">
        Signed in as <code>${escapeHtml(user.github_login)}</code>. Plan: <strong>${escapeHtml(limits.name)}</strong>.
      </p>
      <section class="report-window" aria-labelledby="monitors-title">
        <div class="section-head">
          <div>
            <h2 id="monitors-title">Monitors</h2>
            <p class="report-meta">Active monitors: ${activeCount} / ${limits.maxMonitors} (${escapeHtml(limits.name)} plan).</p>
          </div>
          <a class="btn btn-primary" href="/app/monitors/new">New monitor</a>
        </div>
        ${renderMonitorRows(monitors)}
      </section>
    </main>
  </body>
</html>`;
}

export async function handleAppPage(c: Context<AppEnv>): Promise<Response> {
  const token = readCookie(c.req.header('cookie'), SESSION_COOKIE);
  const user = token ? await getSessionUser(c.env.DB, token, Date.now()) : null;
  if (!user) {
    return c.redirect('/', 302);
  }
  const monitors = await listMonitors(c.env.DB, user.id);
  const limits = planLimitsForPlan(user.plan);
  c.header('Cache-Control', 'no-store');
  return c.html(renderDashboardPage(user, monitors, limits));
}

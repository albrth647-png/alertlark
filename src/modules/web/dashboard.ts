import type { Context } from 'hono';
import type { AppEnv } from '../shared/env';
import { escapeHtml } from '../shared/html';
import type { PlanLimits } from '../shared/plans';
import { DEFAULT_SUPPORT_EMAIL, supportEmail } from './legal';
import { getSessionUser, readCookie, SESSION_COOKIE, type SessionUser } from '../auth/session';
import { listMonitors, planLimitsForPlan, type MonitorRow } from '../monitors/service';

const BRAND_MARK =
  '<svg class="brand-mark" viewBox="0 0 32 32" width="28" height="28" aria-hidden="true" focusable="false"><rect x="0.75" y="0.75" width="30.5" height="30.5" rx="8" fill="#0e1223" stroke="#334155" stroke-width="1.5"/><path d="M8 11h16" stroke="#94a3b8" stroke-width="2.4" stroke-linecap="round"/><path d="M8 16h16" stroke="#22c55e" stroke-width="2.4" stroke-linecap="round"/><path d="M16 21h8" stroke="#22c55e" stroke-width="2.4" stroke-linecap="round"/><path d="M11 19v4M9 21h4" stroke="#22c55e" stroke-width="2.4" stroke-linecap="round"/></svg>';

interface PendingRow {
  monitor_id: string;
  monitor_name: string;
  diff: string;
  detected_at: number;
  verify_after: number;
}

interface EventRow {
  id: string;
  monitor_id: string;
  monitor_name: string;
  type: string;
  diff: string | null;
  status: string;
  attempts: number;
  replay_count: number;
  last_error: string | null;
  created_at: number;
}

interface DeliveryRow {
  id: string;
  monitor_id: string;
  monitor_name: string;
  kind: string;
  attempt: number;
  outcome: string;
  response_status: number | null;
  error: string | null;
  attempted_at: number;
}

function formatUtc(ms: number | null): string {
  if (!ms) return 'Never';
  return `${new Date(ms).toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

export function isMonitorOverdue(monitor: MonitorRow, now: number): boolean {
  if (monitor.active !== 1) return false;
  const reference = monitor.last_checked_at ?? monitor.created_at;
  return now - reference > 2 * monitor.interval_minutes * 60 * 1000 + 5 * 60 * 1000;
}

function renderMonitorRows(
  monitors: MonitorRow[],
  pendingByMonitor: Map<string, PendingRow>,
  lastEventByMonitor: Map<string, EventRow>,
  now: number,
): string {
  if (monitors.length === 0) {
    return '<p class="report-meta">No monitors yet. Create one to start watching a page.</p>';
  }
  const rows = monitors
    .map((monitor) => {
      const href = `/app/monitors/${encodeURIComponent(monitor.id)}`;
      const client = monitor.client_label
        ? `<br><span class="report-meta">${escapeHtml(monitor.client_label)}</span>`
        : '';
      const kind =
        monitor.monitor_kind === 'radar'
          ? `<br><span class="report-meta">Radar (${escapeHtml(monitor.radar_mode ?? 'auto')})</span>`
          : '';
      const overdue = isMonitorOverdue(monitor, now);
      const health =
        monitor.health_status === 'degraded'
          ? `degraded${monitor.health_reason ? ` (${escapeHtml(monitor.health_reason)})` : ''}`
          : 'healthy';
      const healthCell = `${escapeHtml(health)}${overdue ? ' <span class="badge badge-warn">overdue</span>' : ''}`;
      const pending = pendingByMonitor.get(monitor.id);
      const pendingCell = pending
        ? `<span class="badge badge-warn">pending</span><br><span class="report-meta">verify ${formatUtc(pending.verify_after)}</span>`
        : '—';
      const lastEvent = lastEventByMonitor.get(monitor.id);
      const lastEventCell = lastEvent
        ? `${escapeHtml(lastEvent.type)}<br><span class="report-meta">${escapeHtml(lastEvent.status)} · ${formatUtc(lastEvent.created_at)}</span>`
        : '—';
      return `<tr>
        <td><a href="${href}">${escapeHtml(monitor.name)}</a>${client}${kind}</td>
        <td>${monitor.active === 1 ? 'Active' : 'Paused'}</td>
        <td>${healthCell}</td>
        <td>${formatUtc(monitor.last_checked_at)}</td>
        <td>${formatUtc(monitor.next_check_at)}</td>
        <td>${pendingCell}</td>
        <td>${lastEventCell}</td>
        <td>
          <a class="btn btn-secondary btn-sm" href="${href}">Open</a>
          <form class="inline-form" method="post" action="${href}/rebaseline"><button class="btn btn-secondary btn-sm" type="submit">Rebaseline</button></form>
          <form class="inline-form" method="post" action="${href}/webhook/test"><button class="btn btn-secondary btn-sm" type="submit">Test webhook</button></form>
          <form class="inline-form" method="post" action="${href}/delete"><button class="btn btn-secondary btn-sm" type="submit">Delete</button></form>
        </td>
      </tr>`;
    })
    .join('');
  return `<div class="table-wrap"><table class="report-table">
    <thead>
      <tr><th>Monitor</th><th>Status</th><th>Health</th><th>Last check</th><th>Next check</th><th>Pending</th><th>Last event</th><th>Actions</th></tr>
    </thead>
    <tbody>${rows}</tbody>
  </table></div>`;
}

function renderPendingSection(pending: PendingRow[]): string {
  if (pending.length === 0) {
    return '<section class="report-window" aria-labelledby="pending-title"><h2 id="pending-title">Pending candidates</h2><p class="report-meta">No changes waiting for verification.</p></section>';
  }
  const cards = pending
    .map(
      (candidate) => `<div class="change-card">
        <div class="change-head">
          <strong>${escapeHtml(candidate.monitor_name)}</strong>
          <span class="report-meta">detected ${formatUtc(candidate.detected_at)} · verify after ${formatUtc(candidate.verify_after)}</span>
        </div>
        <pre class="diff-snippet diff">${escapeHtml(candidate.diff)}</pre>
      </div>`,
    )
    .join('');
  return `<section class="report-window" aria-labelledby="pending-title">
    <h2 id="pending-title">Pending candidates</h2>
    <p class="report-meta">These changes are waiting for a re-check before any alert is sent.</p>
    <div class="monitor-actions">${cards}</div>
  </section>`;
}

function renderEventsSection(events: EventRow[]): string {
  if (events.length === 0) {
    return '<section class="report-window" aria-labelledby="events-title"><h2 id="events-title">Recent events</h2><p class="report-meta">No events yet.</p></section>';
  }
  const rows = events
    .map((event) => {
      const href = `/app/monitors/${encodeURIComponent(event.monitor_id)}`;
      const replay = `<form class="inline-form" method="post" action="${href}/events/${encodeURIComponent(event.id)}/replay"><button class="btn btn-secondary btn-sm" type="submit">Replay</button></form>`;
      const diff = event.diff
        ? `<pre class="diff-snippet diff">${escapeHtml(event.diff)}</pre>`
        : '<span class="report-meta">—</span>';
      return `<tr>
        <td><a href="${href}">${escapeHtml(event.monitor_name)}</a></td>
        <td>${escapeHtml(event.type)}</td>
        <td>${escapeHtml(event.status)}${event.last_error ? `<br><span class="report-meta">${escapeHtml(event.last_error)}</span>` : ''}</td>
        <td>${event.attempts}/3 · replays ${event.replay_count}</td>
        <td>${formatUtc(event.created_at)}</td>
        <td>${diff}</td>
        <td>${replay}</td>
      </tr>`;
    })
    .join('');
  return `<section class="report-window" aria-labelledby="events-title">
    <h2 id="events-title">Recent events</h2>
    <div class="table-wrap"><table class="report-table">
      <thead><tr><th>Monitor</th><th>Type</th><th>Delivery</th><th>Attempts</th><th>Created</th><th>Diff</th><th></th></tr></thead>
      <tbody>${rows}</tbody>
    </table></div>
  </section>`;
}

function renderDeliveriesSection(deliveries: DeliveryRow[]): string {
  if (deliveries.length === 0) {
    return '<section class="report-window" aria-labelledby="deliveries-title"><h2 id="deliveries-title">Recent webhook deliveries</h2><p class="report-meta">No webhook deliveries yet.</p></section>';
  }
  const rows = deliveries
    .map(
      (delivery) => `<tr>
        <td><a href="/app/monitors/${encodeURIComponent(delivery.monitor_id)}">${escapeHtml(delivery.monitor_name)}</a></td>
        <td>${escapeHtml(delivery.kind)}</td>
        <td>${delivery.attempt}</td>
        <td>${escapeHtml(delivery.outcome)}</td>
        <td>${delivery.response_status ?? '—'}</td>
        <td>${delivery.error ? escapeHtml(delivery.error) : '—'}</td>
        <td>${formatUtc(delivery.attempted_at)}</td>
      </tr>`,
    )
    .join('');
  return `<section class="report-window" aria-labelledby="deliveries-title">
    <h2 id="deliveries-title">Recent webhook deliveries</h2>
    <div class="table-wrap"><table class="report-table">
      <thead><tr><th>Monitor</th><th>Kind</th><th>Attempt</th><th>Outcome</th><th>HTTP</th><th>Error</th><th>When</th></tr></thead>
      <tbody>${rows}</tbody>
    </table></div>
  </section>`;
}

export function renderDashboardPage(
  user: SessionUser,
  monitors: MonitorRow[],
  limits: PlanLimits,
  extras: {
    pending?: PendingRow[];
    events?: EventRow[];
    deliveries?: DeliveryRow[];
    now?: number;
    notice?: string;
    supportEmail?: string;
  } = {},
): string {
  const support = escapeHtml(extras.supportEmail?.trim() || DEFAULT_SUPPORT_EMAIL);
  const pending = extras.pending ?? [];
  const events = extras.events ?? [];
  const deliveries = extras.deliveries ?? [];
  const now = extras.now ?? Date.now();
  const activeCount = monitors.filter((monitor) => monitor.active === 1).length;

  const pendingByMonitor = new Map<string, PendingRow>();
  for (const row of pending) {
    if (!pendingByMonitor.has(row.monitor_id)) pendingByMonitor.set(row.monitor_id, row);
  }
  const lastEventByMonitor = new Map<string, EventRow>();
  for (const event of events) {
    if (!lastEventByMonitor.has(event.monitor_id)) {
      lastEventByMonitor.set(event.monitor_id, event);
    }
  }

  const degradedMonitors = monitors.filter((monitor) => monitor.health_status === 'degraded');
  const overdueMonitors = monitors.filter((monitor) => isMonitorOverdue(monitor, now));
  const alerts: string[] = [];
  if (degradedMonitors.length > 0) {
    alerts.push(
      `${degradedMonitors.length} monitor(s) degraded: ${degradedMonitors
        .map((monitor) => escapeHtml(monitor.name))
        .join(', ')}.`,
    );
  }
  if (overdueMonitors.length > 0) {
    alerts.push(
      `${overdueMonitors.length} monitor(s) overdue: ${overdueMonitors
        .map((monitor) => escapeHtml(monitor.name))
        .join(', ')}.`,
    );
  }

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
        <nav class="site-nav" aria-label="Dashboard sections">
          <a href="/app/reports">Reports</a>
          <a href="/app/feeds">Feeds</a>
          <a href="/app/billing">Billing</a>
          <a href="/app/playbooks">Playbooks</a>
          <a href="/app/recipes">Recipes</a>
          <a href="/app/certificates">Certificates</a>
          <a href="/app/clients">Clients</a>
          <a href="/app/review">Review</a>
          <a href="/app/connections">Connections</a>
          <a href="/app/exports">Exports</a>
          <a href="/app/settings">Settings</a>
        </nav>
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
      ${alerts.map((alert) => `<p class="sample-banner" role="status">${alert}</p>`).join('')}
      ${extras.notice ? `<p class="sample-banner" role="status">${escapeHtml(extras.notice)}</p>` : ''}
      <section class="report-window" aria-labelledby="monitors-title">
        <div class="section-head">
          <div>
            <h2 id="monitors-title">Monitors</h2>
            <p class="report-meta">Active monitors: ${activeCount} / ${limits.maxMonitors} (${escapeHtml(limits.name)} plan).</p>
          </div>
          <a class="btn btn-primary" href="/app/monitors/new">New monitor</a>
        </div>
        ${renderMonitorRows(monitors, pendingByMonitor, lastEventByMonitor, now)}
      </section>
      ${renderPendingSection(pending)}
      ${renderEventsSection(events)}
      ${renderDeliveriesSection(deliveries)}
    </main>
    <footer class="site-footer">
      <div class="container footer-inner">
        <p class="footer-meta">© 2026 AlertLark · <a href="/terms">Terms</a> · <a href="/privacy">Privacy</a> · <a href="/refund-policy">Refund policy</a> · <a href="mailto:${support}">Contact</a></p>
      </div>
    </footer>
  </body>
</html>`;
}

const DASHBOARD_NOTICES: Record<string, string> = {
  'rebaseline-ok': 'Baseline reset to the current page content. No change alert was sent.',
  'test-delivered': 'Test webhook delivered.',
  'test-failed': 'Test webhook failed. Check the recent deliveries below.',
};

export async function handleAppPage(c: Context<AppEnv>): Promise<Response> {
  const token = readCookie(c.req.header('cookie'), SESSION_COOKIE);
  const user = token ? await getSessionUser(c.env.DB, token, Date.now()) : null;
  if (!user) {
    return c.redirect('/', 302);
  }
  const now = Date.now();
  const monitors = await listMonitors(c.env.DB, user.id);
  const limits = planLimitsForPlan(user.plan);

  const pending = await c.env.DB.prepare(
    `SELECT cc.monitor_id, m.name AS monitor_name, cc.diff, cc.detected_at, cc.verify_after
       FROM change_candidates cc
       JOIN monitors m ON m.id = cc.monitor_id
      WHERE m.user_id = ? AND cc.status = 'pending'
      ORDER BY cc.detected_at DESC LIMIT 50`,
  )
    .bind(user.id)
    .all<PendingRow>();

  const events = await c.env.DB.prepare(
    `SELECT e.id, e.monitor_id, m.name AS monitor_name, e.type, e.diff, e.status,
            e.attempts, e.replay_count, e.last_error, e.created_at
       FROM events e
       JOIN monitors m ON m.id = e.monitor_id
      WHERE m.user_id = ?
      ORDER BY e.created_at DESC LIMIT 15`,
  )
    .bind(user.id)
    .all<EventRow>();

  const deliveries = await c.env.DB.prepare(
    `SELECT d.id, d.monitor_id, m.name AS monitor_name, d.kind, d.attempt, d.outcome,
            d.response_status, d.error, d.attempted_at
       FROM webhook_deliveries d
       JOIN monitors m ON m.id = d.monitor_id
      WHERE m.user_id = ?
      ORDER BY d.attempted_at DESC LIMIT 15`,
  )
    .bind(user.id)
    .all<DeliveryRow>();

  const noticeKey = c.req.query('notice') ?? '';
  c.header('Cache-Control', 'no-store');
  return c.html(
    renderDashboardPage(user, monitors, limits, {
      pending: pending.results,
      events: events.results,
      deliveries: deliveries.results,
      now,
      notice: DASHBOARD_NOTICES[noticeKey],
      supportEmail: supportEmail(c),
    }),
  );
}

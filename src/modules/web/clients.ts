import type { Context } from 'hono';
import type { AppEnv } from '../shared/env';
import { escapeHtml } from '../shared/html';
import { getRequestUser } from '../auth/session';
import { getUserPlan } from '../auth/api-keys';
import { planLimitsForPlan } from '../monitors/service';

const MAX_FORM_BYTES = 16 * 1024;

interface MonitorGroupRow {
  id: string;
  name: string;
  client_label: string | null;
  active: number;
  health_status: string;
}

interface BrandRow {
  client_label: string;
  display_name: string | null;
  color: string | null;
}

interface ClientGroup {
  label: string;
  brand: BrandRow | null;
  monitors: MonitorGroupRow[];
}

function errorPage(
  c: Context<AppEnv>,
  status: 400 | 403 | 404 | 415 | 422,
  title: string,
  message: string,
): Response {
  c.header('Cache-Control', 'no-store');
  return c.html(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(title)} — AlertLark</title><link rel="stylesheet" href="/assets/app.css"></head><body><a class="skip-link" href="#main">Skip to content</a><main id="main" class="container section"><h1>${escapeHtml(title)}</h1><p>${escapeHtml(message)}</p><p><a href="/app/clients">Back to client view</a></p></main></body></html>`,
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

function isValidColor(value: string): boolean {
  return value === '' || /^#[0-9a-fA-F]{6}$/.test(value);
}

export async function handleClientsPage(c: Context<AppEnv>): Promise<Response> {
  const user = await getRequestUser(c);
  if (!user) return c.redirect('/', 302);
  const db = c.env.DB;
  const monitorsResult = await db
    .prepare(
      'SELECT id, name, client_label, active, health_status FROM monitors WHERE user_id = ? ORDER BY client_label, name',
    )
    .bind(user.id)
    .all<MonitorGroupRow>();
  const brandsResult = await db
    .prepare('SELECT client_label, display_name, color FROM client_brands WHERE user_id = ?')
    .bind(user.id)
    .all<BrandRow>();

  const brandByLabel = new Map<string, BrandRow>();
  for (const brand of brandsResult.results ?? []) {
    brandByLabel.set(brand.client_label, brand);
  }

  const groups = new Map<string, ClientGroup>();
  for (const monitor of monitorsResult.results ?? []) {
    const label =
      monitor.client_label && monitor.client_label.trim() !== ''
        ? monitor.client_label
        : 'Unassigned';
    if (!groups.has(label)) {
      groups.set(label, { label, brand: brandByLabel.get(label) ?? null, monitors: [] });
    }
    groups.get(label)!.monitors.push(monitor);
  }
  // Include brands that have no monitors yet.
  for (const brand of brandsResult.results ?? []) {
    if (!groups.has(brand.client_label)) {
      groups.set(brand.client_label, { label: brand.client_label, brand, monitors: [] });
    }
  }

  const plan = await getUserPlan(db, user.id);
  const canEditBrand = plan === 'pro';
  const limits = planLimitsForPlan(plan);

  const sortedGroups = [...groups.values()].sort((a, b) => a.label.localeCompare(b.label));

  const groupHtml = sortedGroups
    .map((group) => {
      const brand = group.brand;
      const displayName = brand?.display_name?.trim() ? brand.display_name : group.label;
      const color = brand?.color?.trim() ? brand.color : '#334155';
      const monitorsHtml =
        group.monitors.length === 0
          ? '<p class="report-meta">No monitors in this group.</p>'
          : `<ul class="client-monitor-list">${group.monitors
              .map(
                (monitor) =>
                  `<li><a href="/app/monitors/${encodeURIComponent(monitor.id)}">${escapeHtml(monitor.name)}</a> <span class="report-meta">${monitor.active === 1 ? 'Active' : 'Paused'} · ${escapeHtml(monitor.health_status)}</span></li>`,
              )
              .join('')}</ul>`;
      const editForm = canEditBrand
        ? `<form class="stack-form" method="post" action="/app/clients">
            <input type="hidden" name="client_label" value="${escapeHtml(group.label)}" />
            <label class="field"><span>Display name</span><input name="display_name" type="text" maxlength="100" value="${escapeHtml(brand?.display_name ?? '')}" /></label>
            <label class="field"><span>Color</span><input name="color" type="text" maxlength="7" placeholder="#334155" value="${escapeHtml(brand?.color ?? '')}" /></label>
            <button class="btn btn-secondary btn-sm" type="submit">Save brand</button>
          </form>`
        : '<p class="report-meta">Brand editing is available on the Pro plan.</p>';
      return `<section class="report-window" aria-labelledby="client-${escapeHtml(group.label)}-title">
        <div class="section-head">
          <div>
            <h2 id="client-${escapeHtml(group.label)}-title"><span class="client-swatch" style="background:${escapeHtml(color)}"></span>${escapeHtml(displayName)}</h2>
            <p class="report-meta">${group.monitors.length} monitor(s) · label: ${escapeHtml(group.label)}</p>
          </div>
        </div>
        ${monitorsHtml}
        <p class="report-meta"><a href="/app/reports">Reports</a> · <a href="/app/feeds">Feeds</a> (filter by this client label in their pages)</p>
        ${editForm}
      </section>`;
    })
    .join('');

  c.header('Cache-Control', 'no-store');
  return c.html(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="theme-color" content="#020617" />
    <title>Client view — AlertLark</title>
    <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
    <link rel="stylesheet" href="/assets/app.css" />
  </head>
  <body>
    <a class="skip-link" href="#main">Skip to content</a>
    <header class="site-header">
      <div class="container header-inner">
        <a class="brand" href="/app" aria-label="AlertLark dashboard"><span>AlertLark</span></a>
        <nav class="site-nav" aria-label="Dashboard sections">
          <a href="/app">Dashboard</a>
          <a href="/app/reports">Reports</a>
          <a href="/app/feeds">Feeds</a>
          <a href="/app/settings">Settings</a>
        </nav>
      </div>
    </header>
    <main id="main" class="container section">
      <p class="eyebrow">Dashboard</p>
      <h1>Client view</h1>
      <p class="section-lead">Monitors grouped by client label. Plan: ${escapeHtml(limits.name)}.</p>
      ${groupHtml || '<p class="report-meta">No clients yet. Add a client_label to a monitor to group it here.</p>'}
      <p><a href="/app">Back to dashboard</a> · <a href="/app/monitors">Monitors</a> · <a href="/app/reports">Reports</a></p>
    </main>
  </body>
</html>`);
}

export async function handleSaveClientBrand(c: Context<AppEnv>): Promise<Response> {
  const user = await getRequestUser(c);
  if (!user) return c.redirect('/', 302);
  const plan = await getUserPlan(c.env.DB, user.id);
  if (plan !== 'pro') {
    return errorPage(
      c,
      403,
      'Pro plan required',
      'Client brand editing is available on the Pro plan.',
    );
  }
  const form = await parseFormBody(c);
  if (!form) {
    return errorPage(c, 415, 'Invalid form', 'Submit the brand form as form data.');
  }
  const clientLabel = (form.client_label ?? '').trim();
  if (clientLabel.length < 1 || clientLabel.length > 100) {
    return errorPage(
      c,
      400,
      'Invalid client label',
      'Client label must be between 1 and 100 characters.',
    );
  }
  const displayName = (form.display_name ?? '').trim().slice(0, 100);
  const color = (form.color ?? '').trim();
  if (!isValidColor(color)) {
    return errorPage(c, 400, 'Invalid color', 'Color must be a 6-digit hex value like #334155.');
  }
  const now = Date.now();
  await c.env.DB.prepare(
    `INSERT INTO client_brands (user_id, client_label, display_name, color, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id, client_label) DO UPDATE SET
       display_name = excluded.display_name,
       color = excluded.color,
       updated_at = excluded.updated_at`,
  )
    .bind(user.id, clientLabel, displayName || null, color || null, now, now)
    .run();
  return c.redirect('/app/clients', 303);
}

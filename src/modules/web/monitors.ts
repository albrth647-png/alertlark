import type { Context } from 'hono';
import type { AppEnv } from '../shared/env';
import { DomainError } from '../shared/errors';
import { escapeHtml } from '../shared/html';
import { getRequestUser } from '../auth/session';
import { renderAuthPage } from '../auth/routes';
import { parseMonitorCreate } from '../monitors/input';
import { createMonitor, planLimitsForPlan } from '../monitors/service';

const MAX_FORM_BYTES = 16 * 1024;

function errorPage(
  c: Context<AppEnv>,
  status: 400 | 403 | 404 | 415,
  title: string,
  message: string,
  action = { href: '/app', label: 'Back to dashboard' },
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

export function renderMonitorForm(options: {
  action: string;
  submitLabel: string;
  minInterval: number;
  values: {
    name: string;
    client_label: string;
    url: string;
    selector: string;
    interval_minutes: number;
    webhook_url: string;
    verify_enabled: number;
    verify_delay_seconds: number;
  };
}): string {
  const { values } = options;
  return `<form method="post" action="${escapeHtml(options.action)}" class="waitlist-form">
    <div class="form-field">
      <label for="monitor-name">Name <span aria-hidden="true">*</span></label>
      <input id="monitor-name" name="name" type="text" maxlength="100" required value="${escapeHtml(values.name)}" placeholder="Client pricing page" />
    </div>
    <div class="form-field">
      <label for="monitor-client-label">Client label</label>
      <input id="monitor-client-label" name="client_label" type="text" maxlength="100" value="${escapeHtml(values.client_label)}" placeholder="Acme Corp" />
    </div>
    <div class="form-field">
      <label for="monitor-url">Page URL <span aria-hidden="true">*</span></label>
      <input id="monitor-url" name="url" type="url" maxlength="2048" required value="${escapeHtml(values.url)}" placeholder="https://client.example/pricing" />
    </div>
    <div class="form-field">
      <label for="monitor-selector">CSS selector</label>
      <input id="monitor-selector" name="selector" type="text" maxlength="500" value="${escapeHtml(values.selector)}" placeholder=".pricing (optional)" />
    </div>
    <div class="form-grid">
      <div class="form-field">
        <label for="monitor-interval">Check interval (minutes) <span aria-hidden="true">*</span></label>
        <input id="monitor-interval" name="interval_minutes" type="number" min="${options.minInterval}" max="525600" step="1" required value="${values.interval_minutes}" />
        <p class="form-hint">Minimum for your plan: ${options.minInterval} minutes.</p>
      </div>
      <div class="form-field">
        <label for="monitor-delay">Verification delay (seconds) <span aria-hidden="true">*</span></label>
        <input id="monitor-delay" name="verify_delay_seconds" type="number" min="30" max="3600" step="1" required value="${values.verify_delay_seconds}" />
        <p class="form-hint">30 to 3600 seconds. Default 60.</p>
      </div>
    </div>
    <div class="form-field">
      <label for="monitor-webhook">Webhook URL <span aria-hidden="true">*</span></label>
      <input id="monitor-webhook" name="webhook_url" type="url" maxlength="2048" required value="${escapeHtml(values.webhook_url)}" placeholder="https://hooks.example/alertlark" />
    </div>
    <div class="form-field">
      <label for="monitor-verify">Verify changes before alerting</label>
      <select id="monitor-verify" name="verify_enabled">
        <option value="1"${values.verify_enabled === 1 ? ' selected' : ''}>Enabled (recommended)</option>
        <option value="0"${values.verify_enabled === 0 ? ' selected' : ''}>Disabled</option>
      </select>
    </div>
    <button class="btn btn-primary" type="submit">${escapeHtml(options.submitLabel)}</button>
  </form>`;
}

export async function handleNewMonitorPage(c: Context<AppEnv>): Promise<Response> {
  const user = await getRequestUser(c);
  if (!user) return c.redirect('/', 302);
  const limits = planLimitsForPlan(user.plan);
  c.header('Cache-Control', 'no-store');
  return c.html(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>New monitor — AlertLark</title>
    <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
    <link rel="stylesheet" href="/assets/app.css" />
  </head>
  <body>
    <main class="container section">
      <p class="eyebrow">Dashboard</p>
      <h1>New monitor</h1>
      <p class="section-lead">Point AlertLark at a public page. Interval minimum for your plan: ${limits.minIntervalMinutes} minutes.</p>
      <section class="report-window">
        ${renderMonitorForm({
          action: '/app/monitors',
          submitLabel: 'Create monitor',
          minInterval: limits.minIntervalMinutes,
          values: {
            name: '',
            client_label: '',
            url: '',
            selector: '',
            interval_minutes: limits.minIntervalMinutes,
            webhook_url: '',
            verify_enabled: 1,
            verify_delay_seconds: 60,
          },
        })}
      </section>
      <p><a href="/app">Back to dashboard</a></p>
    </main>
  </body>
</html>`);
}

export async function handleCreateMonitor(c: Context<AppEnv>): Promise<Response> {
  const user = await getRequestUser(c);
  if (!user) return c.redirect('/', 302);

  const form = await parseFormBody(c);
  if (!form) {
    return errorPage(c, 415, 'Invalid form', 'Submit the monitor form as form data.', {
      href: '/app/monitors/new',
      label: 'Back to form',
    });
  }
  const parsed = parseMonitorCreate(form);
  if (!parsed.ok) {
    return errorPage(c, 400, 'Monitor not created', parsed.message, {
      href: '/app/monitors/new',
      label: 'Back to form',
    });
  }

  try {
    await createMonitor(c.env.DB, user.id, user.plan, parsed.value);
  } catch (error) {
    if (error instanceof DomainError) {
      return errorPage(c, error.status === 403 ? 403 : 400, 'Monitor not created', error.message, {
        href: '/app/monitors/new',
        label: 'Back to form',
      });
    }
    throw error;
  }

  return c.redirect('/app', 303);
}

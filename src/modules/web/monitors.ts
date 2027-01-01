import type { Context } from 'hono';
import type { AppEnv } from '../shared/env';
import { DomainError } from '../shared/errors';
import { escapeHtml } from '../shared/html';
import { getRequestUser } from '../auth/session';
import { renderAuthPage } from '../auth/routes';
import { parseMonitorCreate, parseMonitorUpdate } from '../monitors/input';
import {
  createMonitor,
  deleteMonitor,
  getMonitor,
  pauseMonitor,
  planLimitsForPlan,
  resumeMonitor,
  updateMonitor,
} from '../monitors/service';
import { rebaselineMonitor } from '../checker';
import { listReviewQueue, acknowledgeReview, dismissReview } from '../monitors/review';
import { listPacks, getPack, previewPack, applyPack, appliedPacks } from '../monitors/packs';
import {
  listMaintenanceWindows,
  createMaintenanceWindow,
  deleteMaintenanceWindow,
} from '../monitors/maintenance';
import {
  assertRuleCanBeCreated,
  createRule,
  deleteRule,
  ignoreChange,
  listRules,
  previewRules,
} from '../monitors/rules';
import type { RuleType } from '../shared/validation';
import { findPlaybook } from './playbooks';
import { feedbackCountsForMonitor, setEventFeedback } from '../notifier/feedback';
import type { Fetcher } from '../checker/fetch';
import { listConnections } from '../connectors/service';
import {
  connectorsEnabled,
  connectorsBetaAllowed,
  monitorSourceTypeEnabled,
} from '../connectors/registry';
import {
  DEFAULT_APP_URL,
  listWebhookDeliveries,
  replayEvent,
  rotateWebhookSecret,
  sendTestWebhook,
} from '../notifier/webhooks';

function appUrlFrom(c: Context<AppEnv>): string {
  const value = (c.env as { APP_URL?: string }).APP_URL;
  return value && value.length > 0 ? value : DEFAULT_APP_URL;
}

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
    // Last value wins: a checked checkbox must override the hidden review_required=0 field.
    data[key] = value;
  }
  return data;
}

async function parseCreateFormBody(
  c: Context<AppEnv>,
): Promise<{ form: Record<string, string>; rules: string[] } | null> {
  const contentType = (c.req.header('content-type') ?? '').toLowerCase();
  if (!contentType.includes('application/x-www-form-urlencoded')) return null;
  const raw = await c.req.text();
  if (raw.length > MAX_FORM_BYTES) return null;
  const params = new URLSearchParams(raw);
  const data: Record<string, string> = {};
  for (const [key, value] of params) {
    // Last value wins: a checked checkbox must override the hidden review_required=0 field.
    data[key] = value;
  }
  const rules = params
    .getAll('rule')
    .map((value) => value.trim())
    .filter((value) => value.length > 0);
  return { form: data, rules };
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
    webhook_max_attempts?: number;
    webhook_retry_base_seconds?: number;
    review_required?: number;
    monitor_kind?: 'page' | 'radar';
    radar_mode?: 'auto' | 'sitemap' | 'feed';
    source_type?: string;
    connection_id?: string | null;
    source_config?: string | null;
    source_label?: string | null;
  };
  suggestedRules?: string[];
  connections?: Array<{ id: string; display_name: string; provider: string; status: string }>;
  mcpEnabled?: boolean;
  readOnlySource?: boolean;
}): string {
  const { values } = options;
  const suggestedRules = options.suggestedRules ?? [];
  const rulesFieldset =
    suggestedRules.length > 0
      ? `<fieldset class="form-field">
      <legend>Suggested Noise Guard rules (optional)</legend>
      <p class="form-hint">Literal line-contains rules applied before hashing. Only the rules you check are created.</p>
      ${suggestedRules
        .map(
          (rule, index) => `<label class="checkbox-field" for="monitor-rule-${index}">
        <input id="monitor-rule-${index}" type="checkbox" name="rule" value="${escapeHtml(rule)}" checked />
        <span>Ignore lines containing <code>${escapeHtml(rule)}</code></span>
      </label>`,
        )
        .join('\n      ')}
    </fieldset>`
      : '';
  const connectionDisplayName =
    (options.connections ?? []).find((conn) => conn.id === values.connection_id)?.display_name ??
    (values.connection_id ? values.connection_id : 'None');
  const sourceFieldset = options.readOnlySource
    ? `<fieldset class="form-field">
      <legend>Source (read-only)</legend>
      <p class="report-meta">Source type: ${escapeHtml(values.source_type ?? 'web_html')}</p>
      <p class="report-meta">Connection: ${escapeHtml(connectionDisplayName)}</p>
      <p class="report-meta">Source config: ${escapeHtml((values.source_config ?? '').slice(0, 200))}${(values.source_config ?? '').length > 200 ? '…' : ''}</p>
      <input type="hidden" name="source_type" value="${escapeHtml(values.source_type ?? 'web_html')}" />
      <input type="hidden" name="connection_id" value="${escapeHtml(values.connection_id ?? '')}" />
      <input type="hidden" name="source_config" value="${escapeHtml(values.source_config ?? '')}" />
      <div class="form-field">
        <label for="monitor-source-label">Source label</label>
        <input id="monitor-source-label" name="source_label" type="text" maxlength="120" value="${escapeHtml(values.source_label ?? '')}" />
      </div>
    </fieldset>`
    : `<fieldset class="form-field">
      <legend>Source (optional)</legend>
      <div class="form-field">
        <label for="monitor-source-type">Source type</label>
        <select id="monitor-source-type" name="source_type">
          <option value="web_html"${(values.source_type ?? 'web_html') === 'web_html' ? ' selected' : ''}>Public web page</option>
          <option value="connected_app"${values.source_type === 'connected_app' ? ' selected' : ''}>Connected app</option>
          ${options.mcpEnabled ? `<option value="mcp"${values.source_type === 'mcp' ? ' selected' : ''}>MCP server</option>` : ''}
        </select>
      </div>
      <div class="form-field">
        <label for="monitor-connection-id">Connection</label>
        <select id="monitor-connection-id" name="connection_id">
          <option value="">None</option>
          ${(options.connections ?? [])
            .map(
              (conn) =>
                `<option value="${escapeHtml(conn.id)}"${conn.id === values.connection_id ? ' selected' : ''}>${escapeHtml(conn.display_name)} (${escapeHtml(conn.provider)})</option>`,
            )
            .join('')}
        </select>
      </div>
      <div class="form-field">
        <label for="monitor-source-config">Source config (JSON)</label>
        <textarea id="monitor-source-config" name="source_config" rows="4" maxlength="8192" placeholder='{"version":1,...}'>${escapeHtml(values.source_config ?? '')}</textarea>
      </div>
      <div class="form-field">
        <label for="monitor-source-label">Source label</label>
        <input id="monitor-source-label" name="source_label" type="text" maxlength="120" value="${escapeHtml(values.source_label ?? '')}" />
      </div>
    </fieldset>`;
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
    <div class="form-field">
      <input type="hidden" name="review_required" value="0" />
      <label for="monitor-review-required"><input id="monitor-review-required" name="review_required" type="checkbox" value="1"${values.review_required === 1 ? ' checked' : ''} /> Require human review before alerting</label>
      <p class="form-hint">When enabled, verified changes wait in the review queue for acknowledge or dismiss. Default off.</p>
    </div>
    <div class="form-grid">
      <div class="form-field">
        <label for="monitor-retry-attempts">Webhook retry attempts</label>
        <input id="monitor-retry-attempts" name="webhook_max_attempts" type="number" min="1" max="3" step="1" value="${values.webhook_max_attempts ?? 3}" />
        <p class="form-hint">1 to 3 total attempts. Default 3. Failed events can still be replayed manually.</p>
      </div>
      <div class="form-field">
        <label for="monitor-retry-base">Webhook retry base delay (seconds)</label>
        <input id="monitor-retry-base" name="webhook_retry_base_seconds" type="number" min="10" max="3600" step="1" value="${values.webhook_retry_base_seconds ?? 60}" />
        <p class="form-hint">10 to 3600 seconds. Default 60. Backoff doubles each attempt with 50-100% jitter, capped at 6 hours.</p>
      </div>
    </div>
    <fieldset class="form-field">
      <legend>Monitor type</legend>
      <div class="form-field">
        <label for="monitor-kind">Monitor type</label>
        <select id="monitor-kind" name="monitor_kind">
          <option value="page"${(values.monitor_kind ?? 'page') === 'page' ? ' selected' : ''}>Page monitor</option>
          <option value="radar"${values.monitor_kind === 'radar' ? ' selected' : ''}>Sitemap / Feed Radar</option>
        </select>
        <p class="form-hint">Radar parses a sitemap, RSS or Atom XML document into a sorted entry list and alerts when entries are added or removed. It counts as one monitor and does not use a CSS selector.</p>
      </div>
      <div class="form-field">
        <label for="radar-mode">Radar mode</label>
        <select id="radar-mode" name="radar_mode">
          <option value="auto"${(values.radar_mode ?? 'auto') === 'auto' ? ' selected' : ''}>Auto-detect (sitemap or feed)</option>
          <option value="sitemap"${values.radar_mode === 'sitemap' ? ' selected' : ''}>Sitemap only</option>
          <option value="feed"${values.radar_mode === 'feed' ? ' selected' : ''}>Feed only (RSS or Atom)</option>
        </select>
      </div>
    </fieldset>
    ${sourceFieldset}
    ${rulesFieldset}
    <button class="btn btn-primary" type="submit">${escapeHtml(options.submitLabel)}</button>
  </form>`;
}

export async function handleNewMonitorPage(c: Context<AppEnv>): Promise<Response> {
  const user = await getRequestUser(c);
  if (!user) return c.redirect('/', 302);
  const limits = planLimitsForPlan(user.plan);
  const playbook = findPlaybook(c.req.query('playbook'));
  const values = playbook
    ? {
        name: playbook.suggestedName,
        client_label: '',
        url: '',
        selector: playbook.suggestedSelector,
        interval_minutes: Math.max(playbook.recommendedIntervalMinutes, limits.minIntervalMinutes),
        webhook_url: '',
        verify_enabled: playbook.verifyEnabled,
        verify_delay_seconds: playbook.verifyDelaySeconds,
        review_required: 0,
        monitor_kind: 'page' as const,
        radar_mode: 'auto' as const,
      }
    : {
        name: '',
        client_label: '',
        url: '',
        selector: '',
        interval_minutes: limits.minIntervalMinutes,
        webhook_url: '',
        verify_enabled: 1,
        verify_delay_seconds: 60,
        review_required: 0,
        monitor_kind: 'page' as const,
        radar_mode: 'auto' as const,
      };
  const connections =
    connectorsEnabled(c.env) && connectorsBetaAllowed(c.env, user.id)
      ? await listConnections(c.env.DB, user.id, c.env)
      : [];
  const playbookSection = playbook
    ? `<section class="report-window" aria-labelledby="playbook-title">
        <h2 id="playbook-title">${escapeHtml(playbook.title)} playbook</h2>
        <p>${escapeHtml(playbook.description)} The form below is prefilled and fully editable. Nothing is created until you submit.</p>
        <h3>Checklist: what to watch</h3>
        <ul>${playbook.checklist.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul>
        <p class="form-hint">Suggested rules are listed as checkboxes in the form. Uncheck any you do not want.</p>
      </section>`
    : '';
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
    <a class="skip-link" href="#main">Skip to content</a>
    <main id="main" class="container section">
      <p class="eyebrow">Dashboard</p>
      <h1>New monitor</h1>
      <p class="section-lead">Point AlertLark at a public page. Interval minimum for your plan: ${limits.minIntervalMinutes} minutes.</p>
      ${playbookSection}
      <section class="report-window" aria-labelledby="monitor-form-title">
        <h2 id="monitor-form-title">Monitor settings</h2>
        ${renderMonitorForm({
          action: '/app/monitors',
          submitLabel: 'Create monitor',
          minInterval: limits.minIntervalMinutes,
          values,
          suggestedRules: playbook?.suggestedRules,
          connections,
          mcpEnabled: monitorSourceTypeEnabled(c.env, 'mcp', user.id),
        })}
      </section>
      <p><a href="/app/playbooks">Playbooks</a> · <a href="/app">Back to dashboard</a></p>
    </main>
  </body>
</html>`);
}

export async function handleCreateMonitor(c: Context<AppEnv>): Promise<Response> {
  const user = await getRequestUser(c);
  if (!user) return c.redirect('/', 302);

  const parsedForm = await parseCreateFormBody(c);
  if (!parsedForm) {
    return errorPage(c, 415, 'Invalid form', 'Submit the monitor form as form data.', {
      href: '/app/monitors/new',
      label: 'Back to form',
    });
  }
  const parsed = parseMonitorCreate(parsedForm.form);
  if (!parsed.ok) {
    return errorPage(c, 400, 'Monitor not created', parsed.message, {
      href: '/app/monitors/new',
      label: 'Back to form',
    });
  }
  const rules = Array.from(new Set(parsedForm.rules));
  if (rules.length > 20) {
    return errorPage(c, 400, 'Monitor not created', 'At most 20 suggested rules can be created.', {
      href: '/app/monitors/new',
      label: 'Back to form',
    });
  }
  if (rules.some((rule) => rule.length > 500)) {
    return errorPage(
      c,
      400,
      'Monitor not created',
      'Each suggested rule must be at most 500 characters.',
      { href: '/app/monitors/new', label: 'Back to form' },
    );
  }

  let monitorId: string;
  try {
    const monitor = await createMonitor(
      c.env.DB,
      user.id,
      user.plan,
      parsed.value,
      Date.now(),
      c.env,
    );
    monitorId = monitor.id;
  } catch (error) {
    if (error instanceof DomainError) {
      return errorPage(c, error.status === 403 ? 403 : 400, 'Monitor not created', error.message, {
        href: '/app/monitors/new',
        label: 'Back to form',
      });
    }
    throw error;
  }

  try {
    for (const rule of rules) {
      await createRule(c.env.DB, user.id, monitorId, {
        type: 'ignore_line_contains',
        pattern: rule,
        active: 1,
      });
    }
  } catch (error) {
    await deleteMonitor(c.env.DB, user.id, monitorId);
    if (error instanceof DomainError) {
      return errorPage(c, 400, 'Monitor not created', error.message, {
        href: '/app/monitors/new',
        label: 'Back to form',
      });
    }
    throw error;
  }

  return c.redirect('/app', 303);
}

function formatUtc(ms: number | null): string {
  if (!ms) return 'Never';
  return `${new Date(ms).toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

interface CandidateSummary {
  id: string;
  diff: string;
  detected_at: number;
  verify_after: number;
  verify_attempts: number;
  last_verify_error: string | null;
}

interface EventSummary {
  id: string;
  type: string;
  diff: string | null;
  status: string;
  attempts: number;
  replay_count: number;
  last_error: string | null;
  created_at: number;
  delivered_at: number | null;
}

interface DeliverySummary {
  id: string;
  event_id: string | null;
  kind: string;
  attempt: number;
  outcome: string;
  response_status: number | null;
  error: string | null;
  duration_ms: number | null;
  attempted_at: number;
}

const NOTICE_TEXT: Record<string, string> = {
  'rebaseline-ok': 'Baseline reset to the current page content. No change alert was sent.',
  'ignore-ok': 'Rule saved. Baseline adjusted without an alert.',
  'pack-applied': 'Noise pack applied. Baseline adjusted without an alert.',
  'test-delivered': 'Test webhook delivered.',
  'test-failed': 'Test webhook failed. Check the delivery log below.',
  'replay-delivered': 'Event replayed and delivered with the same event ID.',
  'replay-failed': 'Replay failed. Check the delivery log below.',
};

interface NoisePreviewOptions {
  monitor: { id: string; name: string };
  mode: 'ignore' | 'rule';
  ruleType: RuleType;
  pattern: string;
  sourceLabel: string;
  filtered: string;
  removedLines: number;
}

function renderNoisePreviewPage(options: NoisePreviewOptions): string {
  const { monitor, mode, ruleType, pattern, sourceLabel, filtered, removedLines } = options;
  const safeId = encodeURIComponent(monitor.id);
  const isIgnore = mode === 'ignore';
  const confirmAction = isIgnore
    ? `/app/monitors/${safeId}/ignore`
    : `/app/monitors/${safeId}/rules`;
  const confirmFields = isIgnore
    ? `<input type="hidden" name="text" value="${escapeHtml(pattern)}" />`
    : `<input type="hidden" name="type" value="${escapeHtml(ruleType)}" /><input type="hidden" name="pattern" value="${escapeHtml(pattern)}" />`;
  const confirmLabel = isIgnore ? 'Ignore this change' : 'Add rule';
  const filteredDisplay = filtered.length > 0 ? filtered : '(no lines remain after filtering)';
  const emptyNote =
    filtered.length === 0
      ? '<p class="form-hint">All lines matched. Baseline recalculation falls back to the unfiltered normalized text when no lines remain.</p>'
      : '';
  const lead = isIgnore
    ? `Ignoring lines containing "${escapeHtml(pattern)}" would remove ${removedLines} line(s) from the pending candidate. Nothing is saved until you confirm.`
    : `Adding the ${escapeHtml(ruleType)} rule "${escapeHtml(pattern)}" would remove ${removedLines} line(s) from the ${escapeHtml(sourceLabel)}. Nothing is saved until you confirm.`;
  const confirmNote = isIgnore
    ? 'Confirmation creates an active ignore_line_contains rule and recalculates the baseline from the pending candidate without sending a change alert.'
    : 'Confirmation creates the rule and recalculates the baseline from the current baseline text without sending a change alert.';
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Preview filtered text — AlertLark</title>
    <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
    <link rel="stylesheet" href="/assets/app.css" />
  </head>
  <body>
    <a class="skip-link" href="#main">Skip to content</a>
    <main id="main" class="container section">
      <p class="eyebrow">Noise Guard · ${escapeHtml(monitor.name)}</p>
      <h1>Preview filtered text</h1>
      <p class="section-lead">${lead}</p>
      <section class="report-window" aria-labelledby="preview-rule-title">
        <h2 id="preview-rule-title">Rule preview</h2>
        <table class="report-table">
          <tbody>
            <tr><th>Rule type</th><td>${escapeHtml(ruleType)}</td></tr>
            <tr><th>Pattern</th><td><code>${escapeHtml(pattern)}</code></td></tr>
            <tr><th>Text source</th><td>${escapeHtml(sourceLabel)}</td></tr>
            <tr><th>Lines removed</th><td>${removedLines}</td></tr>
          </tbody>
        </table>
      </section>
      <section class="report-window" aria-labelledby="filtered-title">
        <h2 id="filtered-title">Filtered text</h2>
        <pre class="diff-snippet" id="filtered-text" tabindex="0" aria-label="Filtered text">${escapeHtml(filteredDisplay)}</pre>
        ${emptyNote}
      </section>
      <section class="report-window" aria-labelledby="confirm-title">
        <h2 id="confirm-title">${escapeHtml(confirmLabel)}</h2>
        <p class="report-meta">${escapeHtml(confirmNote)}</p>
        <form class="stack-form" method="post" action="${confirmAction}">
          ${confirmFields}
          <button class="btn btn-primary" type="submit">${escapeHtml(confirmLabel)}</button>
        </form>
        <p><a href="/app/monitors/${safeId}">Back to monitor</a></p>
      </section>
    </main>
  </body>
</html>`;
}

function monitorBackAction(monitorId: string): { href: string; label: string } {
  return { href: `/app/monitors/${encodeURIComponent(monitorId)}`, label: 'Back to monitor' };
}

export async function handleMonitorDetail(c: Context<AppEnv>): Promise<Response> {
  const user = await getRequestUser(c);
  if (!user) return c.redirect('/', 302);
  const monitorId = c.req.param('id') ?? '';
  const monitor = await getMonitor(c.env.DB, user.id, monitorId);
  if (!monitor) {
    return errorPage(
      c,
      404,
      'Monitor not found',
      'This monitor does not exist or you do not have access to it.',
      {
        href: '/app',
        label: 'Back to dashboard',
      },
    );
  }
  const limits = planLimitsForPlan(user.plan);
  const now = Date.now();
  const safeId = encodeURIComponent(monitor.id);

  const pendingRow = await c.env.DB.prepare(
    "SELECT id, diff, detected_at, verify_after, verify_attempts, last_verify_error FROM change_candidates WHERE monitor_id = ? AND status = 'pending' LIMIT 1",
  )
    .bind(monitor.id)
    .first<CandidateSummary>();
  const candidateRows = await c.env.DB.prepare(
    'SELECT id, status, resolution_reason, resolution_detail, noise_lines_removed, detected_at, resolved_at, candidate_hash, cluster_id FROM change_candidates WHERE monitor_id = ? ORDER BY detected_at DESC LIMIT 20',
  )
    .bind(monitor.id)
    .all<{
      id: string;
      status: string;
      resolution_reason: string | null;
      resolution_detail: string | null;
      noise_lines_removed: number;
      detected_at: number;
      resolved_at: number | null;
      candidate_hash: string;
      cluster_id: string | null;
    }>();

  // Clusters involving this monitor.
  const clusterRows = await c.env.DB.prepare(
    `SELECT cc.cluster_id,
            COUNT(*) AS members,
            GROUP_CONCAT(m.name, ', ') AS monitor_names
       FROM change_candidates cc
       JOIN monitors m ON m.id = cc.monitor_id
      WHERE cc.cluster_id IS NOT NULL
        AND cc.cluster_id IN (SELECT cluster_id FROM change_candidates WHERE monitor_id = ?)
      GROUP BY cc.cluster_id
      ORDER BY members DESC`,
  )
    .bind(monitor.id)
    .all<{ cluster_id: string; members: number; monitor_names: string }>();
  const suppressedClusters = await c.env.DB.prepare(
    'SELECT cluster_id FROM cluster_suppressions WHERE user_id = ?',
  )
    .bind(user.id)
    .all<{ cluster_id: string }>();
  const suppressedSet = new Set(suppressedClusters.results.map((r) => r.cluster_id));
  const events = await c.env.DB.prepare(
    'SELECT id, type, diff, status, attempts, replay_count, last_error, created_at, delivered_at FROM events WHERE monitor_id = ? ORDER BY created_at DESC LIMIT 15',
  )
    .bind(monitor.id)
    .all<EventSummary>();
  const deliveries = await listWebhookDeliveries(c.env.DB, user.id, monitor.id, 25);
  const feedbackResult = await c.env.DB.prepare(
    'SELECT ef.event_id AS event_id, ef.verdict AS verdict FROM event_feedback ef JOIN events e ON e.id = ef.event_id WHERE e.monitor_id = ? AND ef.user_id = ?',
  )
    .bind(monitor.id, user.id)
    .all<{ event_id: string; verdict: string }>();
  const feedbackByEvent = new Map(feedbackResult.results.map((row) => [row.event_id, row.verdict]));
  const feedbackCounts = await feedbackCountsForMonitor(c.env.DB, monitor.id);

  const overdue =
    monitor.active === 1 &&
    now - (monitor.last_checked_at ?? monitor.created_at) >
      2 * monitor.interval_minutes * 60 * 1000 + 5 * 60 * 1000;
  const noticeKey = c.req.query('notice') ?? '';
  const notice = NOTICE_TEXT[noticeKey];

  const pendingHtml = pendingRow
    ? `<section class="report-window" aria-labelledby="pending-title">
        <h2 id="pending-title">Pending candidate</h2>
        <p class="report-meta">Detected ${formatUtc(pendingRow.detected_at)}. Verification due ${formatUtc(pendingRow.verify_after)}. Attempts: ${pendingRow.verify_attempts}/3${pendingRow.last_verify_error ? ` (${escapeHtml(pendingRow.last_verify_error)})` : ''}.</p>
        <pre class="diff-snippet diff">${escapeHtml(pendingRow.diff)}</pre>
        <p class="report-meta"><a href="/app/review">Open review queue</a></p>
        <div class="ignore-change" role="group" aria-labelledby="ignore-change-title">
          <h3 id="ignore-change-title">Ignore this change</h3>
          <p class="form-hint" id="ignore-text-hint">Enter literal text from the diff (without the +/- prefix). Lines containing it will be ignored. Preview the filtered candidate before saving.</p>
          <form class="stack-form" method="post" action="/app/monitors/${safeId}/ignore/preview">
            <div class="form-field">
              <label for="ignore-text">Text to ignore</label>
              <input id="ignore-text" name="text" type="text" required maxlength="500" autocomplete="off" aria-describedby="ignore-text-hint" />
            </div>
            <button class="btn btn-secondary btn-sm" type="submit">Preview filtered text</button>
          </form>
        </div>
      </section>`
    : '';

  const latestVerified = events.results.find((event) => event.type === 'change.detected');
  const latestDiffHtml = latestVerified
    ? `<section class="report-window" aria-labelledby="diff-title">
        <h2 id="diff-title">Last verified change</h2>
        <p class="report-meta">${formatUtc(latestVerified.created_at)} · delivery: ${escapeHtml(latestVerified.status)}</p>
        <pre class="diff-snippet diff">${escapeHtml(latestVerified.diff ?? '')}</pre>
      </section>`
    : '';

  const eventRows = events.results
    .map((event) => {
      const replayForm = `<form class="inline-form" method="post" action="/app/monitors/${safeId}/events/${encodeURIComponent(event.id)}/replay"><button class="btn btn-secondary btn-sm" type="submit">Replay</button></form>`;
      const currentVerdict = feedbackByEvent.get(event.id);
      const feedbackForms = `<form class="inline-form" method="post" action="/app/monitors/${safeId}/events/${encodeURIComponent(event.id)}/feedback"><input type="hidden" name="verdict" value="useful" /><button class="btn btn-secondary btn-sm" type="submit">Useful${currentVerdict === 'useful' ? ' ✓' : ''}</button></form><form class="inline-form" method="post" action="/app/monitors/${safeId}/events/${encodeURIComponent(event.id)}/feedback"><input type="hidden" name="verdict" value="noise" /><button class="btn btn-secondary btn-sm" type="submit">Noise${currentVerdict === 'noise' ? ' ✓' : ''}</button></form>`;
      const diffCell = event.diff
        ? `<pre class="diff-snippet diff">${escapeHtml(event.diff)}</pre>`
        : '<span class="report-meta">—</span>';
      return `<tr>
        <td>${escapeHtml(event.type)}</td>
        <td>${escapeHtml(event.status)}${event.last_error ? `<br><span class="report-meta">${escapeHtml(event.last_error)}</span>` : ''}</td>
        <td>${event.attempts}/3 · replays ${event.replay_count}</td>
        <td>${formatUtc(event.created_at)}</td>
        <td>${diffCell}</td>
        <td>${feedbackForms} ${replayForm}</td>
      </tr>`;
    })
    .join('');
  const eventsHtml = `<section class="report-window" aria-labelledby="events-title">
    <h2 id="events-title">Events</h2>
    <p class="report-meta">Useful: ${feedbackCounts.useful} · Noise: ${feedbackCounts.noise}</p>
    ${
      events.results.length === 0
        ? '<p class="report-meta">No events yet.</p>'
        : `<div class="table-wrap"><table class="report-table"><thead><tr><th>Type</th><th>Delivery</th><th>Attempts</th><th>Created</th><th>Diff</th><th></th></tr></thead><tbody>${eventRows}</tbody></table></div>`
    }
  </section>`;

  const deliveryRows = (deliveries as unknown as DeliverySummary[])
    .map(
      (delivery) => `<tr>
        <td>${escapeHtml(delivery.kind)}</td>
        <td>${delivery.attempt}</td>
        <td>${escapeHtml(delivery.outcome)}</td>
        <td>${delivery.response_status ?? '—'}</td>
        <td>${delivery.error ? escapeHtml(delivery.error) : '—'}</td>
        <td>${delivery.duration_ms ?? '—'} ms</td>
        <td>${formatUtc(delivery.attempted_at)}</td>
      </tr>`,
    )
    .join('');
  const deliveriesHtml = `<section class="report-window" aria-labelledby="deliveries-title">
    <h2 id="deliveries-title">Webhook deliveries</h2>
    ${
      deliveries.length === 0
        ? '<p class="report-meta">No webhook deliveries yet.</p>'
        : `<div class="table-wrap"><table class="report-table"><thead><tr><th>Kind</th><th>Attempt</th><th>Outcome</th><th>HTTP</th><th>Error</th><th>Duration</th><th>When</th></tr></thead><tbody>${deliveryRows}</tbody></table></div>`
    }
  </section>`;

  const candidateLedgerRows = candidateRows.results
    .map(
      (row) => `<tr>
        <td>${escapeHtml(row.status)}</td>
        <td>${escapeHtml(row.resolution_reason ?? 'pending')}</td>
        <td>${row.noise_lines_removed}</td>
        <td>${escapeHtml(row.resolution_detail ?? '—')}</td>
        <td>${formatUtc(row.detected_at)}</td>
        <td>${formatUtc(row.resolved_at)}</td>
      </tr>`,
    )
    .join('');
  const candidatesHtml = `<section class="report-window" aria-labelledby="candidates-title">
    <h2 id="candidates-title">Noise Ledger (recent candidates)</h2>
    ${
      candidateRows.results.length === 0
        ? '<p class="report-meta">No candidates yet.</p>'
        : `<div class="table-wrap"><table class="report-table"><thead><tr><th>Status</th><th>Reason</th><th>Noise lines</th><th>Detail</th><th>Detected</th><th>Resolved</th></tr></thead><tbody>${candidateLedgerRows}</tbody></table></div>`
    }
  </section>`;

  const clusterRowsHtml = clusterRows.results
    .map(
      (row) => `<tr>
        <td>${escapeHtml(row.cluster_id)}</td>
        <td>${row.members}</td>
        <td>${escapeHtml(row.monitor_names ?? '')}</td>
        <td>${row.members > 1 ? row.members - 1 : 0} alerts avoidable</td>
        <td>
          ${
            suppressedSet.has(row.cluster_id)
              ? `<form class="inline-form" method="post" action="/app/monitors/${safeId}/clusters/${encodeURIComponent(row.cluster_id)}/unsuppress"><button class="btn btn-secondary btn-sm" type="submit">Unsuppress</button></form>`
              : `<form class="inline-form" method="post" action="/app/monitors/${safeId}/clusters/${encodeURIComponent(row.cluster_id)}/suppress"><button class="btn btn-secondary btn-sm" type="submit">Suppress</button></form>`
          }
        </td>
      </tr>`,
    )
    .join('');
  const clustersHtml = `<section class="report-window" aria-labelledby="clusters-title">
    <h2 id="clusters-title">Change clusters (similar changes across monitors)</h2>
    ${
      clusterRows.results.length === 0
        ? '<p class="report-meta">No clusters yet.</p>'
        : `<div class="table-wrap"><table class="report-table"><thead><tr><th>Cluster</th><th>Members</th><th>Monitors</th><th>Savings</th><th></th></tr></thead><tbody>${clusterRowsHtml}</tbody></table></div>`
    }
  </section>`;

  const rules = await listRules(c.env.DB, user.id, monitor.id);
  const ruleRows = rules
    .map(
      (rule) => `<tr>
        <td>${escapeHtml(rule.type)}</td>
        <td>${escapeHtml(rule.pattern)}</td>
        <td>${rule.active === 1 ? 'Active' : 'Inactive'}</td>
        <td><form class="inline-form" method="post" action="/app/monitors/${safeId}/rules/${encodeURIComponent(rule.id)}/delete"><button class="btn btn-secondary btn-sm" type="submit">Delete</button></form></td>
      </tr>`,
    )
    .join('');
  const rulesHtml = `<section class="report-window" aria-labelledby="rules-title">
    <h2 id="rules-title">Noise Guard rules</h2>
    ${
      rules.length === 0
        ? '<p class="report-meta">No rules yet.</p>'
        : `<div class="table-wrap"><table class="report-table"><thead><tr><th>Type</th><th>Pattern</th><th>Status</th><th></th></tr></thead><tbody>${ruleRows}</tbody></table></div>`
    }
    <form class="stack-form" method="post" action="/app/monitors/${safeId}/rules">
      <label class="field"><span>Type</span>
        <select name="type">
          <option value="ignore_line_contains">ignore_line_contains</option>
          <option value="ignore_regex">ignore_regex</option>
        </select>
      </label>
      <label class="field"><span>Pattern</span><input name="pattern" type="text" required maxlength="500" /></label>
      <div class="monitor-actions">
        <button class="btn btn-primary btn-sm" type="submit">Add rule</button>
        <button class="btn btn-secondary btn-sm" type="submit" formaction="/app/monitors/${safeId}/rules/preview" formmethod="post">Preview filtered text</button>
      </div>
    </form>
  </section>`;

  const applied = await appliedPacks(c.env.DB, monitor.id);
  const appliedMap = new Map(applied.map((p) => [p.platform, p.version]));
  const packsHtml = `<section class="report-window" aria-labelledby="packs-title">
    <h2 id="packs-title">Noise Packs (platform templates)</h2>
    <p class="report-meta">Apply a versioned template of Noise Guard rules for a platform. Preview shows the rules that will be added; existing rules are skipped. Counts within the 20 active rule limit (Pro may exceed).</p>
    <form class="stack-form" method="post" action="/app/monitors/${safeId}/packs/preview">
      <label class="field"><span>Pack</span>
        <select name="pack_id">
          ${listPacks()
            .map(
              (pack) =>
                `<option value="${escapeHtml(pack.id)}">${escapeHtml(pack.name)} v${pack.version}${appliedMap.has(pack.platform) ? ` (applied v${appliedMap.get(pack.platform)})` : ''}</option>`,
            )
            .join('')}
        </select>
      </label>
      <button class="btn btn-primary btn-sm" type="submit">Preview pack</button>
    </form>
  </section>`;

  const windows = await listMaintenanceWindows(c.env.DB, user.id, monitor.id);
  const windowRows = windows
    .map(
      (w) => `<tr>
        <td>${w.weekday !== null ? `Weekly (day ${w.weekday}) ${w.start_minute ?? 0}-${w.end_minute ?? 0} min` : `${formatUtc(w.starts_at)} → ${formatUtc(w.ends_at)}`}</td>
        <td><form class="inline-form" method="post" action="/app/monitors/${safeId}/maintenance/${encodeURIComponent(w.id)}/delete"><button class="btn btn-secondary btn-sm" type="submit">Delete</button></form></td>
      </tr>`,
    )
    .join('');
  const maintenanceHtml = `<section class="report-window" aria-labelledby="mw-title">
    <h2 id="mw-title">Maintenance windows</h2>
    <p class="report-meta">Changes detected during a window are marked expected=true in the webhook and ledger. Windows may overlap.</p>
    ${
      windows.length === 0
        ? '<p class="report-meta">No windows yet.</p>'
        : `<div class="table-wrap"><table class="report-table"><thead><tr><th>Window</th><th></th></tr></thead><tbody>${windowRows}</tbody></table></div>`
    }
    <form class="stack-form" method="post" action="/app/monitors/${safeId}/maintenance">
      <p class="form-hint">One-off window (UTC epoch ms):</p>
      <label class="field"><span>Starts at (ms)</span><input name="starts_at" type="number" min="0" step="1" /></label>
      <label class="field"><span>Ends at (ms)</span><input name="ends_at" type="number" min="0" step="1" /></label>
      <p class="form-hint">Or recurring weekly:</p>
      <label class="field"><span>Weekday (0-6, Sun=0)</span><input name="weekday" type="number" min="0" max="6" step="1" /></label>
      <label class="field"><span>Start minute of day</span><input name="start_minute" type="number" min="0" max="1439" step="1" /></label>
      <label class="field"><span>End minute of day</span><input name="end_minute" type="number" min="0" max="1439" step="1" /></label>
      <button class="btn btn-primary btn-sm" type="submit">Add window</button>
    </form>
  </section>`;

  c.header('Cache-Control', 'no-store');
  return c.html(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(monitor.name)} — AlertLark</title>
    <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
    <link rel="stylesheet" href="/assets/app.css" />
  </head>
  <body>
    <a class="skip-link" href="#main">Skip to content</a>
    <main id="main" class="container section">
      <p class="eyebrow">Monitor</p>
      <h1>${escapeHtml(monitor.name)}</h1>
      <p class="section-lead">${monitor.client_label ? escapeHtml(monitor.client_label) : 'No client label'}</p>
      ${notice ? `<p class="sample-banner" role="status">${escapeHtml(notice)}</p>` : ''}
      ${
        monitor.health_status === 'degraded'
          ? `<p class="sample-banner" role="status">Monitor degraded: ${escapeHtml(monitor.health_reason ?? 'unknown')}. Extraction is not advancing the baseline.</p>`
          : ''
      }
      ${overdue ? '<p class="sample-banner" role="status">Overdue: this monitor has not been checked within its expected interval.</p>' : ''}
      <section class="report-window">
        <table class="report-table">
          <tbody>
            <tr><th>Status</th><td>${monitor.active === 1 ? 'Active' : 'Paused'}</td></tr>
            <tr><th>Type</th><td>${monitor.monitor_kind === 'radar' ? `Sitemap / Feed Radar (${escapeHtml(monitor.radar_mode ?? 'auto')})` : 'Page monitor'}</td></tr>
            <tr><th>Health</th><td>${escapeHtml(monitor.health_status)}${monitor.health_reason ? ` (${escapeHtml(monitor.health_reason)})` : ''}</td></tr>
            <tr><th>Last check</th><td>${formatUtc(monitor.last_checked_at)}</td></tr>
            <tr><th>Last success</th><td>${formatUtc(monitor.last_success_at)}</td></tr>
            <tr><th>Next check</th><td>${formatUtc(monitor.next_check_at)}</td></tr>
            <tr><th>Last error</th><td>${monitor.last_error ? escapeHtml(monitor.last_error) : 'None'}</td></tr>
            <tr><th>Webhook URL</th><td>${escapeHtml(monitor.webhook_url)}</td></tr>
          </tbody>
        </table>
      </section>
      ${pendingHtml}
      ${latestDiffHtml}
      ${eventsHtml}
      ${deliveriesHtml}
      ${candidatesHtml}
      ${clustersHtml}
      ${rulesHtml}
      ${packsHtml}
      ${maintenanceHtml}
      <section class="report-window">
        <h2>Edit monitor</h2>
        <p class="report-meta">Saving a different URL or CSS selector resets the baseline and health state.</p>
        ${renderMonitorForm({
          action: `/app/monitors/${safeId}`,
          submitLabel: 'Save changes',
          minInterval: limits.minIntervalMinutes,
          values: {
            name: monitor.name,
            client_label: monitor.client_label ?? '',
            url: monitor.url,
            selector: monitor.selector ?? '',
            interval_minutes: monitor.interval_minutes,
            webhook_url: monitor.webhook_url,
            verify_enabled: monitor.verify_enabled,
            verify_delay_seconds: monitor.verify_delay_seconds,
            webhook_max_attempts: monitor.webhook_max_attempts,
            webhook_retry_base_seconds: monitor.webhook_retry_base_seconds,
            review_required: monitor.review_required,
            monitor_kind: monitor.monitor_kind,
            radar_mode: monitor.radar_mode ?? 'auto',
            source_type: monitor.source_type,
            connection_id: monitor.connection_id,
            source_config: monitor.source_config,
            source_label: monitor.source_label,
          },
          connections:
            connectorsEnabled(c.env) && connectorsBetaAllowed(c.env, user.id)
              ? await listConnections(c.env.DB, user.id, c.env)
              : [],
          mcpEnabled: monitorSourceTypeEnabled(c.env, 'mcp', user.id),
          readOnlySource: true,
        })}
      </section>
      <section class="report-window">
        <h2>Actions</h2>
        <div class="monitor-actions">
          ${
            monitor.active === 1
              ? `<form class="inline-form" method="post" action="/app/monitors/${safeId}/pause"><button class="btn btn-secondary btn-sm" type="submit">Pause monitor</button></form>`
              : `<form class="inline-form" method="post" action="/app/monitors/${safeId}/resume"><button class="btn btn-primary btn-sm" type="submit">Resume monitor</button></form>`
          }
          <form class="inline-form" method="post" action="/app/monitors/${safeId}/rebaseline"><button class="btn btn-secondary btn-sm" type="submit">Rebaseline now</button></form>
          <form class="inline-form" method="post" action="/app/monitors/${safeId}/webhook/test"><button class="btn btn-secondary btn-sm" type="submit">Send test webhook</button></form>
          <form class="inline-form" method="post" action="/app/monitors/${safeId}/webhook/rotate"><button class="btn btn-secondary btn-sm" type="submit">Rotate webhook secret</button></form>
          <form class="inline-form" method="post" action="/app/monitors/${safeId}/delete"><button class="btn btn-secondary btn-sm" type="submit">Delete monitor</button></form>
        </div>
        <p class="report-meta">Rebaseline stores the current page as the new baseline without sending a change alert. Rotating the secret keeps the previous secret valid for 24 hours.</p>
      </section>
      <p><a href="/app">Back to dashboard</a></p>
    </main>
  </body>
</html>`);
}

export async function handleRebaselineMonitor(
  c: Context<AppEnv>,
  fetcher: Fetcher = fetch,
): Promise<Response> {
  const user = await getRequestUser(c);
  if (!user) return c.redirect('/', 302);
  const monitorId = c.req.param('id') ?? '';
  const result = await rebaselineMonitor(c.env.DB, user.id, monitorId, Date.now(), fetcher);
  if (!result.ok) {
    if (result.reason === 'not_found') {
      return errorPage(
        c,
        404,
        'Monitor not found',
        'This monitor does not exist or you do not have access to it.',
        { href: '/app', label: 'Back to dashboard' },
      );
    }
    return errorPage(
      c,
      400,
      'Baseline not reset',
      `Could not fetch the page (${result.error ?? 'unknown_error'}). Baseline was not changed.`,
      { href: `/app/monitors/${encodeURIComponent(monitorId)}`, label: 'Back to monitor' },
    );
  }
  return c.redirect(`/app/monitors/${encodeURIComponent(monitorId)}?notice=rebaseline-ok`, 303);
}

export async function handleTestWebhook(
  c: Context<AppEnv>,
  fetcher: Fetcher = fetch,
): Promise<Response> {
  const user = await getRequestUser(c);
  if (!user) return c.redirect('/', 302);
  const monitorId = c.req.param('id') ?? '';
  const monitor = await getMonitor(c.env.DB, user.id, monitorId);
  if (!monitor) {
    return errorPage(
      c,
      404,
      'Monitor not found',
      'This monitor does not exist or you do not have access to it.',
      { href: '/app', label: 'Back to dashboard' },
    );
  }
  const result = await sendTestWebhook(c.env.DB, monitor, Date.now(), fetcher, appUrlFrom(c));
  const state = result?.outcome.ok ? 'delivered' : 'failed';
  return c.redirect(`/app/monitors/${encodeURIComponent(monitorId)}?notice=test-${state}`, 303);
}

export async function handleReplayWebhook(
  c: Context<AppEnv>,
  fetcher: Fetcher = fetch,
): Promise<Response> {
  const user = await getRequestUser(c);
  if (!user) return c.redirect('/', 302);
  const monitorId = c.req.param('id') ?? '';
  const eventId = c.req.param('eventId') ?? '';
  const monitor = await getMonitor(c.env.DB, user.id, monitorId);
  if (!monitor) {
    return errorPage(
      c,
      404,
      'Monitor not found',
      'This monitor does not exist or you do not have access to it.',
      { href: '/app', label: 'Back to dashboard' },
    );
  }
  const event = await c.env.DB.prepare('SELECT monitor_id FROM events WHERE id = ?')
    .bind(eventId)
    .first<{ monitor_id: string }>();
  if (!event || event.monitor_id !== monitor.id) {
    return errorPage(c, 404, 'Event not found', 'This event does not exist for this monitor.', {
      href: `/app/monitors/${encodeURIComponent(monitorId)}`,
      label: 'Back to monitor',
    });
  }
  const result = await replayEvent(c.env.DB, user.id, eventId, Date.now(), fetcher, appUrlFrom(c));
  const state = result?.outcome.ok ? 'delivered' : 'failed';
  return c.redirect(`/app/monitors/${encodeURIComponent(monitorId)}?notice=replay-${state}`, 303);
}

export async function handleRotateWebhook(c: Context<AppEnv>): Promise<Response> {
  const user = await getRequestUser(c);
  if (!user) return c.redirect('/', 302);
  const monitorId = c.req.param('id') ?? '';
  const result = await rotateWebhookSecret(c.env.DB, user.id, monitorId, Date.now());
  if (!result) {
    return errorPage(
      c,
      404,
      'Monitor not found',
      'This monitor does not exist or you do not have access to it.',
      { href: '/app', label: 'Back to dashboard' },
    );
  }
  c.header('Cache-Control', 'no-store');
  return c.html(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Webhook secret rotated — AlertLark</title>
    <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
    <link rel="stylesheet" href="/assets/app.css" />
  </head>
  <body>
    <a class="skip-link" href="#main">Skip to content</a>
    <main id="main" class="container section">
      <h1>Webhook secret rotated</h1>
      <p class="section-lead">Copy the new secret now. It is shown once. The previous secret stays valid for signed deliveries until ${formatUtc(result.previous_expires_at)}.</p>
      <section class="report-window">
        <p class="report-meta">New webhook secret</p>
        <pre class="diff-snippet">${escapeHtml(result.webhook_secret)}</pre>
      </section>
      <p><a href="/app/monitors/${encodeURIComponent(monitorId)}">Back to monitor</a></p>
    </main>
  </body>
</html>`);
}

export async function handleUpdateMonitor(c: Context<AppEnv>): Promise<Response> {
  const user = await getRequestUser(c);
  if (!user) return c.redirect('/', 302);
  const monitorId = c.req.param('id') ?? '';
  const form = await parseFormBody(c);
  if (!form) {
    return errorPage(c, 415, 'Invalid form', 'Submit the monitor form as form data.', {
      href: `/app/monitors/${encodeURIComponent(monitorId)}`,
      label: 'Back to monitor',
    });
  }
  const parsed = parseMonitorUpdate(form);
  if (!parsed.ok) {
    return errorPage(c, 400, 'Monitor not updated', parsed.message, {
      href: `/app/monitors/${encodeURIComponent(monitorId)}`,
      label: 'Back to monitor',
    });
  }
  try {
    const updated = await updateMonitor(
      c.env.DB,
      user.id,
      monitorId,
      user.plan,
      parsed.value,
      Date.now(),
      c.env,
    );
    if (!updated) {
      return errorPage(
        c,
        404,
        'Monitor not found',
        'This monitor does not exist or you do not have access to it.',
        {
          href: '/app',
          label: 'Back to dashboard',
        },
      );
    }
  } catch (error) {
    if (error instanceof DomainError) {
      return errorPage(c, error.status === 403 ? 403 : 400, 'Monitor not updated', error.message, {
        href: `/app/monitors/${encodeURIComponent(monitorId)}`,
        label: 'Back to monitor',
      });
    }
    throw error;
  }
  return c.redirect(`/app/monitors/${encodeURIComponent(monitorId)}`, 303);
}

export async function handlePauseMonitor(c: Context<AppEnv>): Promise<Response> {
  const user = await getRequestUser(c);
  if (!user) return c.redirect('/', 302);
  const monitorId = c.req.param('id') ?? '';
  const updated = await pauseMonitor(c.env.DB, user.id, monitorId);
  if (!updated) {
    return errorPage(
      c,
      404,
      'Monitor not found',
      'This monitor does not exist or you do not have access to it.',
      {
        href: '/app',
        label: 'Back to dashboard',
      },
    );
  }
  return c.redirect(`/app/monitors/${encodeURIComponent(monitorId)}`, 303);
}

export async function handleResumeMonitor(c: Context<AppEnv>): Promise<Response> {
  const user = await getRequestUser(c);
  if (!user) return c.redirect('/', 302);
  const monitorId = c.req.param('id') ?? '';
  try {
    const updated = await resumeMonitor(c.env.DB, user.id, monitorId, user.plan);
    if (!updated) {
      return errorPage(
        c,
        404,
        'Monitor not found',
        'This monitor does not exist or you do not have access to it.',
        {
          href: '/app',
          label: 'Back to dashboard',
        },
      );
    }
  } catch (error) {
    if (error instanceof DomainError) {
      return errorPage(c, error.status === 403 ? 403 : 400, 'Monitor not resumed', error.message, {
        href: `/app/monitors/${encodeURIComponent(monitorId)}`,
        label: 'Back to monitor',
      });
    }
    throw error;
  }
  return c.redirect(`/app/monitors/${encodeURIComponent(monitorId)}`, 303);
}

export async function handleDeleteMonitor(c: Context<AppEnv>): Promise<Response> {
  const user = await getRequestUser(c);
  if (!user) return c.redirect('/', 302);
  const monitorId = c.req.param('id') ?? '';
  const deleted = await deleteMonitor(c.env.DB, user.id, monitorId);
  if (!deleted) {
    return errorPage(
      c,
      404,
      'Monitor not found',
      'This monitor does not exist or you do not have access to it.',
      {
        href: '/app',
        label: 'Back to dashboard',
      },
    );
  }
  return c.redirect('/app', 303);
}

export async function handleCreateRule(c: Context<AppEnv>): Promise<Response> {
  const user = await getRequestUser(c);
  if (!user) return c.redirect('/', 302);
  const monitorId = c.req.param('id') ?? '';
  const form = await parseFormBody(c);
  if (!form) {
    return errorPage(c, 415, 'Invalid form', 'Submit the rule form as form data.', {
      href: `/app/monitors/${encodeURIComponent(monitorId)}`,
      label: 'Back to monitor',
    });
  }
  const type = form.type === 'ignore_regex' ? 'ignore_regex' : 'ignore_line_contains';
  const pattern = (form.pattern ?? '').trim();
  try {
    await createRule(
      c.env.DB,
      user.id,
      monitorId,
      {
        type,
        pattern,
        active: 1,
      },
      Date.now(),
    );
  } catch (error) {
    if (error instanceof DomainError) {
      return errorPage(c, error.status === 403 ? 403 : 400, 'Rule not created', error.message, {
        href: `/app/monitors/${encodeURIComponent(monitorId)}`,
        label: 'Back to monitor',
      });
    }
    throw error;
  }
  return c.redirect(`/app/monitors/${encodeURIComponent(monitorId)}`, 303);
}

export async function handleDeleteRule(c: Context<AppEnv>): Promise<Response> {
  const user = await getRequestUser(c);
  if (!user) return c.redirect('/', 302);
  const monitorId = c.req.param('id') ?? '';
  const ruleId = c.req.param('ruleId') ?? '';
  try {
    const deleted = await deleteRule(c.env.DB, user.id, monitorId, ruleId, Date.now());
    if (!deleted) {
      return errorPage(c, 404, 'Rule not found', 'This rule does not exist.', {
        href: `/app/monitors/${encodeURIComponent(monitorId)}`,
        label: 'Back to monitor',
      });
    }
  } catch (error) {
    if (error instanceof DomainError) {
      return errorPage(c, error.status === 403 ? 403 : 400, 'Rule not deleted', error.message, {
        href: `/app/monitors/${encodeURIComponent(monitorId)}`,
        label: 'Back to monitor',
      });
    }
    throw error;
  }
  return c.redirect(`/app/monitors/${encodeURIComponent(monitorId)}`, 303);
}

export async function handlePreviewIgnoreChange(c: Context<AppEnv>): Promise<Response> {
  const user = await getRequestUser(c);
  if (!user) return c.redirect('/', 302);
  const monitorId = c.req.param('id') ?? '';
  const monitor = await getMonitor(c.env.DB, user.id, monitorId);
  if (!monitor) {
    return errorPage(
      c,
      404,
      'Monitor not found',
      'This monitor does not exist or you do not have access to it.',
      { href: '/app', label: 'Back to dashboard' },
    );
  }
  const back = monitorBackAction(monitor.id);
  const form = await parseFormBody(c);
  if (!form) {
    return errorPage(c, 415, 'Invalid form', 'Submit the ignore form as form data.', back);
  }
  const text = (form.text ?? '').trim();
  try {
    await assertRuleCanBeCreated(c.env.DB, monitor.id, 'ignore_line_contains', text, 1);
  } catch (error) {
    if (error instanceof DomainError) {
      return errorPage(
        c,
        error.status === 403 ? 403 : error.status === 404 ? 404 : 400,
        'Change not ignored',
        error.message,
        back,
      );
    }
    throw error;
  }
  const pending = await c.env.DB.prepare(
    "SELECT candidate_raw_content FROM change_candidates WHERE monitor_id = ? AND status = 'pending' LIMIT 1",
  )
    .bind(monitor.id)
    .first<{ candidate_raw_content: string }>();
  if (!pending) {
    return errorPage(
      c,
      400,
      'Nothing to preview',
      'There is no pending change to preview for this monitor.',
      back,
    );
  }
  const rules = await listRules(c.env.DB, user.id, monitor.id);
  const preview = await previewRules(pending.candidate_raw_content, [
    ...rules.map((rule) => ({ type: rule.type, pattern: rule.pattern, active: rule.active })),
    { type: 'ignore_line_contains', pattern: text, active: 1 },
  ]);
  c.header('Cache-Control', 'no-store');
  return c.html(
    renderNoisePreviewPage({
      monitor,
      mode: 'ignore',
      ruleType: 'ignore_line_contains',
      pattern: text,
      sourceLabel: 'pending candidate',
      filtered: preview.filtered,
      removedLines: preview.removedLines,
    }),
  );
}

export async function handleIgnoreChange(c: Context<AppEnv>): Promise<Response> {
  const user = await getRequestUser(c);
  if (!user) return c.redirect('/', 302);
  const monitorId = c.req.param('id') ?? '';
  const monitor = await getMonitor(c.env.DB, user.id, monitorId);
  if (!monitor) {
    return errorPage(
      c,
      404,
      'Monitor not found',
      'This monitor does not exist or you do not have access to it.',
      { href: '/app', label: 'Back to dashboard' },
    );
  }
  const back = monitorBackAction(monitor.id);
  const form = await parseFormBody(c);
  if (!form) {
    return errorPage(c, 415, 'Invalid form', 'Submit the ignore form as form data.', back);
  }
  const text = (form.text ?? '').trim();
  try {
    await ignoreChange(c.env.DB, user.id, monitor.id, text, null, Date.now());
  } catch (error) {
    if (error instanceof DomainError) {
      return errorPage(
        c,
        error.status === 403 ? 403 : error.status === 404 ? 404 : 400,
        'Change not ignored',
        error.message,
        back,
      );
    }
    throw error;
  }
  return c.redirect(`/app/monitors/${encodeURIComponent(monitor.id)}?notice=ignore-ok`, 303);
}

export async function handlePreviewRule(c: Context<AppEnv>): Promise<Response> {
  const user = await getRequestUser(c);
  if (!user) return c.redirect('/', 302);
  const monitorId = c.req.param('id') ?? '';
  const monitor = await getMonitor(c.env.DB, user.id, monitorId);
  if (!monitor) {
    return errorPage(
      c,
      404,
      'Monitor not found',
      'This monitor does not exist or you do not have access to it.',
      { href: '/app', label: 'Back to dashboard' },
    );
  }
  const back = monitorBackAction(monitor.id);
  const form = await parseFormBody(c);
  if (!form) {
    return errorPage(c, 415, 'Invalid form', 'Submit the rule form as form data.', back);
  }
  const ruleType: RuleType = form.type === 'ignore_regex' ? 'ignore_regex' : 'ignore_line_contains';
  const pattern = (form.pattern ?? '').trim();
  try {
    await assertRuleCanBeCreated(c.env.DB, monitor.id, ruleType, pattern, 1);
  } catch (error) {
    if (error instanceof DomainError) {
      return errorPage(
        c,
        error.status === 403 ? 403 : error.status === 404 ? 404 : 400,
        'Rule preview failed',
        error.message,
        back,
      );
    }
    throw error;
  }
  if (!monitor.baseline_snapshot_id) {
    return errorPage(
      c,
      400,
      'Nothing to preview',
      'There is no baseline text to preview yet. Wait for the first check.',
      back,
    );
  }
  const baseline = await c.env.DB.prepare(
    'SELECT raw_content FROM snapshots WHERE id = ? AND monitor_id = ?',
  )
    .bind(monitor.baseline_snapshot_id, monitor.id)
    .first<{ raw_content: string }>();
  if (!baseline || baseline.raw_content.length === 0) {
    return errorPage(
      c,
      400,
      'Nothing to preview',
      'There is no baseline text to preview yet.',
      back,
    );
  }
  const rules = await listRules(c.env.DB, user.id, monitor.id);
  const preview = await previewRules(baseline.raw_content, [
    ...rules.map((rule) => ({ type: rule.type, pattern: rule.pattern, active: rule.active })),
    { type: ruleType, pattern, active: 1 },
  ]);
  c.header('Cache-Control', 'no-store');
  return c.html(
    renderNoisePreviewPage({
      monitor,
      mode: 'rule',
      ruleType,
      pattern,
      sourceLabel: 'current baseline',
      filtered: preview.filtered,
      removedLines: preview.removedLines,
    }),
  );
}

export async function handleSetEventFeedback(c: Context<AppEnv>): Promise<Response> {
  const user = await getRequestUser(c);
  if (!user) return c.redirect('/', 302);
  const monitorId = c.req.param('id') ?? '';
  const eventId = c.req.param('eventId') ?? '';
  const form = await parseFormBody(c);
  const verdict =
    form?.verdict === 'noise' ? 'noise' : form?.verdict === 'useful' ? 'useful' : null;
  if (!verdict) {
    return errorPage(c, 400, 'Invalid feedback', 'Verdict must be useful or noise.', {
      href: `/app/monitors/${encodeURIComponent(monitorId)}`,
      label: 'Back to monitor',
    });
  }
  const ok = await setEventFeedback(c.env.DB, user.id, eventId, verdict, Date.now());
  if (!ok) {
    return errorPage(
      c,
      404,
      'Event not found',
      'This event does not exist or you do not have access.',
      {
        href: `/app/monitors/${encodeURIComponent(monitorId)}`,
        label: 'Back to monitor',
      },
    );
  }
  return c.redirect(`/app/monitors/${encodeURIComponent(monitorId)}`, 303);
}

export async function handleReviewQueuePage(c: Context<AppEnv>): Promise<Response> {
  const user = await getRequestUser(c);
  if (!user) return c.redirect('/', 302);
  const items = await listReviewQueue(c.env.DB, user.id);
  const rows = items
    .map(
      (item) => `<tr>
        <td>${escapeHtml(item.monitor_name)}</td>
        <td><pre class="diff-snippet diff">${escapeHtml(item.diff ?? '')}</pre></td>
        <td>${formatUtc(item.detected_at)}</td>
        <td>
          <form class="inline-form" method="post" action="/app/review/${encodeURIComponent(item.id)}/acknowledge"><button class="btn btn-primary btn-sm" type="submit">Acknowledge</button></form>
          <form class="inline-form" method="post" action="/app/review/${encodeURIComponent(item.id)}/dismiss"><button class="btn btn-secondary btn-sm" type="submit">Dismiss</button></form>
        </td>
      </tr>`,
    )
    .join('');
  c.header('Cache-Control', 'no-store');
  return c.html(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Review queue — AlertLark</title>
    <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
    <link rel="stylesheet" href="/assets/app.css" />
  </head>
  <body>
    <a class="skip-link" href="#main">Skip to content</a>
    <main id="main" class="container section">
      <p class="eyebrow">Dashboard</p>
      <h1>Review queue</h1>
      <p class="section-lead">Verified changes waiting for human review. Acknowledge sends the webhook; dismiss advances the baseline without alerting.</p>
      ${items.length === 0 ? '<p class="report-meta">No pending reviews.</p>' : `<div class="table-wrap"><table class="report-table"><thead><tr><th>Monitor</th><th>Diff</th><th>Detected</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>`}
      <p><a href="/app">Back to dashboard</a></p>
    </main>
  </body>
</html>`);
}

export async function handleAcknowledgeReview(c: Context<AppEnv>): Promise<Response> {
  const user = await getRequestUser(c);
  if (!user) return c.redirect('/', 302);
  const reviewId = c.req.param('id') ?? '';
  const ok = await acknowledgeReview(
    c.env.DB,
    user.id,
    reviewId,
    Date.now(),
    (url, init) => fetch(url, init),
    appUrlFrom(c),
  );
  if (!ok) {
    return errorPage(
      c,
      404,
      'Review not found',
      'This review item does not exist or is already resolved.',
      {
        href: '/app/review',
        label: 'Back to review queue',
      },
    );
  }
  return c.redirect('/app/review', 303);
}

export async function handleDismissReview(c: Context<AppEnv>): Promise<Response> {
  const user = await getRequestUser(c);
  if (!user) return c.redirect('/', 302);
  const reviewId = c.req.param('id') ?? '';
  const ok = await dismissReview(c.env.DB, user.id, reviewId, Date.now());
  if (!ok) {
    return errorPage(
      c,
      404,
      'Review not found',
      'This review item does not exist or is already resolved.',
      {
        href: '/app/review',
        label: 'Back to review queue',
      },
    );
  }
  return c.redirect('/app/review', 303);
}

export async function handleSuppressCluster(c: Context<AppEnv>): Promise<Response> {
  const user = await getRequestUser(c);
  if (!user) return c.redirect('/', 302);
  const monitorId = c.req.param('id') ?? '';
  const clusterId = decodeURIComponent(c.req.param('clusterId') ?? '');
  const monitor = await getMonitor(c.env.DB, user.id, monitorId);
  if (!monitor || !clusterId) {
    return errorPage(c, 404, 'Not found', 'Monitor or cluster not found.', {
      href: '/app',
      label: 'Dashboard',
    });
  }
  await c.env.DB.prepare(
    'INSERT OR IGNORE INTO cluster_suppressions (user_id, cluster_id, created_at) VALUES (?, ?, ?)',
  )
    .bind(user.id, clusterId, Date.now())
    .run();
  return c.redirect(`/app/monitors/${encodeURIComponent(monitorId)}`, 303);
}

export async function handleUnsuppressCluster(c: Context<AppEnv>): Promise<Response> {
  const user = await getRequestUser(c);
  if (!user) return c.redirect('/', 302);
  const monitorId = c.req.param('id') ?? '';
  const clusterId = decodeURIComponent(c.req.param('clusterId') ?? '');
  const monitor = await getMonitor(c.env.DB, user.id, monitorId);
  if (!monitor || !clusterId) {
    return errorPage(c, 404, 'Not found', 'Monitor or cluster not found.', {
      href: '/app',
      label: 'Dashboard',
    });
  }
  await c.env.DB.prepare('DELETE FROM cluster_suppressions WHERE user_id = ? AND cluster_id = ?')
    .bind(user.id, clusterId)
    .run();
  return c.redirect(`/app/monitors/${encodeURIComponent(monitorId)}`, 303);
}

export async function handleCreateMaintenanceWindow(c: Context<AppEnv>): Promise<Response> {
  const user = await getRequestUser(c);
  if (!user) return c.redirect('/', 302);
  const monitorId = c.req.param('id') ?? '';
  const monitor = await getMonitor(c.env.DB, user.id, monitorId);
  if (!monitor) {
    return errorPage(
      c,
      404,
      'Monitor not found',
      'This monitor does not exist or you do not have access to it.',
      {
        href: '/app',
        label: 'Back to dashboard',
      },
    );
  }
  const back = monitorBackAction(monitor.id);
  const form = await parseFormBody(c);
  if (!form) {
    return errorPage(c, 415, 'Invalid form', 'Submit the form as form data.', back);
  }
  const startsAtRaw = (form.starts_at ?? '').trim();
  const endsAtRaw = (form.ends_at ?? '').trim();
  const weekdayRaw = (form.weekday ?? '').trim();
  const startMinuteRaw = (form.start_minute ?? '').trim();
  const endMinuteRaw = (form.end_minute ?? '').trim();

  const hasOneOff = startsAtRaw.length > 0 || endsAtRaw.length > 0;
  const hasRecurring = weekdayRaw.length > 0;

  try {
    if (hasRecurring) {
      const weekday = Number(weekdayRaw);
      const startMinute = startMinuteRaw.length > 0 ? Number(startMinuteRaw) : 0;
      const endMinute = endMinuteRaw.length > 0 ? Number(endMinuteRaw) : 1439;
      if (!Number.isInteger(weekday) || weekday < 0 || weekday > 6) throw new Error('bad weekday');
      if (!Number.isInteger(startMinute) || startMinute < 0 || startMinute > 1439)
        throw new Error('bad start');
      if (!Number.isInteger(endMinute) || endMinute < 0 || endMinute > 1439)
        throw new Error('bad end');
      await createMaintenanceWindow(
        c.env.DB,
        user.id,
        monitor.id,
        {
          weekday,
          start_minute: startMinute,
          end_minute: endMinute,
        },
        Date.now(),
      );
    } else if (hasOneOff) {
      const startsAt = Number(startsAtRaw);
      const endsAt = Number(endsAtRaw);
      if (!Number.isFinite(startsAt) || !Number.isFinite(endsAt) || startsAt >= endsAt) {
        throw new Error('bad range');
      }
      await createMaintenanceWindow(
        c.env.DB,
        user.id,
        monitor.id,
        {
          starts_at: startsAt,
          ends_at: endsAt,
        },
        Date.now(),
      );
    } else {
      return errorPage(
        c,
        400,
        'Invalid window',
        'Provide either a one-off range or a recurring weekday.',
        back,
      );
    }
  } catch {
    return errorPage(c, 400, 'Window not created', 'Invalid maintenance window values.', back);
  }
  return c.redirect(`/app/monitors/${encodeURIComponent(monitor.id)}`, 303);
}

export async function handleDeleteMaintenanceWindow(c: Context<AppEnv>): Promise<Response> {
  const user = await getRequestUser(c);
  if (!user) return c.redirect('/', 302);
  const monitorId = c.req.param('id') ?? '';
  const windowId = c.req.param('windowId') ?? '';
  const monitor = await getMonitor(c.env.DB, user.id, monitorId);
  if (!monitor) {
    return errorPage(
      c,
      404,
      'Monitor not found',
      'This monitor does not exist or you do not have access to it.',
      {
        href: '/app',
        label: 'Back to dashboard',
      },
    );
  }
  await deleteMaintenanceWindow(c.env.DB, user.id, monitorId, windowId);
  return c.redirect(`/app/monitors/${encodeURIComponent(monitorId)}`, 303);
}

export async function handlePreviewPack(c: Context<AppEnv>): Promise<Response> {
  const user = await getRequestUser(c);
  if (!user) return c.redirect('/', 302);
  const monitorId = c.req.param('id') ?? '';
  const monitor = await getMonitor(c.env.DB, user.id, monitorId);
  if (!monitor) {
    return errorPage(
      c,
      404,
      'Monitor not found',
      'This monitor does not exist or you do not have access to it.',
      {
        href: '/app',
        label: 'Back to dashboard',
      },
    );
  }
  const back = monitorBackAction(monitor.id);
  const form = await parseFormBody(c);
  const packId = (form?.pack_id ?? '').trim();
  const pack = getPack(packId);
  if (!pack) {
    return errorPage(c, 400, 'Unknown pack', 'The selected noise pack does not exist.', back);
  }
  const preview = await previewPack(c.env.DB, monitor.id, packId);
  if (!preview) {
    return errorPage(c, 400, 'Unknown pack', 'The selected noise pack does not exist.', back);
  }
  const safeId = encodeURIComponent(monitor.id);
  const toAddRows = preview.toAdd
    .map(
      (rule) =>
        `<tr><td>${escapeHtml(rule.type)}</td><td><code>${escapeHtml(rule.pattern)}</code></td></tr>`,
    )
    .join('');
  const emptyNote =
    preview.toAdd.length === 0
      ? '<p class="report-meta">All rules from this pack are already present. Nothing to add.</p>'
      : '';
  c.header('Cache-Control', 'no-store');
  return c.html(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Preview noise pack — AlertLark</title>
    <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
    <link rel="stylesheet" href="/assets/app.css" />
  </head>
  <body>
    <a class="skip-link" href="#main">Skip to content</a>
    <main id="main" class="container section">
      <p class="eyebrow">Noise Packs · ${escapeHtml(monitor.name)}</p>
      <h1>Preview: ${escapeHtml(pack.name)} v${pack.version}</h1>
      <p class="section-lead">${preview.toAdd.length} new rule(s) will be added; ${preview.alreadyPresent} already present and skipped.</p>
      <section class="report-window" aria-labelledby="pack-preview-title">
        <h2 id="pack-preview-title">Rules to add</h2>
        ${
          preview.toAdd.length === 0
            ? '<p class="report-meta">No new rules.</p>'
            : `<div class="table-wrap"><table class="report-table"><thead><tr><th>Type</th><th>Pattern</th></tr></thead><tbody>${toAddRows}</tbody></table></div>`
        }
        ${emptyNote}
      </section>
      <section class="report-window" aria-labelledby="confirm-pack-title">
        <h2 id="confirm-pack-title">Apply pack</h2>
        <p class="report-meta">Confirmation creates the new rules and recalculates the baseline without sending a change alert. Rules are validated against ReDoS.</p>
        <form class="stack-form" method="post" action="/app/monitors/${safeId}/packs/apply">
          <input type="hidden" name="pack_id" value="${escapeHtml(pack.id)}" />
          <button class="btn btn-primary" type="submit"${preview.toAdd.length === 0 ? ' disabled' : ''}>Apply pack</button>
        </form>
        <p><a href="/app/monitors/${safeId}">Back to monitor</a></p>
      </section>
    </main>
  </body>
</html>`);
}

export async function handleApplyPack(c: Context<AppEnv>): Promise<Response> {
  const user = await getRequestUser(c);
  if (!user) return c.redirect('/', 302);
  const monitorId = c.req.param('id') ?? '';
  const monitor = await getMonitor(c.env.DB, user.id, monitorId);
  if (!monitor) {
    return errorPage(
      c,
      404,
      'Monitor not found',
      'This monitor does not exist or you do not have access to it.',
      {
        href: '/app',
        label: 'Back to dashboard',
      },
    );
  }
  const back = monitorBackAction(monitor.id);
  const form = await parseFormBody(c);
  const packId = (form?.pack_id ?? '').trim();
  try {
    const result = await applyPack(c.env.DB, user.id, monitor.id, packId, user.plan, Date.now());
    return c.redirect(
      `/app/monitors/${encodeURIComponent(monitor.id)}?notice=pack-applied&added=${result.added}`,
      303,
    );
  } catch (error) {
    if (error instanceof DomainError) {
      return errorPage(
        c,
        error.status === 403 ? 403 : error.status === 404 ? 404 : 400,
        'Pack not applied',
        error.message,
        back,
      );
    }
    throw error;
  }
}

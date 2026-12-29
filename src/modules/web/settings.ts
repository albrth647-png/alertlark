import type { Context } from 'hono';
import type { AppEnv } from '../shared/env';
import { escapeHtml } from '../shared/html';
import { getRequestUser } from '../auth/session';
import { clearSessionCookie, type SessionUser } from '../auth/session';
import { renderAuthPage } from '../auth/routes';
import { createApiKey, listApiKeys, revokeApiKey, type ApiKeyRecord } from '../auth/api-keys';
import { deleteAccount } from '../account/service';

const MAX_FORM_BYTES = 16 * 1024;

const BRAND_MARK =
  '<svg class="brand-mark" viewBox="0 0 32 32" width="28" height="28" aria-hidden="true" focusable="false"><rect x="0.75" y="0.75" width="30.5" height="30.5" rx="8" fill="#0e1223" stroke="#334155" stroke-width="1.5"/><path d="M8 11h16" stroke="#94a3b8" stroke-width="2.4" stroke-linecap="round"/><path d="M8 16h16" stroke="#22c55e" stroke-width="2.4" stroke-linecap="round"/><path d="M16 21h8" stroke="#22c55e" stroke-width="2.4" stroke-linecap="round"/><path d="M11 19v4M9 21h4" stroke="#22c55e" stroke-width="2.4" stroke-linecap="round"/></svg>';

function errorPage(
  c: Context<AppEnv>,
  status: 400 | 404 | 415,
  title: string,
  message: string,
): Response {
  c.header('Cache-Control', 'no-store');
  return c.html(
    renderAuthPage({
      title,
      message,
      action: { href: '/app/settings', label: 'Back to settings' },
    }),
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

function renderKeyRows(keys: ApiKeyRecord[]): string {
  if (keys.length === 0) {
    return '<p class="report-meta">No API keys yet.</p>';
  }
  const rows = keys
    .map((key) => {
      const revoked = key.revoked_at !== null;
      return `<tr>
        <td>${escapeHtml(key.label ?? '—')}</td>
        <td><code>${escapeHtml(key.prefix)}…</code></td>
        <td>${formatUtc(key.created_at)}</td>
        <td>${formatUtc(key.last_used_at)}</td>
        <td>${revoked ? `Revoked ${formatUtc(key.revoked_at)}` : 'Active'}</td>
        <td>${
          revoked
            ? ''
            : `<form class="inline-form" method="post" action="/app/settings/api-keys/${encodeURIComponent(key.id)}/revoke"><button class="btn btn-secondary btn-sm" type="submit">Revoke</button></form>`
        }</td>
      </tr>`;
    })
    .join('');
  return `<div class="table-wrap"><table class="report-table">
    <thead><tr><th>Label</th><th>Prefix</th><th>Created</th><th>Last used</th><th>Status</th><th></th></tr></thead>
    <tbody>${rows}</tbody>
  </table></div>`;
}

function renderSettingsPage(
  user: SessionUser,
  keys: ApiKeyRecord[],
  options: { createdKey?: string; notice?: string; error?: string } = {},
): string {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="theme-color" content="#020617" />
    <title>Settings — AlertLark</title>
    <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
    <link rel="stylesheet" href="/assets/app.css" />
  </head>
  <body>
    <a class="skip-link" href="#main">Skip to content</a>
    <header class="site-header">
      <div class="container header-inner">
        <a class="brand" href="/app" aria-label="AlertLark dashboard">
          ${BRAND_MARK}
          <span>AlertLark</span>
        </a>
        <nav class="footer-nav" aria-label="Dashboard sections">
          <a href="/app">Dashboard</a>
          <a href="/app/reports">Reports</a>
          <a href="/app/billing">Billing</a>
          <a href="/app/playbooks">Playbooks</a>
          <a href="/app/settings" aria-current="page">Settings</a>
        </nav>
        <form class="inline-form" method="post" action="/auth/logout">
          <button class="btn btn-secondary btn-sm" type="submit">Sign out</button>
        </form>
      </div>
    </header>
    <main id="main" class="container section">
      <p class="eyebrow">Settings</p>
      <h1>Account &amp; API keys</h1>
      <p class="section-lead">Manage access to the REST API and your AlertLark account.</p>
      <div aria-live="polite">
        ${options.notice ? `<p class="sample-banner" role="status">${escapeHtml(options.notice)}</p>` : ''}
        ${options.error ? `<p class="sample-banner" role="alert">${escapeHtml(options.error)}</p>` : ''}
      </div>
      ${
        options.createdKey
          ? `<section class="report-window" aria-labelledby="new-key-title">
              <h2 id="new-key-title">New API key (shown once)</h2>
              <p class="report-meta">Copy this key now. AlertLark stores only its hash and cannot show it again.</p>
              <pre class="diff-snippet" tabindex="0">${escapeHtml(options.createdKey)}</pre>
            </section>`
          : ''
      }
      <section class="report-window" aria-labelledby="account-title">
        <h2 id="account-title">Account</h2>
        <dl class="report-facts">
          <div><dt>GitHub login</dt><dd><code>${escapeHtml(user.github_login)}</code></dd></div>
          <div><dt>Email</dt><dd>${escapeHtml(user.email ?? 'Not available')}</dd></div>
          <div><dt>Plan</dt><dd>${escapeHtml(user.plan)}</dd></div>
        </dl>
        <p class="report-meta">Sign-in uses GitHub OAuth. AlertLark never receives your GitHub password.</p>
      </section>
      <section class="report-window" aria-labelledby="export-title">
        <h2 id="export-title">Export your data</h2>
        <p>Download a portable copy of your account data. The JSON export includes your profile, monitors, rules, events within your plan's retention window, reports, and token metadata without secrets. CSV downloads cover monitors and events.</p>
        <ul>
          <li><a href="/app/settings/export">Download all data (JSON)</a></li>
          <li><a href="/app/settings/export/monitors.csv">Download monitors (CSV)</a></li>
          <li><a href="/app/settings/export/events.csv">Download events (CSV)</a></li>
        </ul>
        <p class="report-meta">Exports are rate-limited and recorded in your audit log. Webhook secrets, API keys, session tokens, and encrypted connection tokens are never included.</p>
      </section>
      <section class="report-window" aria-labelledby="api-keys-title">
        <h2 id="api-keys-title">API keys</h2>
        <p class="report-meta">Use a key with <code>Authorization: Bearer al_live_…</code>. Keys are shown once and stored as hashes.</p>
        <form method="post" action="/app/settings/api-keys" class="stack-form">
          <label class="field"><span>Label (optional)</span>
            <input name="label" type="text" maxlength="100" placeholder="Production scripts" />
          </label>
          <button class="btn btn-primary" type="submit">Create API key</button>
        </form>
        ${renderKeyRows(keys)}
      </section>
      <section class="report-window" aria-labelledby="delete-title">
        <h2 id="delete-title">Delete account</h2>
        <p>Deleting your account immediately revokes all sessions, API keys, and active Evidence Report links. Monitors, snapshots, events, and reports are removed, and personal account data is purged within 30 days. Orders are kept where required by law, and minimal audit records are preserved without unnecessary personal data.</p>
        <p class="report-meta">This cannot be undone. You can sign up again later with the same GitHub account.</p>
        <form method="post" action="/app/settings/account/delete" class="stack-form">
          <label class="field"><span>Type DELETE to confirm</span>
            <input name="confirm" type="text" required pattern="DELETE" autocomplete="off" aria-describedby="delete-confirm-hint" />
          </label>
          <p id="delete-confirm-hint" class="form-hint">Enter the word DELETE in capital letters, then submit.</p>
          <button class="btn btn-danger" type="submit">Delete my account</button>
        </form>
      </section>
      <p><a href="/app">Back to dashboard</a> · <a href="/terms">Terms</a> · <a href="/privacy">Privacy</a> · <a href="/refund-policy">Refund policy</a></p>
    </main>
  </body>
</html>`;
}

export async function handleSettingsPage(c: Context<AppEnv>): Promise<Response> {
  const user = await getRequestUser(c);
  if (!user) return c.redirect('/', 302);
  const keys = await listApiKeys(c.env.DB, user.id);
  const notice = c.req.query('notice') === 'key-revoked' ? 'API key revoked.' : undefined;
  c.header('Cache-Control', 'no-store');
  return c.html(renderSettingsPage(user, keys, { notice }));
}

export async function handleCreateApiKeyWeb(c: Context<AppEnv>): Promise<Response> {
  const user = await getRequestUser(c);
  if (!user) return c.redirect('/', 302);
  const form = await parseFormBody(c);
  if (!form) return errorPage(c, 415, 'Invalid form', 'Submit the API key form as form data.');
  const label = (form.label ?? '').trim();
  if (label.length > 100) {
    return errorPage(c, 400, 'Invalid label', 'The label must be at most 100 characters.');
  }
  const created = await createApiKey(
    c.env.DB,
    user.id,
    label.length > 0 ? label : null,
    Date.now(),
  );
  const keys = await listApiKeys(c.env.DB, user.id);
  c.header('Cache-Control', 'no-store');
  return c.html(
    renderSettingsPage(user, keys, {
      createdKey: created.key,
      notice: 'API key created. Copy it now; it will not be shown again.',
    }),
    201,
  );
}

export async function handleRevokeApiKeyWeb(c: Context<AppEnv>): Promise<Response> {
  const user = await getRequestUser(c);
  if (!user) return c.redirect('/', 302);
  const keyId = c.req.param('id') ?? '';
  const revoked = await revokeApiKey(c.env.DB, user.id, keyId, Date.now());
  if (!revoked) {
    return errorPage(c, 404, 'API key not found', 'That API key does not exist for this account.');
  }
  return c.redirect('/app/settings?notice=key-revoked', 303);
}

export async function handleDeleteAccountWeb(c: Context<AppEnv>): Promise<Response> {
  const user = await getRequestUser(c);
  if (!user) return c.redirect('/', 302);
  const form = await parseFormBody(c);
  if (!form) {
    return errorPage(c, 415, 'Invalid form', 'Submit the account deletion form as form data.');
  }
  if ((form.confirm ?? '').trim() !== 'DELETE') {
    return errorPage(
      c,
      400,
      'Account not deleted',
      'Type DELETE in capital letters to confirm account deletion.',
    );
  }
  await deleteAccount(c.env.DB, user.id, Date.now(), { env: c.env });
  clearSessionCookie(c);
  c.header('Cache-Control', 'no-store');
  return c.redirect('/?account=deleted', 303);
}

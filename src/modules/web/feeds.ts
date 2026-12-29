import type { Context } from 'hono';
import type { AppEnv } from '../shared/env';
import { DomainError } from '../shared/errors';
import { escapeHtml } from '../shared/html';
import { getRequestUser } from '../auth/session';
import { getUserPlan } from '../auth/api-keys';
import { renderAuthPage } from '../auth/routes';
import { checkRateLimit, clientIp, rateLimitedJson } from '../shared/rate-limit';
import {
  createFeedToken,
  isPaidFeedPlan,
  listFeedItems,
  listFeedTokens,
  resolveFeedToken,
  revokeFeedToken,
  touchFeedToken,
  type FeedTokenView,
} from '../feed/service';
import { renderFeed, type FeedFormat } from '../feed/render';

const MAX_FORM_BYTES = 16 * 1024;

function errorPage(
  c: Context<AppEnv>,
  status: 400 | 403 | 404 | 415,
  title: string,
  message: string,
): Response {
  c.header('Cache-Control', 'no-store');
  return c.html(
    renderAuthPage({ title, message, action: { href: '/app/feeds', label: 'Back to feeds' } }),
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

function appUrlFrom(c: Context<AppEnv>): string {
  const configured = c.env.APP_URL;
  const base = configured && configured.length > 0 ? configured : new URL(c.req.url).origin;
  return base.replace(/\/+$/, '');
}

function feedUrl(baseUrl: string, token: string, format: FeedFormat): string {
  return `${baseUrl}/feeds/${token}.${format}`;
}

function formatUtc(ms: number | null): string {
  if (!ms) return 'Never';
  return `${new Date(ms).toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

function renderTokenList(tokens: FeedTokenView[]): string {
  if (tokens.length === 0) {
    return '<p class="report-meta">No feed tokens yet.</p>';
  }
  const rows = tokens
    .map((token) => {
      const scope = token.client_label ? token.client_label : 'All workspace monitors';
      const expires = token.expires_at === null ? 'Never' : formatUtc(token.expires_at);
      const revoke =
        token.status === 'active'
          ? `<form class="inline-form" method="post" action="/app/feeds/${encodeURIComponent(token.id)}/revoke"><button class="btn btn-secondary btn-sm" type="submit">Revoke</button></form>`
          : '';
      return `<tr>
        <td>${escapeHtml(token.label ?? '—')}</td>
        <td>${escapeHtml(scope)}</td>
        <td>${escapeHtml(token.status)}</td>
        <td>${formatUtc(token.created_at)}</td>
        <td>${expires}</td>
        <td>${formatUtc(token.last_access_at)}</td>
        <td>${revoke}</td>
      </tr>`;
    })
    .join('');
  return `<div class="table-wrap"><table class="report-table">
    <thead><tr><th>Label</th><th>Scope</th><th>Status</th><th>Created</th><th>Expires</th><th>Last access</th><th></th></tr></thead>
    <tbody>${rows}</tbody>
  </table></div>`;
}

function renderFeedsPage(options: {
  plan: string;
  tokens: FeedTokenView[];
  baseUrl: string;
  createdToken?: string;
}): string {
  const paid = isPaidFeedPlan(options.plan);
  const created = options.createdToken
    ? `<section class="report-window" aria-labelledby="token-title">
        <h2 id="token-title">Feed URLs (shown once)</h2>
        <p class="report-meta">Copy these URLs now. The token will not be shown again.</p>
        <pre class="diff-snippet">${escapeHtml(
          [
            feedUrl(options.baseUrl, options.createdToken, 'atom'),
            feedUrl(options.baseUrl, options.createdToken, 'rss'),
            feedUrl(options.baseUrl, options.createdToken, 'json'),
          ].join('\n'),
        )}</pre>
      </section>`
    : '';
  const createSection = paid
    ? `<section class="report-window" aria-labelledby="create-title">
        <h2 id="create-title">Create feed token</h2>
        <form method="post" action="/app/feeds" class="stack-form">
          <label class="field"><span>Label (optional)</span><input name="label" type="text" maxlength="100" /></label>
          <label class="field"><span>Client label filter (optional)</span><input name="client_label" type="text" maxlength="100" placeholder="Leave empty for all monitors" /></label>
          <label class="field"><span>Expiry</span>
            <select name="expires_in_days">
              <option value="90" selected>90 days</option>
              <option value="30">30 days</option>
              <option value="never">Never</option>
            </select>
          </label>
          <button class="btn btn-primary" type="submit">Create feed token</button>
        </form>
      </section>`
    : `<section class="report-window" aria-labelledby="plan-title">
        <h2 id="plan-title">Starter or Pro required</h2>
        <p class="section-lead">Change Feed requires Starter or Pro.</p>
      </section>`;
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Change Feed — AlertLark</title>
    <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
    <link rel="stylesheet" href="/assets/app.css" />
  </head>
  <body>
    <a class="skip-link" href="#main">Skip to content</a>
    <main id="main" class="container section">
      <p class="eyebrow">Dashboard</p>
      <h1>Change Feed</h1>
      <p class="section-lead">Follow verified changes as Atom, RSS or JSON Feed.</p>
      ${created}
      ${createSection}
      <section class="report-window" aria-labelledby="tokens-title">
        <h2 id="tokens-title">Feed tokens</h2>
        ${renderTokenList(options.tokens)}
      </section>
      <p><a href="/app">Back to dashboard</a> · <a href="/app/settings">Settings</a> · <a href="/app/billing">Billing</a> · <a href="/terms">Terms</a> · <a href="/privacy">Privacy</a></p>
    </main>
  </body>
</html>`;
}

export async function handleFeedsPage(c: Context<AppEnv>): Promise<Response> {
  const user = await getRequestUser(c);
  if (!user) return c.redirect('/', 302);
  const plan = await getUserPlan(c.env.DB, user.id);
  const tokens = await listFeedTokens(c.env.DB, user.id);
  c.header('Cache-Control', 'no-store');
  return c.html(renderFeedsPage({ plan, tokens, baseUrl: appUrlFrom(c) }));
}

export async function handleCreateFeedTokenWeb(c: Context<AppEnv>): Promise<Response> {
  const user = await getRequestUser(c);
  if (!user) return c.redirect('/', 302);
  const form = await parseFormBody(c);
  if (!form) {
    return errorPage(c, 415, 'Invalid form', 'Submit the feed form as form data.');
  }
  const plan = await getUserPlan(c.env.DB, user.id);
  const label = (form.label ?? '').trim() || null;
  const clientLabel = (form.client_label ?? '').trim() || null;
  const expiryRaw = (form.expires_in_days ?? '90').trim() || '90';
  const expiresInDays = expiryRaw === 'never' ? null : Number(expiryRaw);
  try {
    const created = await createFeedToken(
      c.env.DB,
      user.id,
      plan,
      { label, client_label: clientLabel, expires_in_days: expiresInDays },
      Date.now(),
    );
    const tokens = await listFeedTokens(c.env.DB, user.id);
    c.header('Cache-Control', 'no-store');
    return c.html(
      renderFeedsPage({
        plan,
        tokens,
        baseUrl: appUrlFrom(c),
        createdToken: created.token,
      }),
    );
  } catch (error) {
    if (error instanceof DomainError) {
      return errorPage(
        c,
        error.status === 403 ? 403 : 400,
        'Feed token not created',
        error.message,
      );
    }
    throw error;
  }
}

export async function handleRevokeFeedTokenWeb(c: Context<AppEnv>): Promise<Response> {
  const user = await getRequestUser(c);
  if (!user) return c.redirect('/', 302);
  const tokenId = c.req.param('id') ?? '';
  await revokeFeedToken(c.env.DB, user.id, tokenId, Date.now());
  return c.redirect('/app/feeds', 303);
}

function publicNotFound(c: Context<AppEnv>): Response {
  return c.text('Not found', 404);
}

export async function handlePublicFeed(c: Context<AppEnv>): Promise<Response> {
  c.header('Cache-Control', 'no-store');
  c.header('X-Robots-Tag', 'noindex, nofollow');
  c.header('Referrer-Policy', 'no-referrer');
  const now = Date.now();
  const rate = await checkRateLimit(c, 'feed', clientIp(c), now);
  if (!rate.allowed) {
    return rateLimitedJson(c, rate);
  }
  const file = c.req.param('token') ?? '';
  const match = /^(.+)\.(atom|rss|json)$/.exec(file);
  if (!match) return publicNotFound(c);
  const rawToken = match[1]!;
  const format = match[2] as FeedFormat;
  const token = await resolveFeedToken(c.env.DB, rawToken, now);
  if (!token) return publicNotFound(c);
  const items = await listFeedItems(c.env.DB, token.user_id, token.client_label);
  await touchFeedToken(c.env.DB, token.id, now);
  const baseUrl = appUrlFrom(c);
  const document = renderFeed(format, {
    tokenId: token.id,
    title: `AlertLark — ${token.label ?? token.client_label ?? 'Workspace'}`,
    selfUrl: feedUrl(baseUrl, rawToken, format),
    homeUrl: baseUrl,
    generatedAt: now,
    items,
  });
  if (format === 'json') c.header('Content-Type', 'application/feed+json; charset=utf-8');
  else if (format === 'atom') c.header('Content-Type', 'application/atom+xml; charset=utf-8');
  else c.header('Content-Type', 'application/rss+xml; charset=utf-8');
  return c.body(document, 200);
}

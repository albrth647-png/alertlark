import type { Context } from 'hono';
import type { AppEnv } from '../shared/env';
import { escapeHtml } from '../shared/html';
import { getRequestUser } from '../auth/session';
import { renderAuthPage } from '../auth/routes';
import {
  listConnections,
  createConnection,
  revokeConnection,
  createOAuthState,
  consumeOAuthState,
  clearOAuthStateVerifier,
  updateConnectionTokens,
  getConnection,
} from '../connectors/service';
import { getUserPlan } from '../auth/api-keys';
import {
  listEnabledProviders,
  connectorsEnabled,
  providerEnabled,
  connectorsBetaAllowed,
} from '../connectors/registry';
import { parseKeyringFromEnv } from '../connectors/crypto';
import {
  generateOAuthState,
  generatePkce,
  stateHash,
  buildAuthorizeUrl,
} from '../connectors/oauth';
import { getOAuthConfig, getMcpOAuthConfig } from '../connectors/oauth-config';
import { exchangeAuthorizationCode, revokeToken as revokeOAuthToken } from '../connectors/oauth';
import { readAccessToken } from '../connectors/service';
import { openSecret, buildTokenAad } from '../connectors/crypto';
import { validatePublicUrl } from '../shared/url';
import type { Fetcher } from '../checker/fetch';

const MAX_FORM_BYTES = 16 * 1024;

function errorPage(
  c: Context<AppEnv>,
  status: 400 | 415,
  title: string,
  message: string,
): Response {
  c.header('Cache-Control', 'no-store');
  return c.html(
    renderAuthPage({
      title,
      message,
      action: { href: '/app/connections', label: 'Back to connections' },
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

const BRAND_MARK =
  '<svg class="brand-mark" viewBox="0 0 32 32" width="28" height="28" aria-hidden="true" focusable="false"><rect x="0.75" y="0.75" width="30.5" height="30.5" rx="8" fill="#0e1223" stroke="#334155" stroke-width="1.5"/><path d="M8 11h16" stroke="#94a3b8" stroke-width="2.4" stroke-linecap="round"/><path d="M8 16h16" stroke="#22c55e" stroke-width="2.4" stroke-linecap="round"/><path d="M16 21h8" stroke="#22c55e" stroke-width="2.4" stroke-linecap="round"/><path d="M11 19v4M9 21h4" stroke="#22c55e" stroke-width="2.4" stroke-linecap="round"/></svg>';

const CONNECTION_NOTICE_MESSAGES: Record<string, string> = {
  connected: 'Connection saved successfully.',
  revoked: 'Connection revoked.',
};

const CONNECTION_ERROR_MESSAGES: Record<string, string> = {
  connectors_disabled: 'Connectors are disabled.',
  provider_disabled: 'This provider is not enabled.',
  missing_fields: 'Please fill in all required fields.',
  oauth_not_supported: 'This provider does not support OAuth yet; use an access token.',
  missing_server_url: 'A server URL is required for this provider.',
  invalid_server_url: 'The server URL is not valid.',
  provider_not_configured: 'This provider is not configured by the operator yet.',
  invalid_connection: 'The connection is not valid.',
  keyring_not_configured: 'The connector keyring is not configured.',
  missing_code: 'Missing authorization code.',
  invalid_state: 'The connection attempt expired or is invalid. Try again.',
  expired_state: 'The connection attempt expired. Try again.',
  token_exchange_failed: 'Token exchange failed. Try again.',
};

function connectionNoticeText(code: string): string {
  return CONNECTION_NOTICE_MESSAGES[code] ?? code;
}

function connectionErrorText(code: string): string {
  return CONNECTION_ERROR_MESSAGES[code] ?? code;
}

export async function handleConnectionsPage(c: Context<AppEnv>): Promise<Response> {
  const user = await getRequestUser(c);
  if (!user) return c.redirect('/', 302);
  const notice = c.req.query('notice');
  const error = c.req.query('error');
  const connections = await listConnections(c.env.DB, user.id, c.env);
  const enabled = connectorsEnabled(c.env) && connectorsBetaAllowed(c.env, user.id);
  const providers = listEnabledProviders(c.env);

  const rows = connections
    .map(
      (conn) => `<tr>
        <td>${escapeHtml(conn.display_name)}</td>
        <td>${escapeHtml(conn.provider)}</td>
        <td>${escapeHtml(conn.status)}</td>
        <td>${escapeHtml(conn.auth_type)}</td>
        <td>${conn.last_used_at ? new Date(conn.last_used_at).toISOString().slice(0, 16) : 'Never'}</td>
        <td>
          ${conn.status !== 'revoked' ? `<form class="inline-form" method="post" action="/app/connections/${encodeURIComponent(conn.id)}/revoke"><button class="btn btn-secondary btn-sm" type="submit">Revoke</button></form>` : ''}
        </td>
      </tr>`,
    )
    .join('');

  const providerOptions = providers
    .map((p) => `<option value="${escapeHtml(p.id)}">${escapeHtml(p.displayName)}</option>`)
    .join('');

  const oauthProviders = providers.filter(
    (p) => p.authType === 'oauth' || p.authType === 'custom_oauth' || p.authType === 'mcp',
  );
  const oauthForms = oauthProviders
    .map((p) => {
      const fields =
        p.id === 'shopify'
          ? `<label class="field"><span>Shop domain (.myshopify.com)</span><input name="shop" type="text" required maxlength="255" placeholder="example.myshopify.com" /></label>`
          : p.authType === 'mcp'
            ? `<label class="field"><span>Server URL</span><input name="server_url" type="url" required maxlength="2048" placeholder="https://mcp.example.com" /></label>`
            : '';
      return `<form method="post" action="/app/connections/${encodeURIComponent(p.id)}/start" class="stack-form">
        <input type="hidden" name="return_to" value="/app/connections" />
        ${fields}
        <button class="btn btn-secondary" type="submit">Connect with ${escapeHtml(p.displayName)}</button>
      </form>`;
    })
    .join('\n');

  c.header('Cache-Control', 'no-store');
  return c.html(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Connections — AlertLark</title>
    <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
    <link rel="stylesheet" href="/assets/app.css" />
  </head>
  <body>
    <a class="skip-link" href="#main">Skip to content</a>
    <header class="site-header">
      <div class="container header-inner">
        <a class="brand" href="/app" aria-label="AlertLark dashboard">${BRAND_MARK}<span>AlertLark</span></a>
        <nav class="footer-nav" aria-label="Dashboard sections">
          <a href="/app">Dashboard</a>
          <a href="/app/connections" aria-current="page">Connections</a>
          <a href="/app/reports">Reports</a>
          <a href="/app/settings">Settings</a>
        </nav>
        <form class="inline-form" method="post" action="/auth/logout">
          <button class="btn btn-secondary btn-sm" type="submit">Sign out</button>
        </form>
      </div>
    </header>
    <main id="main" class="container section">
      <p class="eyebrow">Connections</p>
      <h1>Connected apps</h1>
      <p class="section-lead">Connect the apps where your clients work. AlertLark only reads; it never writes.</p>
      ${notice ? `<p class="sample-banner" role="status">${escapeHtml(connectionNoticeText(notice))}</p>` : ''}
      ${error ? `<p class="sample-banner" role="alert">${escapeHtml(connectionErrorText(error))}</p>` : ''}
      ${!enabled ? '<p class="report-meta">Connectors are disabled (CONNECTORS_ENABLED=false).</p>' : ''}
      <section class="report-window" aria-labelledby="list-title">
        <h2 id="list-title">Your connections</h2>
        ${connections.length === 0 ? '<p class="report-meta">No connections yet.</p>' : `<div class="table-wrap"><table class="report-table"><thead><tr><th>Name</th><th>Provider</th><th>Status</th><th>Auth</th><th>Last used</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>`}
      </section>
      <section class="report-window" aria-labelledby="new-title">
        <h2 id="new-title">Add a connection</h2>
        <form method="post" action="/app/connections" class="stack-form">
          <label class="field"><span>Provider</span>
            <select name="provider" required>
              ${providerOptions || '<option value="">No providers enabled</option>'}
            </select>
          </label>
          <label class="field"><span>Display name</span>
            <input name="display_name" type="text" required maxlength="120" />
          </label>
          <label class="field"><span>Access token (optional for OAuth providers)</span>
            <input name="access_token" type="password" maxlength="4096" autocomplete="off" />
          </label>
          <button class="btn btn-primary" type="submit">Connect</button>
        </form>
      </section>
      ${
        oauthProviders.length > 0
          ? `<section class="report-window" aria-labelledby="oauth-title">
        <h2 id="oauth-title">Connect with OAuth</h2>
        <p class="report-meta">Start the OAuth flow for providers that support it.</p>
        ${oauthForms}
      </section>`
          : ''
      }
      <p><a href="/app">Back to dashboard</a></p>
    </main>
  </body>
</html>`);
}

export async function handleCreateConnectionWeb(c: Context<AppEnv>): Promise<Response> {
  const user = await getRequestUser(c);
  if (!user) return c.redirect('/', 302);
  if (!connectorsBetaAllowed(c.env, user.id)) {
    return c.redirect('/app/connections?error=connectors_disabled', 303);
  }
  const form = await parseFormBody(c);
  if (!form) return errorPage(c, 415, 'Invalid form', 'Submit the form as form data.');
  const provider = (form.provider ?? '').trim();
  if (!providerEnabled(c.env, provider)) {
    return c.redirect('/app/connections?error=provider_disabled', 303);
  }
  const displayName = (form.display_name ?? '').trim();
  const accessToken = (form.access_token ?? '').trim();
  if (!provider || !displayName) {
    return c.redirect('/app/connections?error=missing_fields', 303);
  }
  const keyring = parseKeyringFromEnv(
    c.env.CONNECTOR_TOKEN_KEY,
    c.env.CONNECTOR_TOKEN_KEY_PREVIOUS,
    c.env.CONNECTOR_TOKEN_KEY_VERSION,
  );
  const plan = await getUserPlan(c.env.DB, user.id);
  try {
    await createConnection(
      c.env.DB,
      user.id,
      {
        provider,
        authType:
          provider === 'custom_oauth'
            ? 'custom_oauth'
            : provider === 'custom_api'
              ? 'custom_api'
              : 'api_key',
        displayName,
        accessToken: accessToken.length > 0 ? accessToken : null,
      },
      keyring,
      plan,
      Date.now(),
      c.env,
    );
  } catch (error) {
    return c.redirect(
      `/app/connections?error=${encodeURIComponent((error as Error).message)}`,
      303,
    );
  }
  return c.redirect('/app/connections?notice=connected', 303);
}

const ALLOWED_RETURN_TO = new Set(['/app/connections', '/app/monitors/new']);

export async function handleStartConnectionWeb(c: Context<AppEnv>): Promise<Response> {
  const user = await getRequestUser(c);
  if (!user) return c.redirect('/', 302);
  if (!connectorsBetaAllowed(c.env, user.id)) {
    return c.redirect('/app/connections?error=connectors_disabled', 303);
  }
  const provider = c.req.param('provider') ?? '';
  if (!providerEnabled(c.env, provider)) {
    return c.redirect('/app/connections?error=provider_disabled', 303);
  }
  const meta = listEnabledProviders(c.env).find((p) => p.id === provider);
  if (
    !meta ||
    (meta.authType !== 'oauth' && meta.authType !== 'custom_oauth' && meta.authType !== 'mcp')
  ) {
    return c.redirect('/app/connections?error=oauth_not_supported', 303);
  }
  const form = await parseFormBody(c);
  const shop = form?.shop?.trim().toLowerCase();
  const shopDomain =
    provider === 'shopify' && shop
      ? shop.replace(/^https?:\/\//, '').replace(/\/.*$/, '')
      : undefined;
  let serverUrl = form?.server_url?.trim();
  let config = getOAuthConfig(provider, c.env, shopDomain);
  if (provider === 'mcp') {
    if (!serverUrl) {
      return c.redirect('/app/connections?error=missing_server_url', 303);
    }
    const validation = validatePublicUrl(serverUrl);
    if (!validation.ok) {
      return c.redirect('/app/connections?error=invalid_server_url', 303);
    }
    serverUrl = validation.url.toString();
    const clientId = c.env.CONNECTOR_MCP_CLIENT_ID;
    if (!clientId) {
      return c.redirect('/app/connections?error=provider_not_configured', 303);
    }
    config = await getMcpOAuthConfig(serverUrl, clientId, (u, i) => fetch(u, i));
  }
  if (!config) {
    return c.redirect('/app/connections?error=provider_not_configured', 303);
  }
  const returnToRaw = form?.return_to?.trim() ?? '/app/connections';
  const returnTo = ALLOWED_RETURN_TO.has(returnToRaw) ? returnToRaw : '/app/connections';
  const reconnectId = form?.connection_id?.trim() || null;
  if (reconnectId) {
    const existing = await getConnection(c.env.DB, user.id, reconnectId, c.env);
    if (!existing || existing.provider !== provider) {
      return c.redirect('/app/connections?error=invalid_connection', 303);
    }
  }
  const keyring = parseKeyringFromEnv(
    c.env.CONNECTOR_TOKEN_KEY,
    c.env.CONNECTOR_TOKEN_KEY_PREVIOUS,
    c.env.CONNECTOR_TOKEN_KEY_VERSION,
  );
  if (Object.keys(keyring).length === 0) {
    return c.redirect('/app/connections?error=keyring_not_configured', 303);
  }
  const state = generateOAuthState();
  const hashed = await stateHash(state);
  const pkce = config.supportsPkce ? await generatePkce() : null;
  const now = Date.now();
  const expiresAt = now + 10 * 60 * 1000;
  await createOAuthState(c.env.DB, {
    stateHash: hashed,
    userId: user.id,
    provider,
    authType: meta.authType,
    codeVerifier: pkce?.verifier ?? null,
    keyring,
    connectionId: reconnectId,
    serverUrl:
      provider === 'mcp'
        ? (serverUrl ?? null)
        : provider === 'shopify'
          ? (shopDomain ?? null)
          : null,
    returnTo,
    expiresAt,
    now,
  });
  const appUrl = c.env.APP_URL ?? new URL(c.req.url).origin;
  const redirectUri = `${appUrl.replace(/\/$/, '')}/oauth/connectors/${provider}/callback`;
  const authorizeUrl = buildAuthorizeUrl({
    authorizationEndpoint: config.authorizationEndpoint,
    clientId: config.clientId,
    redirectUri,
    scopes: config.scopes,
    state,
    codeChallenge: pkce?.challenge ?? '',
    extra: {
      ...(config.extraAuthorizeParams ?? {}),
      ...(pkce ? {} : {}),
    },
  });
  // If no PKCE, omit code_challenge params by rebuilding without them.
  let finalUrl = authorizeUrl;
  if (!pkce) {
    const url = new URL(config.authorizationEndpoint);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('client_id', config.clientId);
    url.searchParams.set('redirect_uri', redirectUri);
    if (config.scopes) url.searchParams.set('scope', config.scopes);
    url.searchParams.set('state', state);
    if (config.extraAuthorizeParams) {
      for (const [k, v] of Object.entries(config.extraAuthorizeParams)) url.searchParams.set(k, v);
    }
    finalUrl = url.toString();
  }
  return c.redirect(finalUrl, 302);
}

export async function handleOAuthCallback(
  c: Context<AppEnv>,
  fetcher: Fetcher = (url, init) => fetch(url, init),
): Promise<Response> {
  const user = await getRequestUser(c);
  if (!user) return c.redirect('/', 302);
  if (!connectorsBetaAllowed(c.env, user.id)) {
    return c.redirect('/app/connections?error=connectors_disabled', 303);
  }
  const provider = c.req.param('provider') ?? '';
  if (!providerEnabled(c.env, provider)) {
    return c.redirect('/app/connections?error=provider_disabled', 303);
  }
  const code = c.req.query('code');
  const state = c.req.query('state');
  if (!code || !state) {
    return c.redirect('/app/connections?error=missing_code', 303);
  }
  const hashed = await stateHash(state);
  const row = await consumeOAuthState(c.env.DB, hashed);
  if (!row || row.user_id !== user.id || row.provider !== provider) {
    return c.redirect('/app/connections?error=invalid_state', 303);
  }
  if (row.expires_at < Date.now()) {
    return c.redirect('/app/connections?error=expired_state', 303);
  }
  if (row.connection_id) {
    const existing = await getConnection(c.env.DB, user.id, row.connection_id, c.env);
    if (!existing || existing.provider !== provider) {
      await clearOAuthStateVerifier(c.env.DB, hashed);
      return c.redirect('/app/connections?error=invalid_connection', 303);
    }
  }
  const keyring = parseKeyringFromEnv(
    c.env.CONNECTOR_TOKEN_KEY,
    c.env.CONNECTOR_TOKEN_KEY_PREVIOUS,
    c.env.CONNECTOR_TOKEN_KEY_VERSION,
  );
  let codeVerifier: string | null = null;
  if (row.pkce_verifier_enc) {
    try {
      codeVerifier = await openSecret(
        row.pkce_verifier_enc,
        keyring,
        buildTokenAad(row.state_hash, row.provider, 'pkce_verifier'),
      );
    } catch {
      await clearOAuthStateVerifier(c.env.DB, row.state_hash);
      return c.redirect('/app/connections?error=invalid_state', 303);
    }
  }
  let config =
    provider === 'shopify'
      ? getOAuthConfig(provider, c.env, row.server_url ?? undefined)
      : getOAuthConfig(provider, c.env);
  if (provider === 'mcp') {
    if (!row.server_url) {
      await clearOAuthStateVerifier(c.env.DB, row.state_hash);
      return c.redirect('/app/connections?error=missing_server_url', 303);
    }
    const validation = validatePublicUrl(row.server_url);
    if (!validation.ok) {
      await clearOAuthStateVerifier(c.env.DB, row.state_hash);
      return c.redirect('/app/connections?error=invalid_server_url', 303);
    }
    const clientId = c.env.CONNECTOR_MCP_CLIENT_ID;
    if (!clientId) {
      await clearOAuthStateVerifier(c.env.DB, row.state_hash);
      return c.redirect('/app/connections?error=provider_not_configured', 303);
    }
    config = await getMcpOAuthConfig(validation.url.toString(), clientId, fetcher);
  }
  if (!config) {
    await clearOAuthStateVerifier(c.env.DB, row.state_hash);
    return c.redirect('/app/connections?error=provider_not_configured', 303);
  }
  const appUrl = c.env.APP_URL ?? new URL(c.req.url).origin;
  const redirectUri = `${appUrl.replace(/\/$/, '')}/oauth/connectors/${provider}/callback`;
  let tokenResponse;
  try {
    tokenResponse = await exchangeAuthorizationCode({
      tokenUrl: config.tokenEndpoint,
      clientId: config.clientId,
      clientSecret: config.clientSecret,
      code,
      redirectUri,
      codeVerifier: codeVerifier ?? '',
      resource: row.server_url ?? undefined,
      fetcher,
    });
  } catch {
    await clearOAuthStateVerifier(c.env.DB, row.state_hash);
    return c.redirect('/app/connections?error=token_exchange_failed', 303);
  }
  await clearOAuthStateVerifier(c.env.DB, row.state_hash);
  const plan = await getUserPlan(c.env.DB, user.id);
  const accessExpiresAt = tokenResponse.expires_in
    ? Date.now() + tokenResponse.expires_in * 1000
    : null;
  const scopes = tokenResponse.scope ?? config.scopes;
  try {
    if (row.connection_id) {
      await updateConnectionTokens(
        c.env.DB,
        user.id,
        row.connection_id,
        {
          accessToken: tokenResponse.access_token,
          refreshToken: tokenResponse.refresh_token ?? null,
          scopes,
          accessExpiresAt,
          status: 'active',
        },
        keyring,
      );
    } else {
      await createConnection(
        c.env.DB,
        user.id,
        {
          provider,
          authType: row.auth_type,
          displayName: provider,
          scopes,
          accessToken: tokenResponse.access_token,
          refreshToken: tokenResponse.refresh_token ?? null,
          accessExpiresAt,
          configJson:
            provider === 'mcp' && row.server_url
              ? JSON.stringify({ url: row.server_url })
              : provider === 'shopify' && row.server_url
                ? JSON.stringify({ shop: row.server_url })
                : null,
        },
        keyring,
        plan,
        Date.now(),
        c.env,
      );
    }
  } catch (error) {
    return c.redirect(
      `/app/connections?error=${encodeURIComponent((error as Error).message)}`,
      303,
    );
  }
  return c.redirect(row.return_to || '/app/connections', 303);
}

export async function handleRevokeConnectionWeb(c: Context<AppEnv>): Promise<Response> {
  const user = await getRequestUser(c);
  if (!user) return c.redirect('/', 302);
  if (!connectorsBetaAllowed(c.env, user.id)) {
    return c.redirect('/app/connections?error=connectors_disabled', 303);
  }
  const id = c.req.param('id') ?? '';
  const conn = await getConnection(c.env.DB, user.id, id, c.env);
  if (conn && !providerEnabled(c.env, conn.provider)) {
    return c.redirect('/app/connections?error=provider_disabled', 303);
  }
  if (conn) {
    let config = getOAuthConfig(conn.provider, c.env);
    if (!config && conn.provider === 'mcp') {
      try {
        const parsed = JSON.parse(conn.config_json ?? '{}') as Record<string, unknown>;
        const clientId = c.env.CONNECTOR_MCP_CLIENT_ID;
        if (typeof parsed.url === 'string' && clientId && validatePublicUrl(parsed.url).ok) {
          config = await getMcpOAuthConfig(parsed.url, clientId, (u, i) => fetch(u, i));
        }
      } catch {
        // best-effort discovery for revocation
      }
    }
    if (config?.revokeEndpoint) {
      const keyring = parseKeyringFromEnv(
        c.env.CONNECTOR_TOKEN_KEY,
        c.env.CONNECTOR_TOKEN_KEY_PREVIOUS,
        c.env.CONNECTOR_TOKEN_KEY_VERSION,
      );
      const token = await readAccessToken(conn, keyring).catch(() => null);
      if (token) {
        await revokeOAuthToken({
          revokeUrl: config.revokeEndpoint,
          token,
          clientId: config.clientId,
          clientSecret: config.clientSecret,
          fetcher: (url, init) => fetch(url, init),
        }).catch(() => {});
      }
    }
  }
  await revokeConnection(c.env.DB, user.id, id);
  return c.redirect('/app/connections?notice=revoked', 303);
}

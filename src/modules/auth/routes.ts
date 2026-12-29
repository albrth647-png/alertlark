import type { Context } from 'hono';
import type { AppEnv } from '../shared/env';
import { escapeHtml } from '../shared/html';
import { writeAuditLog } from '../shared/audit';
import { log } from '../shared/log';
import { realGitHubClient, type GitHubClient, type GitHubIdentity } from './github';
import {
  clearSessionCookie,
  clearStateCookie,
  createSession,
  parseBetaAllowlist,
  readCookie,
  revokeSession,
  setSessionCookie,
  setStateCookie,
  SESSION_COOKIE,
  STATE_COOKIE,
  STATE_TTL_SECONDS,
} from './session';
import { generateToken, sha256Hex } from './tokens';
import { checkRateLimit, clientIp, rateLimitedHtml } from '../shared/rate-limit';

export interface AuthPageOptions {
  title: string;
  message: string;
  action?: { href: string; label: string };
}

export function renderAuthPage(options: AuthPageOptions): string {
  const action = options.action
    ? `<p><a class="btn btn-secondary" href="${escapeHtml(options.action.href)}">${escapeHtml(options.action.label)}</a></p>`
    : '';
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(options.title)} — AlertLark</title>
    <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
    <link rel="stylesheet" href="/assets/app.css" />
  </head>
  <body>
    <a class="skip-link" href="#main">Skip to content</a>
    <main id="main" class="container section">
      <p class="eyebrow">AlertLark</p>
      <h1>${escapeHtml(options.title)}</h1>
      <p class="section-lead">${escapeHtml(options.message)}</p>
      ${action}
    </main>
  </body>
</html>`;
}

function respondWithPage(
  c: Context<AppEnv>,
  status: 400 | 403 | 500 | 502 | 503,
  title: string,
  message: string,
): Response {
  c.header('Cache-Control', 'no-store');
  return c.html(
    renderAuthPage({ title, message, action: { href: '/', label: 'Back to AlertLark' } }),
    status,
  );
}

function appOrigin(c: Context<AppEnv>): string {
  return (c.env.APP_URL ?? new URL(c.req.url).origin).replace(/\/+$/, '');
}

export async function beginGithubAuth(c: Context<AppEnv>): Promise<Response> {
  const clientId = c.env.GITHUB_CLIENT_ID;
  const clientSecret = c.env.GITHUB_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    return respondWithPage(
      c,
      503,
      'Sign-in unavailable',
      'GitHub sign-in is not configured for this environment.',
    );
  }

  const limit = await checkRateLimit(c, 'login', clientIp(c));
  if (!limit.allowed) {
    return rateLimitedHtml(c, limit, 'Too many sign-in attempts');
  }

  const state = generateToken(32);
  const stateHash = await sha256Hex(state);
  const now = Date.now();
  await c.env.DB.prepare('DELETE FROM oauth_states WHERE expires_at <= ?').bind(now).run();
  await c.env.DB.prepare(
    'INSERT INTO oauth_states (state_hash, expires_at, created_at) VALUES (?, ?, ?)',
  )
    .bind(stateHash, now + STATE_TTL_SECONDS * 1000, now)
    .run();

  setStateCookie(c, stateHash);

  const authorize = new URL('https://github.com/login/oauth/authorize');
  authorize.searchParams.set('client_id', clientId);
  authorize.searchParams.set('redirect_uri', `${appOrigin(c)}/auth/github/callback`);
  authorize.searchParams.set('scope', 'read:user user:email');
  authorize.searchParams.set('state', state);
  return c.redirect(authorize.toString(), 302);
}

interface UserUpsertRow {
  id: string;
}

async function upsertUser(
  db: D1Database,
  identity: GitHubIdentity,
  email: string,
  now: number,
): Promise<UserUpsertRow> {
  const row = await db
    .prepare(
      `INSERT INTO users (id, github_id, github_login, email, plan, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'free', ?, ?)
       ON CONFLICT(github_id) DO UPDATE SET
         github_login = excluded.github_login,
         email = excluded.email,
         updated_at = excluded.updated_at
       RETURNING id`,
    )
    .bind(`usr_${crypto.randomUUID()}`, String(identity.id), identity.login, email, now, now)
    .first<UserUpsertRow>();
  if (!row) throw new Error('User upsert returned no row');
  return row;
}

export async function handleGithubCallback(
  c: Context<AppEnv>,
  github: GitHubClient = realGitHubClient,
): Promise<Response> {
  const state = c.req.query('state') ?? '';
  const code = c.req.query('code') ?? '';
  const oauthError = c.req.query('error');
  const stateCookie = readCookie(c.req.header('cookie'), STATE_COOKIE);
  clearStateCookie(c);

  if (!state || !stateCookie) {
    return respondWithPage(c, 400, 'Sign-in failed', 'This sign-in link is not valid.');
  }
  const stateHash = await sha256Hex(state);
  if (stateHash !== stateCookie) {
    return respondWithPage(c, 400, 'Sign-in failed', 'This sign-in link is not valid.');
  }

  const now = Date.now();
  const consumed = await c.env.DB.prepare(
    `UPDATE oauth_states
        SET used_at = ?
      WHERE state_hash = ?
        AND used_at IS NULL
        AND expires_at > ?
      RETURNING state_hash`,
  )
    .bind(now, stateHash, now)
    .first<{ state_hash: string }>();
  if (!consumed) {
    return respondWithPage(
      c,
      400,
      'Sign-in expired',
      'This sign-in link was already used or expired. Start again.',
    );
  }

  if (oauthError || !code) {
    return respondWithPage(c, 400, 'Sign-in failed', 'GitHub did not authorize this sign-in.');
  }

  const clientId = c.env.GITHUB_CLIENT_ID;
  const clientSecret = c.env.GITHUB_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    return respondWithPage(
      c,
      503,
      'Sign-in unavailable',
      'GitHub sign-in is not configured for this environment.',
    );
  }

  const accessToken = await github.exchangeCode({
    code,
    redirectUri: `${appOrigin(c)}/auth/github/callback`,
    clientId,
    clientSecret,
  });
  if (!accessToken) {
    return respondWithPage(c, 502, 'Sign-in failed', 'GitHub did not answer. Please try again.');
  }

  const identity = await github.getUser(accessToken);
  if (!identity) {
    return respondWithPage(c, 502, 'Sign-in failed', 'GitHub did not answer. Please try again.');
  }

  const emails = await github.getEmails(accessToken);
  if (!emails) {
    return respondWithPage(c, 502, 'Sign-in failed', 'GitHub did not answer. Please try again.');
  }

  const primary = emails.find(
    (email) => email.primary && email.verified && email.email.trim().length > 0,
  );
  if (!primary) {
    return respondWithPage(
      c,
      403,
      'Verified email required',
      'Add and verify a primary email on your GitHub account, then try again.',
    );
  }
  const email = primary.email.trim().toLowerCase();

  if (c.env.BETA_MODE === 'true') {
    const allowlist = parseBetaAllowlist(c.env.BETA_ALLOWLIST);
    if (allowlist.length === 0 || !allowlist.includes(email)) {
      return respondWithPage(
        c,
        403,
        'Private beta',
        'AlertLark is in a small private beta. Join the waitlist to request access.',
      );
    }
  }

  let userId: string;
  try {
    const user = await upsertUser(c.env.DB, identity, email, now);
    userId = user.id;
  } catch (error) {
    log('error', 'auth.user_upsert_failed', {
      error: error instanceof Error ? error.name : 'unknown',
    });
    return respondWithPage(c, 500, 'Something went wrong', 'Could not save your account.');
  }

  try {
    const { token } = await createSession(c.env.DB, userId, now);
    setSessionCookie(c, token);
  } catch (error) {
    log('error', 'auth.session_create_failed', {
      error: error instanceof Error ? error.name : 'unknown',
    });
    return respondWithPage(c, 500, 'Something went wrong', 'Could not start your session.');
  }

  await writeAuditLog(c.env.DB, {
    actorUserId: userId,
    actorType: 'user',
    action: 'auth.login',
    targetType: 'user',
    targetId: userId,
    metadata: { provider: 'github' },
    now,
  });

  log('info', 'auth.login', { user_id: userId });
  return c.redirect('/app', 302);
}

export async function handleLogout(c: Context<AppEnv>): Promise<Response> {
  const token = readCookie(c.req.header('cookie'), SESSION_COOKIE);
  if (token) {
    await revokeSession(c.env.DB, token);
  }
  clearSessionCookie(c);
  return c.redirect('/', 302);
}

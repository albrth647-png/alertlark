import { env, SELF } from 'cloudflare:test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app';
import type { GitHubClient, GitHubEmail, GitHubIdentity } from '../src/modules/auth/github';
import { SESSION_COOKIE, STATE_COOKIE } from '../src/modules/auth/session';
import { sha256Hex } from '../src/modules/auth/tokens';
import type { Env } from '../src/modules/shared/env';

interface FakeGitHubState {
  token: string | null;
  user: GitHubIdentity | null;
  emails: GitHubEmail[] | null;
}

function makeGithub(state: Partial<FakeGitHubState> = {}): {
  client: GitHubClient;
  state: FakeGitHubState;
} {
  const resolved: FakeGitHubState = {
    token: 'gh-access-token',
    user: { id: 12345, login: 'octo', email: 'octo@example.com' },
    emails: [{ email: 'octo@example.com', primary: true, verified: true }],
    ...state,
  };
  const client: GitHubClient = {
    exchangeCode: async () => resolved.token,
    getUser: async () => resolved.user,
    getEmails: async () => resolved.emails,
  };
  return { client, state: resolved };
}

function makeEnv(overrides: Partial<Env> = {}): Env {
  return {
    DB: env.DB,
    GITHUB_CLIENT_ID: 'test-client-id',
    GITHUB_CLIENT_SECRET: 'test-client-secret',
    APP_URL: 'https://alertlark.test',
    BETA_MODE: 'false',
    ...overrides,
  };
}

function setCookies(response: Response): string[] {
  const headers = response.headers as Headers & { getSetCookie?: () => string[] };
  if (typeof headers.getSetCookie === 'function') return headers.getSetCookie();
  const raw = response.headers.get('set-cookie');
  return raw ? [raw] : [];
}

function cookieValue(response: Response, name: string): string | undefined {
  for (const cookie of setCookies(response)) {
    const [pair] = cookie.split(';');
    const separator = pair!.indexOf('=');
    if (separator > 0 && pair!.slice(0, separator).trim() === name) {
      return pair!.slice(separator + 1).trim();
    }
  }
  return undefined;
}

interface BeginAuthResult {
  response: Response;
  location: URL;
  state: string;
  stateCookie: string;
}

async function beginAuth(
  app: ReturnType<typeof createApp>,
  envOverrides: Partial<Env> = {},
): Promise<BeginAuthResult> {
  const response = await app.request(
    'https://alertlark.test/auth/github',
    {},
    makeEnv(envOverrides),
  );
  expect(response.status).toBe(302);
  const location = new URL(response.headers.get('location')!);
  const state = location.searchParams.get('state')!;
  const stateCookie = cookieValue(response, STATE_COOKIE)!;
  expect(state).toBeTruthy();
  expect(stateCookie).toBeTruthy();
  return { response, location, state, stateCookie };
}

async function callbackRequest(
  app: ReturnType<typeof createApp>,
  options: {
    state?: string;
    stateCookie?: string;
    code?: string;
    error?: string;
    envOverrides?: Partial<Env>;
  },
): Promise<Response> {
  const params = new URLSearchParams();
  if (options.code !== undefined) params.set('code', options.code);
  else params.set('code', 'oauth-code-secret');
  if (options.state !== undefined) params.set('state', options.state);
  if (options.error) params.set('error', options.error);
  const headers: Record<string, string> = {};
  if (options.stateCookie !== undefined) {
    headers.cookie = `${STATE_COOKIE}=${options.stateCookie}`;
  }
  return await app.request(
    `https://alertlark.test/auth/github/callback?${params.toString()}`,
    { headers },
    makeEnv(options.envOverrides ?? {}),
  );
}

async function completeSignIn(
  app: ReturnType<typeof createApp>,
  envOverrides: Partial<Env> = {},
): Promise<{ token: string; response: Response }> {
  const { state, stateCookie } = await beginAuth(app, envOverrides);
  const response = await callbackRequest(app, { state, stateCookie, envOverrides });
  expect(response.status).toBe(302);
  const token = cookieValue(response, SESSION_COOKIE);
  expect(token).toBeTruthy();
  return { token: token!, response };
}

async function counts(): Promise<{ users: number; sessions: number }> {
  const users = await env.DB.prepare('SELECT COUNT(*) AS n FROM users').first<{ n: number }>();
  const sessions = await env.DB.prepare('SELECT COUNT(*) AS n FROM sessions').first<{
    n: number;
  }>();
  return { users: users?.n ?? 0, sessions: sessions?.n ?? 0 };
}

beforeEach(async () => {
  await env.DB.prepare('DELETE FROM sessions').run();
  await env.DB.prepare('DELETE FROM users').run();
  await env.DB.prepare('DELETE FROM oauth_states').run();
  await env.DB.prepare('DELETE FROM rate_limits').run();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('auth sign-in', () => {
  it('AUTH-01 redirects an unauthenticated /app request to /', async () => {
    const app = createApp({ github: makeGithub().client });
    const response = await app.request('https://alertlark.test/app', {}, makeEnv());
    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('/');
    expect(await counts()).toEqual({ users: 0, sessions: 0 });
  });

  it('AUTH-02 starts GitHub OAuth with a single-use state cookie and scoped authorize URL', async () => {
    const app = createApp({ github: makeGithub().client });
    const { response, location, state, stateCookie } = await beginAuth(app);

    expect(location.origin).toBe('https://github.com');
    expect(location.pathname).toBe('/login/oauth/authorize');
    expect(location.searchParams.get('client_id')).toBe('test-client-id');
    expect(location.searchParams.get('redirect_uri')).toBe(
      'https://alertlark.test/auth/github/callback',
    );
    expect(location.searchParams.get('scope')).toBe('read:user user:email');
    expect(state).toMatch(/^[A-Za-z0-9_-]{43}$/);

    const stateCookieHeader = setCookies(response).find((cookie) =>
      cookie.startsWith(`${STATE_COOKIE}=`),
    );
    expect(stateCookieHeader).toBeTruthy();
    expect(stateCookieHeader).toContain('HttpOnly');
    expect(stateCookieHeader).toContain('Secure');
    expect(stateCookieHeader).toContain('SameSite=Lax');
    expect(stateCookieHeader).toContain('Max-Age=600');

    const stateHash = await sha256Hex(state);
    expect(stateCookie).toBe(stateHash);
    const row = await env.DB.prepare(
      'SELECT state_hash, expires_at, used_at, created_at FROM oauth_states WHERE state_hash = ?',
    )
      .bind(stateHash)
      .first<{
        state_hash: string;
        expires_at: number;
        used_at: number | null;
        created_at: number;
      }>();
    expect(row).toBeTruthy();
    expect(row!.used_at).toBeNull();
    expect(row!.expires_at - row!.created_at).toBe(600_000);
  });

  it('S1-01 never creates a direct session for local-* client IDs or ?as=pro', async () => {
    const app = createApp({ github: makeGithub().client });
    const response = await app.request(
      'https://alertlark.test/auth/github?as=pro',
      {},
      makeEnv({ GITHUB_CLIENT_ID: 'local-dev', GITHUB_CLIENT_SECRET: 'local-secret' }),
    );
    expect(response.status).toBe(302);
    const location = new URL(response.headers.get('location')!);
    expect(location.origin).toBe('https://github.com');
    expect(location.pathname).toBe('/login/oauth/authorize');
    expect(location.searchParams.get('client_id')).toBe('local-dev');
    expect(cookieValue(response, SESSION_COOKIE)).toBeUndefined();
    expect(await counts()).toEqual({ users: 0, sessions: 0 });
    const states = await env.DB.prepare('SELECT COUNT(*) AS n FROM oauth_states').first<{
      n: number;
    }>();
    expect(states?.n).toBe(1);
  });

  it('AUTH-03 exchanges the code, upserts the user and stores a hashed 14-day session', async () => {
    const { client } = makeGithub();
    const app = createApp({ github: client });
    const { state, stateCookie } = await beginAuth(app);
    const response = await callbackRequest(app, { state, stateCookie, code: 'oauth-code-secret' });

    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('/app');
    const sessionCookieHeader = setCookies(response).find((cookie) =>
      cookie.startsWith(`${SESSION_COOKIE}=`),
    );
    expect(sessionCookieHeader).toBeTruthy();
    expect(sessionCookieHeader).toContain('HttpOnly');
    expect(sessionCookieHeader).toContain('Secure');
    expect(sessionCookieHeader).toContain('SameSite=Lax');
    expect(sessionCookieHeader).toContain('Max-Age=1209600');
    const token = cookieValue(response, SESSION_COOKIE)!;
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);

    const user = await env.DB.prepare(
      'SELECT id, github_id, github_login, email, plan FROM users',
    ).first<{ id: string; github_id: string; github_login: string; email: string; plan: string }>();
    expect(user).toEqual({
      id: expect.stringMatching(/^usr_/),
      github_id: '12345',
      github_login: 'octo',
      email: 'octo@example.com',
      plan: 'free',
    });

    const session = await env.DB.prepare(
      'SELECT id, user_id, token_hash, expires_at, created_at, revoked_at FROM sessions',
    ).first<{
      id: string;
      user_id: string;
      token_hash: string;
      expires_at: number;
      created_at: number;
      revoked_at: number | null;
    }>();
    expect(session).toBeTruthy();
    expect(session!.id).toMatch(/^ses_/);
    expect(session!.user_id).toBe(user!.id);
    expect(session!.token_hash).toBe(await sha256Hex(token));
    expect(session!.token_hash).not.toBe(token);
    expect(session!.expires_at - session!.created_at).toBe(14 * 24 * 60 * 60 * 1000);
    expect(session!.revoked_at).toBeNull();

    const consumed = await env.DB.prepare('SELECT used_at FROM oauth_states WHERE state_hash = ?')
      .bind(await sha256Hex(state))
      .first<{ used_at: number | null }>();
    expect(consumed!.used_at).toBeTypeOf('number');
  });

  it('AUTH-09 serves the dashboard shell with the GitHub login and a Sign out control', async () => {
    const app = createApp({ github: makeGithub().client });
    const { token } = await completeSignIn(app);
    const response = await app.request(
      'https://alertlark.test/app',
      { headers: { cookie: `${SESSION_COOKIE}=${token}` } },
      makeEnv(),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    const html = await response.text();
    expect(html).toContain('octo');
    expect(html).toContain('Sign out');
    expect(html).toContain('action="/auth/logout"');
    expect(html).toContain('method="post"');
  });

  it('AUTH-04 rejects a callback with a missing state', async () => {
    const app = createApp({ github: makeGithub().client });
    const response = await callbackRequest(app, {});
    expect(response.status).toBe(400);
    expect(await counts()).toEqual({ users: 0, sessions: 0 });
  });

  it('AUTH-04 rejects a callback with a mismatched state', async () => {
    const app = createApp({ github: makeGithub().client });
    const { stateCookie } = await beginAuth(app);
    const response = await callbackRequest(app, {
      state: 'different-state-value',
      stateCookie,
    });
    expect(response.status).toBe(400);
    expect(await counts()).toEqual({ users: 0, sessions: 0 });
  });

  it('AUTH-04 rejects a callback when GitHub returns an error', async () => {
    const app = createApp({ github: makeGithub().client });
    const { state, stateCookie } = await beginAuth(app);
    const response = await callbackRequest(app, {
      state,
      stateCookie,
      error: 'access_denied',
    });
    expect(response.status).toBe(400);
    expect(await counts()).toEqual({ users: 0, sessions: 0 });
  });

  it('AUTH-04 rejects a reused state after a successful callback', async () => {
    const app = createApp({ github: makeGithub().client });
    const { state, stateCookie } = await beginAuth(app);
    const first = await callbackRequest(app, { state, stateCookie });
    expect(first.status).toBe(302);
    expect(await counts()).toEqual({ users: 1, sessions: 1 });

    const second = await callbackRequest(app, { state, stateCookie });
    expect(second.status).toBe(400);
    expect(await counts()).toEqual({ users: 1, sessions: 1 });
  });

  it('AUTH-05 returns 502 when GitHub token exchange or profile calls fail', async () => {
    const cases: Partial<FakeGitHubState>[] = [{ token: null }, { user: null }, { emails: null }];
    for (const githubState of cases) {
      await env.DB.prepare('DELETE FROM sessions').run();
      await env.DB.prepare('DELETE FROM users').run();
      await env.DB.prepare('DELETE FROM oauth_states').run();
      const app = createApp({ github: makeGithub(githubState).client });
      const { state, stateCookie } = await beginAuth(app);
      const response = await callbackRequest(app, { state, stateCookie });
      expect(response.status).toBe(502);
      expect(await counts()).toEqual({ users: 0, sessions: 0 });
    }
  });

  it('AUTH-06 rejects a GitHub account without a verified primary email', async () => {
    const unverified = makeGithub({
      emails: [{ email: 'octo@example.com', primary: true, verified: false }],
    });
    const appOne = createApp({ github: unverified.client });
    const firstRun = await beginAuth(appOne);
    const first = await callbackRequest(appOne, {
      state: firstRun.state,
      stateCookie: firstRun.stateCookie,
    });
    expect(first.status).toBe(403);
    expect(await counts()).toEqual({ users: 0, sessions: 0 });

    const noPrimary = makeGithub({
      emails: [{ email: 'octo@example.com', primary: false, verified: true }],
    });
    const appTwo = createApp({ github: noPrimary.client });
    const secondRun = await beginAuth(appTwo);
    const second = await callbackRequest(appTwo, {
      state: secondRun.state,
      stateCookie: secondRun.stateCookie,
    });
    expect(second.status).toBe(403);
    expect(await counts()).toEqual({ users: 0, sessions: 0 });
  });

  it('AUTH-07 blocks a non-allowlisted email while BETA_MODE is true', async () => {
    const app = createApp({ github: makeGithub().client });
    const envOverrides: Partial<Env> = {
      BETA_MODE: 'true',
      BETA_ALLOWLIST: 'allowed@example.com',
    };
    const { state, stateCookie } = await beginAuth(app, envOverrides);
    const response = await callbackRequest(app, { state, stateCookie, envOverrides });
    expect(response.status).toBe(403);
    expect(await counts()).toEqual({ users: 0, sessions: 0 });
  });

  it('AUTH-07 admits an allowlisted email while BETA_MODE is true', async () => {
    const app = createApp({ github: makeGithub().client });
    const envOverrides: Partial<Env> = {
      BETA_MODE: 'true',
      BETA_ALLOWLIST: ' OCTO@example.com ',
    };
    const { state, stateCookie } = await beginAuth(app, envOverrides);
    const response = await callbackRequest(app, { state, stateCookie, envOverrides });
    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('/app');
    expect(await counts()).toEqual({ users: 1, sessions: 1 });
  });

  it('AUTH-08 blocks every login when BETA_MODE is true and the allowlist is empty', async () => {
    for (const allowlist of [undefined, '']) {
      await env.DB.prepare('DELETE FROM sessions').run();
      await env.DB.prepare('DELETE FROM users').run();
      await env.DB.prepare('DELETE FROM oauth_states').run();
      const app = createApp({ github: makeGithub().client });
      const envOverrides: Partial<Env> = { BETA_MODE: 'true', BETA_ALLOWLIST: allowlist };
      const { state, stateCookie } = await beginAuth(app, envOverrides);
      const response = await callbackRequest(app, { state, stateCookie, envOverrides });
      expect(response.status).toBe(403);
      expect(await counts()).toEqual({ users: 0, sessions: 0 });
    }
  });

  it('AUTH-11 redirects /app for unknown, expired and revoked session cookies', async () => {
    const app = createApp({ github: makeGithub().client });

    const unknown = await app.request(
      'https://alertlark.test/app',
      { headers: { cookie: `${SESSION_COOKIE}=unknown-token` } },
      makeEnv(),
    );
    expect(unknown.status).toBe(302);
    expect(unknown.headers.get('location')).toBe('/');

    const { token } = await completeSignIn(app);
    const user = await env.DB.prepare('SELECT id FROM users').first<{ id: string }>();
    expect(user).toBeTruthy();
    const tokenHash = await sha256Hex(token);

    await env.DB.prepare('UPDATE sessions SET expires_at = ? WHERE token_hash = ?')
      .bind(Date.now() - 1_000, tokenHash)
      .run();
    const expired = await app.request(
      'https://alertlark.test/app',
      { headers: { cookie: `${SESSION_COOKIE}=${token}` } },
      makeEnv(),
    );
    expect(expired.status).toBe(302);
    expect(expired.headers.get('location')).toBe('/');

    await env.DB.prepare('UPDATE sessions SET expires_at = ?, revoked_at = ? WHERE token_hash = ?')
      .bind(Date.now() + 60_000, Date.now(), tokenHash)
      .run();
    const revoked = await app.request(
      'https://alertlark.test/app',
      { headers: { cookie: `${SESSION_COOKIE}=${token}` } },
      makeEnv(),
    );
    expect(revoked.status).toBe(302);
    expect(revoked.headers.get('location')).toBe('/');
  });

  it('AUTH-12 updates an existing GitHub user on repeat sign-in without duplicating it', async () => {
    const github = makeGithub();
    const app = createApp({ github: github.client });
    await completeSignIn(app);
    const first = await env.DB.prepare(
      'SELECT id, github_login, email, updated_at FROM users',
    ).first<{ id: string; github_login: string; email: string; updated_at: number }>();
    expect(first).toBeTruthy();

    github.state.user = { id: 12345, login: 'octo-renamed', email: 'new@example.com' };
    github.state.emails = [{ email: 'new@example.com', primary: true, verified: true }];
    const second = await completeSignIn(app);

    const userCount = await env.DB.prepare('SELECT COUNT(*) AS n FROM users').first<{
      n: number;
    }>();
    expect(userCount?.n).toBe(1);
    const updated = await env.DB.prepare(
      'SELECT id, github_login, email, updated_at FROM users WHERE github_id = ?',
    )
      .bind('12345')
      .first<{ id: string; github_login: string; email: string; updated_at: number }>();
    expect(updated!.id).toBe(first!.id);
    expect(updated!.github_login).toBe('octo-renamed');
    expect(updated!.email).toBe('new@example.com');
    expect(updated!.updated_at).toBeGreaterThanOrEqual(first!.updated_at);
    expect(second.token).toBeTruthy();

    const sessions = await env.DB.prepare('SELECT COUNT(*) AS n FROM sessions').first<{
      n: number;
    }>();
    expect(sessions?.n).toBe(2);
  });

  it('AUTH-10 logs out by revoking the session, clearing the cookie and redirecting to /', async () => {
    const app = createApp({ github: makeGithub().client });
    const { token } = await completeSignIn(app);

    const response = await app.request(
      'https://alertlark.test/auth/logout',
      { method: 'POST', headers: { cookie: `${SESSION_COOKIE}=${token}` } },
      makeEnv(),
    );
    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('/');
    const cleared = setCookies(response).find((cookie) => cookie.startsWith(`${SESSION_COOKIE}=`));
    expect(cleared).toBeTruthy();
    expect(cleared).toContain('Max-Age=0');

    const session = await env.DB.prepare('SELECT revoked_at FROM sessions WHERE token_hash = ?')
      .bind(await sha256Hex(token))
      .first<{ revoked_at: number | null }>();
    expect(session!.revoked_at).toBeTypeOf('number');

    const afterLogout = await app.request(
      'https://alertlark.test/app',
      { headers: { cookie: `${SESSION_COOKIE}=${token}` } },
      makeEnv(),
    );
    expect(afterLogout.status).toBe(302);
    expect(afterLogout.headers.get('location')).toBe('/');
  });

  it('AUTH-14 links the landing Start with GitHub control to /auth/github', async () => {
    const response = await SELF.fetch('https://alertlark.test/');
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain('Start with GitHub');
    expect(html).toContain('href="/auth/github"');
    expect(html).not.toContain('beta soon');
    expect(html).not.toContain('btn-inline-disabled');
  });

  it('AUTH-13 stores session tokens hashed and keeps tokens, codes, cookies and emails out of logs', async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const app = createApp({ github: makeGithub().client });
    const { state, stateCookie } = await beginAuth(app);
    const response = await callbackRequest(app, {
      state,
      stateCookie,
      code: 'oauth-code-secret',
    });
    expect(response.status).toBe(302);
    const token = cookieValue(response, SESSION_COOKIE)!;

    const session = await env.DB.prepare('SELECT token_hash FROM sessions').first<{
      token_hash: string;
    }>();
    expect(session!.token_hash).toBe(await sha256Hex(token));
    expect(session!.token_hash).not.toBe(token);

    const logged = logSpy.mock.calls
      .map((args) => args.map((value) => String(value)).join(' '))
      .join('\n');
    expect(logged).toContain('auth.login');
    for (const secret of [
      'oauth-code-secret',
      'gh-access-token',
      token,
      'octo@example.com',
      `${SESSION_COOKIE}=`,
      `${STATE_COOKIE}=`,
    ]) {
      expect(logged).not.toContain(secret);
    }
    const stateRows = await env.DB.prepare('SELECT state_hash FROM oauth_states').all<{
      state_hash: string;
    }>();
    expect(stateRows.results.every((row) => row.state_hash !== state)).toBe(true);
  });
});

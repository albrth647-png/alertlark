import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { SESSION_COOKIE } from '../src/modules/auth/session';
import { sha256Hex } from '../src/modules/auth/tokens';
import type { Env } from '../src/modules/shared/env';

type Plan = 'free' | 'starter' | 'pro';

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

interface SeededUser {
  userId: string;
  cookie: string;
}

async function seedUser(plan: Plan = 'free'): Promise<SeededUser> {
  const userId = `usr_${crypto.randomUUID()}`;
  const now = Date.now();
  const suffix = crypto.randomUUID().slice(0, 8);
  await env.DB.prepare(
    'INSERT INTO users (id, github_id, github_login, email, plan, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
  )
    .bind(userId, `gh_${suffix}`, `user_${suffix}`, `user_${suffix}@example.com`, plan, now, now)
    .run();
  const token = `token_${crypto.randomUUID()}`;
  await env.DB.prepare(
    'INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)',
  )
    .bind(
      `ses_${crypto.randomUUID()}`,
      userId,
      await sha256Hex(token),
      now + 24 * 60 * 60 * 1000,
      now,
    )
    .run();
  return { userId, cookie: `${SESSION_COOKIE}=${token}` };
}

const baseForm: Record<string, string> = {
  name: 'Pricing page',
  client_label: 'Acme',
  url: 'https://client.example/pricing',
  selector: '.pricing',
  interval_minutes: '360',
  webhook_url: 'https://hooks.example/alertlark',
  verify_enabled: '1',
  verify_delay_seconds: '60',
};

function postForm(
  app: ReturnType<typeof createApp>,
  path: string,
  cookie: string | undefined,
  data: Record<string, string>,
): Promise<Response> {
  const headers: Record<string, string> = {
    'content-type': 'application/x-www-form-urlencoded',
  };
  if (cookie) headers.cookie = cookie;
  return Promise.resolve(
    app.request(
      path,
      { method: 'POST', headers, body: new URLSearchParams(data).toString() },
      makeEnv(),
    ),
  );
}

async function countMonitors(): Promise<number> {
  const row = await env.DB.prepare('SELECT COUNT(*) AS total FROM monitors').first<{
    total: number;
  }>();
  return row?.total ?? 0;
}

const app = createApp();

beforeEach(async () => {
  await env.DB.prepare('DELETE FROM monitors').run();
  await env.DB.prepare('DELETE FROM sessions').run();
  await env.DB.prepare('DELETE FROM users').run();
});

describe('MON-09 monitor form', () => {
  it('renders the create form with every monitor field and the plan minimum', async () => {
    const user = await seedUser('free');
    const response = await app.request(
      'https://alertlark.test/app/monitors/new',
      { headers: { cookie: user.cookie } },
      makeEnv(),
    );
    expect(response.status).toBe(200);
    const html = await response.text();
    for (const name of [
      'name',
      'client_label',
      'url',
      'selector',
      'interval_minutes',
      'webhook_url',
      'verify_enabled',
      'verify_delay_seconds',
    ]) {
      expect(html).toContain(`name="${name}"`);
    }
    expect(html).toContain('min="360"');
    expect(html).toContain('value="60"');
    expect(html).toMatch(/<option value="1" selected>/);
  });
});

describe('MON-01 create monitor', () => {
  it('stores a valid monitor with defaults and returns it in the dashboard', async () => {
    const user = await seedUser('free');
    const response = await postForm(app, '/app/monitors', user.cookie, {
      ...baseForm,
      verify_enabled: '',
      verify_delay_seconds: '',
    });
    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toBe('/app');

    const row = await env.DB.prepare(
      `SELECT id, user_id, name, url, selector, client_label, interval_minutes, verify_enabled,
              verify_delay_seconds, webhook_url, webhook_secret, active, health_status,
              consecutive_failures, next_check_at
         FROM monitors`,
    ).first<Record<string, unknown>>();
    expect(row).not.toBeNull();
    expect(String(row!.id)).toMatch(/^mon_/);
    expect(row!.user_id).toBe(user.userId);
    expect(row!.name).toBe('Pricing page');
    expect(row!.client_label).toBe('Acme');
    expect(row!.url).toBe('https://client.example/pricing');
    expect(row!.selector).toBe('.pricing');
    expect(row!.interval_minutes).toBe(360);
    expect(row!.verify_enabled).toBe(1);
    expect(row!.verify_delay_seconds).toBe(60);
    expect(row!.webhook_url).toBe('https://hooks.example/alertlark');
    expect(typeof row!.webhook_secret).toBe('string');
    expect(String(row!.webhook_secret).length).toBe(43);
    expect(row!.active).toBe(1);
    expect(row!.health_status).toBe('healthy');
    expect(row!.consecutive_failures).toBe(0);
    expect(typeof row!.next_check_at).toBe('number');

    const dashboard = await app.request(
      'https://alertlark.test/app',
      { headers: { cookie: user.cookie } },
      makeEnv(),
    );
    expect(dashboard.status).toBe(200);
    const html = await dashboard.text();
    expect(html).toContain('Pricing page');
    expect(html).toContain('Acme');
    expect(html).toContain('1 / 2');
  });

  it('allows an empty optional selector and client label', async () => {
    const user = await seedUser('free');
    const response = await postForm(app, '/app/monitors', user.cookie, {
      ...baseForm,
      selector: '   ',
      client_label: '',
    });
    expect(response.status).toBe(303);
    const row = await env.DB.prepare('SELECT selector, client_label FROM monitors').first<{
      selector: string | null;
      client_label: string | null;
    }>();
    expect(row?.selector).toBeNull();
    expect(row?.client_label).toBeNull();
  });
});

describe('MON-02 SSRF URL validation', () => {
  it('rejects private, local and invalid monitor URLs without creating a monitor', async () => {
    const user = await seedUser('free');
    const invalidUrls = [
      'http://localhost:3000/x',
      'http://127.0.0.1/',
      'http://10.0.0.1/',
      'http://169.254.169.254/latest/meta-data',
      'http://192.168.1.1/',
      'http://[::1]/',
      'http://[fd00::1]/',
      'ftp://example.com/file',
      'https://user:pass@example.com/',
      'http://intranet/page',
      'not-a-url',
    ];
    for (const url of invalidUrls) {
      const response = await postForm(app, '/app/monitors', user.cookie, {
        ...baseForm,
        url,
      });
      expect(response.status, url).toBe(400);
    }
    expect(await countMonitors()).toBe(0);
  });

  it('rejects a private or invalid webhook URL without creating a monitor', async () => {
    const user = await seedUser('free');
    for (const webhook of ['http://127.0.0.1/hook', 'http://10.0.0.5/hook', 'not-a-url']) {
      const response = await postForm(app, '/app/monitors', user.cookie, {
        ...baseForm,
        webhook_url: webhook,
      });
      expect(response.status, webhook).toBe(400);
    }
    expect(await countMonitors()).toBe(0);
  });
});

describe('MON-03 field validation and plan minimums', () => {
  it('rejects out-of-range fields without creating a monitor', async () => {
    const user = await seedUser('free');
    const invalid: Array<Record<string, string>> = [
      { interval_minutes: '359' },
      { interval_minutes: '0' },
      { verify_delay_seconds: '29' },
      { verify_delay_seconds: '3601' },
      { name: '' },
      { name: 'a'.repeat(101) },
      { selector: 'a'.repeat(501) },
      { client_label: 'a'.repeat(101) },
      { url: `https://example.com/${'a'.repeat(2040)}` },
      { verify_enabled: '2' },
    ];
    for (const override of invalid) {
      const response = await postForm(app, '/app/monitors', user.cookie, {
        ...baseForm,
        ...override,
      });
      expect(response.status, JSON.stringify(Object.keys(override))).toBe(400);
    }
    expect(await countMonitors()).toBe(0);
  });

  it('enforces the minimum interval for starter and pro plans', async () => {
    const starter = await seedUser('starter');
    const tooFast = await postForm(app, '/app/monitors', starter.cookie, {
      ...baseForm,
      interval_minutes: '59',
    });
    expect(tooFast.status).toBe(400);
    const okStarter = await postForm(app, '/app/monitors', starter.cookie, {
      ...baseForm,
      interval_minutes: '60',
    });
    expect(okStarter.status).toBe(303);

    const pro = await seedUser('pro');
    const tooFastPro = await postForm(app, '/app/monitors', pro.cookie, {
      ...baseForm,
      interval_minutes: '14',
    });
    expect(tooFastPro.status).toBe(400);
    const okPro = await postForm(app, '/app/monitors', pro.cookie, {
      ...baseForm,
      interval_minutes: '15',
    });
    expect(okPro.status).toBe(303);
  });
});

describe('MON-04 plan limits', () => {
  it('blocks a third active monitor on the free plan and keeps the first two', async () => {
    const user = await seedUser('free');
    const first = await postForm(app, '/app/monitors', user.cookie, baseForm);
    expect(first.status).toBe(303);
    const second = await postForm(app, '/app/monitors', user.cookie, {
      ...baseForm,
      name: 'Second monitor',
    });
    expect(second.status).toBe(303);
    const third = await postForm(app, '/app/monitors', user.cookie, {
      ...baseForm,
      name: 'Third monitor',
    });
    expect(third.status).toBe(403);
    expect(await countMonitors()).toBe(2);
    const html = await third.text();
    expect(html).toContain('2 active monitors');
  });
});

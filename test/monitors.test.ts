import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it, vi } from 'vitest';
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
    expect(html).toContain('min="60"');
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
    expect(html).toContain('1 / 1');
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
      { interval_minutes: '59' },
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
      interval_minutes: '29',
    });
    expect(tooFast.status).toBe(400);
    const okStarter = await postForm(app, '/app/monitors', starter.cookie, {
      ...baseForm,
      interval_minutes: '30',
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
  it('blocks a second active monitor on the free plan and keeps the first', async () => {
    const user = await seedUser('free');
    const first = await postForm(app, '/app/monitors', user.cookie, baseForm);
    expect(first.status).toBe(303);
    const second = await postForm(app, '/app/monitors', user.cookie, {
      ...baseForm,
      name: 'Second monitor',
    });
    expect(second.status).toBe(403);
    expect(await countMonitors()).toBe(1);
    const html = await second.text();
    expect(html).toContain('1 active monitor');
  });
});

describe('MON-05 pause and resume', () => {
  it('paused monitors do not count toward the plan limit and resume respects it', async () => {
    const user = await seedUser('free');
    const first = await postForm(app, '/app/monitors', user.cookie, baseForm);
    expect(first.status).toBe(303);
    const firstId = (await env.DB.prepare('SELECT id FROM monitors WHERE user_id = ?')
      .bind(user.userId)
      .first<{ id: string }>())!.id;

    const pause = await postForm(app, `/app/monitors/${firstId}/pause`, user.cookie, {});
    expect(pause.status).toBe(303);
    expect(pause.headers.get('location')).toBe(`/app/monitors/${firstId}`);
    const pausedRow = await env.DB.prepare('SELECT active FROM monitors WHERE id = ?')
      .bind(firstId)
      .first<{ active: number }>();
    expect(pausedRow?.active).toBe(0);

    const second = await postForm(app, '/app/monitors', user.cookie, {
      ...baseForm,
      name: 'Second monitor',
    });
    expect(second.status).toBe(303);
    const secondId = (await env.DB.prepare('SELECT id FROM monitors WHERE user_id = ? AND id != ?')
      .bind(user.userId, firstId)
      .first<{ id: string }>())!.id;

    const resumeBlocked = await postForm(app, `/app/monitors/${firstId}/resume`, user.cookie, {});
    expect(resumeBlocked.status).toBe(403);
    const stillPaused = await env.DB.prepare('SELECT active FROM monitors WHERE id = ?')
      .bind(firstId)
      .first<{ active: number }>();
    expect(stillPaused?.active).toBe(0);

    const pauseSecond = await postForm(app, `/app/monitors/${secondId}/pause`, user.cookie, {});
    expect(pauseSecond.status).toBe(303);
    const resumed = await postForm(app, `/app/monitors/${firstId}/resume`, user.cookie, {});
    expect(resumed.status).toBe(303);
    const activeAgain = await env.DB.prepare('SELECT active FROM monitors WHERE id = ?')
      .bind(firstId)
      .first<{ active: number }>();
    expect(activeAgain?.active).toBe(1);
  });
});

describe('MON-06 edit and baseline reset', () => {
  it('updates fields without changing baseline when URL and selector stay the same', async () => {
    const user = await seedUser('free');
    await postForm(app, '/app/monitors', user.cookie, baseForm);
    const id = (await env.DB.prepare('SELECT id FROM monitors WHERE user_id = ?')
      .bind(user.userId)
      .first<{
        id: string;
      }>())!.id;

    await env.DB.prepare(
      `UPDATE monitors SET last_hash = 'abc', last_raw_hash = 'rawhash', baseline_snapshot_id = 'snap1',
         health_status = 'degraded', health_reason = 'upstream_error', degraded_at = 100,
         consecutive_failures = 3, last_error = 'timeout' WHERE id = ?`,
    )
      .bind(id)
      .run();

    const response = await postForm(app, `/app/monitors/${id}`, user.cookie, {
      ...baseForm,
      name: 'Updated name',
      client_label: 'Beta',
      interval_minutes: '720',
      webhook_url: 'https://hooks.example/new',
      verify_enabled: '0',
      verify_delay_seconds: '120',
    });
    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toBe(`/app/monitors/${id}`);

    const row = await env.DB.prepare(
      `SELECT name, client_label, url, selector, interval_minutes, webhook_url, verify_enabled,
              verify_delay_seconds, last_hash, last_raw_hash, baseline_snapshot_id, health_status,
              health_reason, degraded_at, consecutive_failures, last_error
         FROM monitors WHERE id = ?`,
    )
      .bind(id)
      .first<Record<string, unknown>>();
    expect(row?.name).toBe('Updated name');
    expect(row?.client_label).toBe('Beta');
    expect(row?.interval_minutes).toBe(720);
    expect(row?.webhook_url).toBe('https://hooks.example/new');
    expect(row?.verify_enabled).toBe(0);
    expect(row?.verify_delay_seconds).toBe(120);
    expect(row?.last_hash).toBe('abc');
    expect(row?.last_raw_hash).toBe('rawhash');
    expect(row?.baseline_snapshot_id).toBe('snap1');
    expect(row?.health_status).toBe('degraded');
    expect(row?.health_reason).toBe('upstream_error');
    expect(row?.degraded_at).toBe(100);
    expect(row?.consecutive_failures).toBe(3);
    expect(row?.last_error).toBe('timeout');
  });

  it('leaves a monitor unchanged when an update is invalid', async () => {
    const user = await seedUser('free');
    await postForm(app, '/app/monitors', user.cookie, { ...baseForm, name: 'Original' });
    const id = (await env.DB.prepare('SELECT id FROM monitors WHERE user_id = ?')
      .bind(user.userId)
      .first<{
        id: string;
      }>())!.id;

    const invalidInterval = await postForm(app, `/app/monitors/${id}`, user.cookie, {
      ...baseForm,
      name: 'Changed',
      interval_minutes: '59',
    });
    expect(invalidInterval.status).toBe(400);

    const invalidUrl = await postForm(app, `/app/monitors/${id}`, user.cookie, {
      ...baseForm,
      name: 'Changed',
      url: 'http://127.0.0.1/',
    });
    expect(invalidUrl.status).toBe(400);

    const row = await env.DB.prepare(
      'SELECT name, interval_minutes, url FROM monitors WHERE id = ?',
    )
      .bind(id)
      .first<{ name: string; interval_minutes: number; url: string }>();
    expect(row?.name).toBe('Original');
    expect(row?.interval_minutes).toBe(360);
    expect(row?.url).toBe('https://client.example/pricing');
  });

  it('resets baseline and health when the URL changes', async () => {
    const user = await seedUser('free');
    await postForm(app, '/app/monitors', user.cookie, baseForm);
    const id = (await env.DB.prepare('SELECT id FROM monitors WHERE user_id = ?')
      .bind(user.userId)
      .first<{
        id: string;
      }>())!.id;
    await env.DB.prepare(
      `UPDATE monitors SET last_hash = 'abc', last_raw_hash = 'rawhash', baseline_snapshot_id = 'snap1',
         health_status = 'degraded', health_reason = 'upstream_error', degraded_at = 100,
         consecutive_failures = 3, last_error = 'timeout' WHERE id = ?`,
    )
      .bind(id)
      .run();

    const response = await postForm(app, `/app/monitors/${id}`, user.cookie, {
      ...baseForm,
      url: 'https://client.example/pricing-v2',
    });
    expect(response.status).toBe(303);

    const row = await env.DB.prepare(
      `SELECT url, last_hash, last_raw_hash, baseline_snapshot_id, health_status, health_reason,
              degraded_at, consecutive_failures, last_error, next_check_at
         FROM monitors WHERE id = ?`,
    )
      .bind(id)
      .first<Record<string, unknown>>();
    expect(row?.url).toBe('https://client.example/pricing-v2');
    expect(row?.last_hash).toBeNull();
    expect(row?.last_raw_hash).toBeNull();
    expect(row?.baseline_snapshot_id).toBeNull();
    expect(row?.health_status).toBe('healthy');
    expect(row?.health_reason).toBeNull();
    expect(row?.degraded_at).toBeNull();
    expect(row?.consecutive_failures).toBe(0);
    expect(row?.last_error).toBeNull();
    expect(typeof row?.next_check_at).toBe('number');
  });

  it('resets baseline and health when the CSS selector changes', async () => {
    const user = await seedUser('free');
    await postForm(app, '/app/monitors', user.cookie, baseForm);
    const id = (await env.DB.prepare('SELECT id FROM monitors WHERE user_id = ?')
      .bind(user.userId)
      .first<{
        id: string;
      }>())!.id;
    await env.DB.prepare(
      `UPDATE monitors SET last_hash = 'abc', last_raw_hash = 'rawhash', baseline_snapshot_id = 'snap1',
         health_status = 'degraded', health_reason = 'upstream_error', degraded_at = 100,
         consecutive_failures = 3, last_error = 'timeout' WHERE id = ?`,
    )
      .bind(id)
      .run();

    const response = await postForm(app, `/app/monitors/${id}`, user.cookie, {
      ...baseForm,
      selector: '.new-price',
    });
    expect(response.status).toBe(303);

    const row = await env.DB.prepare(
      `SELECT selector, last_hash, last_raw_hash, baseline_snapshot_id, health_status,
              health_reason, degraded_at, consecutive_failures, last_error
         FROM monitors WHERE id = ?`,
    )
      .bind(id)
      .first<Record<string, unknown>>();
    expect(row?.selector).toBe('.new-price');
    expect(row?.last_hash).toBeNull();
    expect(row?.last_raw_hash).toBeNull();
    expect(row?.baseline_snapshot_id).toBeNull();
    expect(row?.health_status).toBe('healthy');
    expect(row?.health_reason).toBeNull();
    expect(row?.degraded_at).toBeNull();
    expect(row?.consecutive_failures).toBe(0);
    expect(row?.last_error).toBeNull();
  });
});

describe('MON-07 delete cascade', () => {
  it('deletes the monitor and all dependent rows', async () => {
    const user = await seedUser('free');
    await postForm(app, '/app/monitors', user.cookie, baseForm);
    const id = (await env.DB.prepare('SELECT id FROM monitors WHERE user_id = ?')
      .bind(user.userId)
      .first<{
        id: string;
      }>())!.id;
    const now = Date.now();

    await env.DB.prepare(
      `INSERT INTO snapshots (id, monitor_id, kind, reason, content, content_hash, raw_content,
         raw_content_hash, captured_at) VALUES (?, ?, 'baseline', 'initial', 'content', 'hash',
         'content', 'hash', ?)`,
    )
      .bind('snap1', id, now)
      .run();
    await env.DB.prepare(
      `INSERT INTO monitor_rules (id, monitor_id, type, pattern, active, created_by_user_id,
         created_at, updated_at) VALUES (?, ?, 'ignore_line_contains', 'noise', 1, ?, ?, ?)`,
    )
      .bind('rule1', id, user.userId, now, now)
      .run();
    await env.DB.prepare(
      `INSERT INTO change_candidates (id, monitor_id, candidate_content, candidate_hash,
         candidate_raw_content, candidate_raw_hash, diff, detected_at, verify_after, created_at)
         VALUES (?, ?, 'content', 'hash', 'raw', 'rawhash', 'diff', ?, ?, ?)`,
    )
      .bind('cand1', id, now, now + 1000, now)
      .run();
    await env.DB.prepare(
      `INSERT INTO events (id, monitor_id, type, diff, status, attempts, created_at)
         VALUES (?, ?, 'change.detected', 'diff', 'pending', 0, ?)`,
    )
      .bind('evt1', id, now)
      .run();
    await env.DB.prepare(
      `INSERT INTO event_feedback (id, event_id, user_id, verdict, created_at, updated_at)
         VALUES (?, ?, ?, 'useful', ?, ?)`,
    )
      .bind('fb1', 'evt1', user.userId, now, now)
      .run();
    await env.DB.prepare(
      `INSERT INTO monitor_daily_stats (monitor_id, day_start_at, updated_at)
         VALUES (?, 0, ?)`,
    )
      .bind(id, now)
      .run();
    await env.DB.prepare(
      `INSERT INTO webhook_deliveries (id, monitor_id, kind, attempt, outcome, attempted_at)
         VALUES (?, ?, 'event', 1, 'failed', ?)`,
    )
      .bind('wd1', id, now)
      .run();

    const response = await postForm(app, `/app/monitors/${id}/delete`, user.cookie, {});
    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toBe('/app');

    for (const table of [
      'monitors',
      'snapshots',
      'monitor_rules',
      'change_candidates',
      'events',
      'event_feedback',
      'monitor_daily_stats',
      'webhook_deliveries',
    ]) {
      const row = await env.DB.prepare(`SELECT COUNT(*) AS total FROM ${table}`).first<{
        total: number;
      }>();
      expect(row?.total, table).toBe(0);
    }
  });
});

describe('MON-08 data isolation', () => {
  it('blocks every monitor action for another user', async () => {
    const userA = await seedUser('free');
    const userB = await seedUser('free');
    await postForm(app, '/app/monitors', userA.cookie, { ...baseForm, name: 'Secret monitor' });
    const id = (await env.DB.prepare('SELECT id FROM monitors WHERE user_id = ?')
      .bind(userA.userId)
      .first<{
        id: string;
      }>())!.id;

    const detail = await app.request(
      `https://alertlark.test/app/monitors/${id}`,
      { headers: { cookie: userB.cookie } },
      makeEnv(),
    );
    expect(detail.status).toBe(404);
    expect(await detail.text()).not.toContain('Secret monitor');

    const update = await postForm(app, `/app/monitors/${id}`, userB.cookie, {
      ...baseForm,
      name: 'Hacked',
    });
    expect(update.status).toBe(404);
    const afterUpdate = await env.DB.prepare('SELECT name FROM monitors WHERE id = ?')
      .bind(id)
      .first<{ name: string }>();
    expect(afterUpdate?.name).toBe('Secret monitor');

    const pause = await postForm(app, `/app/monitors/${id}/pause`, userB.cookie, {});
    expect(pause.status).toBe(404);
    const afterPause = await env.DB.prepare('SELECT active FROM monitors WHERE id = ?')
      .bind(id)
      .first<{ active: number }>();
    expect(afterPause?.active).toBe(1);

    const remove = await postForm(app, `/app/monitors/${id}/delete`, userB.cookie, {});
    expect(remove.status).toBe(404);
    const afterDelete = await env.DB.prepare('SELECT COUNT(*) AS total FROM monitors WHERE id = ?')
      .bind(id)
      .first<{ total: number }>();
    expect(afterDelete?.total).toBe(1);

    const dashboardB = await app.request(
      'https://alertlark.test/app',
      { headers: { cookie: userB.cookie } },
      makeEnv(),
    );
    expect(dashboardB.status).toBe(200);
    expect(await dashboardB.text()).not.toContain('Secret monitor');

    const unauthDetail = await app.request(
      `https://alertlark.test/app/monitors/${id}`,
      {},
      makeEnv(),
    );
    expect(unauthDetail.status).toBe(302);
    expect(unauthDetail.headers.get('location')).toBe('/');

    const unauthUpdate = await postForm(app, `/app/monitors/${id}`, undefined, {
      ...baseForm,
      name: 'Hacked',
    });
    expect(unauthUpdate.status).toBe(302);
    const afterUnauth = await env.DB.prepare('SELECT name FROM monitors WHERE id = ?')
      .bind(id)
      .first<{ name: string }>();
    expect(afterUnauth?.name).toBe('Secret monitor');
  });
});

describe('MON-10 monitor forms', () => {
  it('prefills the edit form and shows monitor actions', async () => {
    const user = await seedUser('free');
    await postForm(app, '/app/monitors', user.cookie, baseForm);
    const id = (await env.DB.prepare('SELECT id FROM monitors WHERE user_id = ?')
      .bind(user.userId)
      .first<{
        id: string;
      }>())!.id;

    const response = await app.request(
      `https://alertlark.test/app/monitors/${id}`,
      { headers: { cookie: user.cookie } },
      makeEnv(),
    );
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain(`action="/app/monitors/${id}"`);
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
    expect(html).toContain('value="Pricing page"');
    expect(html).toContain('value="Acme"');
    expect(html).toContain('value="https://client.example/pricing"');
    expect(html).toContain('value=".pricing"');
    expect(html).toContain('value="360"');
    expect(html).toContain('value="https://hooks.example/alertlark"');
    expect(html).toContain('value="60"');
    expect(html).toMatch(/<option value="1" selected>/);
    expect(html).toContain(`/app/monitors/${id}/pause`);
    expect(html).toContain(`/app/monitors/${id}/delete`);
  });
});

describe('MON-11 webhook secret handling', () => {
  it('never exposes the webhook secret in pages or logs', async () => {
    const spy = vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
      const user = await seedUser('free');
      await postForm(app, '/app/monitors', user.cookie, baseForm);
      const id = (await env.DB.prepare('SELECT id FROM monitors WHERE user_id = ?')
        .bind(user.userId)
        .first<{
          id: string;
        }>())!.id;
      const secret = (await env.DB.prepare('SELECT webhook_secret FROM monitors WHERE id = ?')
        .bind(id)
        .first<{
          webhook_secret: string;
        }>())!.webhook_secret;

      const urls = ['/app', '/app/monitors/new', `/app/monitors/${id}`];
      for (const url of urls) {
        const response = await app.request(
          `https://alertlark.test${url}`,
          {
            headers: { cookie: user.cookie },
          },
          makeEnv(),
        );
        expect(response.status).toBe(200);
        expect(await response.text()).not.toContain(secret);
      }

      await postForm(app, `/app/monitors/${id}`, user.cookie, { ...baseForm, name: 'Renamed' });
      const joined = spy.mock.calls.map((call) => JSON.stringify(call)).join('\\n');
      expect(joined).not.toContain(secret);
      expect(joined).not.toContain('webhook_secret');
    } finally {
      spy.mockRestore();
    }
  });
});

async function seedConnectedMonitor(userId: string): Promise<string> {
  const id = `mon_${crypto.randomUUID()}`;
  const now = Date.now();
  await env.DB.prepare(
    `INSERT INTO connections (id, user_id, provider, auth_type, display_name, status, token_key_version, created_at, updated_at)
     VALUES (?, ?, 'fake', 'api_key', 'Fake conn', 'active', 1, ?, ?)`,
  )
    .bind('conn_test', userId, now, now)
    .run();
  const hash = await sha256Hex('{"v":1}');
  await env.DB.prepare(
    `INSERT INTO monitors (id, user_id, name, url, selector, client_label, interval_minutes, verify_enabled, verify_delay_seconds, webhook_max_attempts, webhook_retry_base_seconds, review_required, webhook_url, webhook_secret, active, health_status, consecutive_failures, source_type, connection_id, source_config, source_config_hash, source_label, created_at, updated_at, next_check_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      id,
      userId,
      'Connected monitor',
      'https://client.example/pricing',
      null,
      'Acme',
      360,
      1,
      60,
      3,
      60,
      0,
      'https://hooks.example/alertlark',
      'secret123',
      1,
      'healthy',
      0,
      'connected_app',
      'conn_test',
      '{"v":1}',
      hash,
      'Shop',
      now,
      now,
      now,
    )
    .run();
  return id;
}

describe('WIR-03 connected monitor edit', () => {
  it('edits name and source_label while preserving source fields', async () => {
    const user = await seedUser('free');
    const id = await seedConnectedMonitor(user.userId);
    const response = await postForm(app, `/app/monitors/${id}`, user.cookie, {
      ...baseForm,
      name: 'Renamed connected',
      source_type: 'connected_app',
      connection_id: 'conn_test',
      source_config: '{"v":1}',
      source_label: 'Renamed label',
    });
    expect(response.status).toBe(303);
    const row = await env.DB.prepare(
      'SELECT source_type, connection_id, source_config, source_label, name FROM monitors WHERE id = ?',
    )
      .bind(id)
      .first<{
        source_type: string;
        connection_id: string;
        source_config: string;
        source_label: string;
        name: string;
      }>();
    expect(row?.source_type).toBe('connected_app');
    expect(row?.connection_id).toBe('conn_test');
    expect(row?.source_config).toBe('{"v":1}');
    expect(row?.source_label).toBe('Renamed label');
    expect(row?.name).toBe('Renamed connected');
  });

  it('rejects changing source_type', async () => {
    const user = await seedUser('free');
    const id = await seedConnectedMonitor(user.userId);
    const response = await postForm(app, `/app/monitors/${id}`, user.cookie, {
      ...baseForm,
      source_type: 'web_html',
      connection_id: '',
      source_config: '',
      source_label: 'Shop',
    });
    expect(response.status).toBe(400);
    const row = await env.DB.prepare('SELECT source_type FROM monitors WHERE id = ?')
      .bind(id)
      .first<{ source_type: string }>();
    expect(row?.source_type).toBe('connected_app');
  });
});

describe('WIR-04 review_required toggle', () => {
  it('turns review_required off and on from the form', async () => {
    const user = await seedUser('free');
    await postForm(app, '/app/monitors', user.cookie, baseForm);
    const id = (await env.DB.prepare('SELECT id FROM monitors WHERE user_id = ?')
      .bind(user.userId)
      .first<{ id: string }>())!.id;
    await postForm(app, `/app/monitors/${id}`, user.cookie, { ...baseForm, review_required: '1' });
    let row = await env.DB.prepare('SELECT review_required FROM monitors WHERE id = ?')
      .bind(id)
      .first<{ review_required: number }>();
    expect(row?.review_required).toBe(1);
    await postForm(app, `/app/monitors/${id}`, user.cookie, { ...baseForm, review_required: '0' });
    row = await env.DB.prepare('SELECT review_required FROM monitors WHERE id = ?')
      .bind(id)
      .first<{ review_required: number }>();
    expect(row?.review_required).toBe(0);
  });

  it('accepts the browser payload with hidden review_required=0 and checked checkbox=1', async () => {
    const user = await seedUser('free');
    const headers = {
      cookie: user.cookie,
      'content-type': 'application/x-www-form-urlencoded',
    };
    const checkedBody = new URLSearchParams({ ...baseForm, review_required: '0' });
    checkedBody.append('review_required', '1');
    const createRes = await app.request(
      '/app/monitors',
      { method: 'POST', headers, body: checkedBody.toString() },
      makeEnv(),
    );
    expect(createRes.status).toBe(303);
    const id = (await env.DB.prepare('SELECT id FROM monitors WHERE user_id = ?')
      .bind(user.userId)
      .first<{ id: string }>())!.id;
    let row = await env.DB.prepare('SELECT review_required FROM monitors WHERE id = ?')
      .bind(id)
      .first<{ review_required: number }>();
    expect(row?.review_required).toBe(1);

    const uncheckedBody = new URLSearchParams({ ...baseForm, review_required: '0' });
    await app.request(
      `/app/monitors/${id}`,
      { method: 'POST', headers, body: uncheckedBody.toString() },
      makeEnv(),
    );
    row = await env.DB.prepare('SELECT review_required FROM monitors WHERE id = ?')
      .bind(id)
      .first<{ review_required: number }>();
    expect(row?.review_required).toBe(0);

    await app.request(
      `/app/monitors/${id}`,
      { method: 'POST', headers, body: checkedBody.toString() },
      makeEnv(),
    );
    row = await env.DB.prepare('SELECT review_required FROM monitors WHERE id = ?')
      .bind(id)
      .first<{ review_required: number }>();
    expect(row?.review_required).toBe(1);
  });
});

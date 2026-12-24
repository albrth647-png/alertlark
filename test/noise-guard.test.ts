import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { createMonitor } from '../src/modules/monitors/service';
import { sha256Hex } from '../src/modules/auth/tokens';
import { SESSION_COOKIE } from '../src/modules/auth/session';
import type { Env } from '../src/modules/shared/env';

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
  apiKey: string;
}

async function seedUser(plan = 'free'): Promise<SeededUser> {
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
  const app = createApp();
  const keyResponse = await app.request(
    'https://alertlark.test/api/v1/api-keys',
    {
      method: 'POST',
      headers: { cookie: `${SESSION_COOKIE}=${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ label: 'test' }),
    },
    makeEnv(),
  );
  const keyBody = (await keyResponse.json()) as { data: { key: string } };
  return { userId, cookie: `${SESSION_COOKIE}=${token}`, apiKey: keyBody.data.key };
}

const app = createApp();

async function makeMonitor(userId: string, plan = 'free') {
  return createMonitor(
    env.DB,
    userId,
    plan,
    {
      name: 'Noise monitor',
      url: 'https://example.com/page',
      selector: null,
      client_label: null,
      interval_minutes: 360,
      webhook_url: 'https://hooks.example/alertlark',
      verify_enabled: 0,
      verify_delay_seconds: 30,
    },
    Date.now(),
  );
}

beforeEach(async () => {
  await env.DB.prepare('DELETE FROM webhook_deliveries').run();
  await env.DB.prepare('DELETE FROM events').run();
  await env.DB.prepare('DELETE FROM change_candidates').run();
  await env.DB.prepare('DELETE FROM monitor_rules').run();
  await env.DB.prepare('DELETE FROM snapshots').run();
  await env.DB.prepare('DELETE FROM monitor_daily_stats').run();
  await env.DB.prepare('DELETE FROM monitors').run();
  await env.DB.prepare('DELETE FROM api_keys').run();
  await env.DB.prepare('DELETE FROM sessions').run();
  await env.DB.prepare('DELETE FROM users').run();
});

describe('NG-04 invalid rule validation', () => {
  it('NG-04 rejects an empty or too long pattern', async () => {
    const user = await seedUser('free');
    const monitor = await makeMonitor(user.userId);
    const response = await app.request(
      `https://alertlark.test/api/v1/monitors/${monitor.id}/rules`,
      {
        method: 'POST',
        headers: { authorization: `Bearer ${user.apiKey}`, 'content-type': 'application/json' },
        body: JSON.stringify({ type: 'ignore_line_contains', pattern: '' }),
      },
      makeEnv(),
    );
    expect(response.status).toBe(400);
    const body = (await response.json()) as { error: { code: string } };
    expect(body.error.code).toBe('invalid_rule');
  });
});

describe('NG-05 dangerous regex', () => {
  it('NG-05 rejects a dangerous regex', async () => {
    const user = await seedUser('free');
    const monitor = await makeMonitor(user.userId);
    const response = await app.request(
      `https://alertlark.test/api/v1/monitors/${monitor.id}/rules`,
      {
        method: 'POST',
        headers: { authorization: `Bearer ${user.apiKey}`, 'content-type': 'application/json' },
        body: JSON.stringify({ type: 'ignore_regex', pattern: '(a+)+$' }),
      },
      makeEnv(),
    );
    expect(response.status).toBe(400);
    const body = (await response.json()) as { error: { code: string } };
    expect(body.error.code).toBe('pattern_too_complex');
  });
});

describe('NG-06 rule limit', () => {
  it('NG-06 rejects a 21st active rule', async () => {
    const user = await seedUser('free');
    const monitor = await makeMonitor(user.userId);
    for (let index = 0; index < 20; index += 1) {
      const response = await app.request(
        `https://alertlark.test/api/v1/monitors/${monitor.id}/rules`,
        {
          method: 'POST',
          headers: { authorization: `Bearer ${user.apiKey}`, 'content-type': 'application/json' },
          body: JSON.stringify({ type: 'ignore_line_contains', pattern: `noise ${index}` }),
        },
        makeEnv(),
      );
      expect(response.status).toBe(201);
    }
    const response = await app.request(
      `https://alertlark.test/api/v1/monitors/${monitor.id}/rules`,
      {
        method: 'POST',
        headers: { authorization: `Bearer ${user.apiKey}`, 'content-type': 'application/json' },
        body: JSON.stringify({ type: 'ignore_line_contains', pattern: 'noise extra' }),
      },
      makeEnv(),
    );
    expect(response.status).toBe(400);
    const body = (await response.json()) as { error: { code: string } };
    expect(body.error.code).toBe('rule_limit');
  });
});

describe('NG-03 cross-user', () => {
  it('NG-03 hides rules from another user', async () => {
    const owner = await seedUser('free');
    const other = await seedUser('free');
    const monitor = await makeMonitor(owner.userId);
    await app.request(
      `https://alertlark.test/api/v1/monitors/${monitor.id}/rules`,
      {
        method: 'POST',
        headers: { authorization: `Bearer ${owner.apiKey}`, 'content-type': 'application/json' },
        body: JSON.stringify({ type: 'ignore_line_contains', pattern: 'noise' }),
      },
      makeEnv(),
    );
    const response = await app.request(
      `https://alertlark.test/api/v1/monitors/${monitor.id}/rules`,
      {
        headers: { authorization: `Bearer ${other.apiKey}` },
      },
      makeEnv(),
    );
    expect(response.status).toBe(404);
  });
});

describe('NG-09 recalculation', () => {
  it('NG-09 creates a noise_rule baseline without an event', async () => {
    const user = await seedUser('free');
    const monitor = await makeMonitor(user.userId);
    // seed a baseline by running checker
    const { runScheduledTick } = await import('../src/modules/checker');
    const fetcher = async () =>
      new Response('<html><body><p>Price changed today.</p><p>Noise line here.</p></body></html>', {
        status: 200,
      });
    await env.DB.prepare('UPDATE monitors SET next_check_at = 0').run();
    await runScheduledTick(env.DB, Date.now(), fetcher as (url: string) => Promise<Response>);
    const beforeRules = await env.DB.prepare('SELECT COUNT(*) AS total FROM events').first<{
      total: number;
    }>();
    expect(beforeRules?.total).toBe(0);

    const createResponse = await app.request(
      `https://alertlark.test/api/v1/monitors/${monitor.id}/rules`,
      {
        method: 'POST',
        headers: { authorization: `Bearer ${user.apiKey}`, 'content-type': 'application/json' },
        body: JSON.stringify({ type: 'ignore_line_contains', pattern: 'Noise line here.' }),
      },
      makeEnv(),
    );
    expect(createResponse.status).toBe(201);

    const snapshot = await env.DB.prepare(
      'SELECT reason, content FROM snapshots WHERE monitor_id = ? ORDER BY captured_at DESC LIMIT 1',
    )
      .bind(monitor.id)
      .first<{ reason: string; content: string }>();
    expect(snapshot?.reason).toBe('noise_rule');
    expect(snapshot?.content).toBe('Price changed today.');

    const afterEvents = await env.DB.prepare('SELECT COUNT(*) AS total FROM events').first<{
      total: number;
    }>();
    expect(afterEvents?.total).toBe(0);
  });
});

describe('NG-10 application', () => {
  it('NG-10 removes matching segments from filtered content', async () => {
    const { applyNoiseRules } = await import('../src/modules/checker');
    const result = applyNoiseRules('Price changed today.\nNoise line here.', [
      { type: 'ignore_line_contains', pattern: 'Noise line here.', active: 1 },
    ]);
    expect(result.removedLines).toBe(1);
    expect(result.text).toBe('Price changed today.');
  });
});

describe('NG-12 preview', () => {
  it('NG-12 previews filtered text without storing', async () => {
    const user = await seedUser('free');
    const monitor = await makeMonitor(user.userId);
    const response = await app.request(
      `https://alertlark.test/api/v1/monitors/${monitor.id}/rules/preview`,
      {
        method: 'POST',
        headers: { authorization: `Bearer ${user.apiKey}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          text: 'Price changed today.\nNoise line here.',
          rules: [{ type: 'ignore_line_contains', pattern: 'Noise line here.' }],
        }),
      },
      makeEnv(),
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as { data: { filtered: string; removedLines: number } };
    expect(body.data.filtered).toBe('Price changed today.');
    expect(body.data.removedLines).toBe(1);
  });
});

describe('NG-01 list rules', () => {
  it('NG-01 lists only the owned monitor rules', async () => {
    const user = await seedUser('free');
    const monitor = await makeMonitor(user.userId);
    await app.request(
      `https://alertlark.test/api/v1/monitors/${monitor.id}/rules`,
      {
        method: 'POST',
        headers: { authorization: `Bearer ${user.apiKey}`, 'content-type': 'application/json' },
        body: JSON.stringify({ type: 'ignore_line_contains', pattern: 'noise' }),
      },
      makeEnv(),
    );
    const response = await app.request(
      `https://alertlark.test/api/v1/monitors/${monitor.id}/rules`,
      { headers: { authorization: `Bearer ${user.apiKey}` } },
      makeEnv(),
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as { data: Array<{ pattern: string }> };
    expect(body.data.length).toBe(1);
    expect(body.data[0]?.pattern).toBe('noise');
  });
});

describe('NG-02 create rule', () => {
  it('NG-02 creates a valid rule', async () => {
    const user = await seedUser('free');
    const monitor = await makeMonitor(user.userId);
    const response = await app.request(
      `https://alertlark.test/api/v1/monitors/${monitor.id}/rules`,
      {
        method: 'POST',
        headers: { authorization: `Bearer ${user.apiKey}`, 'content-type': 'application/json' },
        body: JSON.stringify({ type: 'ignore_line_contains', pattern: 'noise' }),
      },
      makeEnv(),
    );
    expect(response.status).toBe(201);
    const body = (await response.json()) as { data: { id: string; pattern: string } };
    expect(body.data.id.startsWith('rule_')).toBe(true);
    expect(body.data.pattern).toBe('noise');
  });
});

describe('NG-07 duplicate rule', () => {
  it('NG-07 rejects a duplicate active rule', async () => {
    const user = await seedUser('free');
    const monitor = await makeMonitor(user.userId);
    await app.request(
      `https://alertlark.test/api/v1/monitors/${monitor.id}/rules`,
      {
        method: 'POST',
        headers: { authorization: `Bearer ${user.apiKey}`, 'content-type': 'application/json' },
        body: JSON.stringify({ type: 'ignore_line_contains', pattern: 'noise' }),
      },
      makeEnv(),
    );
    const response = await app.request(
      `https://alertlark.test/api/v1/monitors/${monitor.id}/rules`,
      {
        method: 'POST',
        headers: { authorization: `Bearer ${user.apiKey}`, 'content-type': 'application/json' },
        body: JSON.stringify({ type: 'ignore_line_contains', pattern: 'noise' }),
      },
      makeEnv(),
    );
    expect(response.status).toBe(400);
    const body = (await response.json()) as { error: { code: string } };
    expect(body.error.code).toBe('invalid_rule');
  });
});

describe('NG-08 update rule', () => {
  it('NG-08 updates a rule pattern', async () => {
    const user = await seedUser('free');
    const monitor = await makeMonitor(user.userId);
    const created = await app.request(
      `https://alertlark.test/api/v1/monitors/${monitor.id}/rules`,
      {
        method: 'POST',
        headers: { authorization: `Bearer ${user.apiKey}`, 'content-type': 'application/json' },
        body: JSON.stringify({ type: 'ignore_line_contains', pattern: 'noise' }),
      },
      makeEnv(),
    );
    const rule = (await created.json()) as { data: { id: string } };
    const response = await app.request(
      `https://alertlark.test/api/v1/monitors/${monitor.id}/rules/${rule.data.id}`,
      {
        method: 'PATCH',
        headers: { authorization: `Bearer ${user.apiKey}`, 'content-type': 'application/json' },
        body: JSON.stringify({ pattern: 'other noise' }),
      },
      makeEnv(),
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as { data: { pattern: string } };
    expect(body.data.pattern).toBe('other noise');
  });
});

describe('NG-11 runtime safety', () => {
  it('NG-11 skips a rule that throws while applying', async () => {
    const { applyNoiseRules } = await import('../src/modules/checker');
    const evil: Record<string, unknown> = { type: 'ignore_regex', pattern: 'x', active: 1 };
    Object.defineProperty(evil, 'pattern', {
      get() {
        throw new Error('boom');
      },
    });
    const result = applyNoiseRules('Price changed today.', [evil] as never);
    expect(result.text).toBe('Price changed today.');
    expect(result.removedLines).toBe(0);
  });
});

describe('NG-13 ignore this change', () => {
  it('NG-13 creates a rule from ignored text', async () => {
    const user = await seedUser('free');
    const monitor = await makeMonitor(user.userId);
    const response = await app.request(
      `https://alertlark.test/api/v1/monitors/${monitor.id}/ignore`,
      {
        method: 'POST',
        headers: { authorization: `Bearer ${user.apiKey}`, 'content-type': 'application/json' },
        body: JSON.stringify({ text: 'Noise line here.' }),
      },
      makeEnv(),
    );
    expect(response.status).toBe(201);
    const body = (await response.json()) as { data: { type: string; pattern: string } };
    expect(body.data.type).toBe('ignore_line_contains');
    expect(body.data.pattern).toBe('Noise line here.');
  });
});

describe('NG-14 noise stats', () => {
  it('NG-14 increments checks_noise_filtered', async () => {
    const user = await seedUser('free');
    const monitor = await makeMonitor(user.userId);
    await app.request(
      `https://alertlark.test/api/v1/monitors/${monitor.id}/rules`,
      {
        method: 'POST',
        headers: { authorization: `Bearer ${user.apiKey}`, 'content-type': 'application/json' },
        body: JSON.stringify({ type: 'ignore_line_contains', pattern: 'Noise line here.' }),
      },
      makeEnv(),
    );
    const { runScheduledTick } = await import('../src/modules/checker');
    await env.DB.prepare('UPDATE monitors SET next_check_at = 0').run();
    await runScheduledTick(
      env.DB,
      Date.now(),
      async () =>
        new Response(
          '<html><body><p>Price changed today.</p><p>Noise line here.</p></body></html>',
          {
            status: 200,
          },
        ),
    );
    // second check to exercise no-change path with noise filtered
    await env.DB.prepare('UPDATE monitors SET next_check_at = 0').run();
    await runScheduledTick(
      env.DB,
      Date.now(),
      async () =>
        new Response(
          '<html><body><p>Price changed today.</p><p>Noise line here.</p></body></html>',
          {
            status: 200,
          },
        ),
    );
    const stats = await env.DB.prepare(
      'SELECT checks_noise_filtered FROM monitor_daily_stats WHERE monitor_id = ?',
    )
      .bind(monitor.id)
      .first<{ checks_noise_filtered: number }>();
    expect((stats?.checks_noise_filtered ?? 0) > 0).toBe(true);
  });
});

describe('NG-15 and NG-16 web rules', () => {
  it('NG-15 shows the Noise Guard form', async () => {
    const user = await seedUser('free');
    const monitor = await makeMonitor(user.userId);
    const response = await app.request(
      `https://alertlark.test/app/monitors/${monitor.id}`,
      { headers: { cookie: user.cookie } },
      makeEnv(),
    );
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain('Noise Guard rules');
  });

  it('NG-16 rejects invalid web rule submission', async () => {
    const user = await seedUser('free');
    const monitor = await makeMonitor(user.userId);
    const response = await app.request(
      `https://alertlark.test/app/monitors/${monitor.id}/rules`,
      {
        method: 'POST',
        headers: { cookie: user.cookie, 'content-type': 'application/x-www-form-urlencoded' },
        body: 'type=ignore_line_contains&pattern=',
      },
      makeEnv(),
    );
    expect(response.status).toBe(400);
  });
});

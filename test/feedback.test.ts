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

async function seedUser(): Promise<SeededUser> {
  const userId = `usr_${crypto.randomUUID()}`;
  const now = Date.now();
  const suffix = crypto.randomUUID().slice(0, 8);
  await env.DB.prepare(
    'INSERT INTO users (id, github_id, github_login, email, plan, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
  )
    .bind(userId, `gh_${suffix}`, `user_${suffix}`, `user_${suffix}@example.com`, 'free', now, now)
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

async function makeMonitor(userId: string) {
  return createMonitor(
    env.DB,
    userId,
    'free',
    {
      name: 'Feedback monitor',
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

async function makeEvent(monitorId: string): Promise<string> {
  const eventId = `evt_${crypto.randomUUID()}`;
  await env.DB.prepare(
    'INSERT INTO events (id, monitor_id, type, diff, status, attempts, replay_count, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
  )
    .bind(eventId, monitorId, 'change.detected', 'diff', 'delivered', 1, 0, Date.now())
    .run();
  return eventId;
}

beforeEach(async () => {
  await env.DB.prepare('DELETE FROM event_feedback').run();
  await env.DB.prepare('DELETE FROM events').run();
  await env.DB.prepare('DELETE FROM monitors').run();
  await env.DB.prepare('DELETE FROM api_keys').run();
  await env.DB.prepare('DELETE FROM sessions').run();
  await env.DB.prepare('DELETE FROM users').run();
});

describe('FB-01 upsert', () => {
  it('FB-01 stores one verdict and allows changing it', async () => {
    const user = await seedUser();
    const monitor = await makeMonitor(user.userId);
    const eventId = await makeEvent(monitor.id);
    const first = await app.request(
      `https://alertlark.test/api/v1/events/${eventId}/feedback`,
      {
        method: 'POST',
        headers: { authorization: `Bearer ${user.apiKey}`, 'content-type': 'application/json' },
        body: JSON.stringify({ verdict: 'useful' }),
      },
      makeEnv(),
    );
    expect(first.status).toBe(200);
    const second = await app.request(
      `https://alertlark.test/api/v1/events/${eventId}/feedback`,
      {
        method: 'POST',
        headers: { authorization: `Bearer ${user.apiKey}`, 'content-type': 'application/json' },
        body: JSON.stringify({ verdict: 'noise' }),
      },
      makeEnv(),
    );
    expect(second.status).toBe(200);
    const row = await env.DB.prepare(
      'SELECT COUNT(*) AS total FROM event_feedback WHERE event_id = ?',
    )
      .bind(eventId)
      .first<{ total: number }>();
    expect(row?.total).toBe(1);
    const verdict = await env.DB.prepare('SELECT verdict FROM event_feedback WHERE event_id = ?')
      .bind(eventId)
      .first<{ verdict: string }>();
    expect(verdict?.verdict).toBe('noise');
  });
});

describe('FB-02 invalid verdict', () => {
  it('FB-02 rejects an invalid verdict', async () => {
    const user = await seedUser();
    const monitor = await makeMonitor(user.userId);
    const eventId = await makeEvent(monitor.id);
    const response = await app.request(
      `https://alertlark.test/api/v1/events/${eventId}/feedback`,
      {
        method: 'POST',
        headers: { authorization: `Bearer ${user.apiKey}`, 'content-type': 'application/json' },
        body: JSON.stringify({ verdict: 'maybe' }),
      },
      makeEnv(),
    );
    expect(response.status).toBe(400);
    const body = (await response.json()) as { error: { code: string } };
    expect(body.error.code).toBe('invalid_verdict');
  });
});

describe('FB-03 ownership', () => {
  it('FB-03 hides an event from another user', async () => {
    const owner = await seedUser();
    const other = await seedUser();
    const monitor = await makeMonitor(owner.userId);
    const eventId = await makeEvent(monitor.id);
    const response = await app.request(
      `https://alertlark.test/api/v1/events/${eventId}/feedback`,
      {
        method: 'POST',
        headers: { authorization: `Bearer ${other.apiKey}`, 'content-type': 'application/json' },
        body: JSON.stringify({ verdict: 'useful' }),
      },
      makeEnv(),
    );
    expect(response.status).toBe(404);
  });
});

describe('FB-04 persistence', () => {
  it('FB-04 keeps feedback after monitor webhook changes', async () => {
    const user = await seedUser();
    const monitor = await makeMonitor(user.userId);
    const eventId = await makeEvent(monitor.id);
    await app.request(
      `https://alertlark.test/api/v1/events/${eventId}/feedback`,
      {
        method: 'POST',
        headers: { authorization: `Bearer ${user.apiKey}`, 'content-type': 'application/json' },
        body: JSON.stringify({ verdict: 'useful' }),
      },
      makeEnv(),
    );
    await env.DB.prepare('UPDATE monitors SET webhook_url = ? WHERE id = ?')
      .bind('https://hooks.example/new', monitor.id)
      .run();
    const row = await env.DB.prepare('SELECT verdict FROM event_feedback WHERE event_id = ?')
      .bind(eventId)
      .first<{ verdict: string }>();
    expect(row?.verdict).toBe('useful');
  });
});

describe('FB-05 and FB-06 web', () => {
  it('FB-05 shows the current verdict on the monitor page', async () => {
    const user = await seedUser();
    const monitor = await makeMonitor(user.userId);
    const eventId = await makeEvent(monitor.id);
    await app.request(
      `https://alertlark.test/api/v1/events/${eventId}/feedback`,
      {
        method: 'POST',
        headers: { authorization: `Bearer ${user.apiKey}`, 'content-type': 'application/json' },
        body: JSON.stringify({ verdict: 'useful' }),
      },
      makeEnv(),
    );
    const response = await app.request(
      `https://alertlark.test/app/monitors/${monitor.id}`,
      { headers: { cookie: user.cookie } },
      makeEnv(),
    );
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain('Useful ✓');
  });

  it('FB-06 shows feedback counts on the monitor page', async () => {
    const user = await seedUser();
    const monitor = await makeMonitor(user.userId);
    const eventId = await makeEvent(monitor.id);
    await app.request(
      `https://alertlark.test/api/v1/events/${eventId}/feedback`,
      {
        method: 'POST',
        headers: { authorization: `Bearer ${user.apiKey}`, 'content-type': 'application/json' },
        body: JSON.stringify({ verdict: 'noise' }),
      },
      makeEnv(),
    );
    const response = await app.request(
      `https://alertlark.test/app/monitors/${monitor.id}`,
      { headers: { cookie: user.cookie } },
      makeEnv(),
    );
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain('Noise: 1');
  });
});

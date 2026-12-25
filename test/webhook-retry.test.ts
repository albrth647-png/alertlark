import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { SESSION_COOKIE } from '../src/modules/auth/session';
import { sha256Hex } from '../src/modules/auth/tokens';
import { runScheduledTick } from '../src/modules/checker';
import { createMonitor } from '../src/modules/monitors/service';
import { webhookRetryDelayMs } from '../src/modules/notifier/webhooks';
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

async function seedUser(): Promise<{
  userId: string;
  cookie: string;
  apiKey: string;
}> {
  const userId = `usr_${crypto.randomUUID()}`;
  const suffix = crypto.randomUUID().slice(0, 8);
  const now = Date.now();
  await env.DB.prepare(
    'INSERT INTO users (id, github_id, github_login, email, plan, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
  )
    .bind(userId, `gh_${suffix}`, `rt_${suffix}`, `rt_${suffix}@example.com`, 'starter', now, now)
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
  const keyToken = `al_live_${crypto.randomUUID().replace(/-/g, '')}`;
  await env.DB.prepare(
    'INSERT INTO api_keys (id, user_id, prefix, key_hash, label, created_at) VALUES (?, ?, ?, ?, ?, ?)',
  )
    .bind(`key_${crypto.randomUUID()}`, userId, 'al_live_', await sha256Hex(keyToken), 'retry', now)
    .run();
  return { userId, cookie: `${SESSION_COOKIE}=${token}`, apiKey: keyToken };
}

async function makeMonitor(
  userId: string,
  options: { maxAttempts?: number; baseSeconds?: number } = {},
) {
  return createMonitor(
    env.DB,
    userId,
    'starter',
    {
      name: 'Retry monitor',
      url: 'https://example.com/page',
      selector: null,
      client_label: null,
      interval_minutes: 60,
      webhook_url: 'https://hooks.example/alertlark',
      verify_enabled: 0,
      verify_delay_seconds: 30,
      webhook_max_attempts: options.maxAttempts,
      webhook_retry_base_seconds: options.baseSeconds,
    },
    Date.now(),
  );
}

async function runDueWith(pageText: string, webhookStatus: number): Promise<void> {
  const fetcher = async (url: string): Promise<Response> => {
    if (url.includes('hooks.example')) return new Response('', { status: webhookStatus });
    return new Response(`<html><body>${pageText}</body></html>`, {
      status: 200,
      headers: { 'content-type': 'text/html' },
    });
  };
  await env.DB.prepare('UPDATE monitors SET next_check_at = 0').run();
  await runScheduledTick(env.DB, Date.now(), fetcher);
}

async function eventState(monitorId: string): Promise<{
  id: string;
  status: string;
  attempts: number;
  next_attempt_at: number | null;
}> {
  const row = await env.DB.prepare(
    'SELECT id, status, attempts, next_attempt_at FROM events WHERE monitor_id = ? ORDER BY rowid DESC LIMIT 1',
  )
    .bind(monitorId)
    .first<{ id: string; status: string; attempts: number; next_attempt_at: number | null }>();
  expect(row).not.toBeNull();
  return row!;
}

beforeEach(async () => {
  await env.DB.prepare('DELETE FROM rate_limits').run();
  await env.DB.prepare('DELETE FROM audit_logs').run();
  await env.DB.prepare('DELETE FROM webhook_deliveries').run();
  await env.DB.prepare('DELETE FROM events').run();
  await env.DB.prepare('DELETE FROM change_candidates').run();
  await env.DB.prepare('DELETE FROM snapshots').run();
  await env.DB.prepare('DELETE FROM monitor_daily_stats').run();
  await env.DB.prepare('DELETE FROM monitors').run();
  await env.DB.prepare('DELETE FROM api_keys').run();
  await env.DB.prepare('DELETE FROM sessions').run();
  await env.DB.prepare('DELETE FROM users').run();
});

const app = createApp();

describe('RT-01 exponential backoff with deterministic jitter', () => {
  it('RT-01 doubles the delay per attempt, applies 50-100% jitter, clamps the base and caps at 6 hours', () => {
    const first = webhookRetryDelayMs(1, 60, 'evt_abc');
    expect(first).toBeGreaterThanOrEqual(30_000);
    expect(first).toBeLessThanOrEqual(60_000);
    expect(webhookRetryDelayMs(1, 60, 'evt_abc')).toBe(first);

    const second = webhookRetryDelayMs(2, 60, 'evt_abc');
    expect(second).toBeGreaterThanOrEqual(60_000);
    expect(second).toBeLessThanOrEqual(120_000);
    expect(second).toBeGreaterThan(first);

    const clampedLow = webhookRetryDelayMs(1, 1, 'evt_low');
    expect(clampedLow).toBeGreaterThanOrEqual(5_000);
    expect(clampedLow).toBeLessThanOrEqual(10_000);

    const capped = webhookRetryDelayMs(10, 3600, 'evt_cap');
    expect(capped).toBe(6 * 60 * 60 * 1000);
    expect(webhookRetryDelayMs(0, 60, 'evt_zero')).toBe(
      webhookRetryDelayMs(1, 60, 'evt_zero'),
    );
  });
});

describe('RT-02 and RT-03 configurable max attempts', () => {
  it('RT-02 marks an event failed on the first failure when webhook_max_attempts is 1', async () => {
    const user = await seedUser();
    const monitor = await makeMonitor(user.userId, { maxAttempts: 1 });
    await runDueWith('one', 200);
    await runDueWith('two', 500);
    const event = await eventState(monitor.id);
    expect(event.status).toBe('failed');
    expect(event.attempts).toBe(1);
    expect(event.next_attempt_at).toBeNull();
  });

  it('RT-03 marks an event failed on the second failure when webhook_max_attempts is 2', async () => {
    const user = await seedUser();
    const monitor = await makeMonitor(user.userId, { maxAttempts: 2 });
    await runDueWith('one', 200);
    await runDueWith('two', 500);
    let event = await eventState(monitor.id);
    expect(event.status).toBe('pending');
    expect(event.attempts).toBe(1);
    expect(event.next_attempt_at).not.toBeNull();

    const retryFetcher = async (url: string): Promise<Response> => {
      if (url.includes('hooks.example')) return new Response('', { status: 500 });
      throw new Error('page fetch should not run during webhook retry');
    };
    await runScheduledTick(env.DB, (event.next_attempt_at ?? 0) + 1, retryFetcher);
    event = await eventState(monitor.id);
    expect(event.status).toBe('failed');
    expect(event.attempts).toBe(2);
    expect(event.next_attempt_at).toBeNull();
  });
});

describe('RT-04 custom base delay', () => {
  it('RT-04 uses the monitor base delay for the first retry window', async () => {
    const user = await seedUser();
    const monitor = await makeMonitor(user.userId, { maxAttempts: 3, baseSeconds: 120 });
    await runDueWith('one', 200);
    const before = Date.now();
    await runDueWith('two', 500);
    const event = await eventState(monitor.id);
    expect(event.status).toBe('pending');
    expect(event.attempts).toBe(1);
    const delay = (event.next_attempt_at ?? 0) - before;
    expect(delay).toBeGreaterThanOrEqual(60 * 1000);
    expect(delay).toBeLessThanOrEqual(120 * 1000);
  });
});

describe('RT-05 retry settings through API and web form', () => {
  it('RT-05 stores defaults and custom retry settings through API and web, and rejects out-of-range values', async () => {
    const user = await seedUser();
    const apiHeaders = {
      authorization: `Bearer ${user.apiKey}`,
      'content-type': 'application/json',
    };

    const defaultCreated = await app.request(
      'https://alertlark.test/api/v1/monitors',
      {
        method: 'POST',
        headers: apiHeaders,
        body: JSON.stringify({
          name: 'Default retry',
          url: 'https://example.com/default',
          interval_minutes: 60,
          webhook_url: 'https://hooks.example/default',
        }),
      },
      makeEnv(),
    );
    expect(defaultCreated.status).toBe(201);
    const defaultBody = (await defaultCreated.json()) as {
      data: { id: string; webhook_max_attempts: number; webhook_retry_base_seconds: number };
    };
    expect(defaultBody.data.webhook_max_attempts).toBe(3);
    expect(defaultBody.data.webhook_retry_base_seconds).toBe(60);

    const customCreated = await app.request(
      'https://alertlark.test/api/v1/monitors',
      {
        method: 'POST',
        headers: apiHeaders,
        body: JSON.stringify({
          name: 'Custom retry',
          url: 'https://example.com/custom',
          interval_minutes: 60,
          webhook_url: 'https://hooks.example/custom',
          webhook_max_attempts: 2,
          webhook_retry_base_seconds: 120,
        }),
      },
      makeEnv(),
    );
    expect(customCreated.status).toBe(201);
    const customBody = (await customCreated.json()) as {
      data: { id: string; webhook_max_attempts: number; webhook_retry_base_seconds: number };
    };
    expect(customBody.data.webhook_max_attempts).toBe(2);
    expect(customBody.data.webhook_retry_base_seconds).toBe(120);

    const patched = await app.request(
      `https://alertlark.test/api/v1/monitors/${customBody.data.id}`,
      {
        method: 'PATCH',
        headers: apiHeaders,
        body: JSON.stringify({ webhook_max_attempts: 1, webhook_retry_base_seconds: 30 }),
      },
      makeEnv(),
    );
    expect(patched.status).toBe(200);
    const patchedBody = (await patched.json()) as {
      data: { webhook_max_attempts: number; webhook_retry_base_seconds: number };
    };
    expect(patchedBody.data.webhook_max_attempts).toBe(1);
    expect(patchedBody.data.webhook_retry_base_seconds).toBe(30);

    for (const invalid of [
      { webhook_max_attempts: 0 },
      { webhook_max_attempts: 4 },
      { webhook_retry_base_seconds: 9 },
      { webhook_retry_base_seconds: 3601 },
    ]) {
      const rejected = await app.request(
        `https://alertlark.test/api/v1/monitors/${customBody.data.id}`,
        { method: 'PATCH', headers: apiHeaders, body: JSON.stringify(invalid) },
        makeEnv(),
      );
      expect(rejected.status, JSON.stringify(invalid)).toBe(422);
    }

    const form = await app.request(
      'https://alertlark.test/app/monitors/new',
      { headers: { cookie: user.cookie } },
      makeEnv(),
    );
    expect(form.status).toBe(200);
    const formHtml = await form.text();
    expect(formHtml).toContain('name="webhook_max_attempts"');
    expect(formHtml).toContain('name="webhook_retry_base_seconds"');

    const created = await app.request(
      'https://alertlark.test/app/monitors',
      {
        method: 'POST',
        headers: { cookie: user.cookie, 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          name: 'Web retry',
          url: 'https://example.com/web',
          interval_minutes: '60',
          webhook_url: 'https://hooks.example/web',
          verify_enabled: '0',
          verify_delay_seconds: '30',
          webhook_max_attempts: '2',
          webhook_retry_base_seconds: '90',
        }).toString(),
      },
      makeEnv(),
    );
    expect(created.status).toBe(303);
    const webMonitor = await env.DB.prepare(
      'SELECT webhook_max_attempts, webhook_retry_base_seconds FROM monitors WHERE name = ?',
    )
      .bind('Web retry')
      .first<{ webhook_max_attempts: number; webhook_retry_base_seconds: number }>();
    expect(webMonitor?.webhook_max_attempts).toBe(2);
    expect(webMonitor?.webhook_retry_base_seconds).toBe(90);

    const invalidForm = await app.request(
      'https://alertlark.test/app/monitors',
      {
        method: 'POST',
        headers: { cookie: user.cookie, 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          name: 'Bad retry',
          url: 'https://example.com/bad',
          interval_minutes: '60',
          webhook_url: 'https://hooks.example/bad',
          verify_enabled: '0',
          verify_delay_seconds: '30',
          webhook_max_attempts: '5',
        }).toString(),
      },
      makeEnv(),
    );
    expect(invalidForm.status).toBe(400);
  });
});

import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { createMonitor } from '../src/modules/monitors/service';
import { runScheduledTick } from '../src/modules/checker';
import { SESSION_COOKIE } from '../src/modules/auth/session';
import { sha256Hex } from '../src/modules/auth/tokens';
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

async function seedAccount(plan = 'starter'): Promise<{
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
    .bind(userId, `gh_${suffix}`, `perf_${suffix}`, `perf_${suffix}@example.com`, plan, now, now)
    .run();
  const token = `token_${crypto.randomUUID()}`;
  await env.DB.prepare(
    'INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)',
  )
    .bind(`ses_${crypto.randomUUID()}`, userId, await sha256Hex(token), now + 86400000, now)
    .run();
  const keyToken = `al_live_${crypto.randomUUID().replace(/-/g, '')}`;
  await env.DB.prepare(
    'INSERT INTO api_keys (id, user_id, prefix, key_hash, label, created_at) VALUES (?, ?, ?, ?, ?, ?)',
  )
    .bind(`key_${crypto.randomUUID()}`, userId, 'al_live_', await sha256Hex(keyToken), 'perf', now)
    .run();
  return { userId, cookie: `${SESSION_COOKIE}=${token}`, apiKey: keyToken };
}

function percentile(values: number[], p: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.ceil(sorted.length * p) - 1);
  return sorted[index] ?? 0;
}

async function measure(
  iterations: number,
  request: () => Response | Promise<Response>,
): Promise<number[]> {
  for (let index = 0; index < 3; index += 1) {
    const warmup = await request();
    expect(warmup.status).toBeLessThan(500);
  }
  const samples: number[] = [];
  for (let index = 0; index < iterations; index += 1) {
    const started = performance.now();
    const response = await request();
    samples.push(performance.now() - started);
    expect(response.status).toBeLessThan(500);
    await response.arrayBuffer();
  }
  return samples;
}

beforeEach(async () => {
  await env.DB.prepare('DELETE FROM audit_logs').run();
  await env.DB.prepare('DELETE FROM evidence_reports').run();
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
  const now = Date.now();
  await env.DB.prepare('DELETE FROM cron_heartbeat').run();
  await env.DB.prepare(
    `INSERT INTO cron_heartbeat (
       id, last_tick_at, last_success_at, consecutive_failures, last_error, updated_at
     ) VALUES (1, ?, ?, 0, NULL, ?)`,
  )
    .bind(now, now, now)
    .run();
});

const app = createApp();

describe('PERF-01 latency budget', () => {
  it('PERF-01 keeps health, landing, dashboard, API and public report p95 under 300 ms', async () => {
    const account = await seedAccount('starter');
    const monitor = await createMonitor(
      env.DB,
      account.userId,
      'starter',
      {
        name: 'Health monitor',
        url: 'https://example.com/page',
        selector: null,
        client_label: 'Acme',
        interval_minutes: 60,
        webhook_url: 'https://hooks.example/alertlark',
        verify_enabled: 0,
        verify_delay_seconds: 30,
      },
      Date.now(),
    );
    const now = Date.now();
    const reportResponse = await app.request(
      'https://alertlark.test/api/v1/reports',
      {
        method: 'POST',
        headers: {
          authorization: `Bearer ${account.apiKey}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          title: 'Performance report',
          period_start: now - 1000,
          period_end: now,
          monitor_ids: [monitor.id],
        }),
      },
      makeEnv(),
    );
    expect(reportResponse.status).toBe(201);
    const reportBody = (await reportResponse.json()) as { data: { token: string } };

    const results = {
      health: await measure(25, () => app.request('https://alertlark.test/health', {}, makeEnv())),
      landing: await measure(25, () => app.request('https://alertlark.test/', {}, makeEnv())),
      dashboard: await measure(25, () =>
        app.request(
          'https://alertlark.test/app',
          { headers: { cookie: account.cookie } },
          makeEnv(),
        ),
      ),
      api: await measure(25, () =>
        app.request(
          'https://alertlark.test/api/v1/monitors',
          { headers: { authorization: `Bearer ${account.apiKey}` } },
          makeEnv(),
        ),
      ),
      report: await measure(25, () =>
        app.request(`https://alertlark.test/r/${reportBody.data.token}`, {}, makeEnv()),
      ),
    };
    for (const [name, samples] of Object.entries(results)) {
      const p95 = percentile(samples, 0.95);
      // Surface the measured budget in test output for phase3 verification records.
      expect(p95, `${name} p95=${p95.toFixed(1)}ms`).toBeLessThan(300);
    }
  }, 30_000);
});

describe('LOAD-01 batch with candidates', () => {
  it('LOAD-01 processes 15 monitors with pending candidates and confirms them', async () => {
    const account = await seedAccount('pro');
    const monitors = [];
    for (let index = 0; index < 15; index += 1) {
      monitors.push(
        await createMonitor(
          env.DB,
          account.userId,
          'pro',
          {
            name: `Load monitor ${index}`,
            url: `https://example.com/page-${index}`,
            selector: null,
            client_label: `Client ${index}`,
            interval_minutes: 60,
            webhook_url: `https://hooks.example/alertlark-${index}`,
            verify_enabled: 1,
            verify_delay_seconds: 30,
          },
          Date.now(),
        ),
      );
    }
    let html = '<html><body><p>Initial content</p></body></html>';
    const fetcher = async (url: string): Promise<Response> => {
      if (url.includes('hooks.example')) return new Response('', { status: 200 });
      return new Response(html, { status: 200, headers: { 'content-type': 'text/html' } });
    };
    const baseNow = Date.UTC(2026, 11, 24, 12, 0, 0);
    await env.DB.prepare('UPDATE monitors SET next_check_at = 0').run();
    for (const now of [baseNow, baseNow + 1000, baseNow + 2000]) {
      await runScheduledTick(env.DB, now, fetcher);
    }
    const bases = await env.DB.prepare(
      "SELECT COUNT(*) AS total FROM snapshots WHERE kind = 'baseline'",
    ).first<{ total: number }>();
    expect(bases?.total).toBe(15);

    html = '<html><body><p>Changed content</p></body></html>';
    await env.DB.prepare('UPDATE monitors SET next_check_at = 0').run();
    for (const now of [baseNow + 10_000, baseNow + 11_000, baseNow + 12_000]) {
      await runScheduledTick(env.DB, now, fetcher);
    }
    const pending = await env.DB.prepare(
      "SELECT COUNT(*) AS total FROM change_candidates WHERE status = 'pending'",
    ).first<{ total: number }>();
    expect(pending?.total).toBe(15);
    const noEvents = await env.DB.prepare('SELECT COUNT(*) AS total FROM events').first<{
      total: number;
    }>();
    expect(noEvents?.total).toBe(0);

    for (const now of [baseNow + 45_000, baseNow + 46_000, baseNow + 47_000]) {
      await runScheduledTick(env.DB, now, fetcher);
    }
    const confirmed = await env.DB.prepare(
      "SELECT COUNT(*) AS total FROM change_candidates WHERE status = 'confirmed'",
    ).first<{ total: number }>();
    expect(confirmed?.total).toBe(15);
    const events = await env.DB.prepare(
      "SELECT COUNT(*) AS total FROM events WHERE type = 'change.detected'",
    ).first<{ total: number }>();
    expect(events?.total).toBe(15);
    const verified = await env.DB.prepare(
      "SELECT COUNT(*) AS total FROM snapshots WHERE kind = 'verified_change'",
    ).first<{ total: number }>();
    expect(verified?.total).toBe(15);
  }, 30_000);
});

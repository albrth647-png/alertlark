import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  checkBatchLimit,
  DEFAULT_CHECK_BATCH_LIMIT,
  nextCheckAt,
  runScheduledTick,
} from '../src/modules/checker';
import { createMonitor } from '../src/modules/monitors/service';
import { formatInterval, PLANS } from '../src/modules/shared/plans';

function makeFetcher() {
  return async (url: string): Promise<Response> => {
    if (url.includes('hooks.example')) return new Response('', { status: 200 });
    return new Response('<html><body><p>Stable</p></body></html>', {
      status: 200,
      headers: { 'content-type': 'text/html' },
    });
  };
}

async function seedStarter(): Promise<string> {
  const userId = `usr_${crypto.randomUUID()}`;
  const suffix = crypto.randomUUID().slice(0, 8);
  const now = Date.now();
  await env.DB.prepare(
    'INSERT INTO users (id, github_id, github_login, email, plan, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
  )
    .bind(
      userId,
      `gh_${suffix}`,
      `plans_${suffix}`,
      `plans_${suffix}@example.com`,
      'starter',
      now,
      now,
    )
    .run();
  return userId;
}

beforeEach(async () => {
  await env.DB.prepare('DELETE FROM webhook_deliveries').run();
  await env.DB.prepare('DELETE FROM events').run();
  await env.DB.prepare('DELETE FROM change_candidates').run();
  await env.DB.prepare('DELETE FROM snapshots').run();
  await env.DB.prepare('DELETE FROM monitor_daily_stats').run();
  await env.DB.prepare('DELETE FROM cron_heartbeat').run();
  await env.DB.prepare('DELETE FROM monitors').run();
  await env.DB.prepare('DELETE FROM users').run();
});

describe('Plan interval ladder 2027-01-01', () => {
  it('sets Free 60, Starter 30 and Pro 10 minutes without changing other limits', () => {
    expect(PLANS.free.minIntervalMinutes).toBe(60);
    expect(PLANS.starter.minIntervalMinutes).toBe(30);
    expect(PLANS.pro.minIntervalMinutes).toBe(10);
    expect(PLANS.free.maxMonitors).toBe(1);
    expect(PLANS.starter.maxMonitors).toBe(15);
    expect(PLANS.pro.maxMonitors).toBe(60);
    expect(PLANS.free.priceUsd).toBe(0);
    expect(PLANS.starter.priceUsd).toBe(19);
    expect(PLANS.pro.priceUsd).toBe(49);
    expect(PLANS.starter.maxConnectedChecksPerDay).toBe(48);
    expect(PLANS.pro.maxConnectedChecksPerDay).toBe(48);
    expect(formatInterval(PLANS.free.minIntervalMinutes)).toBe('every hour');
    expect(formatInterval(PLANS.starter.minIntervalMinutes)).toBe('every 30 minutes');
    expect(formatInterval(PLANS.pro.minIntervalMinutes)).toBe('every 10 minutes');
  });
});

describe('Cron scheduling jitter and batch limit', () => {
  it('schedules each monitor within the interval plus up to 10% deterministic jitter', () => {
    const now = 1_800_000_000_000;
    for (const minutes of [60, 30, 10]) {
      const intervalMs = minutes * 60 * 1000;
      const maxJitter = Math.floor(intervalMs * 0.1) - 1;
      const seen = new Set<number>();
      for (let index = 0; index < 25; index += 1) {
        const monitorId = `mon_${index}`;
        const first = nextCheckAt(now, monitorId, minutes);
        expect(first).toBe(nextCheckAt(now, monitorId, minutes));
        expect(first).toBeGreaterThanOrEqual(now + intervalMs);
        expect(first).toBeLessThanOrEqual(now + intervalMs + maxJitter);
        seen.add(first);
      }
      expect(seen.size).toBeGreaterThan(1);
    }
  });

  it('parses CHECK_BATCH_LIMIT safely with a conservative default of 5', () => {
    expect(DEFAULT_CHECK_BATCH_LIMIT).toBe(5);
    expect(checkBatchLimit()).toBe(5);
    expect(checkBatchLimit({ DB: env.DB })).toBe(5);
    expect(checkBatchLimit({ DB: env.DB, CHECK_BATCH_LIMIT: '12' })).toBe(12);
    expect(checkBatchLimit({ DB: env.DB, CHECK_BATCH_LIMIT: '0' })).toBe(5);
    expect(checkBatchLimit({ DB: env.DB, CHECK_BATCH_LIMIT: '-3' })).toBe(5);
    expect(checkBatchLimit({ DB: env.DB, CHECK_BATCH_LIMIT: 'abc' })).toBe(5);
    expect(checkBatchLimit({ DB: env.DB, CHECK_BATCH_LIMIT: '9999' })).toBe(500);
  });

  it('drains due monitors across ticks using the per-tick batch budget', async () => {
    const userId = await seedStarter();
    for (let index = 0; index < 15; index += 1) {
      await createMonitor(
        env.DB,
        userId,
        'starter',
        {
          name: `Batch monitor ${index}`,
          url: `https://example.com/batch-${index}`,
          selector: null,
          client_label: null,
          interval_minutes: 30,
          webhook_url: `https://hooks.example/alertlark-${index}`,
          verify_enabled: 0,
          verify_delay_seconds: 60,
        },
        Date.now(),
      );
    }
    await env.DB.prepare('UPDATE monitors SET next_check_at = 0').run();
    const now = Date.UTC(2027, 0, 1, 12, 0, 0);
    const fetcher = makeFetcher();

    await runScheduledTick(env.DB, now, fetcher);
    let baselines = await env.DB.prepare(
      "SELECT COUNT(*) AS total FROM snapshots WHERE kind = 'baseline'",
    ).first<{ total: number }>();
    expect(baselines?.total).toBe(5);

    await runScheduledTick(env.DB, now + 60_000, fetcher);
    baselines = await env.DB.prepare(
      "SELECT COUNT(*) AS total FROM snapshots WHERE kind = 'baseline'",
    ).first<{ total: number }>();
    expect(baselines?.total).toBe(10);

    await runScheduledTick(env.DB, now + 120_000, fetcher);
    baselines = await env.DB.prepare(
      "SELECT COUNT(*) AS total FROM snapshots WHERE kind = 'baseline'",
    ).first<{ total: number }>();
    expect(baselines?.total).toBe(15);

    const checked = await env.DB.prepare(
      'SELECT next_check_at FROM monitors WHERE last_checked_at = ? LIMIT 1',
    )
      .bind(now)
      .first<{ next_check_at: number }>();
    expect(checked?.next_check_at).toBeGreaterThanOrEqual(now + 30 * 60 * 1000);
    expect(checked?.next_check_at).toBeLessThan(now + 30 * 60 * 1000 + 3 * 60 * 1000);
  });
});

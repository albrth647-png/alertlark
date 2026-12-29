import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { runScheduledTick } from '../src/modules/checker';
import { createMonitor } from '../src/modules/monitors/service';
import { sha256Hex } from '../src/modules/auth/tokens';

interface SeededUser {
  userId: string;
  plan: string;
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
  return { userId, plan };
}

async function makeMonitor(
  userId: string,
  plan: string,
  overrides: Partial<{
    url: string;
    selector: string | null;
    verify_enabled: number;
    verify_delay_seconds: number;
    interval_minutes: number;
  }> = {},
) {
  return createMonitor(
    env.DB,
    userId,
    plan,
    {
      name: 'Checker monitor',
      url: overrides.url ?? 'https://example.com/page',
      selector: overrides.selector === undefined ? null : overrides.selector,
      client_label: null,
      interval_minutes: overrides.interval_minutes ?? 360,
      webhook_url: 'https://hooks.example/alertlark',
      verify_enabled: (overrides.verify_enabled ?? 1) as 0 | 1,
      verify_delay_seconds: overrides.verify_delay_seconds ?? 30,
    },
    Date.now(),
  );
}

function makeFetcher(
  pageText: string | Error,
  webhookCapture?: { headers: Record<string, string>; body: string },
) {
  return async (url: string): Promise<Response> => {
    if (url.includes('hooks.example')) {
      if (webhookCapture) {
        // capture is filled by caller via closure over a mutable object
      }
      return new Response('', { status: 200 });
    }
    if (pageText instanceof Error) throw pageText;
    return new Response(`<html><body>${pageText}</body></html>`, {
      status: 200,
      headers: { 'content-type': 'text/html' },
    });
  };
}

type TestFetcher = (url: string, init?: RequestInit) => Promise<Response>;

async function runDue(fetcher: TestFetcher): Promise<void> {
  await env.DB.prepare('UPDATE monitors SET next_check_at = 0').run();
  await env.DB.prepare(
    "UPDATE change_candidates SET verify_after = 0 WHERE status = 'pending'",
  ).run();
  await runScheduledTick(env.DB, Date.now(), fetcher);
}

beforeEach(async () => {
  await env.DB.prepare('DELETE FROM webhook_deliveries').run();
  await env.DB.prepare('DELETE FROM events').run();
  await env.DB.prepare('DELETE FROM change_candidates').run();
  await env.DB.prepare('DELETE FROM snapshots').run();
  await env.DB.prepare('DELETE FROM monitor_daily_stats').run();
  await env.DB.prepare('DELETE FROM monitors').run();
  await env.DB.prepare('DELETE FROM sessions').run();
  await env.DB.prepare('DELETE FROM users').run();
});

describe('CHECK-02 baseline', () => {
  it('CHECK-02 stores an initial baseline on the first successful check', async () => {
    const user = await seedUser('free');
    const monitor = await makeMonitor(user.userId, user.plan, { verify_enabled: 0 });
    await runDue(makeFetcher('hello world'));

    const snapshots = await env.DB.prepare(
      'SELECT kind, reason FROM snapshots WHERE monitor_id = ?',
    )
      .bind(monitor.id)
      .all<{ kind: string; reason: string }>();
    expect(snapshots.results.length).toBe(1);
    expect(snapshots.results[0]?.kind).toBe('baseline');
    expect(snapshots.results[0]?.reason).toBe('initial');

    const row = await env.DB.prepare(
      'SELECT last_hash, last_success_at, health_status FROM monitors WHERE id = ?',
    )
      .bind(monitor.id)
      .first<{ last_hash: string | null; last_success_at: number | null; health_status: string }>();
    expect(typeof row?.last_hash).toBe('string');
    expect(typeof row?.last_success_at).toBe('number');
    expect(row?.health_status).toBe('healthy');

    const events = await env.DB.prepare('SELECT COUNT(*) AS total FROM events').first<{
      total: number;
    }>();
    expect(events?.total).toBe(0);
  });
});

describe('CHECK-03 unchanged', () => {
  it('CHECK-03 does not create a snapshot or event when content is unchanged', async () => {
    const user = await seedUser('free');
    const monitor = await makeMonitor(user.userId, user.plan, { verify_enabled: 0 });
    await runDue(makeFetcher('hello world'));
    await runDue(makeFetcher('hello world'));

    const snapshots = await env.DB.prepare(
      'SELECT COUNT(*) AS total FROM snapshots WHERE monitor_id = ?',
    )
      .bind(monitor.id)
      .first<{ total: number }>();
    expect(snapshots?.total).toBe(1);

    const events = await env.DB.prepare('SELECT COUNT(*) AS total FROM events').first<{
      total: number;
    }>();
    expect(events?.total).toBe(0);
  });
});

describe('CHECK-04 verified change with verify disabled', () => {
  it('CHECK-04 confirms immediately, stores a verified snapshot, event and delivery', async () => {
    const user = await seedUser('free');
    const monitor = await makeMonitor(user.userId, user.plan, { verify_enabled: 0 });
    await runDue(makeFetcher('hello world'));

    const _capture: { headers: Record<string, string>; body: string } = {
      headers: {},
      body: '',
    };
    const fetcher = async (url: string): Promise<Response> => {
      if (url.includes('hooks.example')) {
        return new Response('', { status: 200 });
      }
      return new Response('<html><body>changed content</body></html>', {
        status: 200,
        headers: { 'content-type': 'text/html' },
      });
    };
    await runDue(fetcher);

    const snapshots = await env.DB.prepare(
      'SELECT kind FROM snapshots WHERE monitor_id = ? ORDER BY captured_at ASC',
    )
      .bind(monitor.id)
      .all<{ kind: string }>();
    expect(snapshots.results.map((row) => row.kind)).toEqual(['baseline', 'verified_change']);

    const candidates = await env.DB.prepare(
      'SELECT status FROM change_candidates WHERE monitor_id = ?',
    )
      .bind(monitor.id)
      .all<{ status: string }>();
    expect(candidates.results[0]?.status).toBe('confirmed');

    const events = await env.DB.prepare('SELECT type FROM events WHERE monitor_id = ?')
      .bind(monitor.id)
      .all<{
        type: string;
      }>();
    expect(events.results.map((row) => row.type)).toEqual(['change.detected']);

    const deliveries = await env.DB.prepare(
      'SELECT outcome FROM webhook_deliveries WHERE monitor_id = ?',
    )
      .bind(monitor.id)
      .all<{ outcome: string }>();
    expect(deliveries.results[0]?.outcome).toBe('delivered');

    const hash = await sha256Hex('changed content');
    const row = await env.DB.prepare('SELECT last_hash FROM monitors WHERE id = ?')
      .bind(monitor.id)
      .first<{ last_hash: string }>();
    expect(row?.last_hash).toBe(hash);
  });
});

describe('CHECK-05 and CHECK-06 verified change with verify enabled', () => {
  it('CHECK-05 and CHECK-06 creates a pending candidate without alerting, then confirms on re-check', async () => {
    const user = await seedUser('free');
    const monitor = await makeMonitor(user.userId, user.plan, { verify_enabled: 1 });
    await runDue(makeFetcher('hello world'));

    const changedFetcher = async (url: string): Promise<Response> => {
      if (url.includes('hooks.example')) return new Response('', { status: 200 });
      return new Response('<html><body>changed content</body></html>', {
        status: 200,
        headers: { 'content-type': 'text/html' },
      });
    };
    await runDue(changedFetcher);

    const pending = await env.DB.prepare(
      'SELECT status, verify_after FROM change_candidates WHERE monitor_id = ?',
    )
      .bind(monitor.id)
      .first<{ status: string; verify_after: number }>();
    expect(pending?.status).toBe('pending');
    expect(typeof pending?.verify_after).toBe('number');

    const eventsBefore = await env.DB.prepare('SELECT COUNT(*) AS total FROM events').first<{
      total: number;
    }>();
    expect(eventsBefore?.total).toBe(0);

    const baselineBefore = await env.DB.prepare('SELECT last_hash FROM monitors WHERE id = ?')
      .bind(monitor.id)
      .first<{ last_hash: string }>();
    const baselineHash = baselineBefore?.last_hash;

    const _recheckTime = (pending?.verify_after ?? 0) + 1;
    await runDue(changedFetcher);

    const confirmed = await env.DB.prepare(
      'SELECT status FROM change_candidates WHERE monitor_id = ?',
    )
      .bind(monitor.id)
      .first<{ status: string }>();
    expect(confirmed?.status).toBe('confirmed');

    const snapshots = await env.DB.prepare(
      'SELECT kind FROM snapshots WHERE monitor_id = ? ORDER BY captured_at ASC',
    )
      .bind(monitor.id)
      .all<{ kind: string }>();
    expect(snapshots.results.map((row) => row.kind)).toEqual(['baseline', 'verified_change']);

    const events = await env.DB.prepare('SELECT type FROM events WHERE monitor_id = ?')
      .bind(monitor.id)
      .all<{
        type: string;
      }>();
    expect(events.results.map((row) => row.type)).toEqual(['change.detected']);

    const baselineAfter = await env.DB.prepare('SELECT last_hash FROM monitors WHERE id = ?')
      .bind(monitor.id)
      .first<{ last_hash: string }>();
    expect(baselineAfter?.last_hash).not.toBe(baselineHash);
  });
});

describe('CHECK-07 transient', () => {
  it('CHECK-07 marks the candidate transient when the re-check matches the baseline', async () => {
    const user = await seedUser('free');
    const monitor = await makeMonitor(user.userId, user.plan, { verify_enabled: 1 });
    await runDue(makeFetcher('hello world'));

    const changedFetcher = async (url: string): Promise<Response> => {
      if (url.includes('hooks.example')) return new Response('', { status: 200 });
      return new Response('<html><body>changed content</body></html>', {
        status: 200,
        headers: { 'content-type': 'text/html' },
      });
    };
    await runDue(changedFetcher);
    const _pending = await env.DB.prepare(
      'SELECT verify_after FROM change_candidates WHERE monitor_id = ?',
    )
      .bind(monitor.id)
      .first<{ verify_after: number }>();

    const unchangedFetcher = async (url: string): Promise<Response> => {
      if (url.includes('hooks.example')) return new Response('', { status: 200 });
      return new Response('<html><body>hello world</body></html>', {
        status: 200,
        headers: { 'content-type': 'text/html' },
      });
    };
    await runDue(unchangedFetcher);

    const candidate = await env.DB.prepare(
      'SELECT status FROM change_candidates WHERE monitor_id = ?',
    )
      .bind(monitor.id)
      .first<{ status: string }>();
    expect(candidate?.status).toBe('transient');

    const events = await env.DB.prepare('SELECT COUNT(*) AS total FROM events').first<{
      total: number;
    }>();
    expect(events?.total).toBe(0);
  });
});

describe('CHECK-08 superseded', () => {
  it('CHECK-08 supersedes the old candidate and creates a new pending one', async () => {
    const user = await seedUser('free');
    const monitor = await makeMonitor(user.userId, user.plan, { verify_enabled: 1 });
    await runDue(makeFetcher('hello world'));

    const changedFetcher = async (url: string): Promise<Response> => {
      if (url.includes('hooks.example')) return new Response('', { status: 200 });
      return new Response('<html><body>changed content</body></html>', {
        status: 200,
        headers: { 'content-type': 'text/html' },
      });
    };
    await runDue(changedFetcher);
    const _pending = await env.DB.prepare(
      'SELECT verify_after FROM change_candidates WHERE monitor_id = ?',
    )
      .bind(monitor.id)
      .first<{ verify_after: number }>();

    const thirdFetcher = async (url: string): Promise<Response> => {
      if (url.includes('hooks.example')) return new Response('', { status: 200 });
      return new Response('<html><body>third content</body></html>', {
        status: 200,
        headers: { 'content-type': 'text/html' },
      });
    };
    await runDue(thirdFetcher);

    const candidates = await env.DB.prepare(
      'SELECT status FROM change_candidates WHERE monitor_id = ? ORDER BY detected_at ASC',
    )
      .bind(monitor.id)
      .all<{ status: string }>();
    expect(candidates.results.map((row) => row.status)).toContain('superseded');
    expect(candidates.results.map((row) => row.status)).toContain('pending');

    const events = await env.DB.prepare('SELECT COUNT(*) AS total FROM events').first<{
      total: number;
    }>();
    expect(events?.total).toBe(0);
  });
});

describe('CHECK-09 expired', () => {
  it('CHECK-09 expires a candidate after three failed verifications', async () => {
    const user = await seedUser('free');
    const monitor = await makeMonitor(user.userId, user.plan, { verify_enabled: 1 });
    await runDue(makeFetcher('hello world'));

    const changedFetcher = async (url: string): Promise<Response> => {
      if (url.includes('hooks.example')) return new Response('', { status: 200 });
      return new Response('<html><body>changed content</body></html>', {
        status: 200,
        headers: { 'content-type': 'text/html' },
      });
    };
    await runDue(changedFetcher);
    const pending = await env.DB.prepare(
      'SELECT verify_after FROM change_candidates WHERE monitor_id = ?',
    )
      .bind(monitor.id)
      .first<{ verify_after: number }>();
    const _due = (pending?.verify_after ?? 0) + 1;

    const failingFetcher = async (): Promise<Response> => {
      throw new Error('network down');
    };
    await runDue(failingFetcher);
    await runDue(failingFetcher);
    await runDue(failingFetcher);

    const candidate = await env.DB.prepare(
      'SELECT status, verify_attempts FROM change_candidates WHERE monitor_id = ?',
    )
      .bind(monitor.id)
      .first<{ status: string; verify_attempts: number }>();
    expect(candidate?.status).toBe('expired');
    expect(candidate?.verify_attempts).toBe(3);
  });
});

describe('CHECK-10 structural failure', () => {
  it('CHECK-10 degrades immediately and does not create a baseline or candidate', async () => {
    const user = await seedUser('free');
    const monitor = await makeMonitor(user.userId, user.plan, {
      selector: '.missing',
      verify_enabled: 0,
    });

    const fetcher = async (url: string): Promise<Response> => {
      if (url.includes('hooks.example')) return new Response('', { status: 200 });
      return new Response('<html><body>hello world</body></html>', {
        status: 200,
        headers: { 'content-type': 'text/html' },
      });
    };
    await runDue(fetcher);

    const row = await env.DB.prepare(
      'SELECT health_status, health_reason, last_hash, consecutive_failures FROM monitors WHERE id = ?',
    )
      .bind(monitor.id)
      .first<{
        health_status: string;
        health_reason: string | null;
        last_hash: string | null;
        consecutive_failures: number;
      }>();
    expect(row?.health_status).toBe('degraded');
    expect(row?.health_reason).toBe('selector_not_found');
    expect(row?.last_hash).toBeNull();
    expect(row?.consecutive_failures).toBe(0);

    const snapshots = await env.DB.prepare(
      'SELECT COUNT(*) AS total FROM snapshots WHERE monitor_id = ?',
    )
      .bind(monitor.id)
      .first<{ total: number }>();
    expect(snapshots?.total).toBe(0);

    const candidates = await env.DB.prepare(
      'SELECT COUNT(*) AS total FROM change_candidates WHERE monitor_id = ?',
    )
      .bind(monitor.id)
      .first<{ total: number }>();
    expect(candidates?.total).toBe(0);

    const events = await env.DB.prepare(
      "SELECT COUNT(*) AS total FROM events WHERE type = 'monitor.degraded'",
    ).first<{ total: number }>();
    expect(events?.total).toBe(1);
  });
});

describe('CHECK-11 network failure', () => {
  it('CHECK-11 degrades after two consecutive network failures', async () => {
    const user = await seedUser('free');
    const monitor = await makeMonitor(user.userId, user.plan, { verify_enabled: 0 });
    await runDue(makeFetcher('hello world'));

    const failingFetcher = async (): Promise<Response> => {
      throw new Error('network down');
    };
    await runDue(failingFetcher);

    let row = await env.DB.prepare(
      'SELECT health_status, consecutive_failures FROM monitors WHERE id = ?',
    )
      .bind(monitor.id)
      .first<{ health_status: string; consecutive_failures: number }>();
    expect(row?.health_status).toBe('healthy');
    expect(row?.consecutive_failures).toBe(1);

    const eventsAfterFirst = await env.DB.prepare(
      "SELECT COUNT(*) AS total FROM events WHERE type = 'monitor.degraded'",
    ).first<{ total: number }>();
    expect(eventsAfterFirst?.total).toBe(0);

    await runDue(failingFetcher);
    row = await env.DB.prepare(
      'SELECT health_status, consecutive_failures FROM monitors WHERE id = ?',
    )
      .bind(monitor.id)
      .first<{ health_status: string; consecutive_failures: number }>();
    expect(row?.health_status).toBe('degraded');
    expect(row?.consecutive_failures).toBe(2);

    const eventsAfterSecond = await env.DB.prepare(
      "SELECT COUNT(*) AS total FROM events WHERE type = 'monitor.degraded'",
    ).first<{ total: number }>();
    expect(eventsAfterSecond?.total).toBe(1);
  });
});

describe('CHECK-12 recovery', () => {
  it('CHECK-12 emits monitor.recovered when a degraded monitor succeeds', async () => {
    const user = await seedUser('free');
    const monitor = await makeMonitor(user.userId, user.plan, { verify_enabled: 0 });
    await runDue(makeFetcher('hello world'));

    const failingFetcher = async (): Promise<Response> => {
      throw new Error('network down');
    };
    await runDue(failingFetcher);
    await runDue(failingFetcher);

    await runDue(makeFetcher('hello world'));

    const row = await env.DB.prepare(
      'SELECT health_status, health_reason, consecutive_failures FROM monitors WHERE id = ?',
    )
      .bind(monitor.id)
      .first<{
        health_status: string;
        health_reason: string | null;
        consecutive_failures: number;
      }>();
    expect(row?.health_status).toBe('healthy');
    expect(row?.health_reason).toBeNull();
    expect(row?.consecutive_failures).toBe(0);

    const recovered = await env.DB.prepare(
      "SELECT COUNT(*) AS total FROM events WHERE type = 'monitor.recovered'",
    ).first<{ total: number }>();
    expect(recovered?.total).toBe(1);
  });
});

describe('CHECK-13 no duplicate degraded', () => {
  it('CHECK-13 does not emit a second monitor.degraded for the same degraded period', async () => {
    const user = await seedUser('free');
    const _monitor = await makeMonitor(user.userId, user.plan, { verify_enabled: 0 });
    await runDue(makeFetcher('hello world'));

    const failingFetcher = async (): Promise<Response> => {
      throw new Error('network down');
    };
    await runDue(failingFetcher);
    await runDue(failingFetcher);
    await runDue(failingFetcher);

    const degradedEvents = await env.DB.prepare(
      "SELECT COUNT(*) AS total FROM events WHERE type = 'monitor.degraded'",
    ).first<{ total: number }>();
    expect(degradedEvents?.total).toBe(1);
  });
});

describe('CHECK-15 daily stats', () => {
  it('CHECK-15 upserts daily stats for each check', async () => {
    const user = await seedUser('free');
    const monitor = await makeMonitor(user.userId, user.plan, { verify_enabled: 0 });
    await runDue(makeFetcher('hello world'));

    const stats = await env.DB.prepare(
      'SELECT checks_total, checks_success FROM monitor_daily_stats WHERE monitor_id = ?',
    )
      .bind(monitor.id)
      .first<{ checks_total: number; checks_success: number }>();
    expect(stats?.checks_total).toBe(1);
    expect(stats?.checks_success).toBe(1);
  });
});

describe('CHECK-01 batch continues', () => {
  it('CHECK-01 processes remaining monitors when one throws', async () => {
    const user = await seedUser('starter');
    const first = await makeMonitor(user.userId, user.plan, {
      verify_enabled: 0,
      url: 'https://example.com/one',
    });
    const second = await makeMonitor(user.userId, user.plan, {
      verify_enabled: 0,
      url: 'https://example.com/two',
    });

    const fetcher = async (url: string): Promise<Response> => {
      if (url.includes('example.com/one')) throw new Error('boom');
      if (url.includes('hooks.example')) return new Response('', { status: 200 });
      return new Response('<html><body>hello world</body></html>', {
        status: 200,
        headers: { 'content-type': 'text/html' },
      });
    };
    await runDue(fetcher);

    const firstRow = await env.DB.prepare('SELECT last_success_at FROM monitors WHERE id = ?')
      .bind(first.id)
      .first<{ last_success_at: number | null }>();
    const secondRow = await env.DB.prepare('SELECT last_success_at FROM monitors WHERE id = ?')
      .bind(second.id)
      .first<{ last_success_at: number | null }>();
    expect(firstRow?.last_success_at).toBeNull();
    expect(typeof secondRow?.last_success_at).toBe('number');
  });
});

describe('CHECK-16 webhook signature', () => {
  it('CHECK-16 signs the webhook with HMAC-SHA256 over timestamp.body', async () => {
    const user = await seedUser('free');
    const monitor = await makeMonitor(user.userId, user.plan, { verify_enabled: 0 });
    await runDue(async (url: string) => {
      if (url.includes('hooks.example')) return new Response('', { status: 200 });
      return new Response('<html><body>hello world</body></html>', {
        status: 200,
        headers: { 'content-type': 'text/html' },
      });
    });

    let capturedHeaders: Record<string, string> = {};
    let capturedBody = '';
    const fetcher = async (url: string, init?: RequestInit): Promise<Response> => {
      if (url.includes('hooks.example')) {
        capturedHeaders = Object.fromEntries(
          Object.entries((init?.headers as Record<string, string>) ?? {}),
        );
        capturedBody = String(init?.body ?? '');
        return new Response('', { status: 200 });
      }
      return new Response('<html><body>changed content</body></html>', {
        status: 200,
        headers: { 'content-type': 'text/html' },
      });
    };

    await runDue(fetcher);

    const timestamp = capturedHeaders['X-AlertLark-Timestamp'];
    const signature = capturedHeaders['X-AlertLark-Signature'];
    expect(signature).toMatch(/^sha256=[0-9a-f]{64}$/);
    expect(capturedHeaders['X-AlertLark-Event-Id']).toBeTruthy();
    expect(capturedHeaders['X-AlertLark-Delivery-Kind']).toBe('event');

    const _key = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode('test-webhook-secret-not-real'),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign'],
    );
    // The monitor's webhook secret is generated by createMonitor; fetch it from DB.
    const row = await env.DB.prepare('SELECT webhook_secret FROM monitors WHERE id = ?')
      .bind(monitor.id)
      .first<{ webhook_secret: string }>();
    const secret = row?.webhook_secret ?? '';
    const verifyKey = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign'],
    );
    const expectedSigBuffer = await crypto.subtle.sign(
      'HMAC',
      verifyKey,
      new TextEncoder().encode(`${timestamp}.${capturedBody}`),
    );
    const expectedHex = Array.from(new Uint8Array(expectedSigBuffer), (b) =>
      b.toString(16).padStart(2, '0'),
    ).join('');
    expect(signature).toBe(`sha256=${expectedHex}`);
    expect(JSON.parse(capturedBody)).toBeTruthy();
  });
});

describe('webhook retry status', () => {
  it('keeps an event pending until the third failed attempt and uses dlv_ delivery ids', async () => {
    const user = await seedUser('free');
    const monitor = await makeMonitor(user.userId, user.plan, { verify_enabled: 0 });
    await runDue(makeFetcher('hello world'));

    const failingFetcher = async (url: string): Promise<Response> => {
      if (url.includes('hooks.example')) return new Response('', { status: 500 });
      return new Response('<html><body>changed content</body></html>', {
        status: 200,
        headers: { 'content-type': 'text/html' },
      });
    };
    await runDue(failingFetcher);

    type EventState = {
      id: string;
      status: string;
      attempts: number;
      next_attempt_at: number | null;
    };
    let event = await env.DB.prepare(
      'SELECT id, status, attempts, next_attempt_at FROM events WHERE monitor_id = ?',
    )
      .bind(monitor.id)
      .first<EventState>();
    expect(event?.status).toBe('pending');
    expect(event?.attempts).toBe(1);
    expect(event?.next_attempt_at).not.toBeNull();

    const firstDelivery = await env.DB.prepare(
      'SELECT id, kind, attempt, outcome FROM webhook_deliveries WHERE event_id = ?',
    )
      .bind(event?.id)
      .first<{ id: string; kind: string; attempt: number; outcome: string }>();
    expect(firstDelivery?.id).toMatch(/^dlv_/);
    expect(firstDelivery?.kind).toBe('event');
    expect(firstDelivery?.attempt).toBe(1);
    expect(firstDelivery?.outcome).toBe('failed');

    const secondAttemptAt = (event?.next_attempt_at ?? 0) + 1;
    await runScheduledTick(env.DB, secondAttemptAt, failingFetcher);
    event = await env.DB.prepare(
      'SELECT id, status, attempts, next_attempt_at FROM events WHERE monitor_id = ?',
    )
      .bind(monitor.id)
      .first<EventState>();
    expect(event?.status).toBe('pending');
    expect(event?.attempts).toBe(2);
    const secondDelay = (event?.next_attempt_at ?? 0) - secondAttemptAt;
    expect(secondDelay).toBeGreaterThanOrEqual(60 * 1000);
    expect(secondDelay).toBeLessThanOrEqual(120 * 1000);

    const thirdAttemptAt = (event?.next_attempt_at ?? 0) + 1;
    await runScheduledTick(env.DB, thirdAttemptAt, failingFetcher);
    event = await env.DB.prepare(
      'SELECT id, status, attempts, next_attempt_at FROM events WHERE monitor_id = ?',
    )
      .bind(monitor.id)
      .first<EventState>();
    expect(event?.status).toBe('failed');
    expect(event?.attempts).toBe(3);
    expect(event?.next_attempt_at).toBeNull();

    const deliveries = await env.DB.prepare(
      'SELECT attempt, outcome FROM webhook_deliveries WHERE monitor_id = ? ORDER BY attempt ASC',
    )
      .bind(monitor.id)
      .all<{ attempt: number; outcome: string }>();
    expect(deliveries.results.map((row) => row.attempt)).toEqual([1, 2, 3]);
    expect(deliveries.results.every((row) => row.outcome === 'failed')).toBe(true);
  });

  it('marks an event delivered when a retry succeeds', async () => {
    const user = await seedUser('free');
    const monitor = await makeMonitor(user.userId, user.plan, { verify_enabled: 0 });
    await runDue(makeFetcher('hello world'));

    const failingFetcher = async (url: string): Promise<Response> => {
      if (url.includes('hooks.example')) return new Response('', { status: 500 });
      return new Response('<html><body>changed content</body></html>', {
        status: 200,
        headers: { 'content-type': 'text/html' },
      });
    };
    await runDue(failingFetcher);
    const pending = await env.DB.prepare('SELECT next_attempt_at FROM events WHERE monitor_id = ?')
      .bind(monitor.id)
      .first<{ next_attempt_at: number | null }>();

    const succeedingWebhook = async (url: string): Promise<Response> => {
      if (url.includes('hooks.example')) return new Response('', { status: 200 });
      throw new Error('page fetch should not run during webhook retry');
    };
    await runScheduledTick(env.DB, (pending?.next_attempt_at ?? 0) + 1, succeedingWebhook);

    const event = await env.DB.prepare(
      'SELECT status, attempts, delivered_at, next_attempt_at FROM events WHERE monitor_id = ?',
    )
      .bind(monitor.id)
      .first<{
        status: string;
        attempts: number;
        delivered_at: number | null;
        next_attempt_at: number | null;
      }>();
    expect(event?.status).toBe('delivered');
    expect(event?.attempts).toBe(2);
    expect(typeof event?.delivered_at).toBe('number');
    expect(event?.next_attempt_at).toBeNull();
  });
});

describe('baseline length after verified change', () => {
  it('compares content_shrunk against the current verified_change baseline', async () => {
    const user = await seedUser('free');
    const monitor = await makeMonitor(user.userId, user.plan, { verify_enabled: 0 });
    const pageFetcher =
      (text: string) =>
      async (url: string): Promise<Response> => {
        if (url.includes('hooks.example')) return new Response('', { status: 200 });
        return new Response(`<html><body>${text}</body></html>`, {
          status: 200,
          headers: { 'content-type': 'text/html' },
        });
      };

    await runDue(pageFetcher('a'.repeat(400)));
    await runDue(pageFetcher('b'.repeat(300)));
    await runDue(pageFetcher('c'.repeat(160)));

    const row = await env.DB.prepare(
      'SELECT health_status, health_reason FROM monitors WHERE id = ?',
    )
      .bind(monitor.id)
      .first<{ health_status: string; health_reason: string | null }>();
    expect(row?.health_status).toBe('healthy');
    expect(row?.health_reason).toBeNull();

    const snapshots = await env.DB.prepare(
      'SELECT kind, COUNT(*) AS total FROM snapshots WHERE monitor_id = ? GROUP BY kind',
    )
      .bind(monitor.id)
      .all<{ kind: string; total: number }>();
    const counts = Object.fromEntries(snapshots.results.map((entry) => [entry.kind, entry.total]));
    expect(counts.baseline).toBe(1);
    expect(counts.verified_change).toBe(2);
  });
});

describe('last_error tracking', () => {
  it('stores last_error on failures and clears it on success', async () => {
    const user = await seedUser('free');
    const monitor = await makeMonitor(user.userId, user.plan, { verify_enabled: 0 });
    await runDue(makeFetcher('hello world'));

    const failingFetcher = async (): Promise<Response> => {
      throw new Error('network down');
    };
    await runDue(failingFetcher);
    let row = await env.DB.prepare(
      'SELECT health_status, last_error, consecutive_failures FROM monitors WHERE id = ?',
    )
      .bind(monitor.id)
      .first<{ health_status: string; last_error: string | null; consecutive_failures: number }>();
    expect(row?.last_error).toBe('network_error');

    await runDue(failingFetcher);
    row = await env.DB.prepare(
      'SELECT health_status, last_error, consecutive_failures FROM monitors WHERE id = ?',
    )
      .bind(monitor.id)
      .first<{ health_status: string; last_error: string | null; consecutive_failures: number }>();
    expect(row?.health_status).toBe('degraded');
    expect(row?.last_error).toBe('network_error');

    await runDue(makeFetcher('hello world'));
    row = await env.DB.prepare(
      'SELECT health_status, last_error, consecutive_failures FROM monitors WHERE id = ?',
    )
      .bind(monitor.id)
      .first<{ health_status: string; last_error: string | null; consecutive_failures: number }>();
    expect(row?.health_status).toBe('healthy');
    expect(row?.last_error).toBeNull();
  });
});

describe('recovery with pending candidate', () => {
  it('emits monitor.recovered when a degraded monitor succeeds with a future pending candidate', async () => {
    const user = await seedUser('free');
    const monitor = await makeMonitor(user.userId, user.plan, {
      verify_enabled: 1,
      verify_delay_seconds: 3600,
    });
    await runDue(makeFetcher('hello world'));
    await runDue(makeFetcher('changed content'));

    const pending = await env.DB.prepare(
      "SELECT COUNT(*) AS total FROM change_candidates WHERE monitor_id = ? AND status = 'pending'",
    )
      .bind(monitor.id)
      .first<{ total: number }>();
    expect(pending?.total).toBe(1);

    const failingFetcher = async (): Promise<Response> => {
      throw new Error('network down');
    };
    await env.DB.prepare('UPDATE monitors SET next_check_at = 0').run();
    await runScheduledTick(env.DB, Date.now(), failingFetcher);
    await env.DB.prepare('UPDATE monitors SET next_check_at = 0').run();
    await runScheduledTick(env.DB, Date.now(), failingFetcher);

    let row = await env.DB.prepare('SELECT health_status FROM monitors WHERE id = ?')
      .bind(monitor.id)
      .first<{ health_status: string }>();
    expect(row?.health_status).toBe('degraded');

    await env.DB.prepare('UPDATE monitors SET next_check_at = 0').run();
    await runScheduledTick(env.DB, Date.now(), makeFetcher('changed content'));

    row = await env.DB.prepare('SELECT health_status FROM monitors WHERE id = ?')
      .bind(monitor.id)
      .first<{ health_status: string }>();
    expect(row?.health_status).toBe('healthy');

    const recovered = await env.DB.prepare(
      "SELECT COUNT(*) AS total FROM events WHERE monitor_id = ? AND type = 'monitor.recovered'",
    )
      .bind(monitor.id)
      .first<{ total: number }>();
    expect(recovered?.total).toBe(1);

    const stillPending = await env.DB.prepare(
      "SELECT COUNT(*) AS total FROM change_candidates WHERE monitor_id = ? AND status = 'pending'",
    )
      .bind(monitor.id)
      .first<{ total: number }>();
    expect(stillPending?.total).toBe(1);
  });
});

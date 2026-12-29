import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { SESSION_COOKIE } from '../src/modules/auth/session';
import { sha256Hex } from '../src/modules/auth/tokens';
import { createMonitor } from '../src/modules/monitors/service';
import { runScheduledTick, rebaselineMonitor } from '../src/modules/checker';
import type { Fetcher } from '../src/modules/checker/fetch';
import {
  hmacSha256Hex,
  rotateWebhookSecret,
  SECRET_ROTATION_GRACE_MS,
} from '../src/modules/notifier/webhooks';
import type { Env } from '../src/modules/shared/env';

interface WebhookCapture {
  headers: Record<string, string>;
  body: string;
}

const pageState: { html: string } = { html: '<html><body>hello world</body></html>' };
const webhookState: { status: number; captures: WebhookCapture[] } = {
  status: 200,
  captures: [],
};

const fakeFetcher: Fetcher = async (url, init) => {
  if (url.includes('hooks.example')) {
    const headers = Object.fromEntries(
      Object.entries((init?.headers as Record<string, string>) ?? {}),
    );
    webhookState.captures.push({ headers, body: String(init?.body ?? '') });
    return new Response('', { status: webhookState.status });
  }
  return new Response(pageState.html, {
    status: 200,
    headers: { 'content-type': 'text/html' },
  });
};

const app = createApp({ fetcher: fakeFetcher });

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

async function seedUser(plan = 'free'): Promise<{ userId: string; cookie: string }> {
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

async function makeMonitor(
  userId: string,
  plan: string,
  overrides: Partial<{
    selector: string | null;
    verify_enabled: number;
    verify_delay_seconds: number;
    interval_minutes: number;
    client_label: string | null;
  }> = {},
) {
  return createMonitor(
    env.DB,
    userId,
    plan,
    {
      name: 'DX monitor',
      url: 'https://client.example/page',
      selector: overrides.selector === undefined ? null : overrides.selector,
      client_label: overrides.client_label ?? null,
      interval_minutes: overrides.interval_minutes ?? 360,
      webhook_url: 'https://hooks.example/alertlark',
      verify_enabled: (overrides.verify_enabled ?? 1) as 0 | 1,
      verify_delay_seconds: overrides.verify_delay_seconds ?? 30,
    },
    Date.now(),
  );
}

async function createApiKey(cookie: string): Promise<string> {
  const response = await app.request(
    'https://alertlark.test/api/v1/api-keys',
    {
      method: 'POST',
      headers: { cookie, 'content-type': 'application/json' },
      body: JSON.stringify({ label: 'dx' }),
    },
    makeEnv(),
  );
  expect(response.status).toBe(201);
  return ((await response.json()) as { data: { key: string } }).data.key;
}

async function runDue(): Promise<void> {
  await env.DB.prepare('UPDATE monitors SET next_check_at = 0').run();
  await env.DB.prepare(
    "UPDATE change_candidates SET verify_after = 0 WHERE status = 'pending'",
  ).run();
  await runScheduledTick(env.DB, Date.now(), fakeFetcher, 'https://alertlark.test');
}

beforeEach(async () => {
  await env.DB.prepare('DELETE FROM webhook_deliveries').run();
  await env.DB.prepare('DELETE FROM events').run();
  await env.DB.prepare('DELETE FROM change_candidates').run();
  await env.DB.prepare('DELETE FROM snapshots').run();
  await env.DB.prepare('DELETE FROM monitor_daily_stats').run();
  await env.DB.prepare('DELETE FROM audit_logs').run();
  await env.DB.prepare('DELETE FROM monitors').run();
  await env.DB.prepare('DELETE FROM api_keys').run();
  await env.DB.prepare('DELETE FROM sessions').run();
  await env.DB.prepare('DELETE FROM users').run();
  pageState.html = '<html><body>hello world</body></html>';
  webhookState.status = 200;
  webhookState.captures = [];
});

describe('FR-4 extraction and readable diff', () => {
  it('FR-4 extraction excludes script, style, noscript and template content', async () => {
    const user = await seedUser();
    await makeMonitor(user.userId, 'free', { verify_enabled: 0 });
    pageState.html =
      '<html><head><style>.x{color:red}</style></head><body>Visible pricing' +
      '<script>var secret = "ignore me";</script>' +
      '<noscript>Enable JavaScript</noscript>' +
      '<template><p>Hidden template text</p></template>' +
      '</body></html>';

    await runDue();

    const snapshot = await env.DB.prepare('SELECT content FROM snapshots LIMIT 1').first<{
      content: string;
    }>();
    expect(snapshot?.content).toBe('Visible pricing');
    expect(snapshot?.content).not.toContain('secret');
    expect(snapshot?.content).not.toContain('color');
    expect(snapshot?.content).not.toContain('JavaScript');
    expect(snapshot?.content).not.toContain('Hidden');
  });

  it('FR-4 computes a readable diff instead of a fixed placeholder string', async () => {
    const user = await seedUser();
    await makeMonitor(user.userId, 'free', { verify_enabled: 0 });
    pageState.html = '<html><body>The price is ten dollars per month.</body></html>';
    await runDue();

    pageState.html = '<html><body>The price is twelve dollars per month.</body></html>';
    await runDue();

    const event = await env.DB.prepare(
      "SELECT diff FROM events WHERE type = 'change.detected'",
    ).first<{ diff: string }>();
    expect(event?.diff).not.toBe('baseline -> verified change');
    expect(event?.diff).toContain('- The price is ten dollars per month.');
    expect(event?.diff).toContain('+ The price is twelve dollars per month.');

    const candidate = await env.DB.prepare('SELECT diff FROM change_candidates LIMIT 1').first<{
      diff: string;
    }>();
    expect(candidate?.diff).toBe(event?.diff);
  });

  it('FR-4 pending candidates store the readable diff', async () => {
    const user = await seedUser();
    await makeMonitor(user.userId, 'free', { verify_enabled: 1 });
    pageState.html = '<html><body>Old headline here</body></html>';
    await runDue();

    pageState.html = '<html><body>New headline here</body></html>';
    await runDue();

    const candidate = await env.DB.prepare('SELECT diff FROM change_candidates LIMIT 1').first<{
      diff: string;
    }>();
    expect(candidate?.diff).toContain('- Old headline here');
    expect(candidate?.diff).toContain('+ New headline here');
  });
});

describe('FR-16 manual rebaseline', () => {
  it('FR-16 stores a manual_rebaseline snapshot, supersedes pending candidates and emits no event', async () => {
    const user = await seedUser();
    const monitor = await makeMonitor(user.userId, 'free', { verify_enabled: 1 });
    pageState.html = '<html><body>Original baseline</body></html>';
    await runDue();

    pageState.html = '<html><body>Unverified change</body></html>';
    await runDue();
    expect(
      (
        await env.DB.prepare(
          "SELECT COUNT(*) AS total FROM change_candidates WHERE status = 'pending'",
        ).first<{ total: number }>()
      )?.total,
    ).toBe(1);

    pageState.html = '<html><body>Manual baseline content</body></html>';
    const result = await rebaselineMonitor(
      env.DB,
      user.userId,
      monitor.id,
      Date.now() + 5000,
      fakeFetcher,
    );
    expect(result.ok).toBe(true);

    const snapshot = await env.DB.prepare(
      'SELECT kind, reason, content FROM snapshots ORDER BY captured_at DESC LIMIT 1',
    ).first<{ kind: string; reason: string; content: string }>();
    expect(snapshot?.kind).toBe('baseline');
    expect(snapshot?.reason).toBe('manual_rebaseline');
    expect(snapshot?.content).toBe('Manual baseline content');

    const events = await env.DB.prepare('SELECT COUNT(*) AS total FROM events').first<{
      total: number;
    }>();
    expect(events?.total).toBe(0);

    const pending = await env.DB.prepare(
      "SELECT COUNT(*) AS total FROM change_candidates WHERE status = 'pending'",
    ).first<{ total: number }>();
    expect(pending?.total).toBe(0);

    const row = await env.DB.prepare(
      'SELECT last_hash, health_status, health_reason, baseline_snapshot_id FROM monitors WHERE id = ?',
    )
      .bind(monitor.id)
      .first<{
        last_hash: string;
        health_status: string;
        health_reason: string | null;
        baseline_snapshot_id: string;
      }>();
    expect(row?.last_hash).toBe(await sha256Hex('Manual baseline content'));
    expect(row?.health_status).toBe('healthy');
    expect(row?.health_reason).toBeNull();

    const audit = await env.DB.prepare(
      "SELECT COUNT(*) AS total FROM audit_logs WHERE action = 'monitor.rebaseline'",
    ).first<{ total: number }>();
    expect(audit?.total).toBe(1);
  });

  it('FR-16 does not change the baseline when the page cannot be fetched', async () => {
    const user = await seedUser();
    const monitor = await makeMonitor(user.userId, 'free', { verify_enabled: 0 });
    pageState.html = '<html><body>Original baseline</body></html>';
    await runDue();

    const result = await rebaselineMonitor(
      env.DB,
      user.userId,
      monitor.id,
      Date.now() + 5000,
      async () => {
        throw new Error('network down');
      },
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe('fetch_failed');

    const snapshots = await env.DB.prepare('SELECT COUNT(*) AS total FROM snapshots').first<{
      total: number;
    }>();
    expect(snapshots?.total).toBe(1);
  });
});

describe('FR-5 webhook payload contract', () => {
  it('FR-5 change.detected webhook matches the WebhookEvent envelope', async () => {
    const user = await seedUser();
    const monitor = await makeMonitor(user.userId, 'free', {
      verify_enabled: 0,
      client_label: 'Acme Corp',
    });
    pageState.html = '<html><body>price ten</body></html>';
    await runDue();
    pageState.html = '<html><body>price twelve</body></html>';
    await runDue();

    expect(webhookState.captures.length).toBe(1);
    const capture = webhookState.captures[0]!;
    const payload = JSON.parse(capture.body) as Record<string, unknown>;
    const event = await env.DB.prepare(
      "SELECT id FROM events WHERE type = 'change.detected'",
    ).first<{ id: string }>();

    expect(payload.id).toBe(event?.id);
    expect(payload.type).toBe('change.detected');
    expect(typeof payload.created_at).toBe('number');
    expect(payload.monitor).toEqual({
      id: monitor.id,
      name: 'DX monitor',
      url: 'https://client.example/page',
      client_label: 'Acme Corp',
    });
    const data = payload.data as Record<string, unknown>;
    expect(data).toHaveProperty('previous_hash');
    expect(data).toHaveProperty('current_hash');
    expect(typeof data.diff).toBe('string');
    expect(typeof data.detected_at).toBe('number');
    expect(typeof data.verified_at).toBe('number');
    expect(typeof data.snapshot_id).toBe('string');
    expect(String(payload.dashboard_url)).toContain(`/app/monitors/${monitor.id}`);

    expect(capture.headers['X-AlertLark-Event-Id']).toBe(event?.id);
    expect(capture.headers['X-AlertLark-Delivery-Kind']).toBe('event');
    const timestamp = capture.headers['X-AlertLark-Timestamp']!;
    const secretRow = await env.DB.prepare('SELECT webhook_secret FROM monitors WHERE id = ?')
      .bind(monitor.id)
      .first<{ webhook_secret: string }>();
    const expected = `sha256=${await hmacSha256Hex(
      secretRow?.webhook_secret ?? '',
      `${timestamp}.${capture.body}`,
    )}`;
    expect(capture.headers['X-AlertLark-Signature']).toBe(expected);
  });

  it('FR-5 health webhook data includes reason, error_code, since and last_success_at', async () => {
    const user = await seedUser();
    await makeMonitor(user.userId, 'free', { selector: '.missing', verify_enabled: 0 });
    pageState.html = '<html><body>hello world</body></html>';
    await runDue();

    expect(webhookState.captures.length).toBe(1);
    const payload = JSON.parse(webhookState.captures[0]!.body) as {
      type: string;
      data: Record<string, unknown>;
    };
    expect(payload.type).toBe('monitor.degraded');
    expect(payload.data.reason).toBe('selector_not_found');
    expect(payload.data.error_code).toBe('selector_not_found');
    expect(payload.data).toHaveProperty('since');
    expect(payload.data).toHaveProperty('last_success_at');
  });
});

describe('FR-5 webhook DX API', () => {
  it('FR-5 test webhook sends a webhook.test event, logs a test delivery and signs it', async () => {
    const user = await seedUser();
    const monitor = await makeMonitor(user.userId, 'free');
    const key = await createApiKey(user.cookie);

    const response = await app.request(
      `https://alertlark.test/api/v1/monitors/${monitor.id}/webhook/test`,
      { method: 'POST', headers: { authorization: `Bearer ${key}` } },
      makeEnv(),
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      data: { delivery_id: string; outcome: string };
    };
    expect(body.data.outcome).toBe('delivered');
    expect(body.data.delivery_id).toMatch(/^dlv_/);

    const delivery = await env.DB.prepare(
      'SELECT kind, event_id, outcome FROM webhook_deliveries WHERE id = ?',
    )
      .bind(body.data.delivery_id)
      .first<{ kind: string; event_id: string | null; outcome: string }>();
    expect(delivery?.kind).toBe('test');
    expect(delivery?.event_id).toBeNull();
    expect(delivery?.outcome).toBe('delivered');

    const capture = webhookState.captures[0]!;
    expect(capture.headers['X-AlertLark-Delivery-Kind']).toBe('test');
    const payload = JSON.parse(capture.body) as {
      type: string;
      data: { message: string };
    };
    expect(payload.type).toBe('webhook.test');
    expect(typeof payload.data.message).toBe('string');
  });

  it('FR-5 replay keeps the same event_id, logs a replay delivery and increments replay_count', async () => {
    const user = await seedUser();
    const monitor = await makeMonitor(user.userId, 'free', { verify_enabled: 0 });
    pageState.html = '<html><body>hello world</body></html>';
    await runDue();

    webhookState.status = 500;
    pageState.html = '<html><body>changed content</body></html>';
    await runDue();
    for (let i = 0; i < 2; i += 1) {
      const row = await env.DB.prepare('SELECT next_attempt_at FROM events WHERE monitor_id = ?')
        .bind(monitor.id)
        .first<{ next_attempt_at: number | null }>();
      await runScheduledTick(
        env.DB,
        (row?.next_attempt_at ?? 0) + 1,
        fakeFetcher,
        'https://alertlark.test',
      );
    }
    const failed = await env.DB.prepare(
      'SELECT id, status, replay_count FROM events WHERE monitor_id = ?',
    )
      .bind(monitor.id)
      .first<{ id: string; status: string; replay_count: number }>();
    expect(failed?.status).toBe('failed');

    webhookState.captures = [];
    webhookState.status = 200;
    const key = await createApiKey(user.cookie);
    const replay = await app.request(
      `https://alertlark.test/api/v1/events/${failed?.id}/replay`,
      { method: 'POST', headers: { authorization: `Bearer ${key}` } },
      makeEnv(),
    );
    expect(replay.status).toBe(200);
    const replayBody = (await replay.json()) as {
      data: { event_id: string; status: string; outcome: string };
    };
    expect(replayBody.data.event_id).toBe(failed?.id);
    expect(replayBody.data.outcome).toBe('delivered');
    expect(replayBody.data.status).toBe('delivered');

    const capture = webhookState.captures[0]!;
    expect(capture.headers['X-AlertLark-Event-Id']).toBe(failed?.id);
    expect(capture.headers['X-AlertLark-Delivery-Kind']).toBe('replay');
    expect((JSON.parse(capture.body) as { id: string }).id).toBe(failed?.id);

    const updated = await env.DB.prepare('SELECT status, replay_count FROM events WHERE id = ?')
      .bind(failed?.id)
      .first<{ status: string; replay_count: number }>();
    expect(updated?.status).toBe('delivered');
    expect(updated?.replay_count).toBe(1);

    const replayDelivery = await env.DB.prepare(
      "SELECT kind, attempt, outcome FROM webhook_deliveries WHERE event_id = ? AND kind = 'replay'",
    )
      .bind(failed?.id)
      .first<{ kind: string; attempt: number; outcome: string }>();
    expect(replayDelivery?.outcome).toBe('delivered');
  });

  it('FR-5 rotation signs with current and previous secrets during the 24h grace window', async () => {
    const user = await seedUser();
    const monitor = await makeMonitor(user.userId, 'free');
    const key = await createApiKey(user.cookie);
    const before = await env.DB.prepare('SELECT webhook_secret FROM monitors WHERE id = ?')
      .bind(monitor.id)
      .first<{ webhook_secret: string }>();
    const oldSecret = before?.webhook_secret ?? '';

    const rotate = await app.request(
      `https://alertlark.test/api/v1/monitors/${monitor.id}/webhook/rotate`,
      { method: 'POST', headers: { authorization: `Bearer ${key}` } },
      makeEnv(),
    );
    expect(rotate.status).toBe(200);
    const rotated = (await rotate.json()) as {
      data: { webhook_secret: string; previous_expires_at: number };
    };
    expect(rotated.data.webhook_secret).not.toBe(oldSecret);
    expect(rotated.data.previous_expires_at).toBeGreaterThan(Date.now());

    webhookState.captures = [];
    await app.request(
      `https://alertlark.test/api/v1/monitors/${monitor.id}/webhook/test`,
      { method: 'POST', headers: { authorization: `Bearer ${key}` } },
      makeEnv(),
    );
    const capture = webhookState.captures[0]!;
    const timestamp = capture.headers['X-AlertLark-Timestamp']!;
    expect(capture.headers['X-AlertLark-Signature']).toBe(
      `sha256=${await hmacSha256Hex(rotated.data.webhook_secret, `${timestamp}.${capture.body}`)}`,
    );
    expect(capture.headers['X-AlertLark-Signature-Previous']).toBe(
      `sha256=${await hmacSha256Hex(oldSecret, `${timestamp}.${capture.body}`)}`,
    );

    await env.DB.prepare('UPDATE monitors SET webhook_secret_prev_expires_at = ? WHERE id = ?')
      .bind(Date.now() - 1000, monitor.id)
      .run();
    webhookState.captures = [];
    await app.request(
      `https://alertlark.test/api/v1/monitors/${monitor.id}/webhook/test`,
      { method: 'POST', headers: { authorization: `Bearer ${key}` } },
      makeEnv(),
    );
    expect(webhookState.captures[0]!.headers['X-AlertLark-Signature-Previous']).toBeUndefined();
  });

  it('FR-5 deliveries API lists the monitor delivery log and enforces ownership', async () => {
    const owner = await seedUser();
    const other = await seedUser();
    const monitor = await makeMonitor(owner.userId, 'free');
    const ownerKey = await createApiKey(owner.cookie);
    const otherKey = await createApiKey(other.cookie);

    await app.request(
      `https://alertlark.test/api/v1/monitors/${monitor.id}/webhook/test`,
      { method: 'POST', headers: { authorization: `Bearer ${ownerKey}` } },
      makeEnv(),
    );

    const listed = await app.request(
      `https://alertlark.test/api/v1/monitors/${monitor.id}/webhook/deliveries`,
      { headers: { authorization: `Bearer ${ownerKey}` } },
      makeEnv(),
    );
    expect(listed.status).toBe(200);
    const body = (await listed.json()) as { data: Array<{ id: string; kind: string }> };
    expect(body.data.length).toBe(1);
    expect(body.data[0]?.kind).toBe('test');

    const foreign = await app.request(
      `https://alertlark.test/api/v1/monitors/${monitor.id}/webhook/test`,
      { method: 'POST', headers: { authorization: `Bearer ${otherKey}` } },
      makeEnv(),
    );
    expect(foreign.status).toBe(404);

    const foreignRotate = await app.request(
      `https://alertlark.test/api/v1/monitors/${monitor.id}/webhook/rotate`,
      { method: 'POST', headers: { authorization: `Bearer ${otherKey}` } },
      makeEnv(),
    );
    expect(foreignRotate.status).toBe(404);

    const foreignRebaseline = await app.request(
      `https://alertlark.test/api/v1/monitors/${monitor.id}/rebaseline`,
      { method: 'POST', headers: { authorization: `Bearer ${otherKey}` } },
      makeEnv(),
    );
    expect(foreignRebaseline.status).toBe(404);
  });

  it('FR-5 API replays through the monitor-scoped endpoint and rebaselines through the API', async () => {
    const user = await seedUser();
    const monitor = await makeMonitor(user.userId, 'free', { verify_enabled: 0 });
    const key = await createApiKey(user.cookie);
    pageState.html = '<html><body>hello world</body></html>';
    await runDue();
    pageState.html = '<html><body>changed content</body></html>';
    await runDue();

    const event = await env.DB.prepare('SELECT id FROM events WHERE monitor_id = ?')
      .bind(monitor.id)
      .first<{ id: string }>();
    webhookState.captures = [];
    const replay = await app.request(
      `https://alertlark.test/api/v1/monitors/${monitor.id}/webhook/replay`,
      {
        method: 'POST',
        headers: {
          authorization: `Bearer ${key}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ event_id: event?.id }),
      },
      makeEnv(),
    );
    expect(replay.status).toBe(200);

    pageState.html = '<html><body>manual baseline via api</body></html>';
    const rebaseline = await app.request(
      `https://alertlark.test/api/v1/monitors/${monitor.id}/rebaseline`,
      { method: 'POST', headers: { authorization: `Bearer ${key}` } },
      makeEnv(),
    );
    expect(rebaseline.status).toBe(200);
    const body = (await rebaseline.json()) as { data: { snapshot_id: string } };
    expect(body.data.snapshot_id).toMatch(/^snap_/);
    const snapshot = await env.DB.prepare('SELECT reason FROM snapshots WHERE id = ?')
      .bind(body.data.snapshot_id)
      .first<{ reason: string }>();
    expect(snapshot?.reason).toBe('manual_rebaseline');
  });
});

describe('P6 webhook secret rotation cleanup', () => {
  it('P6-01 signs with current and previous only while the grace window is active', async () => {
    const user = await seedUser();
    const monitor = await makeMonitor(user.userId, 'free', { verify_enabled: 0 });
    const key = await createApiKey(user.cookie);
    const before = await env.DB.prepare('SELECT webhook_secret FROM monitors WHERE id = ?')
      .bind(monitor.id)
      .first<{ webhook_secret: string }>();
    const oldSecret = before?.webhook_secret ?? '';

    const rotate = await app.request(
      `https://alertlark.test/api/v1/monitors/${monitor.id}/webhook/rotate`,
      { method: 'POST', headers: { authorization: `Bearer ${key}` } },
      makeEnv(),
    );
    expect(rotate.status).toBe(200);
    const rotated = (await rotate.json()) as {
      data: { webhook_secret: string; previous_expires_at: number };
    };

    webhookState.captures = [];
    await app.request(
      `https://alertlark.test/api/v1/monitors/${monitor.id}/webhook/test`,
      { method: 'POST', headers: { authorization: `Bearer ${key}` } },
      makeEnv(),
    );
    const graceCapture = webhookState.captures[0]!;
    const graceTimestamp = graceCapture.headers['X-AlertLark-Timestamp']!;
    expect(graceCapture.headers['X-AlertLark-Signature']).toBe(
      `sha256=${await hmacSha256Hex(
        rotated.data.webhook_secret,
        `${graceTimestamp}.${graceCapture.body}`,
      )}`,
    );
    expect(graceCapture.headers['X-AlertLark-Signature-Previous']).toBe(
      `sha256=${await hmacSha256Hex(oldSecret, `${graceTimestamp}.${graceCapture.body}`)}`,
    );

    await env.DB.prepare('UPDATE monitors SET webhook_secret_prev_expires_at = ? WHERE id = ?')
      .bind(Date.now() - 1000, monitor.id)
      .run();
    webhookState.captures = [];
    await app.request(
      `https://alertlark.test/api/v1/monitors/${monitor.id}/webhook/test`,
      { method: 'POST', headers: { authorization: `Bearer ${key}` } },
      makeEnv(),
    );
    expect(webhookState.captures[0]!.headers['X-AlertLark-Signature-Previous']).toBeUndefined();
    const expiredRow = await env.DB.prepare(
      'SELECT webhook_secret_previous, webhook_secret_prev_expires_at FROM monitors WHERE id = ?',
    )
      .bind(monitor.id)
      .first<{
        webhook_secret_previous: string | null;
        webhook_secret_prev_expires_at: number | null;
      }>();
    expect(expiredRow?.webhook_secret_previous).toBe(oldSecret);
    expect(expiredRow?.webhook_secret_prev_expires_at).not.toBeNull();

    await env.DB.prepare('UPDATE monitors SET webhook_secret_prev_expires_at = NULL WHERE id = ?')
      .bind(monitor.id)
      .run();
    webhookState.captures = [];
    await app.request(
      `https://alertlark.test/api/v1/monitors/${monitor.id}/webhook/test`,
      { method: 'POST', headers: { authorization: `Bearer ${key}` } },
      makeEnv(),
    );
    expect(webhookState.captures[0]!.headers['X-AlertLark-Signature-Previous']).toBeUndefined();
  });

  it('P6-02 purges expired previous secrets without affecting active or unrotated monitors', async () => {
    const user = await seedUser('starter');
    const expired = await makeMonitor(user.userId, 'starter', { verify_enabled: 0 });
    const active = await makeMonitor(user.userId, 'starter', { verify_enabled: 0 });
    const unrotated = await makeMonitor(user.userId, 'starter', { verify_enabled: 0 });
    const now = Date.UTC(2026, 11, 25, 12, 0, 0);

    const expiredInitial = await env.DB.prepare('SELECT webhook_secret FROM monitors WHERE id = ?')
      .bind(expired.id)
      .first<{ webhook_secret: string }>();
    const expiredRotated = await rotateWebhookSecret(
      env.DB,
      user.userId,
      expired.id,
      now - SECRET_ROTATION_GRACE_MS - 1000,
    );
    const activeInitial = await env.DB.prepare('SELECT webhook_secret FROM monitors WHERE id = ?')
      .bind(active.id)
      .first<{ webhook_secret: string }>();
    const activeRotated = await rotateWebhookSecret(env.DB, user.userId, active.id, now);
    const unrotatedBefore = await env.DB.prepare('SELECT webhook_secret FROM monitors WHERE id = ?')
      .bind(unrotated.id)
      .first<{ webhook_secret: string }>();

    expect(expiredRotated).not.toBeNull();
    expect(expiredRotated!.previous_expires_at).toBeLessThan(now);
    expect(activeRotated).not.toBeNull();
    expect(activeRotated!.previous_expires_at).toBeGreaterThan(now);
    const expiredBeforeCleanup = await env.DB.prepare(
      'SELECT webhook_secret_previous, webhook_secret_prev_expires_at FROM monitors WHERE id = ?',
    )
      .bind(expired.id)
      .first<{
        webhook_secret_previous: string | null;
        webhook_secret_prev_expires_at: number | null;
      }>();
    expect(expiredBeforeCleanup).toEqual({
      webhook_secret_previous: expiredInitial?.webhook_secret ?? null,
      webhook_secret_prev_expires_at: expiredRotated!.previous_expires_at,
    });

    await env.DB.prepare('UPDATE monitors SET next_check_at = ?')
      .bind(now + 3600000)
      .run();
    await runScheduledTick(env.DB, now, fakeFetcher, 'https://alertlark.test');

    const expiredAfter = await env.DB.prepare(
      'SELECT webhook_secret, webhook_secret_previous, webhook_secret_prev_expires_at FROM monitors WHERE id = ?',
    )
      .bind(expired.id)
      .first<{
        webhook_secret: string;
        webhook_secret_previous: string | null;
        webhook_secret_prev_expires_at: number | null;
      }>();
    expect(expiredAfter).toEqual({
      webhook_secret: expiredRotated!.webhook_secret,
      webhook_secret_previous: null,
      webhook_secret_prev_expires_at: null,
    });

    const activeAfter = await env.DB.prepare(
      'SELECT webhook_secret, webhook_secret_previous, webhook_secret_prev_expires_at FROM monitors WHERE id = ?',
    )
      .bind(active.id)
      .first<{
        webhook_secret: string;
        webhook_secret_previous: string | null;
        webhook_secret_prev_expires_at: number | null;
      }>();
    expect(activeAfter).toEqual({
      webhook_secret: activeRotated!.webhook_secret,
      webhook_secret_previous: activeInitial?.webhook_secret ?? null,
      webhook_secret_prev_expires_at: activeRotated!.previous_expires_at,
    });

    const unrotatedAfter = await env.DB.prepare(
      'SELECT webhook_secret, webhook_secret_previous, webhook_secret_prev_expires_at FROM monitors WHERE id = ?',
    )
      .bind(unrotated.id)
      .first<{
        webhook_secret: string;
        webhook_secret_previous: string | null;
        webhook_secret_prev_expires_at: number | null;
      }>();
    expect(unrotatedAfter).toEqual({
      webhook_secret: unrotatedBefore?.webhook_secret ?? null,
      webhook_secret_previous: null,
      webhook_secret_prev_expires_at: null,
    });
  });
});

describe('FR-6 dashboard and web actions', () => {
  it('FR-6 dashboard shows pending candidates, overdue warning, events, deliveries and actions', async () => {
    const user = await seedUser('starter');
    const pendingMonitor = await makeMonitor(user.userId, 'starter', { verify_enabled: 1 });
    pageState.html = '<html><body>baseline text</body></html>';
    await runDue();
    pageState.html = '<html><body>pending change text</body></html>';
    await runDue();

    const eventMonitor = await makeMonitor(user.userId, 'starter', { verify_enabled: 0 });
    pageState.html = '<html><body>second baseline</body></html>';
    await env.DB.prepare('UPDATE monitors SET next_check_at = 0 WHERE id = ?')
      .bind(eventMonitor.id)
      .run();
    await runScheduledTick(env.DB, Date.now(), fakeFetcher, 'https://alertlark.test');
    pageState.html = '<html><body>second change</body></html>';
    await env.DB.prepare('UPDATE monitors SET next_check_at = 0 WHERE id = ?')
      .bind(eventMonitor.id)
      .run();
    await runScheduledTick(env.DB, Date.now(), fakeFetcher, 'https://alertlark.test');

    await env.DB.prepare('UPDATE monitors SET last_checked_at = ?, next_check_at = ? WHERE id = ?')
      .bind(Date.now() - 10 * 24 * 60 * 60 * 1000, Date.now() - 60_000, pendingMonitor.id)
      .run();

    const response = await app.request(
      'https://alertlark.test/app',
      { headers: { cookie: user.cookie } },
      makeEnv(),
    );
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain('Pending candidates');
    expect(html).toContain('pending change text');
    expect(html).toContain('overdue');
    expect(html).toContain('Recent events');
    expect(html).toContain('change.detected');
    expect(html).toContain('Recent webhook deliveries');
    expect(html).toContain('Rebaseline');
    expect(html).toContain('Test webhook');
    expect(html).toContain('Replay');
  });

  it('FR-6 monitor detail shows pending candidate, last diff, events, deliveries and action forms', async () => {
    const user = await seedUser();
    const monitor = await makeMonitor(user.userId, 'free', {
      verify_enabled: 1,
      selector: null,
    });
    pageState.html = '<html><body>first baseline</body></html>';
    await runDue();
    pageState.html = '<html><body>pending detail change</body></html>';
    await runDue();

    const response = await app.request(
      `https://alertlark.test/app/monitors/${monitor.id}`,
      { headers: { cookie: user.cookie } },
      makeEnv(),
    );
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain('Pending candidate');
    expect(html).toContain('pending detail change');
    expect(html).toContain('Events');
    expect(html).toContain('Webhook deliveries');
    expect(html).toContain('Rebaseline now');
    expect(html).toContain('Send test webhook');
    expect(html).toContain('Rotate webhook secret');
  });

  it('FR-6 web actions rebaseline, test, rotate and replay work for the owner', async () => {
    const user = await seedUser();
    const monitor = await makeMonitor(user.userId, 'free', { verify_enabled: 0 });
    pageState.html = '<html><body>baseline</body></html>';
    await runDue();
    pageState.html = '<html><body>changed for event</body></html>';
    await runDue();
    const event = await env.DB.prepare('SELECT id FROM events WHERE monitor_id = ?')
      .bind(monitor.id)
      .first<{ id: string }>();

    const testResponse = await app.request(
      `https://alertlark.test/app/monitors/${monitor.id}/webhook/test`,
      { method: 'POST', headers: { cookie: user.cookie } },
      makeEnv(),
    );
    expect(testResponse.status).toBe(303);
    expect(testResponse.headers.get('location')).toContain('notice=test-delivered');

    webhookState.captures = [];
    const replayResponse = await app.request(
      `https://alertlark.test/app/monitors/${monitor.id}/events/${event?.id}/replay`,
      { method: 'POST', headers: { cookie: user.cookie } },
      makeEnv(),
    );
    expect(replayResponse.status).toBe(303);
    expect(replayResponse.headers.get('location')).toContain('notice=replay-delivered');

    pageState.html = '<html><body>web rebaseline</body></html>';
    const rebaselineResponse = await app.request(
      `https://alertlark.test/app/monitors/${monitor.id}/rebaseline`,
      { method: 'POST', headers: { cookie: user.cookie } },
      makeEnv(),
    );
    expect(rebaselineResponse.status).toBe(303);
    expect(rebaselineResponse.headers.get('location')).toContain('notice=rebaseline-ok');

    const rotateResponse = await app.request(
      `https://alertlark.test/app/monitors/${monitor.id}/webhook/rotate`,
      { method: 'POST', headers: { cookie: user.cookie } },
      makeEnv(),
    );
    expect(rotateResponse.status).toBe(200);
    const rotateHtml = await rotateResponse.text();
    expect(rotateHtml).toContain('Webhook secret rotated');
  });

  it('FR-6 another user cannot run web actions on a monitor they do not own', async () => {
    const owner = await seedUser();
    const other = await seedUser();
    const monitor = await makeMonitor(owner.userId, 'free');

    for (const path of [
      `/app/monitors/${monitor.id}/rebaseline`,
      `/app/monitors/${monitor.id}/webhook/test`,
      `/app/monitors/${monitor.id}/webhook/rotate`,
    ]) {
      const response = await app.request(
        `https://alertlark.test${path}`,
        { method: 'POST', headers: { cookie: other.cookie } },
        makeEnv(),
      );
      expect(response.status).toBe(404);
    }
  });
});

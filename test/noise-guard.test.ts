import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { runScheduledTick } from '../src/modules/checker';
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

async function runCheck(monitorId: string, now: number, html: string): Promise<void> {
  await env.DB.prepare('UPDATE monitors SET next_check_at = 0 WHERE id = ?').bind(monitorId).run();
  await runScheduledTick(
    env.DB,
    now,
    async () => new Response(`<html><body>${html}</body></html>`, { status: 200 }),
  );
}

async function currentBaselineSnapshot(monitorId: string) {
  return env.DB.prepare(
    `SELECT s.id, s.kind, s.reason, s.content, s.content_hash, s.raw_content,
            s.raw_content_hash, s.previous_snapshot_id
       FROM monitors m
       JOIN snapshots s ON s.id = m.baseline_snapshot_id
      WHERE m.id = ?`,
  )
    .bind(monitorId)
    .first<{
      id: string;
      kind: string;
      reason: string;
      content: string;
      content_hash: string;
      raw_content: string;
      raw_content_hash: string;
      previous_snapshot_id: string | null;
    }>();
}

function postWebForm(
  path: string,
  cookie: string | undefined,
  data: Record<string, string>,
  extraHeaders: Record<string, string> = {},
): Promise<Response> {
  const headers: Record<string, string> = {
    'content-type': 'application/x-www-form-urlencoded',
    origin: 'https://alertlark.test',
    ...extraHeaders,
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

async function makeMonitorWithPendingCandidate(userId: string) {
  const monitor = await makeMonitor(userId);
  await env.DB.prepare(
    'UPDATE monitors SET verify_enabled = 1, verify_delay_seconds = 30 WHERE id = ?',
  )
    .bind(monitor.id)
    .run();
  const t0 = Date.now() - 60_000;
  await runCheck(monitor.id, t0, '<p>Price old.</p><p>Noise line here.</p>');
  await runCheck(monitor.id, t0 + 1000, '<p>Price updated.</p><p>Noise line here.</p>');
  const pending = await env.DB.prepare(
    "SELECT id, candidate_raw_content, diff FROM change_candidates WHERE monitor_id = ? AND status = 'pending'",
  )
    .bind(monitor.id)
    .first<{ id: string; candidate_raw_content: string; diff: string }>();
  return { monitor, pending };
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

describe('FR-17 baseline recalculation source', () => {
  it('FR-17 ignore with a pending candidate recalculates from candidate raw content', async () => {
    const user = await seedUser('free');
    const monitor = await makeMonitor(user.userId);
    await env.DB.prepare(
      'UPDATE monitors SET verify_enabled = 1, verify_delay_seconds = 30 WHERE id = ?',
    )
      .bind(monitor.id)
      .run();

    const initialNow = Date.now() - 60_000;
    await runCheck(monitor.id, initialNow, '<p>Price old.</p><p>Noise line here.</p>');
    const initialBaseline = await currentBaselineSnapshot(monitor.id);
    expect(initialBaseline?.raw_content).toBe('Price old.\nNoise line here.');

    await runCheck(monitor.id, initialNow + 1000, '<p>Price updated.</p><p>Noise line here.</p>');
    const pending = await env.DB.prepare(
      "SELECT id, candidate_raw_content FROM change_candidates WHERE monitor_id = ? AND status = 'pending'",
    )
      .bind(monitor.id)
      .first<{ id: string; candidate_raw_content: string }>();
    expect(pending).not.toBeNull();
    expect(pending?.candidate_raw_content).toBe('Price updated.\nNoise line here.');
    const eventsBefore = await env.DB.prepare(
      'SELECT COUNT(*) AS total FROM events WHERE monitor_id = ?',
    )
      .bind(monitor.id)
      .first<{ total: number }>();
    expect(eventsBefore?.total).toBe(0);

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

    const snapshot = await currentBaselineSnapshot(monitor.id);
    expect(snapshot?.kind).toBe('baseline');
    expect(snapshot?.reason).toBe('noise_rule');
    expect(snapshot?.content).toBe('Price updated.');
    expect(snapshot?.raw_content).toBe(pending?.candidate_raw_content);
    expect(snapshot?.previous_snapshot_id).toBe(initialBaseline?.id);
    expect(snapshot?.content_hash).toBe(await sha256Hex('Price updated.'));
    expect(snapshot?.raw_content_hash).toBe(await sha256Hex(pending?.candidate_raw_content ?? ''));

    const updatedMonitor = await env.DB.prepare(
      'SELECT last_hash, last_raw_hash, baseline_snapshot_id FROM monitors WHERE id = ?',
    )
      .bind(monitor.id)
      .first<{ last_hash: string; last_raw_hash: string; baseline_snapshot_id: string }>();
    expect(updatedMonitor?.last_hash).toBe(await sha256Hex('Price updated.'));
    expect(updatedMonitor?.last_raw_hash).toBe(
      await sha256Hex(pending?.candidate_raw_content ?? ''),
    );
    expect(updatedMonitor?.baseline_snapshot_id).toBe(snapshot?.id);

    const resolved = await env.DB.prepare(
      'SELECT status, resolved_at FROM change_candidates WHERE id = ?',
    )
      .bind(pending?.id)
      .first<{ status: string; resolved_at: number | null }>();
    expect(resolved?.status).toBe('superseded');
    expect(resolved?.resolved_at).not.toBeNull();

    const eventsAfter = await env.DB.prepare(
      'SELECT COUNT(*) AS total FROM events WHERE monitor_id = ?',
    )
      .bind(monitor.id)
      .first<{ total: number }>();
    expect(eventsAfter?.total).toBe(0);

    const audit = await env.DB.prepare(
      "SELECT metadata FROM audit_logs WHERE target_id = ? AND action = 'monitor.noise_rule_recalculate' AND metadata LIKE ?",
    )
      .bind(monitor.id, `%${snapshot?.id ?? ''}%`)
      .first<{ metadata: string }>();
    const metadata = JSON.parse(audit?.metadata ?? '{}') as {
      source?: string;
      candidate_id?: string | null;
      snapshot_id?: string;
    };
    expect(metadata.source).toBe('pending_candidate');
    expect(metadata.candidate_id).toBe(pending?.id);
    expect(metadata.snapshot_id).toBe(snapshot?.id);

    await runCheck(monitor.id, Date.now() + 1000, '<p>Price updated.</p><p>Noise line here.</p>');
    const pendingAfter = await env.DB.prepare(
      "SELECT COUNT(*) AS total FROM change_candidates WHERE monitor_id = ? AND status = 'pending'",
    )
      .bind(monitor.id)
      .first<{ total: number }>();
    expect(pendingAfter?.total).toBe(0);
    const eventsAfterNextCheck = await env.DB.prepare(
      'SELECT COUNT(*) AS total FROM events WHERE monitor_id = ?',
    )
      .bind(monitor.id)
      .first<{ total: number }>();
    expect(eventsAfterNextCheck?.total).toBe(0);
  });

  it('FR-17 ignore without a pending candidate recalculates from the current baseline raw content', async () => {
    const user = await seedUser('free');
    const monitor = await makeMonitor(user.userId);
    await runCheck(monitor.id, Date.now() - 60_000, '<p>Price old.</p><p>Noise line here.</p>');
    const initialBaseline = await currentBaselineSnapshot(monitor.id);
    expect(initialBaseline?.raw_content).toBe('Price old.\nNoise line here.');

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

    const snapshot = await currentBaselineSnapshot(monitor.id);
    expect(snapshot?.kind).toBe('baseline');
    expect(snapshot?.reason).toBe('noise_rule');
    expect(snapshot?.content).toBe('Price old.');
    expect(snapshot?.raw_content).toBe(initialBaseline?.raw_content);
    expect(snapshot?.previous_snapshot_id).toBe(initialBaseline?.id);
    expect(snapshot?.content_hash).toBe(await sha256Hex('Price old.'));
    expect(snapshot?.raw_content_hash).toBe(await sha256Hex(initialBaseline?.raw_content ?? ''));

    const events = await env.DB.prepare('SELECT COUNT(*) AS total FROM events WHERE monitor_id = ?')
      .bind(monitor.id)
      .first<{ total: number }>();
    expect(events?.total).toBe(0);

    const audit = await env.DB.prepare(
      "SELECT metadata FROM audit_logs WHERE target_id = ? AND action = 'monitor.noise_rule_recalculate' AND metadata LIKE ?",
    )
      .bind(monitor.id, `%${snapshot?.id ?? ''}%`)
      .first<{ metadata: string }>();
    const metadata = JSON.parse(audit?.metadata ?? '{}') as {
      source?: string;
      candidate_id?: string | null;
    };
    expect(metadata.source).toBe('baseline');
    expect(metadata.candidate_id).toBeNull();
  });

  it('FR-17 normal rule CRUD keeps recalculating from the current baseline instead of candidates', async () => {
    const user = await seedUser('free');
    const monitor = await makeMonitor(user.userId);
    await env.DB.prepare(
      'UPDATE monitors SET verify_enabled = 1, verify_delay_seconds = 30 WHERE id = ?',
    )
      .bind(monitor.id)
      .run();
    const t0 = Date.now() - 120_000;
    await runCheck(monitor.id, t0, '<p>Price baseline.</p><p>Noise baseline line.</p>');
    const initialBaseline = await currentBaselineSnapshot(monitor.id);
    expect(initialBaseline?.raw_content).toBe('Price baseline.\nNoise baseline line.');

    await runCheck(monitor.id, t0 + 1000, '<p>Price candidate.</p><p>Noise candidate line.</p>');
    const pendingBeforeCreate = await env.DB.prepare(
      "SELECT id FROM change_candidates WHERE monitor_id = ? AND status = 'pending'",
    )
      .bind(monitor.id)
      .first<{ id: string }>();
    expect(pendingBeforeCreate).not.toBeNull();

    const createResponse = await app.request(
      `https://alertlark.test/api/v1/monitors/${monitor.id}/rules`,
      {
        method: 'POST',
        headers: { authorization: `Bearer ${user.apiKey}`, 'content-type': 'application/json' },
        body: JSON.stringify({ type: 'ignore_line_contains', pattern: 'Noise baseline line.' }),
      },
      makeEnv(),
    );
    expect(createResponse.status).toBe(201);
    const createdRule = (await createResponse.json()) as { data: { id: string } };

    const afterCreate = await currentBaselineSnapshot(monitor.id);
    expect(afterCreate?.reason).toBe('noise_rule');
    expect(afterCreate?.raw_content).toBe(initialBaseline?.raw_content);
    expect(afterCreate?.content).toBe('Price baseline.');
    expect(afterCreate?.previous_snapshot_id).toBe(initialBaseline?.id);
    const candidateAfterCreate = await env.DB.prepare(
      'SELECT status FROM change_candidates WHERE id = ?',
    )
      .bind(pendingBeforeCreate!.id)
      .first<{ status: string }>();
    expect(candidateAfterCreate?.status).toBe('superseded');

    await runCheck(monitor.id, t0 + 2000, '<p>Price candidate two.</p><p>Noise baseline line.</p>');
    const pendingBeforeUpdate = await env.DB.prepare(
      "SELECT id FROM change_candidates WHERE monitor_id = ? AND status = 'pending'",
    )
      .bind(monitor.id)
      .first<{ id: string }>();
    expect(pendingBeforeUpdate).not.toBeNull();

    const updateResponse = await app.request(
      `https://alertlark.test/api/v1/monitors/${monitor.id}/rules/${createdRule.data.id}`,
      {
        method: 'PATCH',
        headers: { authorization: `Bearer ${user.apiKey}`, 'content-type': 'application/json' },
        body: JSON.stringify({ pattern: 'Noise candidate line.' }),
      },
      makeEnv(),
    );
    expect(updateResponse.status).toBe(200);
    const afterUpdate = await currentBaselineSnapshot(monitor.id);
    expect(afterUpdate?.reason).toBe('noise_rule');
    expect(afterUpdate?.raw_content).toBe('Price baseline.\nNoise baseline line.');
    expect(afterUpdate?.content).toBe('Price baseline.\nNoise baseline line.');
    expect(afterUpdate?.previous_snapshot_id).toBe(afterCreate?.id);
    const candidateAfterUpdate = await env.DB.prepare(
      'SELECT status FROM change_candidates WHERE id = ?',
    )
      .bind(pendingBeforeUpdate!.id)
      .first<{ status: string }>();
    expect(candidateAfterUpdate?.status).toBe('superseded');

    await runCheck(
      monitor.id,
      t0 + 3000,
      '<p>Price candidate three.</p><p>Noise baseline line.</p>',
    );
    const pendingBeforeDelete = await env.DB.prepare(
      "SELECT id FROM change_candidates WHERE monitor_id = ? AND status = 'pending'",
    )
      .bind(monitor.id)
      .first<{ id: string }>();
    expect(pendingBeforeDelete).not.toBeNull();

    const deleteResponse = await app.request(
      `https://alertlark.test/api/v1/monitors/${monitor.id}/rules/${createdRule.data.id}`,
      {
        method: 'DELETE',
        headers: { authorization: `Bearer ${user.apiKey}` },
      },
      makeEnv(),
    );
    expect(deleteResponse.status).toBe(204);
    const afterDelete = await currentBaselineSnapshot(monitor.id);
    expect(afterDelete?.reason).toBe('noise_rule');
    expect(afterDelete?.raw_content).toBe('Price baseline.\nNoise baseline line.');
    expect(afterDelete?.content).toBe('Price baseline.\nNoise baseline line.');
    expect(afterDelete?.previous_snapshot_id).toBe(afterUpdate?.id);
    const candidateAfterDelete = await env.DB.prepare(
      'SELECT status FROM change_candidates WHERE id = ?',
    )
      .bind(pendingBeforeDelete!.id)
      .first<{ status: string }>();
    expect(candidateAfterDelete?.status).toBe('superseded');

    const recalculations = await env.DB.prepare(
      "SELECT metadata FROM audit_logs WHERE target_id = ? AND action = 'monitor.noise_rule_recalculate'",
    )
      .bind(monitor.id)
      .all<{ metadata: string }>();
    expect(recalculations.results).toHaveLength(3);
    for (const row of recalculations.results) {
      const metadata = JSON.parse(row.metadata) as {
        source?: string;
        candidate_id?: string | null;
      };
      expect(metadata.source).toBe('baseline');
      expect(metadata.candidate_id).toBeNull();
    }

    const events = await env.DB.prepare('SELECT COUNT(*) AS total FROM events WHERE monitor_id = ?')
      .bind(monitor.id)
      .first<{ total: number }>();
    expect(events?.total).toBe(0);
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

describe('P3 Noise Guard web preview and Ignore this change', () => {
  it('P3-01 previews the filtered candidate and ignores the pending change without change.detected', async () => {
    const user = await seedUser('free');
    const { monitor, pending } = await makeMonitorWithPendingCandidate(user.userId);
    expect(pending).not.toBeNull();
    const baselineBefore = await currentBaselineSnapshot(monitor.id);

    const detail = await app.request(
      `https://alertlark.test/app/monitors/${monitor.id}`,
      { headers: { cookie: user.cookie } },
      makeEnv(),
    );
    expect(detail.status).toBe(200);
    const detailHtml = await detail.text();
    expect(detailHtml).toContain('Pending candidate');
    expect(detailHtml).toContain('Price updated.');
    expect(detailHtml).toContain('Ignore this change');
    expect(detailHtml).toContain(`action="/app/monitors/${monitor.id}/ignore/preview"`);
    expect(detailHtml).toContain('for="ignore-text"');
    expect(detailHtml).toContain('maxlength="500"');
    expect(detailHtml).not.toContain('<script');

    const preview = await postWebForm(`/app/monitors/${monitor.id}/ignore/preview`, user.cookie, {
      text: 'Noise line here.',
    });
    expect(preview.status).toBe(200);
    const previewHtml = await preview.text();
    expect(previewHtml).toContain('Preview filtered text');
    expect(previewHtml).toContain('ignore_line_contains');
    expect(previewHtml).toContain(`action="/app/monitors/${monitor.id}/ignore"`);
    expect(previewHtml).toContain('name="text" value="Noise line here."');
    expect(previewHtml).toContain('1 line(s)');
    expect(previewHtml).not.toContain('<script');
    const filtered = previewHtml.match(/<pre[^>]*id="filtered-text"[^>]*>([\s\S]*?)<\/pre>/)?.[1];
    expect(filtered).toBe('Price updated.');

    const rulesAfterPreview = await env.DB.prepare(
      'SELECT COUNT(*) AS total FROM monitor_rules WHERE monitor_id = ?',
    )
      .bind(monitor.id)
      .first<{ total: number }>();
    expect(rulesAfterPreview?.total).toBe(0);
    const candidateAfterPreview = await env.DB.prepare(
      'SELECT status FROM change_candidates WHERE id = ?',
    )
      .bind(pending?.id)
      .first<{ status: string }>();
    expect(candidateAfterPreview?.status).toBe('pending');
    expect((await currentBaselineSnapshot(monitor.id))?.id).toBe(baselineBefore?.id);

    const confirm = await postWebForm(`/app/monitors/${monitor.id}/ignore`, user.cookie, {
      text: 'Noise line here.',
    });
    expect(confirm.status).toBe(303);
    expect(confirm.headers.get('location')).toBe(`/app/monitors/${monitor.id}?notice=ignore-ok`);

    const rules = await env.DB.prepare(
      'SELECT type, pattern, active, created_by_user_id FROM monitor_rules WHERE monitor_id = ?',
    )
      .bind(monitor.id)
      .all<{
        type: string;
        pattern: string;
        active: number;
        created_by_user_id: string;
      }>();
    expect(rules.results).toHaveLength(1);
    expect(rules.results[0]).toEqual({
      type: 'ignore_line_contains',
      pattern: 'Noise line here.',
      active: 1,
      created_by_user_id: user.userId,
    });

    const snapshot = await currentBaselineSnapshot(monitor.id);
    expect(snapshot?.kind).toBe('baseline');
    expect(snapshot?.reason).toBe('noise_rule');
    expect(snapshot?.content).toBe('Price updated.');
    expect(snapshot?.raw_content).toBe(pending?.candidate_raw_content);
    expect(snapshot?.previous_snapshot_id).toBe(baselineBefore?.id);
    expect(snapshot?.content_hash).toBe(await sha256Hex('Price updated.'));

    const resolved = await env.DB.prepare(
      'SELECT status, resolved_at FROM change_candidates WHERE id = ?',
    )
      .bind(pending?.id)
      .first<{ status: string; resolved_at: number | null }>();
    expect(resolved?.status).toBe('superseded');
    expect(resolved?.resolved_at).not.toBeNull();

    const events = await env.DB.prepare(
      "SELECT COUNT(*) AS total FROM events WHERE monitor_id = ? AND type = 'change.detected'",
    )
      .bind(monitor.id)
      .first<{ total: number }>();
    expect(events?.total).toBe(0);

    const after = await app.request(
      `https://alertlark.test/app/monitors/${monitor.id}?notice=ignore-ok`,
      { headers: { cookie: user.cookie } },
      makeEnv(),
    );
    expect(after.status).toBe(200);
    const afterHtml = await after.text();
    expect(afterHtml).toContain('Rule saved. Baseline adjusted without an alert.');
    expect(afterHtml).toContain('Noise line here.');
    expect(afterHtml).not.toContain('Pending candidate');

    const duplicatePreview = await postWebForm(
      `/app/monitors/${monitor.id}/ignore/preview`,
      user.cookie,
      { text: 'Noise line here.' },
    );
    expect(duplicatePreview.status).toBe(400);
    expect(await duplicatePreview.text()).toContain('This rule already exists.');
  });

  it('P3-02 isolates preview and ignore by user_id', async () => {
    const owner = await seedUser('free');
    const other = await seedUser('free');
    const { monitor, pending } = await makeMonitorWithPendingCandidate(owner.userId);
    const baselineBefore = await currentBaselineSnapshot(monitor.id);

    const preview = await postWebForm(`/app/monitors/${monitor.id}/ignore/preview`, other.cookie, {
      text: 'Noise line here.',
    });
    expect(preview.status).toBe(404);

    const confirm = await postWebForm(`/app/monitors/${monitor.id}/ignore`, other.cookie, {
      text: 'Noise line here.',
    });
    expect(confirm.status).toBe(404);

    const rulePreview = await postWebForm(
      `/app/monitors/${monitor.id}/rules/preview`,
      other.cookie,
      { type: 'ignore_line_contains', pattern: 'Noise line here.' },
    );
    expect(rulePreview.status).toBe(404);

    const rules = await env.DB.prepare(
      'SELECT COUNT(*) AS total FROM monitor_rules WHERE monitor_id = ?',
    )
      .bind(monitor.id)
      .first<{ total: number }>();
    expect(rules?.total).toBe(0);
    const candidate = await env.DB.prepare('SELECT status FROM change_candidates WHERE id = ?')
      .bind(pending?.id)
      .first<{ status: string }>();
    expect(candidate?.status).toBe('pending');
    expect((await currentBaselineSnapshot(monitor.id))?.id).toBe(baselineBefore?.id);

    const unauthenticated = await postWebForm(`/app/monitors/${monitor.id}/ignore`, undefined, {
      text: 'Noise line here.',
    });
    expect(unauthenticated.status).toBe(302);
    expect(unauthenticated.headers.get('location')).toBe('/');
  });

  it('P3-03 blocks cross-site preview and ignore requests with CSRF protection', async () => {
    const user = await seedUser('free');
    const { monitor, pending } = await makeMonitorWithPendingCandidate(user.userId);

    const crossOriginPreview = await postWebForm(
      `/app/monitors/${monitor.id}/ignore/preview`,
      user.cookie,
      { text: 'Noise line here.' },
      { origin: 'https://evil.example' },
    );
    expect(crossOriginPreview.status).toBe(403);
    expect(await crossOriginPreview.text()).toContain('Cross-site request blocked.');

    const crossSiteConfirm = await postWebForm(
      `/app/monitors/${monitor.id}/ignore`,
      user.cookie,
      { text: 'Noise line here.' },
      { 'sec-fetch-site': 'cross-site' },
    );
    expect(crossSiteConfirm.status).toBe(403);
    expect(await crossSiteConfirm.text()).toContain('Cross-site request blocked.');

    const rules = await env.DB.prepare(
      'SELECT COUNT(*) AS total FROM monitor_rules WHERE monitor_id = ?',
    )
      .bind(monitor.id)
      .first<{ total: number }>();
    expect(rules?.total).toBe(0);
    const candidate = await env.DB.prepare('SELECT status FROM change_candidates WHERE id = ?')
      .bind(pending?.id)
      .first<{ status: string }>();
    expect(candidate?.status).toBe('pending');
  });

  it('P3-04 enforces the limit of 20 active rules in preview and confirmation', async () => {
    const user = await seedUser('free');
    const { monitor, pending } = await makeMonitorWithPendingCandidate(user.userId);
    const now = Date.now();
    for (let i = 0; i < 20; i += 1) {
      await env.DB.prepare(
        `INSERT INTO monitor_rules (
           id, monitor_id, type, pattern, active, created_from_event_id,
           created_by_user_id, created_at, updated_at
         ) VALUES (?, ?, 'ignore_line_contains', ?, 1, NULL, ?, ?, ?)`,
      )
        .bind(
          `rule_${crypto.randomUUID()}`,
          monitor.id,
          `Existing line ${i}`,
          user.userId,
          now + i,
          now + i,
        )
        .run();
    }

    const preview = await postWebForm(`/app/monitors/${monitor.id}/ignore/preview`, user.cookie, {
      text: 'Noise line here.',
    });
    expect(preview.status).toBe(400);
    expect(await preview.text()).toContain('20 active rules');

    const confirm = await postWebForm(`/app/monitors/${monitor.id}/ignore`, user.cookie, {
      text: 'Noise line here.',
    });
    expect(confirm.status).toBe(400);
    expect(await confirm.text()).toContain('20 active rules');

    const rules = await env.DB.prepare(
      'SELECT COUNT(*) AS total FROM monitor_rules WHERE monitor_id = ? AND active = 1',
    )
      .bind(monitor.id)
      .first<{ total: number }>();
    expect(rules?.total).toBe(20);
    const candidate = await env.DB.prepare('SELECT status FROM change_candidates WHERE id = ?')
      .bind(pending?.id)
      .first<{ status: string }>();
    expect(candidate?.status).toBe('pending');
  });

  it('P3-05 validates web rule input and anti-ReDoS patterns before preview or save', async () => {
    const user = await seedUser('free');
    const { monitor } = await makeMonitorWithPendingCandidate(user.userId);

    const empty = await postWebForm(`/app/monitors/${monitor.id}/ignore/preview`, user.cookie, {
      text: '   ',
    });
    expect(empty.status).toBe(400);
    expect(await empty.text()).toContain('Pattern is required.');

    const dangerousPreview = await postWebForm(
      `/app/monitors/${monitor.id}/rules/preview`,
      user.cookie,
      { type: 'ignore_regex', pattern: '(a+)+$' },
    );
    expect(dangerousPreview.status).toBe(400);
    expect(await dangerousPreview.text()).toContain('dangerous or unsupported construct');

    const dangerousCreate = await postWebForm(`/app/monitors/${monitor.id}/rules`, user.cookie, {
      type: 'ignore_regex',
      pattern: '(a+)+$',
    });
    expect(dangerousCreate.status).toBe(400);
    expect(await dangerousCreate.text()).toContain('dangerous or unsupported construct');

    const rules = await env.DB.prepare(
      'SELECT COUNT(*) AS total FROM monitor_rules WHERE monitor_id = ?',
    )
      .bind(monitor.id)
      .first<{ total: number }>();
    expect(rules?.total).toBe(0);
  });

  it('P3-06 previews a general Noise Guard rule against the current baseline text', async () => {
    const user = await seedUser('free');
    const { monitor } = await makeMonitorWithPendingCandidate(user.userId);

    const preview = await postWebForm(`/app/monitors/${monitor.id}/rules/preview`, user.cookie, {
      type: 'ignore_line_contains',
      pattern: 'Noise line here.',
    });
    expect(preview.status).toBe(200);
    const html = await preview.text();
    expect(html).toContain('Preview filtered text');
    expect(html).toContain('current baseline');
    expect(html).toContain(`action="/app/monitors/${monitor.id}/rules"`);
    expect(html).toContain('name="type" value="ignore_line_contains"');
    expect(html).toContain('name="pattern" value="Noise line here."');
    expect(html).not.toContain('<script');
    const filtered = html.match(/<pre[^>]*id="filtered-text"[^>]*>([\s\S]*?)<\/pre>/)?.[1];
    expect(filtered).toBe('Price old.');

    const rules = await env.DB.prepare(
      'SELECT COUNT(*) AS total FROM monitor_rules WHERE monitor_id = ?',
    )
      .bind(monitor.id)
      .first<{ total: number }>();
    expect(rules?.total).toBe(0);
  });

  it('P3-07 shows a stable error when there is no pending candidate to preview', async () => {
    const user = await seedUser('free');
    const monitor = await makeMonitor(user.userId);

    const preview = await postWebForm(`/app/monitors/${monitor.id}/ignore/preview`, user.cookie, {
      text: 'Noise line here.',
    });
    expect(preview.status).toBe(400);
    expect(await preview.text()).toContain('There is no pending change to preview');

    const rulePreview = await postWebForm(
      `/app/monitors/${monitor.id}/rules/preview`,
      user.cookie,
      { type: 'ignore_line_contains', pattern: 'Noise line here.' },
    );
    expect(rulePreview.status).toBe(400);
    expect(await rulePreview.text()).toContain('There is no baseline text to preview yet');
  });
});

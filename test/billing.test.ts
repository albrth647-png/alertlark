import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { createMonitor } from '../src/modules/monitors/service';
import { sha256Hex } from '../src/modules/auth/tokens';
import { SESSION_COOKIE } from '../src/modules/auth/session';
import { expirePlans, purgeExpiredData } from '../src/modules/billing/service';
import type { Env } from '../src/modules/shared/env';

function makeEnv(overrides: Partial<Env> = {}): Env {
  return {
    DB: env.DB,
    GITHUB_CLIENT_ID: 'test-client-id',
    GITHUB_CLIENT_SECRET: 'test-client-secret',
    APP_URL: 'https://alertlark.test',
    BETA_MODE: 'false',
    ADMIN_TOKEN: 'admin-secret',
    PAYMENTS_ENABLED: 'true',
    ...overrides,
  };
}

interface SeededUser {
  userId: string;
  cookie: string;
  apiKey: string;
  plan: string;
}

async function seedUser(plan = 'starter'): Promise<SeededUser> {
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
  return { userId, cookie: `${SESSION_COOKIE}=${token}`, apiKey: keyBody.data.key, plan };
}

const app = createApp();

beforeEach(async () => {
  await env.DB.prepare('DELETE FROM audit_logs').run();
  await env.DB.prepare('DELETE FROM orders').run();
  await env.DB.prepare('DELETE FROM evidence_reports').run();
  await env.DB.prepare('DELETE FROM webhook_deliveries').run();
  await env.DB.prepare('DELETE FROM event_feedback').run();
  await env.DB.prepare('DELETE FROM events').run();
  await env.DB.prepare('DELETE FROM change_candidates').run();
  await env.DB.prepare('DELETE FROM monitor_rules').run();
  await env.DB.prepare('DELETE FROM monitor_daily_stats').run();
  await env.DB.prepare('DELETE FROM snapshots').run();
  await env.DB.prepare('DELETE FROM monitors').run();
  await env.DB.prepare('DELETE FROM api_keys').run();
  await env.DB.prepare('DELETE FROM sessions').run();
  await env.DB.prepare('DELETE FROM users').run();
});

describe('BILL-01 payments disabled', () => {
  it('BILL-01 hides billing when payments disabled', async () => {
    const user = await seedUser('free');
    const response = await app.request(
      'https://alertlark.test/app/billing',
      { headers: { cookie: user.cookie } },
      makeEnv({ PAYMENTS_ENABLED: 'false' }),
    );
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain('Payments are disabled');
    // create order should fail
    const create = await app.request(
      'https://alertlark.test/app/billing',
      {
        method: 'POST',
        headers: { cookie: user.cookie, 'content-type': 'application/x-www-form-urlencoded' },
        body: 'plan=starter',
      },
      makeEnv({ PAYMENTS_ENABLED: 'false' }),
    );
    expect(create.status).toBe(400);
  });
});

describe('BILL-02 and BILL-03 create order', () => {
  it('BILL-02 creates a pending order', async () => {
    const user = await seedUser('free');
    const response = await app.request(
      'https://alertlark.test/app/billing',
      {
        method: 'POST',
        headers: { cookie: user.cookie, 'content-type': 'application/x-www-form-urlencoded' },
        body: 'plan=starter',
      },
      makeEnv(),
    );
    expect(response.status).toBe(303);
    const row = await env.DB.prepare(
      'SELECT status, plan, amount_usd_cents, checkout_url FROM orders WHERE user_id = ?',
    )
      .bind(user.userId)
      .first<{ status: string; plan: string; amount_usd_cents: number; checkout_url: string }>();
    expect(row?.status).toBe('pending');
    expect(row?.plan).toBe('starter');
    expect(row?.amount_usd_cents).toBe(1900);
    expect(row?.checkout_url).toContain('/checkout/');
  });

  it('BILL-03 billing page shows checkout link', async () => {
    const user = await seedUser('free');
    await app.request(
      'https://alertlark.test/app/billing',
      {
        method: 'POST',
        headers: { cookie: user.cookie, 'content-type': 'application/x-www-form-urlencoded' },
        body: 'plan=starter',
      },
      makeEnv(),
    );
    const response = await app.request(
      'https://alertlark.test/app/billing',
      { headers: { cookie: user.cookie } },
      makeEnv(),
    );
    const html = await response.text();
    expect(html).toContain('Open checkout');
  });
});

describe('BILL-04 and BILL-05 activation', () => {
  it('BILL-04 activates an order', async () => {
    const user = await seedUser('free');
    await app.request(
      'https://alertlark.test/app/billing',
      {
        method: 'POST',
        headers: { cookie: user.cookie, 'content-type': 'application/x-www-form-urlencoded' },
        body: 'plan=starter',
      },
      makeEnv(),
    );
    const order = await env.DB.prepare('SELECT id FROM orders WHERE user_id = ?')
      .bind(user.userId)
      .first<{ id: string }>();
    const response = await app.request(
      `https://alertlark.test/api/v1/admin/orders/${order!.id}/activate`,
      {
        method: 'POST',
        headers: { 'x-admin-token': 'admin-secret', 'content-type': 'application/json' },
        body: JSON.stringify({ tx_hash: '0xabc' }),
      },
      makeEnv(),
    );
    expect(response.status).toBe(200);
    const plan = await env.DB.prepare('SELECT plan, plan_expires_at FROM users WHERE id = ?')
      .bind(user.userId)
      .first<{ plan: string; plan_expires_at: number }>();
    expect(plan?.plan).toBe('starter');
    expect(plan?.plan_expires_at).toBeGreaterThan(Date.now());
  });

  it('BILL-05 rejects double activation', async () => {
    const user = await seedUser('free');
    await app.request(
      'https://alertlark.test/app/billing',
      {
        method: 'POST',
        headers: { cookie: user.cookie, 'content-type': 'application/x-www-form-urlencoded' },
        body: 'plan=starter',
      },
      makeEnv(),
    );
    const order = await env.DB.prepare('SELECT id FROM orders WHERE user_id = ?')
      .bind(user.userId)
      .first<{ id: string }>();
    await app.request(
      `https://alertlark.test/api/v1/admin/orders/${order!.id}/activate`,
      {
        method: 'POST',
        headers: { 'x-admin-token': 'admin-secret', 'content-type': 'application/json' },
        body: JSON.stringify({ tx_hash: '0xabc' }),
      },
      makeEnv(),
    );
    const second = await app.request(
      `https://alertlark.test/api/v1/admin/orders/${order!.id}/activate`,
      {
        method: 'POST',
        headers: { 'x-admin-token': 'admin-secret', 'content-type': 'application/json' },
        body: JSON.stringify({ tx_hash: '0xdef' }),
      },
      makeEnv(),
    );
    expect(second.status).toBe(409);
  });
});

describe('BILL-06 expiry', () => {
  it('BILL-06 expires plan and pauses monitors', async () => {
    const user = await seedUser('starter');
    // create 3 monitors
    for (let i = 0; i < 3; i += 1) {
      await createMonitor(
        env.DB,
        user.userId,
        'starter',
        {
          name: `M${i}`,
          url: 'https://example.com/page',
          selector: null,
          client_label: null,
          interval_minutes: 60,
          webhook_url: 'https://hooks.example/alertlark',
          verify_enabled: 0,
          verify_delay_seconds: 30,
        },
        Date.now(),
      );
    }
    await env.DB.prepare('UPDATE users SET plan_expires_at = ? WHERE id = ?')
      .bind(Date.now() - 1000, user.userId)
      .run();
    const result = await expirePlans(env.DB, Date.now());
    expect(result.expiredUsers).toBe(1);
    const plan = await env.DB.prepare('SELECT plan FROM users WHERE id = ?')
      .bind(user.userId)
      .first<{ plan: string }>();
    expect(plan?.plan).toBe('free');
    const active = await env.DB.prepare(
      'SELECT COUNT(*) AS c FROM monitors WHERE user_id = ? AND active = 1',
    )
      .bind(user.userId)
      .first<{ c: number }>();
    expect(active?.c).toBe(2);
  });
});

describe('BILL-07 and BILL-08 purge', () => {
  it('BILL-07 purges old events', async () => {
    const user = await seedUser('free');
    const monitor = await createMonitor(
      env.DB,
      user.userId,
      'free',
      {
        name: 'M',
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
    const old = Date.now() - 30 * 24 * 60 * 60 * 1000;
    await env.DB.prepare(
      "INSERT INTO events (id, monitor_id, type, diff, status, attempts, created_at) VALUES (?, ?, 'change.detected', 'x', 'delivered', 0, ?)",
    )
      .bind(`evt_${crypto.randomUUID()}`, monitor.id, old)
      .run();
    await purgeExpiredData(env.DB, Date.now());
    const count = await env.DB.prepare('SELECT COUNT(*) AS c FROM events WHERE monitor_id = ?')
      .bind(monitor.id)
      .first<{ c: number }>();
    expect(count?.c).toBe(0);
  });

  it('BILL-08 preserves baseline snapshot', async () => {
    const user = await seedUser('free');
    const now = Date.now();
    const monitor = await createMonitor(
      env.DB,
      user.userId,
      'free',
      {
        name: 'M',
        url: 'https://example.com/page',
        selector: null,
        client_label: null,
        interval_minutes: 360,
        webhook_url: 'https://hooks.example/alertlark',
        verify_enabled: 0,
        verify_delay_seconds: 30,
      },
      now,
    );
    const old = now - 30 * 24 * 60 * 60 * 1000;
    const snapId = `snap_${crypto.randomUUID()}`;
    await env.DB.prepare(
      "INSERT INTO snapshots (id, monitor_id, kind, reason, content, content_hash, raw_content, raw_content_hash, captured_at) VALUES (?, ?, 'baseline', 'initial', 'x', 'h', 'x', 'h', ?)",
    )
      .bind(snapId, monitor.id, old)
      .run();
    await env.DB.prepare('UPDATE monitors SET baseline_snapshot_id = ? WHERE id = ?')
      .bind(snapId, monitor.id)
      .run();
    await purgeExpiredData(env.DB, now);
    const row = await env.DB.prepare('SELECT id FROM snapshots WHERE id = ?')
      .bind(snapId)
      .first<{ id: string }>();
    expect(row?.id).toBe(snapId);
  });
});

describe('BILL-09 playbooks', () => {
  it('BILL-09 lists playbooks', async () => {
    const user = await seedUser('free');
    const response = await app.request(
      'https://alertlark.test/app/playbooks',
      { headers: { cookie: user.cookie } },
      makeEnv(),
    );
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain('Starter playbooks');
    expect(html).toContain('Client Critical Pages');
  });
});

describe('BILL-10 retention alignment', () => {
  it('BILL-10 purges resolved candidates after 7 days and keeps recent ones', async () => {
    const user = await seedUser('free');
    const monitor = await createMonitor(
      env.DB,
      user.userId,
      'free',
      {
        name: 'Retention',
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
    const now = Date.now();
    const oldCreated = now - 30 * 24 * 60 * 60 * 1000;
    const oldResolved = now - 8 * 24 * 60 * 60 * 1000;
    const recentResolved = now - 2 * 24 * 60 * 60 * 1000;
    const insertCandidate = async (id: string, resolvedAt: number) => {
      await env.DB.prepare(
        `INSERT INTO change_candidates (
           id, monitor_id, candidate_content, candidate_hash, candidate_raw_content,
           candidate_raw_hash, diff, detected_at, verify_after, status, verify_attempts,
           resolved_at, created_at
         ) VALUES (?, ?, 'a', 'h', 'a', 'h', 'd', ?, ?, 'transient', 1, ?, ?)`,
      )
        .bind(id, monitor.id, oldCreated, oldCreated, resolvedAt, oldCreated)
        .run();
    };
    await insertCandidate('cand_old', oldResolved);
    await insertCandidate('cand_recent', recentResolved);
    await purgeExpiredData(env.DB, now);
    const rows = await env.DB.prepare(
      'SELECT id FROM change_candidates WHERE monitor_id = ? ORDER BY id',
    )
      .bind(monitor.id)
      .all<{ id: string }>();
    expect(rows.results.map((row) => row.id)).toEqual(['cand_recent']);
  });

  it('BILL-10 applies session, API key and waitlist retention windows', async () => {
    const user = await seedUser('free');
    const now = Date.now();
    const day = 24 * 60 * 60 * 1000;
    const userId = user.userId;
    const insertSession = async (id: string, expiresAt: number, revokedAt: number | null) => {
      await env.DB.prepare(
        'INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at, revoked_at) VALUES (?, ?, ?, ?, ?, ?)',
      )
        .bind(id, userId, `hash_${id}`, expiresAt, now - 40 * day, revokedAt)
        .run();
    };
    await insertSession('ses_expired_recent', now - 2 * day, null);
    await insertSession('ses_revoked_old', now + day, now - 8 * day);
    await env.DB.prepare(
      'INSERT INTO api_keys (id, user_id, prefix, key_hash, label, created_at, revoked_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    )
      .bind(
        'key_revoked_recent',
        userId,
        'al_live_',
        `kh_${crypto.randomUUID()}`,
        null,
        now - 40 * day,
        now - 10 * day,
      )
      .run();
    await env.DB.prepare(
      'INSERT INTO api_keys (id, user_id, prefix, key_hash, label, created_at, revoked_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    )
      .bind(
        'key_revoked_old',
        userId,
        'al_live_',
        `kh_${crypto.randomUUID()}`,
        null,
        now - 50 * day,
        now - 31 * day,
      )
      .run();
    await env.DB.prepare(
      'INSERT INTO waitlist (id, email, role, main_pain, willingness_to_pay, consent_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    )
      .bind(
        `wl_${crypto.randomUUID()}`,
        `old_${crypto.randomUUID()}@example.com`,
        'agency',
        'pain',
        '$19',
        now - 100 * day,
        now - 100 * day,
      )
      .run();
    await env.DB.prepare(
      'INSERT INTO waitlist (id, email, role, main_pain, willingness_to_pay, consent_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    )
      .bind(
        `wl_${crypto.randomUUID()}`,
        `new_${crypto.randomUUID()}@example.com`,
        'agency',
        'pain',
        '$19',
        now - day,
        now - day,
      )
      .run();

    await purgeExpiredData(env.DB, now);

    const sessions = await env.DB.prepare('SELECT id FROM sessions WHERE user_id = ? ORDER BY id')
      .bind(userId)
      .all<{ id: string }>();
    expect(sessions.results.map((row) => row.id)).toContain('ses_expired_recent');
    expect(sessions.results.map((row) => row.id)).not.toContain('ses_revoked_old');

    const keys = await env.DB.prepare('SELECT id FROM api_keys WHERE user_id = ? ORDER BY id')
      .bind(userId)
      .all<{ id: string }>();
    expect(keys.results.map((row) => row.id)).toContain('key_revoked_recent');
    expect(keys.results.map((row) => row.id)).not.toContain('key_revoked_old');

    const waitlist = await env.DB.prepare('SELECT COUNT(*) AS c FROM waitlist WHERE created_at < ?')
      .bind(now - 95 * day)
      .first<{ c: number }>();
    expect(waitlist?.c).toBe(0);
  });
});

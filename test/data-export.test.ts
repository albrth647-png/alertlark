import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { createApiKey } from '../src/modules/auth/api-keys';
import { SESSION_COOKIE } from '../src/modules/auth/session';
import { sha256Hex } from '../src/modules/shared/tokens';
import {
  buildDataExport,
  serializeDataExport,
  type DataExportResult,
} from '../src/modules/account/data-export';
import { DomainError } from '../src/modules/shared/errors';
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

const app = createApp();

interface SeededUser {
  userId: string;
  email: string;
  cookie: string;
  sessionToken: string;
  sessionTokenHash: string;
}

async function seedUser(plan: 'free' | 'starter' | 'pro' = 'starter'): Promise<SeededUser> {
  const userId = `usr_${crypto.randomUUID()}`;
  const suffix = crypto.randomUUID().slice(0, 8);
  const email = `export_${suffix}@example.com`;
  const now = Date.now();
  await env.DB.prepare(
    'INSERT INTO users (id, github_id, github_login, email, plan, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
  )
    .bind(userId, `gh_${suffix}`, `export_${suffix}`, email, plan, now, now)
    .run();
  const sessionToken = `token_${crypto.randomUUID()}`;
  const sessionTokenHash = await sha256Hex(sessionToken);
  await env.DB.prepare(
    'INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)',
  )
    .bind(`ses_${crypto.randomUUID()}`, userId, sessionTokenHash, now + 86400000, now)
    .run();
  return {
    userId,
    email,
    cookie: `${SESSION_COOKIE}=${sessionToken}`,
    sessionToken,
    sessionTokenHash,
  };
}

async function seedMonitor(
  userId: string,
  overrides: {
    name?: string;
    webhookSecret?: string;
    webhookSecretPrevious?: string | null;
  } = {},
): Promise<string> {
  const id = `mon_${crypto.randomUUID()}`;
  const now = Date.now();
  await env.DB.prepare(
    `INSERT INTO monitors (
       id, user_id, name, url, interval_minutes, webhook_url, webhook_secret,
       webhook_secret_previous, verify_enabled, verify_delay_seconds, active,
       health_status, created_at, updated_at, next_check_at, client_label
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      id,
      userId,
      overrides.name ?? 'Pricing',
      'https://example.com/pricing',
      360,
      'https://hooks.example/alertlark',
      overrides.webhookSecret ?? 'SUPERSECRET_WEBHOOK_9f3',
      overrides.webhookSecretPrevious === undefined
        ? 'SUPERSECRET_WEBHOOK_PREV_9f3'
        : overrides.webhookSecretPrevious,
      1,
      60,
      1,
      'healthy',
      now,
      now,
      now + 60000,
      'Client',
    )
    .run();
  return id;
}

async function seedEvent(
  monitorId: string,
  overrides: {
    id?: string;
    diff?: string;
    createdAt?: number;
    type?: string;
    status?: string;
  } = {},
): Promise<string> {
  const id = overrides.id ?? `evt_${crypto.randomUUID()}`;
  await env.DB.prepare(
    `INSERT INTO events (
       id, monitor_id, type, diff, details, status, attempts, replay_count, created_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      id,
      monitorId,
      overrides.type ?? 'change.detected',
      overrides.diff ?? 'price changed',
      '{"source":"test"}',
      overrides.status ?? 'delivered',
      1,
      0,
      overrides.createdAt ?? Date.now(),
    )
    .run();
  return id;
}

async function seedSecretData(user: SeededUser): Promise<{
  monitorId: string;
  eventId: string;
  oldEventId: string;
  secretValues: string[];
}> {
  const now = Date.now();
  const monitorId = await seedMonitor(user.userId);
  const eventId = await seedEvent(monitorId, { diff: 'price 10 -> 12' });
  const oldEventId = await seedEvent(monitorId, {
    diff: 'old price 8 -> 10',
    createdAt: now - 9 * 24 * 60 * 60 * 1000,
  });

  await env.DB.prepare(
    `INSERT INTO monitor_rules (id, monitor_id, type, pattern, active, created_by_user_id, created_at, updated_at)
     VALUES (?, ?, 'ignore_line_contains', 'Last updated', 1, ?, ?, ?)`,
  )
    .bind(`rule_${crypto.randomUUID()}`, monitorId, user.userId, now, now)
    .run();

  await env.DB.prepare(
    `INSERT INTO event_feedback (id, event_id, user_id, verdict, created_at, updated_at)
     VALUES (?, ?, ?, 'useful', ?, ?)`,
  )
    .bind(`fb_${crypto.randomUUID()}`, eventId, user.userId, now, now)
    .run();

  await env.DB.prepare(
    `INSERT INTO review_queue (id, monitor_id, event_id, user_id, status, created_at)
     VALUES (?, ?, ?, ?, 'pending', ?)`,
  )
    .bind(`rq_${crypto.randomUUID()}`, monitorId, eventId, user.userId, now)
    .run();

  await env.DB.prepare(
    `INSERT INTO maintenance_windows (id, monitor_id, user_id, starts_at, ends_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  )
    .bind(`mw_${crypto.randomUUID()}`, monitorId, user.userId, now, now + 60000, now)
    .run();

  await env.DB.prepare(
    `INSERT INTO client_brands (user_id, client_label, display_name, color, created_at, updated_at)
     VALUES (?, 'Client', 'Client Brand', '#22c55e', ?, ?)`,
  )
    .bind(user.userId, now, now)
    .run();

  await env.DB.prepare(
    `INSERT INTO monitor_daily_stats (monitor_id, day_start_at, checks_total, updated_at)
     VALUES (?, ?, 3, ?)`,
  )
    .bind(monitorId, Math.floor(now / 86400000) * 86400000, now)
    .run();

  await env.DB.prepare(
    `INSERT INTO webhook_deliveries (id, event_id, monitor_id, kind, attempt, outcome, attempted_at)
     VALUES (?, ?, ?, 'event', 1, 'delivered', ?)`,
  )
    .bind(`whd_${crypto.randomUUID()}`, eventId, monitorId, now)
    .run();

  await env.DB.prepare(
    `INSERT INTO cluster_suppressions (user_id, cluster_id, created_at) VALUES (?, ?, ?)`,
  )
    .bind(user.userId, 'cluster_abc', now)
    .run();

  const reportTokenHash = 'c'.repeat(64);
  await env.DB.prepare(
    `INSERT INTO evidence_reports (
       id, user_id, title, client_label, period_start, period_end, monitor_ids, payload,
       token_hash, expires_at, created_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      `rep_${crypto.randomUUID()}`,
      user.userId,
      'Monthly report',
      'Client',
      now - 86400000,
      now,
      JSON.stringify([monitorId]),
      JSON.stringify({ summary: 'ok' }),
      reportTokenHash,
      now + 86400000,
      now,
    )
    .run();

  const accessEnc = 'v1:SUPERSECRET_ACCESS_ENC_9f3';
  const refreshEnc = 'v1:SUPERSECRET_REFRESH_ENC_9f3';
  const clientEnc = 'v1:SUPERSECRET_CLIENT_ENC_9f3';
  const connectionId = `conn_${crypto.randomUUID()}`;
  await env.DB.prepare(
    `INSERT INTO connections (
       id, user_id, provider, auth_type, external_account_id, display_name, scopes, status,
       access_token_enc, refresh_token_enc, token_key_version, created_at, updated_at
     ) VALUES (?, ?, 'google_workspace', 'oauth', 'acct_123', 'Google', 'drive.readonly', 'active',
       ?, ?, 1, ?, ?)`,
  )
    .bind(connectionId, user.userId, accessEnc, refreshEnc, now, now)
    .run();
  const customConnectionId = `conn_${crypto.randomUUID()}`;
  await env.DB.prepare(
    `INSERT INTO connections (
       id, user_id, provider, auth_type, display_name, client_id, client_secret_enc,
       config_json, status, created_at, updated_at
     ) VALUES (?, ?, 'custom_oauth', 'custom_oauth', 'Custom', 'client-id-public',
       ?, '{"endpoint":"https://example.com"}', 'active', ?, ?)`,
  )
    .bind(customConnectionId, user.userId, clientEnc, now, now)
    .run();
  await env.DB.prepare(
    `INSERT INTO connector_usage_daily (
       connection_id, day_start_at, provider, api_calls, api_errors, updated_at
     ) VALUES (?, ?, 'google_workspace', 4, 1, ?)`,
  )
    .bind(connectionId, Math.floor(now / 86400000) * 86400000, now)
    .run();

  const pkceEnc = 'v1:SUPERSECRET_PKCE_9f3';
  const stateHash = 'd'.repeat(64);
  await env.DB.prepare(
    `INSERT INTO oauth_connection_states (
       state_hash, user_id, provider, auth_type, pkce_verifier_enc, return_to,
       expires_at, created_at
     ) VALUES (?, ?, 'google_workspace', 'oauth', ?, '/app/connections', ?, ?)`,
  )
    .bind(stateHash, user.userId, pkceEnc, now + 600000, now)
    .run();

  const ipnToken = 'SUPERSECRET_IPN_TOKEN_9f3';
  await env.DB.prepare(
    `INSERT INTO orders (
       id, user_id, plan, amount_usd_cents, provider, provider_order_id, checkout_url,
       status, created_at, ipn_token
     ) VALUES (?, ?, 'starter', 1900, 'paygate.to', ?, 'https://checkout.example/pay', 'pending', ?, ?)`,
  )
    .bind(`ord_${crypto.randomUUID()}`, user.userId, `po_${crypto.randomUUID()}`, now, ipnToken)
    .run();

  const feedTokenHash = 'e'.repeat(64);
  await env.DB.prepare(
    `INSERT INTO change_feed_tokens (id, user_id, label, client_label, token_hash, expires_at, created_at)
     VALUES (?, ?, 'workspace', 'Client', ?, ?, ?)`,
  )
    .bind(
      `feed_${crypto.randomUUID().slice(0, 8)}`,
      user.userId,
      feedTokenHash,
      now + 86400000,
      now,
    )
    .run();

  const exportTokenHash = 'f'.repeat(64);
  await env.DB.prepare(
    `INSERT INTO export_tokens (id, user_id, monitor_id, token_hash, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      `export_${crypto.randomUUID().slice(0, 8)}`,
      user.userId,
      monitorId,
      exportTokenHash,
      now + 86400000,
      now,
    )
    .run();

  await env.DB.prepare(
    `INSERT INTO waitlist (id, email, role, main_pain, willingness_to_pay, consent_at, created_at)
     VALUES (?, ?, 'agency', 'pain', '$19', ?, ?)`,
  )
    .bind(`wl_${crypto.randomUUID()}`, user.email, now, now)
    .run();

  await env.DB.prepare(
    `INSERT INTO audit_logs (id, actor_user_id, actor_type, action, target_type, target_id, metadata, created_at)
     VALUES (?, ?, 'user', 'monitor.create', 'monitor', ?, '{"name":"Pricing"}', ?)`,
  )
    .bind(`aud_${crypto.randomUUID()}`, user.userId, monitorId, now)
    .run();

  return {
    monitorId,
    eventId,
    oldEventId,
    secretValues: [
      'SUPERSECRET_WEBHOOK_9f3',
      'SUPERSECRET_WEBHOOK_PREV_9f3',
      'SUPERSECRET_ACCESS_ENC_9f3',
      'SUPERSECRET_REFRESH_ENC_9f3',
      'SUPERSECRET_CLIENT_ENC_9f3',
      'SUPERSECRET_PKCE_9f3',
      'SUPERSECRET_IPN_TOKEN_9f3',
      reportTokenHash,
      feedTokenHash,
      exportTokenHash,
      stateHash,
    ],
  };
}

function parseCsv(input: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < input.length; i++) {
    const char = input[i]!;
    if (inQuotes) {
      if (char === '"') {
        if (input[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"') {
      inQuotes = true;
    } else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\r' && input[i + 1] === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
      i++;
    } else if (char === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += char;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

beforeEach(async () => {
  await env.DB.prepare('DELETE FROM connector_usage_daily').run();
  await env.DB.prepare('DELETE FROM oauth_connection_states').run();
  await env.DB.prepare('DELETE FROM connections').run();
  await env.DB.prepare('DELETE FROM change_feed_tokens').run();
  await env.DB.prepare('DELETE FROM export_tokens').run();
  await env.DB.prepare('DELETE FROM cluster_suppressions').run();
  await env.DB.prepare('DELETE FROM maintenance_windows').run();
  await env.DB.prepare('DELETE FROM review_queue').run();
  await env.DB.prepare('DELETE FROM client_brands').run();
  await env.DB.prepare('DELETE FROM monitor_daily_stats').run();
  await env.DB.prepare('DELETE FROM webhook_deliveries').run();
  await env.DB.prepare('DELETE FROM event_feedback').run();
  await env.DB.prepare('DELETE FROM evidence_reports').run();
  await env.DB.prepare('DELETE FROM orders').run();
  await env.DB.prepare('DELETE FROM audit_logs').run();
  await env.DB.prepare('DELETE FROM rate_limits').run();
  await env.DB.prepare('DELETE FROM api_keys').run();
  await env.DB.prepare('DELETE FROM sessions').run();
  await env.DB.prepare('DELETE FROM waitlist').run();
  await env.DB.prepare('DELETE FROM snapshots').run();
  await env.DB.prepare('DELETE FROM monitor_rules').run();
  await env.DB.prepare('DELETE FROM events').run();
  await env.DB.prepare('DELETE FROM monitors').run();
  await env.DB.prepare('DELETE FROM users').run();
});

describe('C18 data export', () => {
  it('C18-01 exports only the authenticated user data and omits secrets and raw tokens', async () => {
    const user = await seedUser('free');
    const other = await seedUser('starter');
    const seeded = await seedSecretData(user);
    const otherMonitor = await seedMonitor(other.userId, {
      name: 'Other user monitor',
      webhookSecret: 'OTHER_SECRET',
    });
    await seedEvent(otherMonitor, { diff: 'other diff' });
    const apiKey = await createApiKey(env.DB, user.userId, 'export test');

    const response = await app.request(
      'https://alertlark.test/app/settings/export',
      { headers: { cookie: user.cookie } },
      makeEnv(),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('content-disposition')).toContain('attachment;');
    expect(response.headers.get('content-type')).toContain('application/json');
    const rawBody = await response.text();
    const body = JSON.parse(rawBody) as DataExportResult;

    expect(body.meta.schema).toBe('alertlark.data-export.v1');
    expect(body.meta.plan).toBe('free');
    expect(body.meta.retention_days).toBe(7);
    expect(body.profile.id).toBe(user.userId);
    expect(body.profile.email).toBe(user.email);
    expect(body.monitors.map((row) => row.id)).toEqual([seeded.monitorId]);
    expect(body.rules).toHaveLength(1);
    expect(body.events.map((row) => row.id)).toEqual([seeded.eventId]);
    expect(body.events.map((row) => row.id)).not.toContain(seeded.oldEventId);
    expect(body.reports).toHaveLength(1);
    expect(body.connections).toHaveLength(2);
    expect(body.connection_usage).toHaveLength(1);
    expect(body.orders).toHaveLength(1);
    expect(body.tokens.api_keys).toHaveLength(1);
    expect(body.tokens.feed_tokens).toHaveLength(1);
    expect(body.tokens.export_tokens).toHaveLength(1);
    expect(body.waitlist).toHaveLength(1);
    expect(body.feedback).toHaveLength(1);
    expect(body.review_queue).toHaveLength(1);
    expect(body.maintenance_windows).toHaveLength(1);
    expect(body.client_brands).toHaveLength(1);
    expect(body.monitor_daily_stats).toHaveLength(1);
    expect(body.webhook_deliveries).toHaveLength(1);
    expect(body.cluster_suppressions).toHaveLength(1);
    expect(body.audit_logs.some((row) => row.action === 'monitor.create')).toBe(true);
    expect(body.monitors[0]?.has_webhook_secret).toBe(1);
    expect(body.monitors[0]?.has_webhook_secret_previous).toBe(1);
    expect(body.monitors[0]?.source_config).toBeNull();
    expect(body.connections.some((row) => row.has_access_token === 1)).toBe(true);
    expect(body.connections.some((row) => row.has_refresh_token === 1)).toBe(true);
    expect(body.connections.some((row) => row.has_client_secret === 1)).toBe(true);
    expect(body.orders[0]?.has_ipn_token).toBe(1);

    const serialized = JSON.stringify(body);
    expect(serialized).not.toContain(other.userId);
    expect(serialized).not.toContain(otherMonitor);
    expect(serialized).not.toContain('Other user monitor');
    expect(serialized).not.toContain(apiKey.key);
    expect(serialized).not.toContain(await sha256Hex(apiKey.key));
    expect(serialized).not.toContain(user.sessionToken);
    expect(serialized).not.toContain(user.sessionTokenHash);
    for (const secret of seeded.secretValues) {
      expect(rawBody, secret).not.toContain(secret);
    }
    expect(rawBody).not.toContain('"token_hash"');
    expect(rawBody).not.toContain('"key_hash"');
    expect(rawBody).not.toContain('"webhook_secret"');
    expect(rawBody).not.toContain('"webhook_secret_previous"');
    expect(rawBody).not.toContain('"access_token_enc"');
    expect(rawBody).not.toContain('"refresh_token_enc"');
    expect(rawBody).not.toContain('"client_secret_enc"');
    expect(rawBody).not.toContain('"pkce_verifier_enc"');
    expect(rawBody).not.toContain('"ipn_token"');

    const audit = await env.DB.prepare(
      "SELECT action, target_type, target_id, metadata FROM audit_logs WHERE action = 'account.data_export' AND actor_user_id = ?",
    )
      .bind(user.userId)
      .first<{ action: string; target_type: string; target_id: string; metadata: string }>();
    expect(audit?.target_type).toBe('user');
    expect(audit?.target_id).toBe(user.userId);
    expect(JSON.parse(audit?.metadata ?? '{}')).toMatchObject({
      format: 'json',
      events_returned: 1,
    });
  });

  it('C18-02 rejects unauthenticated web and API export requests', async () => {
    const webJson = await app.request('https://alertlark.test/app/settings/export', {}, makeEnv());
    expect(webJson.status).toBe(401);
    expect(webJson.headers.get('cache-control')).toBe('no-store');
    expect(((await webJson.json()) as { error: { code: string } }).error.code).toBe('unauthorized');

    const webCsv = await app.request(
      'https://alertlark.test/app/settings/export/monitors.csv',
      {},
      makeEnv(),
    );
    expect(webCsv.status).toBe(401);

    const api = await app.request('https://alertlark.test/api/v1/export', {}, makeEnv());
    expect(api.status).toBe(401);
    expect(((await api.json()) as { error: { code: string } }).error.code).toBe('unauthorized');

    const invalid = await app.request(
      'https://alertlark.test/api/v1/export',
      { headers: { authorization: 'Bearer al_live_invalid' } },
      makeEnv(),
    );
    expect(invalid.status).toBe(401);
  });

  it('C18-03 authenticates API v1 exports with a Bearer key and paginates events', async () => {
    const user = await seedUser('starter');
    const monitorId = await seedMonitor(user.userId);
    const eventIds: string[] = [];
    for (let i = 0; i < 3; i++) {
      eventIds.push(await seedEvent(monitorId, { createdAt: Date.now() + i }));
    }
    const apiKey = await createApiKey(env.DB, user.userId, 'api export');

    const first = await app.request(
      'https://alertlark.test/api/v1/export?limit=2',
      { headers: { authorization: `Bearer ${apiKey.key}` } },
      makeEnv(),
    );
    expect(first.status).toBe(200);
    expect(first.headers.get('cache-control')).toBe('no-store');
    const firstBody = JSON.parse(await first.text()) as DataExportResult;
    expect(firstBody.events).toHaveLength(2);
    expect(firstBody.events.map((row) => row.id).sort()).toEqual(eventIds.slice(1).sort());
    expect(firstBody.meta.pagination.events).toMatchObject({
      limit: 2,
      offset: 0,
      returned: 2,
      has_more: true,
      next_offset: 2,
    });

    const second = await app.request(
      'https://alertlark.test/api/v1/export?limit=2&offset=2',
      { headers: { authorization: `Bearer ${apiKey.key}` } },
      makeEnv(),
    );
    expect(second.status).toBe(200);
    const secondBody = JSON.parse(await second.text()) as DataExportResult;
    expect(secondBody.events.map((row) => row.id)).toEqual([eventIds[0]]);
    expect(secondBody.meta.pagination.events).toMatchObject({
      returned: 1,
      has_more: false,
      next_offset: null,
    });

    for (const query of ['limit=0', 'limit=2001', 'limit=abc', 'offset=-1', 'offset=abc']) {
      const invalid = await app.request(
        `https://alertlark.test/api/v1/export?${query}`,
        { headers: { authorization: `Bearer ${apiKey.key}` } },
        makeEnv(),
      );
      expect(invalid.status, query).toBe(400);
      expect(((await invalid.json()) as { error: { code: string } }).error.code).toBe(
        'invalid_export',
      );
    }

    const csv = await app.request(
      'https://alertlark.test/api/v1/export/events.csv?limit=1',
      { headers: { authorization: `Bearer ${apiKey.key}` } },
      makeEnv(),
    );
    expect(csv.status).toBe(200);
    expect(csv.headers.get('content-type')).toContain('text/csv');
    expect(csv.headers.get('x-export-has-more')).toBe('true');
    expect(csv.headers.get('x-export-next-offset')).toBe('1');
    expect(parseCsv(await csv.text())).toHaveLength(2);
  });

  it('C18-04 produces valid RFC 4180 CSV for monitors and events with escaping and audit logs', async () => {
    const user = await seedUser('starter');
    const monitorId = await seedMonitor(user.userId, {
      name: 'Pricing, "Pro" plan',
    });
    const diff = 'price, "new"\nsecond line';
    await seedEvent(monitorId, { diff });
    const apiKey = await createApiKey(env.DB, user.userId, 'audit noise');

    const monitorsResponse = await app.request(
      'https://alertlark.test/app/settings/export/monitors.csv',
      { headers: { cookie: user.cookie } },
      makeEnv(),
    );
    expect(monitorsResponse.status).toBe(200);
    expect(monitorsResponse.headers.get('cache-control')).toBe('no-store');
    expect(monitorsResponse.headers.get('content-type')).toContain('text/csv; charset=utf-8');
    expect(monitorsResponse.headers.get('content-disposition')).toBe(
      'attachment; filename="alertlark-monitors.csv"',
    );
    const monitorsCsv = await monitorsResponse.text();
    const monitorRows = parseCsv(monitorsCsv);
    expect(monitorRows).toHaveLength(2);
    expect(monitorRows[0]?.[0]).toBe('id');
    expect(monitorRows[0]).toContain('has_webhook_secret');
    expect(monitorRows[0]).not.toContain('webhook_secret');
    expect(monitorRows[1]?.[0]).toBe(monitorId);
    expect(monitorRows[1]?.[1]).toBe('Pricing, "Pro" plan');
    expect(monitorRows[1]).toContain('1');
    expect(monitorsCsv).not.toContain('SUPERSECRET_WEBHOOK_9f3');

    const eventsResponse = await app.request(
      'https://alertlark.test/app/settings/export/events.csv',
      { headers: { cookie: user.cookie } },
      makeEnv(),
    );
    expect(eventsResponse.status).toBe(200);
    expect(eventsResponse.headers.get('content-disposition')).toBe(
      'attachment; filename="alertlark-events.csv"',
    );
    const eventRows = parseCsv(await eventsResponse.text());
    expect(eventRows).toHaveLength(2);
    expect(eventRows[0]?.[0]).toBe('id');
    const diffIndex = eventRows[0]?.indexOf('diff') ?? -1;
    expect(diffIndex).toBeGreaterThan(-1);
    expect(eventRows[1]?.[diffIndex]).toBe(diff);

    const auditRows = await env.DB.prepare(
      "SELECT metadata FROM audit_logs WHERE action = 'account.data_export' AND actor_user_id = ? ORDER BY created_at ASC",
    )
      .bind(user.userId)
      .all<{ metadata: string }>();
    const metadata = auditRows.results.map(
      (row) => JSON.parse(row.metadata) as { format: string; resource?: string },
    );
    expect(metadata).toContainEqual(
      expect.objectContaining({ format: 'csv', resource: 'monitors' }),
    );
    expect(metadata).toContainEqual(expect.objectContaining({ format: 'csv', resource: 'events' }));
    expect(apiKey.key).toBeTruthy();
  });

  it('C18-05 enforces the export rate limit per user', async () => {
    const user = await seedUser('starter');
    const other = await seedUser('starter');
    await seedMonitor(user.userId);
    await seedMonitor(other.userId);
    const now = Date.now();
    const windowStart = Math.floor(now / 60000) * 60000;
    const keyHash = await sha256Hex(`export:${user.userId}`);
    const bucket = `export:${keyHash}`.slice(0, 200);
    for (const window of [windowStart, windowStart + 60000]) {
      await env.DB.prepare(
        `INSERT INTO rate_limits (bucket_key, window_start, count, expires_at)
         VALUES (?, ?, 31, ?)`,
      )
        .bind(bucket, window, window + 60000)
        .run();
    }

    const limited = await app.request(
      'https://alertlark.test/app/settings/export',
      { headers: { cookie: user.cookie } },
      makeEnv(),
    );
    expect(limited.status).toBe(429);
    expect(limited.headers.get('retry-after')).toBeTruthy();
    expect(limited.headers.get('cache-control')).toBe('no-store');
    expect(((await limited.json()) as { error: { code: string } }).error.code).toBe('rate_limited');

    const limitedCsv = await app.request(
      'https://alertlark.test/app/settings/export/events.csv',
      { headers: { cookie: user.cookie } },
      makeEnv(),
    );
    expect(limitedCsv.status).toBe(429);

    const allowedOther = await app.request(
      'https://alertlark.test/app/settings/export',
      { headers: { cookie: other.cookie } },
      makeEnv(),
    );
    expect(allowedOther.status).toBe(200);
  });

  it('C18-06 validates JSON size limits and documents the self-service export', async () => {
    const user = await seedUser('starter');
    await seedMonitor(user.userId);

    const settings = await app.request(
      'https://alertlark.test/app/settings',
      { headers: { cookie: user.cookie } },
      makeEnv(),
    );
    expect(settings.status).toBe(200);
    const settingsHtml = await settings.text();
    expect(settingsHtml).toContain('Export your data');
    expect(settingsHtml).toContain('href="/app/settings/export"');
    expect(settingsHtml).toContain('href="/app/settings/export/monitors.csv"');
    expect(settingsHtml).toContain('href="/app/settings/export/events.csv"');

    const privacy = await app.request('https://alertlark.test/privacy', {}, makeEnv());
    const privacyHtml = await privacy.text();
    expect(privacyHtml).toContain('/app/settings');
    expect(privacyHtml).toContain('JSON export');
    expect(privacyHtml).toContain('CSV');

    const base: DataExportResult = {
      meta: {
        schema: 'alertlark.data-export.v1',
        generated_at: new Date(0).toISOString(),
        generated_at_ms: 0,
        plan: 'free',
        retention_days: 7,
        retention_cutoff_at: 0,
        limits: {
          event_limit: 1,
          event_offset: 0,
          max_event_limit: 2000,
          max_json_bytes: 2 * 1024 * 1024,
          max_collection_rows: 1000,
          max_csv_bytes: 5 * 1024 * 1024,
        },
        pagination: {
          events: { limit: 1, offset: 0, returned: 0, has_more: false, next_offset: null },
        },
        truncated_collections: [],
      },
      profile: { id: user.userId, large: 'x'.repeat(2 * 1024 * 1024) },
      monitors: [],
      rules: [],
      events: [],
      reports: [],
      connections: [],
      connection_usage: [],
      tokens: { api_keys: [], sessions: [], feed_tokens: [], export_tokens: [] },
      orders: [],
      audit_logs: [],
      feedback: [],
      review_queue: [],
      maintenance_windows: [],
      client_brands: [],
      monitor_daily_stats: [],
      webhook_deliveries: [],
      cluster_suppressions: [],
      waitlist: [],
      agent_devices: [],
      agent_jobs: [],
      agent_snapshots: [],
      agent_vault_metadata: [],
      agent_approvals: [],
      agent_push_subscriptions: [],
      agent_ntfy_settings: [],
    };
    expect(() => serializeDataExport(base)).toThrowError(DomainError);
    try {
      serializeDataExport(base);
    } catch (error) {
      expect(error).toBeInstanceOf(DomainError);
      expect((error as DomainError).status).toBe(413);
      expect((error as DomainError).code).toBe('export_too_large');
    }
  });

  it('AUD-20 exports agent approvals, vault metadata, push and ntfy settings without secrets', async () => {
    const user = await seedUser('starter');
    const now = Date.now();
    const deviceId = `dev_${crypto.randomUUID()}`;
    const jobId = `job_${crypto.randomUUID()}`;
    const vaultId = `vault_${crypto.randomUUID()}`;
    const approvalId = `appr_${crypto.randomUUID()}`;
    const pushId = `push_${crypto.randomUUID()}`;
    const codeHash = 'a'.repeat(64);
    await env.DB.prepare(
      'INSERT INTO agent_devices (id, user_id, platform, label, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
    )
      .bind(deviceId, user.userId, 'linux', 'Desktop', now, now)
      .run();
    await env.DB.prepare(
      `INSERT INTO agent_jobs (id, user_id, monitor_id, device_id, status, scheduled_for, created_at, updated_at)
       VALUES (?, ?, NULL, ?, 'pending', ?, ?, ?)`,
    )
      .bind(jobId, user.userId, deviceId, now, now, now)
      .run();
    await env.DB.prepare(
      `INSERT INTO agent_vault_metadata (id, user_id, device_id, kdf, kdf_params_json, backup_ref, created_at, updated_at)
       VALUES (?, ?, ?, 'keychain', ?, NULL, ?, ?)`,
    )
      .bind(vaultId, user.userId, deviceId, JSON.stringify({ memory_kib: 65536 }), now, now)
      .run();
    await env.DB.prepare(
      `INSERT INTO agent_approvals (id, user_id, job_id, device_id, direction, code_hash, expires_at, attempts, max_attempts, used_at, created_at)
       VALUES (?, ?, ?, ?, 'desktop_to_mobile', ?, ?, 0, 5, NULL, ?)`,
    )
      .bind(approvalId, user.userId, jobId, deviceId, codeHash, now + 300_000, now)
      .run();
    await env.DB.prepare(
      `INSERT INTO agent_push_subscriptions (id, user_id, device_id, endpoint, p256dh, auth_secret, active, created_at, updated_at)
       VALUES (?, ?, ?, 'https://push.example/abc', 'p256dh-key', 'auth-secret-value', 1, ?, ?)`,
    )
      .bind(pushId, user.userId, deviceId, now, now)
      .run();
    await env.DB.prepare(
      `INSERT INTO agent_ntfy_settings (user_id, enabled, topic, consent_at, fallback_to_ntfy, updated_at)
       VALUES (?, 1, 'alertlark-0123456789abcdef0123456789abcdef', ?, 1, ?)`,
    )
      .bind(user.userId, now, now)
      .run();

    const exported = await buildDataExport(env.DB, user.userId, { now });
    expect(exported.agent_vault_metadata).toHaveLength(1);
    expect(exported.agent_vault_metadata[0]).toMatchObject({ id: vaultId, kdf: 'keychain' });
    expect(exported.agent_approvals).toHaveLength(1);
    expect(exported.agent_approvals[0]).toMatchObject({
      id: approvalId,
      job_id: jobId,
      direction: 'desktop_to_mobile',
    });
    expect(exported.agent_approvals[0]).not.toHaveProperty('code_hash');
    expect(exported.agent_push_subscriptions).toHaveLength(1);
    expect(exported.agent_push_subscriptions[0]).toMatchObject({
      id: pushId,
      endpoint: 'https://push.example/abc',
      active: 1,
    });
    expect(exported.agent_push_subscriptions[0]).not.toHaveProperty('p256dh');
    expect(exported.agent_push_subscriptions[0]).not.toHaveProperty('auth_secret');
    expect(exported.agent_ntfy_settings).toHaveLength(1);
    expect(exported.agent_ntfy_settings[0]).toMatchObject({ enabled: 1, fallback_to_ntfy: 1 });
    const serialized = serializeDataExport(exported);
    expect(serialized).not.toContain('auth-secret-value');
    expect(serialized).not.toContain(codeHash);
  });
});

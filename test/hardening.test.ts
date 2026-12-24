import { env } from 'cloudflare:test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app';
import { fetchPage, MAX_EXTRACTION_BYTES } from '../src/modules/checker/fetch';
import { runScheduledTick } from '../src/modules/checker';
import { validatePublicUrl } from '../src/modules/shared/url';
import { validateRulePattern } from '../src/modules/shared/validation';
import { log, redactFields } from '../src/modules/shared/log';
import { createMonitor } from '../src/modules/monitors/service';
import { sendTestWebhook } from '../src/modules/notifier/webhooks';
import { applyNoiseRules } from '../src/modules/checker/noise';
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
  email: string;
  githubLogin: string;
}> {
  const userId = `usr_${crypto.randomUUID()}`;
  const suffix = crypto.randomUUID().slice(0, 8);
  const email = `private_${suffix}@example.com`;
  const githubLogin = `ghlogin_${suffix}`;
  const now = Date.now();
  await env.DB.prepare(
    'INSERT INTO users (id, github_id, github_login, email, plan, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
  )
    .bind(userId, `gh_${suffix}`, githubLogin, email, plan, now, now)
    .run();
  const token = `token_${crypto.randomUUID()}`;
  await env.DB.prepare(
    'INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)',
  )
    .bind(`ses_${crypto.randomUUID()}`, userId, await sha256Hex(token), now + 86400000, now)
    .run();
  const keyToken = `al_live_${crypto.randomUUID().replace(/-/g, '')}`;
  const keyId = `key_${crypto.randomUUID()}`;
  await env.DB.prepare(
    'INSERT INTO api_keys (id, user_id, prefix, key_hash, label, created_at) VALUES (?, ?, ?, ?, ?, ?)',
  )
    .bind(keyId, userId, 'al_live_', await sha256Hex(keyToken), 'hardening', now)
    .run();
  return {
    userId,
    cookie: `${SESSION_COOKIE}=${token}`,
    apiKey: keyToken,
    email,
    githubLogin,
  };
}

const app = createApp();

beforeEach(async () => {
  await env.DB.prepare('DELETE FROM audit_logs').run();
  await env.DB.prepare('DELETE FROM evidence_reports').run();
  await env.DB.prepare('DELETE FROM webhook_deliveries').run();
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

afterEach(() => {
  vi.restoreAllMocks();
});

describe('SSRF-01 URL validation', () => {
  it('SSRF-01 rejects private, local, metadata, odd encodings and non-HTTP schemes', () => {
    const blocked = [
      'http://localhost/',
      'http://localhost./',
      'http://127.0.0.1/',
      'http://127.1/',
      'http://2130706433/',
      'http://0x7f000001/',
      'http://0177.0.0.1/',
      'http://10.0.0.1/',
      'http://172.16.5.4/',
      'http://192.168.1.1/',
      'http://169.254.169.254/latest/meta-data',
      'http://0.0.0.0/',
      'http://100.64.0.1/',
      'http://[::1]/',
      'http://[::]/',
      'http://[fc00::1]/',
      'http://[fd12:3456::1]/',
      'http://[fe80::1]/',
      'http://[::ffff:127.0.0.1]/',
      'http://[::ffff:7f00:1]/',
      'http://service.internal/',
      'http://printer.local/',
      'http://api.cluster.local/',
      'http://metadata/',
      'http://metadata.google.internal/',
      'http://user:pass@example.com/',
      'ftp://example.com/file',
      'file:///etc/passwd',
      'javascript:alert(1)',
      'data:text/html,hello',
    ];
    for (const candidate of blocked) {
      expect(validatePublicUrl(candidate).ok, candidate).toBe(false);
    }
    for (const allowed of [
      'https://example.com/pricing',
      'http://example.com:8080/hook',
      'https://[2606:4700:4700::1111]/',
    ]) {
      expect(validatePublicUrl(allowed).ok, allowed).toBe(true);
    }
  });

  it('SSRF-01 rejects private webhook URLs on monitor creation and update', async () => {
    const account = await seedAccount('starter');
    const now = Date.now();
    await expect(
      createMonitor(
        env.DB,
        account.userId,
        'starter',
        {
          name: 'Private hook',
          url: 'https://example.com/page',
          selector: null,
          client_label: null,
          interval_minutes: 60,
          webhook_url: 'http://169.254.169.254/hook',
          verify_enabled: 1,
          verify_delay_seconds: 60,
        },
        now,
      ),
    ).rejects.toThrow(/public/i);
  });
});

describe('SSRF-02 redirect hop validation', () => {
  it('SSRF-02 blocks redirects to private hosts and non-HTTP targets', async () => {
    const visited: string[] = [];
    const privateFetcher = async (url: string): Promise<Response> => {
      visited.push(url);
      return new Response(null, {
        status: 302,
        headers: { location: 'http://127.0.0.1/admin' },
      });
    };
    const blocked = await fetchPage('https://public.example/start', null, 0, privateFetcher);
    expect(blocked).toEqual({ ok: false, kind: 'structural', reason: 'redirect_blocked' });
    expect(visited).toEqual(['https://public.example/start']);

    const nonHttp = await fetchPage(
      'https://public.example/start',
      null,
      0,
      async () => new Response(null, { status: 301, headers: { location: 'file:///etc/passwd' } }),
    );
    expect(nonHttp).toEqual({ ok: false, kind: 'structural', reason: 'redirect_blocked' });
  });

  it('SSRF-02 follows a redirect only to another validated public URL', async () => {
    const visited: string[] = [];
    const fetcher = async (url: string): Promise<Response> => {
      visited.push(url);
      if (url === 'https://public.example/start') {
        return new Response(null, {
          status: 302,
          headers: { location: 'https://other.example/final' },
        });
      }
      return new Response('<html><body>Public final</body></html>', {
        status: 200,
        headers: { 'content-type': 'text/html' },
      });
    };
    const result = await fetchPage('https://public.example/start', null, 0, fetcher);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.page.content).toBe('Public final');
    expect(visited).toEqual(['https://public.example/start', 'https://other.example/final']);
  });

  it('SSRF-02 stops redirect loops and excessive hops', async () => {
    let count = 0;
    const loopFetcher = async (): Promise<Response> => {
      count += 1;
      return new Response(null, {
        status: 302,
        headers: { location: 'https://public.example/loop' },
      });
    };
    const result = await fetchPage('https://public.example/loop', null, 0, loopFetcher);
    expect(result).toEqual({ ok: false, kind: 'network', reason: 'too_many_redirects' });
    expect(count).toBe(4);
  });
});

describe('LIMIT-01 extraction cap', () => {
  it('LIMIT-01 caps oversized responses at 1 MB and extracted text at 200 KB', async () => {
    const big = `<html><body>${'a'.repeat(MAX_EXTRACTION_BYTES + 50_000)}</body></html>`;
    const result = await fetchPage(
      'https://example.com/big',
      null,
      0,
      async () => new Response(big, { status: 200, headers: { 'content-type': 'text/html' } }),
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.page.content.length).toBeLessThanOrEqual(MAX_EXTRACTION_BYTES);
      expect(result.page.content.length).toBeGreaterThan(0);
    }
    let canceled = false;
    const oversized = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('<html><body>'));
      },
      pull(controller) {
        controller.enqueue(new TextEncoder().encode('<p>' + 'b'.repeat(1024) + '</p>'));
      },
      cancel() {
        canceled = true;
      },
    });
    const capped = await fetchPage(
      'https://example.com/overflow',
      null,
      0,
      async () =>
        new Response(oversized, { status: 200, headers: { 'content-type': 'text/html' } }),
    );
    expect(capped.ok).toBe(true);
    expect(canceled).toBe(true);
  });
});

describe('REDOS-01 adversarial regular expressions', () => {
  it('REDOS-01 rejects nested, alternation, wildcard, lookaround and oversized patterns', () => {
    const dangerous = [
      '(a+)+$',
      '(a|aa)+',
      '(?:a|ab)+',
      '(a*)*',
      '((a+))+',
      '(a+){2,}',
      'a++',
      'a**',
      '.*.*',
      '.*.+',
      '.{100}{2}',
      '(a)\\1',
      '(?=a)a',
      '(?<=a)a',
      'a{501}',
      'a{1,501}',
      'a{5,2}',
    ];
    for (const pattern of dangerous) {
      const result = validateRulePattern('ignore_regex', pattern);
      expect(result.ok, pattern).toBe(false);
      if (!result.ok) expect(result.code).toBe('pattern_too_complex');
    }
    const safe = [
      'cookie',
      '\\bcookie\\b',
      '(?:cookie|banner)',
      '[0-9]{4}',
      'foo.*bar',
      '^\\s*$',
      'a+?',
      'price: \\$\\d+\\.\\d{2}',
    ];
    for (const pattern of safe) {
      expect(validateRulePattern('ignore_regex', pattern).ok, pattern).toBe(true);
    }
  });

  it('REDOS-01 handles broad rules safely and keeps recalculation consistent', async () => {
    const account = await seedAccount('starter');
    const monitor = await createMonitor(
      env.DB,
      account.userId,
      'starter',
      {
        name: 'Broad rule',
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
    const now = Date.now();
    const snapshotId = `snap_${crypto.randomUUID()}`;
    await env.DB.prepare(
      "INSERT INTO snapshots (id, monitor_id, kind, reason, content, content_hash, raw_content, raw_content_hash, captured_at) VALUES (?, ?, 'baseline', 'initial', 'everything', ?, 'everything', ?, ?)",
    )
      .bind(
        snapshotId,
        monitor.id,
        await sha256Hex('everything'),
        await sha256Hex('everything'),
        now,
      )
      .run();
    await env.DB.prepare('UPDATE monitors SET baseline_snapshot_id = ?, last_hash = ? WHERE id = ?')
      .bind(snapshotId, await sha256Hex('everything'), monitor.id)
      .run();
    const create = await app.request(
      `https://alertlark.test/api/v1/monitors/${monitor.id}/rules`,
      {
        method: 'POST',
        headers: {
          authorization: `Bearer ${account.apiKey}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ type: 'ignore_regex', pattern: '.*' }),
      },
      makeEnv(),
    );
    expect(create.status).toBe(201);
    const recalculated = await env.DB.prepare(
      "SELECT content FROM snapshots WHERE monitor_id = ? AND reason = 'noise_rule'",
    )
      .bind(monitor.id)
      .first<{ content: string }>();
    expect(recalculated?.content).toBe('everything');
    const preview = await app.request(
      `https://alertlark.test/api/v1/monitors/${monitor.id}/rules/preview`,
      {
        method: 'POST',
        headers: {
          authorization: `Bearer ${account.apiKey}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ text: 'everything' }),
      },
      makeEnv(),
    );
    expect(preview.status).toBe(200);
    const previewBody = (await preview.json()) as {
      data: { filtered: string; removedLines: number };
    };
    expect(previewBody.data.filtered).toBe('');
    expect(previewBody.data.removedLines).toBe(1);
  });
});

describe('LOG-01 structured redaction', () => {
  it('LOG-01 redacts sensitive fields recursively and truncates long values', () => {
    const redacted = redactFields({
      user_id: 'usr_1',
      email: 'person@example.com',
      token: 'secret-token',
      authorization: 'Bearer abc',
      nested: {
        cookie: 'al_session=abc',
        api_key: 'al_live_123',
        webhook_secret: 'whsec',
        content: 'private page text',
        attempts: 2,
      },
      long: 'x'.repeat(600),
    });
    expect(redacted.user_id).toBe('usr_1');
    expect(redacted.email).toBe('[redacted]');
    expect(redacted.token).toBe('[redacted]');
    expect(redacted.authorization).toBe('[redacted]');
    const nested = redacted.nested as Record<string, unknown>;
    expect(nested.cookie).toBe('[redacted]');
    expect(nested.api_key).toBe('[redacted]');
    expect(nested.webhook_secret).toBe('[redacted]');
    expect(nested.content).toBe('[redacted]');
    expect(nested.attempts).toBe(2);
    expect(String(redacted.long).length).toBeLessThan(600);
  });

  it('LOG-01 writes structured JSON logs without leaking secrets', () => {
    const spy = vi.spyOn(console, 'log').mockImplementation(() => {});
    log('warn', 'test.event', {
      email: 'person@example.com',
      token: 'super-secret',
      user_id: 'usr_ok',
    });
    expect(spy).toHaveBeenCalledTimes(1);
    const raw = String(spy.mock.calls[0]?.[0] ?? '');
    expect(raw).not.toContain('person@example.com');
    expect(raw).not.toContain('super-secret');
    expect(raw).toContain('usr_ok');
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    expect(parsed.event).toBe('test.event');
    expect(parsed.email).toBe('[redacted]');
  });
});

describe('EVID-01 immutability and PII-free public reports', () => {
  it('EVID-01 serves frozen PII-free report and exposes no payload mutation route', async () => {
    const account = await seedAccount('starter');
    const monitor = await createMonitor(
      env.DB,
      account.userId,
      'starter',
      {
        name: 'Original monitor name',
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
    const created = await app.request(
      'https://alertlark.test/api/v1/reports',
      {
        method: 'POST',
        headers: {
          authorization: `Bearer ${account.apiKey}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          title: 'Frozen report',
          period_start: now - 1000,
          period_end: now,
          monitor_ids: [monitor.id],
        }),
      },
      makeEnv(),
    );
    expect(created.status).toBe(201);
    const body = (await created.json()) as {
      data: { token: string; report: { id: string } };
    };
    const reportId = body.data.report.id;
    const before = await env.DB.prepare('SELECT payload FROM evidence_reports WHERE id = ?')
      .bind(reportId)
      .first<{ payload: string }>();

    await env.DB.prepare('UPDATE monitors SET name = ? WHERE id = ?')
      .bind('Changed after freeze', monitor.id)
      .run();

    for (const method of ['PUT', 'PATCH', 'DELETE']) {
      const mutation = await app.request(
        `https://alertlark.test/api/v1/reports/${reportId}`,
        {
          method,
          headers: {
            authorization: `Bearer ${account.apiKey}`,
            'content-type': 'application/json',
          },
          body: JSON.stringify({ title: 'Tampered', payload: '{}' }),
        },
        makeEnv(),
      );
      expect([404, 405]).toContain(mutation.status);
    }
    const after = await env.DB.prepare('SELECT payload FROM evidence_reports WHERE id = ?')
      .bind(reportId)
      .first<{ payload: string }>();
    expect(after?.payload).toBe(before?.payload);

    const publicResponse = await app.request(
      `https://alertlark.test/r/${body.data.token}`,
      {},
      makeEnv(),
    );
    expect(publicResponse.status).toBe(200);
    expect(publicResponse.headers.get('x-robots-tag')).toContain('noindex');
    expect(publicResponse.headers.get('cache-control')).toContain('no-store');
    expect(publicResponse.headers.get('referrer-policy')).toBe('no-referrer');
    const html = await publicResponse.text();
    expect(html).toContain('Original monitor name');
    expect(html).not.toContain('Changed after freeze');
    expect(html).not.toContain(account.email);
    expect(html).not.toContain(account.githubLogin);
    expect(html).not.toContain(account.userId);
    expect(html).not.toContain(account.apiKey);
  });

  it('EVID-01 keeps snapshot chain hashes and previous links', async () => {
    const account = await seedAccount('free');
    const monitor = await createMonitor(
      env.DB,
      account.userId,
      'free',
      {
        name: 'Chain monitor',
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
    let html = '<html><body>First value</body></html>';
    const fetcher = async (url: string): Promise<Response> => {
      if (url.includes('hooks.example')) return new Response('', { status: 200 });
      return new Response(html, { status: 200, headers: { 'content-type': 'text/html' } });
    };
    await env.DB.prepare('UPDATE monitors SET next_check_at = 0').run();
    await runScheduledTick(env.DB, Date.now(), fetcher);
    html = '<html><body>Second value</body></html>';
    await env.DB.prepare('UPDATE monitors SET next_check_at = 0').run();
    await runScheduledTick(env.DB, Date.now(), fetcher);

    const snapshots = await env.DB.prepare(
      'SELECT id, kind, content, content_hash, previous_snapshot_id FROM snapshots WHERE monitor_id = ? ORDER BY captured_at, rowid',
    )
      .bind(monitor.id)
      .all<{
        id: string;
        kind: string;
        content: string;
        content_hash: string;
        previous_snapshot_id: string | null;
      }>();
    expect(snapshots.results.map((row) => row.kind)).toEqual(['baseline', 'verified_change']);
    const [first, second] = snapshots.results;
    expect(first?.previous_snapshot_id).toBeNull();
    expect(second?.previous_snapshot_id).toBe(first?.id);
    for (const snapshot of snapshots.results) {
      expect(snapshot.content_hash).toBe(await sha256Hex(snapshot.content));
    }
  });
});

describe('LOG-02 request logging and redaction', () => {
  it('LOG-02 logs request id and latency while redacting /r/:token', async () => {
    const spy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const token = 'super_secret_report_token_1234567890';
    const response = await app.request(`https://alertlark.test/r/${token}`, {}, makeEnv());
    expect(response.status).toBe(404);
    const requestId = response.headers.get('x-request-id');
    expect(requestId).toMatch(/^[0-9a-f-]{36}$/);

    const lines = spy.mock.calls
      .map((call) => String(call[0] ?? ''))
      .filter((line) => line.includes('"event":"http.request"'));
    expect(lines.length).toBe(1);
    expect(lines[0]).not.toContain(token);
    const entry = JSON.parse(lines[0]!) as Record<string, unknown>;
    expect(entry.request_id).toBe(requestId);
    expect(entry.path).toBe('/r/[redacted]');
    expect(typeof entry.duration_ms).toBe('number');
    expect(entry.status).toBe(404);
  });
});

describe('EVID-02 database integrity triggers', () => {
  it('EVID-02 blocks mutation of snapshot content, event core fields and report payload', async () => {
    const account = await seedAccount('starter');
    const monitor = await createMonitor(
      env.DB,
      account.userId,
      'starter',
      {
        name: 'Immutable monitor',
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
    const now = Date.now();
    const snapshotId = `snap_${crypto.randomUUID()}`;
    await env.DB.prepare(
      `INSERT INTO snapshots (id, monitor_id, kind, reason, content, content_hash, raw_content, raw_content_hash, captured_at)
       VALUES (?, ?, 'baseline', 'initial', 'original', ?, 'original', ?, ?)`,
    )
      .bind(snapshotId, monitor.id, await sha256Hex('original'), await sha256Hex('original'), now)
      .run();
    await expect(
      env.DB.prepare("UPDATE snapshots SET content = 'tampered' WHERE id = ?")
        .bind(snapshotId)
        .run(),
    ).rejects.toThrow(/immutable/i);

    const eventId = `evt_${crypto.randomUUID()}`;
    await env.DB.prepare(
      `INSERT INTO events (id, monitor_id, type, diff, details, previous_hash, current_hash, status, attempts, created_at)
       VALUES (?, ?, 'change.detected', '+ new', '{}', 'old', 'new', 'delivered', 1, ?)`,
    )
      .bind(eventId, monitor.id, now)
      .run();
    await expect(
      env.DB.prepare("UPDATE events SET type = 'monitor.degraded' WHERE id = ?")
        .bind(eventId)
        .run(),
    ).rejects.toThrow(/immutable/i);
    await expect(
      env.DB.prepare("UPDATE events SET status = 'failed' WHERE id = ?").bind(eventId).run(),
    ).resolves.toBeTruthy();

    const reportId = `rep_${crypto.randomUUID()}`;
    await env.DB.prepare(
      `INSERT INTO evidence_reports (id, user_id, title, period_start, period_end, monitor_ids, payload, token_hash, expires_at, created_at)
       VALUES (?, ?, 'Frozen', ?, ?, '[]', '{"a":1}', ?, ?, ?)`,
    )
      .bind(
        reportId,
        account.userId,
        now - 1000,
        now,
        await sha256Hex(`token-${reportId}`),
        now + 86400000,
        now,
      )
      .run();
    await expect(
      env.DB.prepare('UPDATE evidence_reports SET payload = \'{"a":2}\' WHERE id = ?')
        .bind(reportId)
        .run(),
    ).rejects.toThrow(/immutable/i);
    await expect(
      env.DB.prepare('UPDATE evidence_reports SET revoked_at = ? WHERE id = ?')
        .bind(now, reportId)
        .run(),
    ).resolves.toBeTruthy();
  });
});

describe('SSRF-03 webhook delivery validation', () => {
  it('SSRF-03 blocks private webhook URLs and redirects at delivery time', async () => {
    const account = await seedAccount('starter');
    const monitor = await createMonitor(
      env.DB,
      account.userId,
      'starter',
      {
        name: 'Webhook monitor',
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
    await env.DB.prepare('UPDATE monitors SET webhook_url = ? WHERE id = ?')
      .bind('http://169.254.169.254/hook', monitor.id)
      .run();
    const updated = { ...monitor, webhook_url: 'http://169.254.169.254/hook' };
    const blockedFetcher = vi.fn(async () => new Response('', { status: 200 }));
    const blocked = await sendTestWebhook(env.DB, updated, Date.now(), blockedFetcher);
    expect(blockedFetcher).not.toHaveBeenCalled();
    expect(blocked?.outcome.ok).toBe(false);
    expect(blocked?.outcome.error).toBe('invalid_webhook_url');

    const publicMonitor = { ...monitor, webhook_url: 'https://hooks.example/alertlark' };
    let receivedInit: RequestInit | undefined;
    const redirectFetcher = async (_url: string, init?: RequestInit): Promise<Response> => {
      receivedInit = init;
      return new Response(null, { status: 302, headers: { location: 'http://127.0.0.1/' } });
    };
    const redirected = await sendTestWebhook(env.DB, publicMonitor, Date.now(), redirectFetcher);
    expect(receivedInit?.redirect).toBe('manual');
    expect(redirected?.outcome.ok).toBe(false);
    expect(redirected?.outcome.status).toBe(302);
    const delivery = await env.DB.prepare(
      'SELECT outcome, response_status, error FROM webhook_deliveries WHERE monitor_id = ? ORDER BY attempted_at DESC LIMIT 1',
    )
      .bind(monitor.id)
      .first<{ outcome: string; response_status: number; error: string }>();
    expect(delivery?.outcome).toBe('failed');
    expect(delivery?.response_status).toBe(302);
  });
});

describe('NOISE-01 line semantics and adversarial rules', () => {
  it('NOISE-01 extracts block lines and filters only matching lines', async () => {
    const page = await fetchPage(
      'https://public.example/pricing',
      null,
      0,
      async () =>
        new Response(
          '<html><body><h1>Pricing</h1><p>Starter $19.</p><div>Cookie banner</div><p>Pro $49.</p></body></html>',
          { status: 200, headers: { 'content-type': 'text/html' } },
        ),
    );
    expect(page.ok).toBe(true);
    if (page.ok) {
      expect(page.page.content).toBe('Pricing\nStarter $19.\nCookie banner\nPro $49.');
    }
    const filtered = applyNoiseRules('Pricing\nStarter $19.\nCookie banner\nPro $49.', [
      { type: 'ignore_line_contains', pattern: 'Cookie banner', active: 1 },
    ]);
    expect(filtered.removedLines).toBe(1);
    expect(filtered.text).toBe('Pricing\nStarter $19.\nPro $49.');
    const regexFiltered = applyNoiseRules('Pricing\nStarter $19.\nPro $49.', [
      { type: 'ignore_regex', pattern: '^Starter \\$\\d+\\.$', active: 1 },
    ]);
    expect(regexFiltered.text).toBe('Pricing\nPro $49.');
  });

  it('NOISE-01 does not let a broad rule hide every future change', async () => {
    const account = await seedAccount('starter');
    const monitor = await createMonitor(
      env.DB,
      account.userId,
      'starter',
      {
        name: 'Broad rule monitor',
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
    let html = '<html><body><p>Original value</p></body></html>';
    const fetcher = async (url: string): Promise<Response> => {
      if (url.includes('hooks.example')) return new Response('', { status: 200 });
      return new Response(html, { status: 200, headers: { 'content-type': 'text/html' } });
    };
    await env.DB.prepare('UPDATE monitors SET next_check_at = 0').run();
    await runScheduledTick(env.DB, Date.now(), fetcher);

    const create = await app.request(
      `https://alertlark.test/api/v1/monitors/${monitor.id}/rules`,
      {
        method: 'POST',
        headers: {
          authorization: `Bearer ${account.apiKey}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ type: 'ignore_regex', pattern: '.*' }),
      },
      makeEnv(),
    );
    expect(create.status).toBe(201);
    const filteredPreview = applyNoiseRules('anything\nanything else', [
      { type: 'ignore_regex', pattern: '.*', active: 1 },
    ]);
    expect(filteredPreview.text).toBe('');
    expect(filteredPreview.removedLines).toBe(2);

    html = '<html><body><p>Changed value</p></body></html>';
    await env.DB.prepare('UPDATE monitors SET next_check_at = 0').run();
    await runScheduledTick(env.DB, Date.now(), fetcher);
    const events = await env.DB.prepare(
      "SELECT COUNT(*) AS total FROM events WHERE monitor_id = ? AND type = 'change.detected'",
    )
      .bind(monitor.id)
      .first<{ total: number }>();
    expect(events?.total).toBe(1);
  });

  it('NOISE-01 handles 200 KB text, invalid runtime rules and broad regex within budget', () => {
    const lines = Array.from({ length: 2000 }, (_, index) => `line-${index} ${'x'.repeat(80)}`);
    const big = lines.join('\n');
    expect(big.length).toBeGreaterThan(150 * 1024);
    const started = performance.now();
    const filtered = applyNoiseRules(big, [
      { type: 'ignore_regex', pattern: '(invalid[', active: 1 },
      { type: 'ignore_line_contains', pattern: 'line-1999 ', active: 1 },
      { type: 'ignore_regex', pattern: '^line-(0|1)\\d\\d ', active: 1 },
    ]);
    const elapsed = performance.now() - started;
    expect(elapsed).toBeLessThan(500);
    expect(filtered.removedLines).toBe(101);
    expect(filtered.text.split('\n').length).toBe(1899);
  });
});

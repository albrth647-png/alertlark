import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { SESSION_COOKIE } from '../src/modules/auth/session';
import { sha256Hex } from '../src/modules/auth/tokens';
import { expirePlans } from '../src/modules/billing/service';
import { createFeedToken, revokeFeedToken } from '../src/modules/feed/service';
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

async function seedUser(
  plan = 'starter',
  options: { planExpiresAt?: number | null } = {},
): Promise<{ userId: string; cookie: string }> {
  const userId = `usr_${crypto.randomUUID()}`;
  const suffix = crypto.randomUUID().slice(0, 8);
  const now = Date.now();
  await env.DB.prepare(
    `INSERT INTO users (id, github_id, github_login, email, plan, plan_expires_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      userId,
      `gh_${suffix}`,
      `feed_${suffix}`,
      `feed_${suffix}@example.com`,
      plan,
      options.planExpiresAt ?? null,
      now,
      now,
    )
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

async function seedMonitor(
  userId: string,
  options: { name?: string; url?: string; clientLabel?: string | null } = {},
): Promise<{ id: string }> {
  const monitorId = `mon_${crypto.randomUUID()}`;
  const now = Date.now();
  await env.DB.prepare(
    `INSERT INTO monitors (id, user_id, name, url, client_label, interval_minutes, verify_enabled,
       verify_delay_seconds, webhook_max_attempts, webhook_retry_base_seconds, review_required,
       webhook_url, webhook_secret, active, health_status, created_at, updated_at, next_check_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      monitorId,
      userId,
      options.name ?? 'Pricing',
      options.url ?? 'https://client.example/pricing',
      options.clientLabel ?? null,
      360,
      1,
      60,
      3,
      60,
      0,
      'https://hooks.example/alertlark',
      'secret',
      1,
      'healthy',
      now,
      now,
      now + 360000,
    )
    .run();
  return { id: monitorId };
}

async function seedEvent(
  monitorId: string,
  options: {
    type?: string;
    diff?: string | null;
    suppressed?: boolean;
    expected?: boolean;
    createdAt?: number;
  } = {},
): Promise<string> {
  const eventId = `evt_${crypto.randomUUID()}`;
  await env.DB.prepare(
    `INSERT INTO events (id, monitor_id, type, diff, suppressed, expected, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      eventId,
      monitorId,
      options.type ?? 'change.detected',
      options.diff ?? 'Price changed',
      options.suppressed ? 1 : 0,
      options.expected ? 1 : 0,
      options.createdAt ?? Date.now(),
    )
    .run();
  return eventId;
}

async function postForm(
  path: string,
  cookie: string,
  data: Record<string, string>,
): Promise<Response> {
  return app.request(
    `https://alertlark.test${path}`,
    {
      method: 'POST',
      headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(data).toString(),
    },
    makeEnv(),
  );
}

beforeEach(async () => {
  await env.DB.prepare('DELETE FROM change_feed_tokens').run();
  await env.DB.prepare('DELETE FROM review_queue').run();
  await env.DB.prepare('DELETE FROM maintenance_windows').run();
  await env.DB.prepare('DELETE FROM events').run();
  await env.DB.prepare('DELETE FROM snapshots').run();
  await env.DB.prepare('DELETE FROM monitors').run();
  await env.DB.prepare('DELETE FROM sessions').run();
  await env.DB.prepare('DELETE FROM users').run();
  await env.DB.prepare('DELETE FROM rate_limits').run();
  await env.DB.prepare('DELETE FROM audit_logs').run();
});

const app = createApp();

describe('C6 change feed token management', () => {
  it('C6-01 lists only the signed-in user own feed tokens with metadata', async () => {
    const owner = await seedUser('starter');
    const other = await seedUser('starter');
    const active = await createFeedToken(env.DB, owner.userId, 'starter', {
      label: 'Production',
      client_label: 'Acme',
      expires_in_days: 30,
    });
    const expired = await createFeedToken(env.DB, owner.userId, 'starter', {
      label: 'Expired feed',
      expires_in_days: 30,
    });
    await env.DB.prepare('UPDATE change_feed_tokens SET expires_at = ? WHERE id = ?')
      .bind(Date.now() - 1000, expired.feedToken.id)
      .run();
    await createFeedToken(env.DB, owner.userId, 'starter', {
      label: 'Revoked feed',
      expires_in_days: 30,
    }).then((created) => revokeFeedToken(env.DB, owner.userId, created.feedToken.id));
    await createFeedToken(env.DB, other.userId, 'starter', {
      label: 'Other user feed',
      expires_in_days: 90,
    });

    const response = await app.request(
      'https://alertlark.test/app/feeds',
      { headers: { cookie: owner.cookie } },
      makeEnv(),
    );
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain('Production');
    expect(html).toContain('Acme');
    expect(html).toContain(active.feedToken.id);
    expect(html).toContain('active');
    expect(html).toContain('expired');
    expect(html).toContain('revoked');
    expect(html).toContain('Last access');
    expect(html).not.toContain('Other user feed');
  });

  it('C6-02 hides the create form for Free users and states the plan requirement', async () => {
    const user = await seedUser('free');
    const response = await app.request(
      'https://alertlark.test/app/feeds',
      { headers: { cookie: user.cookie } },
      makeEnv(),
    );
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).not.toContain('action="/app/feeds"');
    expect(html).toContain('Change Feed requires Starter or Pro');
  });

  it('C6-03 creates a token, stores only its SHA-256 hash and shows the three URLs once', async () => {
    const user = await seedUser('starter');
    const before = Date.now();
    const response = await postForm('/app/feeds', user.cookie, {
      label: 'Client feed',
      client_label: 'Acme',
      expires_in_days: '30',
    });
    expect(response.status).toBe(200);
    const html = await response.text();
    const match = /\/feeds\/([A-Za-z0-9_-]+)\.atom/.exec(html);
    expect(match).not.toBeNull();
    const rawToken = match![1]!;
    expect(rawToken.length).toBeGreaterThanOrEqual(40);
    expect(html).toContain(`/feeds/${rawToken}.rss`);
    expect(html).toContain(`/feeds/${rawToken}.json`);

    const row = await env.DB.prepare(
      'SELECT id, user_id, label, client_label, token_hash, expires_at, revoked_at FROM change_feed_tokens WHERE user_id = ?',
    )
      .bind(user.userId)
      .first<{
        id: string;
        user_id: string;
        label: string;
        client_label: string;
        token_hash: string;
        expires_at: number;
        revoked_at: number | null;
      }>();
    expect(row).not.toBeNull();
    expect(row!.token_hash).toBe(await sha256Hex(rawToken));
    expect(row!.token_hash).not.toBe(rawToken);
    expect(row!.label).toBe('Client feed');
    expect(row!.client_label).toBe('Acme');
    expect(row!.expires_at).toBeGreaterThanOrEqual(before + 30 * 24 * 60 * 60 * 1000);
    expect(JSON.stringify(row)).not.toContain(rawToken);

    const neverResponse = await postForm('/app/feeds', user.cookie, {
      label: 'Permanent feed',
      expires_in_days: 'never',
    });
    expect(neverResponse.status).toBe(200);
    const neverRow = await env.DB.prepare(
      'SELECT expires_at FROM change_feed_tokens WHERE user_id = ? AND label = ?',
    )
      .bind(user.userId, 'Permanent feed')
      .first<{ expires_at: number | null }>();
    expect(neverRow?.expires_at).toBeNull();
  });

  it('C6-04 rejects invalid labels and expiry without creating a token', async () => {
    const user = await seedUser('starter');
    const invalidForms: Record<string, string>[] = [
      { label: 'x'.repeat(101), expires_in_days: '90' },
      { label: 'ok', client_label: 'y'.repeat(101), expires_in_days: '90' },
      { label: 'ok', expires_in_days: '45' },
    ];
    for (const form of invalidForms) {
      const response = await postForm('/app/feeds', user.cookie, form);
      expect(response.status).toBe(400);
    }
    const row = await env.DB.prepare(
      'SELECT COUNT(*) AS total FROM change_feed_tokens WHERE user_id = ?',
    )
      .bind(user.userId)
      .first<{ total: number }>();
    expect(row?.total).toBe(0);
  });

  it('C6-05 blocks Free creation with 403 and enforces the 20 active token cap', async () => {
    const freeUser = await seedUser('free');
    const freeResponse = await postForm('/app/feeds', freeUser.cookie, {
      label: 'Free feed',
      expires_in_days: '90',
    });
    expect(freeResponse.status).toBe(403);
    const freeRows = await env.DB.prepare(
      'SELECT COUNT(*) AS total FROM change_feed_tokens WHERE user_id = ?',
    )
      .bind(freeUser.userId)
      .first<{ total: number }>();
    expect(freeRows?.total).toBe(0);

    const paidUser = await seedUser('starter');
    for (let index = 0; index < 20; index += 1) {
      await createFeedToken(env.DB, paidUser.userId, 'starter', {
        label: `Feed ${index}`,
        expires_in_days: 30,
      });
    }
    const capResponse = await postForm('/app/feeds', paidUser.cookie, {
      label: 'One too many',
      expires_in_days: '30',
    });
    expect(capResponse.status).toBe(400);
    const paidRows = await env.DB.prepare(
      'SELECT COUNT(*) AS total FROM change_feed_tokens WHERE user_id = ?',
    )
      .bind(paidUser.userId)
      .first<{ total: number }>();
    expect(paidRows?.total).toBe(20);
  });

  it('C6-06 redirects unauthenticated feed management requests to /', async () => {
    const getResponse = await app.request('https://alertlark.test/app/feeds', undefined, makeEnv());
    expect(getResponse.status).toBe(302);
    expect(getResponse.headers.get('location')).toBe('/');

    const postResponse = await app.request(
      'https://alertlark.test/app/feeds',
      {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: 'label=Anonymous',
      },
      makeEnv(),
    );
    expect(postResponse.status).toBe(302);
    expect(postResponse.headers.get('location')).toBe('/');
    const row = await env.DB.prepare('SELECT COUNT(*) AS total FROM change_feed_tokens').first<{
      total: number;
    }>();
    expect(row?.total).toBe(0);
  });

  it('C6-07 revokes own active tokens and leaves other users tokens active', async () => {
    const owner = await seedUser('starter');
    const other = await seedUser('starter');
    const created = await createFeedToken(env.DB, owner.userId, 'starter', {
      label: 'Mine',
      expires_in_days: 90,
    });

    const foreign = await app.request(
      `https://alertlark.test/app/feeds/${created.feedToken.id}/revoke`,
      { method: 'POST', headers: { cookie: other.cookie } },
      makeEnv(),
    );
    expect(foreign.status).toBe(303);
    const unchanged = await env.DB.prepare('SELECT revoked_at FROM change_feed_tokens WHERE id = ?')
      .bind(created.feedToken.id)
      .first<{ revoked_at: number | null }>();
    expect(unchanged?.revoked_at).toBeNull();

    const own = await app.request(
      `https://alertlark.test/app/feeds/${created.feedToken.id}/revoke`,
      { method: 'POST', headers: { cookie: owner.cookie } },
      makeEnv(),
    );
    expect(own.status).toBe(303);
    expect(own.headers.get('location')).toBe('/app/feeds');
    const revoked = await env.DB.prepare('SELECT revoked_at FROM change_feed_tokens WHERE id = ?')
      .bind(created.feedToken.id)
      .first<{ revoked_at: number | null }>();
    expect(revoked?.revoked_at).not.toBeNull();

    const feed = await app.request(
      `https://alertlark.test/feeds/${created.token}.rss`,
      undefined,
      makeEnv(),
    );
    expect(feed.status).toBe(404);
  });
});

describe('C6 public change feed', () => {
  it('C6-08 serves Atom, RSS and JSON feeds for Starter and Pro tokens', async () => {
    for (const plan of ['starter', 'pro'] as const) {
      const user = await seedUser(plan);
      const monitor = await seedMonitor(user.userId, { name: 'Pricing' });
      const eventId = await seedEvent(monitor.id, { diff: 'Price changed from 19 to 25' });
      const created = await createFeedToken(env.DB, user.userId, plan, {
        label: 'Feed',
        expires_in_days: 90,
      });

      const atom = await app.request(
        `https://alertlark.test/feeds/${created.token}.atom`,
        undefined,
        makeEnv(),
      );
      expect(atom.status).toBe(200);
      expect(atom.headers.get('content-type')).toContain('application/atom+xml');
      const atomText = await atom.text();
      expect(atomText).toContain('<feed xmlns="http://www.w3.org/2005/Atom">');
      expect(atomText).toContain(eventId);
      expect(atomText).toContain('Price changed from 19 to 25');

      const rss = await app.request(
        `https://alertlark.test/feeds/${created.token}.rss`,
        undefined,
        makeEnv(),
      );
      expect(rss.status).toBe(200);
      expect(rss.headers.get('content-type')).toContain('application/rss+xml');
      const rssText = await rss.text();
      expect(rssText).toContain('<rss version="2.0"');
      expect(rssText).toContain('<item>');
      expect(rssText).toContain(eventId);
      expect(rssText).toContain('Price changed from 19 to 25');

      const json = await app.request(
        `https://alertlark.test/feeds/${created.token}.json`,
        undefined,
        makeEnv(),
      );
      expect(json.status).toBe(200);
      expect(json.headers.get('content-type')).toContain('application/feed+json');
      const parsed = JSON.parse(await json.text()) as {
        version: string;
        items: { id: string; content_text: string }[];
      };
      expect(parsed.version).toBe('https://jsonfeed.org/version/1.1');
      expect(parsed.items).toHaveLength(1);
      expect(parsed.items[0]!.id).toBe(eventId);
      expect(parsed.items[0]!.content_text).toContain('Price changed');

      const row = await env.DB.prepare('SELECT last_access_at FROM change_feed_tokens WHERE id = ?')
        .bind(created.feedToken.id)
        .first<{ last_access_at: number | null }>();
      expect(row?.last_access_at).not.toBeNull();
    }
  });

  it('C6-09 filters by client label, excludes suppressed and health events, and caps at 50 newest', async () => {
    const user = await seedUser('starter');
    const other = await seedUser('starter');
    const monitorA = await seedMonitor(user.userId, {
      name: 'Monitor A',
      clientLabel: 'Client A',
    });
    const monitorB = await seedMonitor(user.userId, {
      name: 'Monitor B',
      clientLabel: 'Client B',
    });
    const foreignMonitor = await seedMonitor(other.userId, {
      name: 'Foreign',
      clientLabel: 'Client A',
    });
    const base = Date.now() - 100000;
    const oldA = await seedEvent(monitorA.id, { diff: 'A old', createdAt: base });
    const newA = await seedEvent(monitorA.id, { diff: 'A new', createdAt: base + 2000 });
    await seedEvent(monitorA.id, {
      diff: 'A suppressed',
      suppressed: true,
      createdAt: base + 3000,
    });
    await seedEvent(monitorA.id, {
      type: 'monitor.degraded',
      diff: null,
      createdAt: base + 4000,
    });
    await seedEvent(monitorA.id, {
      type: 'monitor.recovered',
      diff: null,
      createdAt: base + 5000,
    });
    const eventB = await seedEvent(monitorB.id, { diff: 'B change', createdAt: base + 1000 });
    await seedEvent(foreignMonitor.id, { diff: 'Foreign change', createdAt: base + 6000 });

    const tokenA = await createFeedToken(env.DB, user.userId, 'starter', {
      client_label: 'Client A',
      expires_in_days: 90,
    });
    const jsonAResponse = await app.request(
      `https://alertlark.test/feeds/${tokenA.token}.json`,
      undefined,
      makeEnv(),
    );
    const jsonA = (await jsonAResponse.json()) as {
      items: { id: string; content_text: string }[];
    };
    expect(jsonA.items.map((item) => item.id)).toEqual([newA, oldA]);
    const serializedA = JSON.stringify(jsonA);
    expect(serializedA).not.toContain('suppressed');
    expect(serializedA).not.toContain('Foreign change');
    expect(serializedA).not.toContain('B change');

    const workspaceToken = await createFeedToken(env.DB, user.userId, 'starter', {
      client_label: null,
      expires_in_days: 90,
    });
    const workspaceResponse = await app.request(
      `https://alertlark.test/feeds/${workspaceToken.token}.json`,
      undefined,
      makeEnv(),
    );
    const workspaceJson = (await workspaceResponse.json()) as {
      items: { id: string; content_text: string }[];
    };
    expect(workspaceJson.items.map((item) => item.id)).toEqual([newA, eventB, oldA]);

    for (let index = 0; index < 55; index += 1) {
      await seedEvent(monitorB.id, {
        diff: `bulk ${index}`,
        createdAt: base + 10000 + index,
      });
    }
    const cappedResponse = await app.request(
      `https://alertlark.test/feeds/${workspaceToken.token}.json`,
      undefined,
      makeEnv(),
    );
    const capped = (await cappedResponse.json()) as {
      items: { content_text: string }[];
    };
    expect(capped.items).toHaveLength(50);
    expect(capped.items[0]!.content_text).toContain('bulk 54');
    expect(capped.items[49]!.content_text).toContain('bulk 5');
  });

  it('C6-10 marks expected changes in every format', async () => {
    const user = await seedUser('starter');
    const monitor = await seedMonitor(user.userId, { name: 'Pricing' });
    await seedEvent(monitor.id, { diff: 'Deploy changed price', expected: true });
    const created = await createFeedToken(env.DB, user.userId, 'starter', {
      expires_in_days: 90,
    });

    const jsonResponse = await app.request(
      `https://alertlark.test/feeds/${created.token}.json`,
      undefined,
      makeEnv(),
    );
    const parsed = (await jsonResponse.json()) as {
      items: { title: string; _alertlark: { expected: boolean } }[];
    };
    expect(parsed.items[0]!._alertlark.expected).toBe(true);
    expect(parsed.items[0]!.title.endsWith(' (expected)')).toBe(true);

    const atomText = await (
      await app.request(`https://alertlark.test/feeds/${created.token}.atom`, undefined, makeEnv())
    ).text();
    expect(atomText).toContain('<category term="expected"/>');
    expect(atomText).toContain('Pricing (expected)');

    const rssText = await (
      await app.request(`https://alertlark.test/feeds/${created.token}.rss`, undefined, makeEnv())
    ).text();
    expect(rssText).toContain('<category>expected</category>');
    expect(rssText).toContain('Pricing (expected)');
  });

  it('C6-11 escapes XML and keeps JSON fields as plain text', async () => {
    const user = await seedUser('starter');
    const monitorName = '<script>alert("x")</script> & Co';
    const diff = '<b>Price</b> & \u0007change';
    const monitor = await seedMonitor(user.userId, {
      name: monitorName,
      url: 'https://client.example/?a=1&b=2',
    });
    await seedEvent(monitor.id, { diff });
    const created = await createFeedToken(env.DB, user.userId, 'starter', {
      expires_in_days: 90,
    });

    const atomText = await (
      await app.request(`https://alertlark.test/feeds/${created.token}.atom`, undefined, makeEnv())
    ).text();
    const rssText = await (
      await app.request(`https://alertlark.test/feeds/${created.token}.rss`, undefined, makeEnv())
    ).text();
    for (const text of [atomText, rssText]) {
      expect(text).not.toContain('<script>');
      expect(text).toContain('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; Co');
      expect(text).not.toContain('\u0007');
      expect(text).toContain('&lt;b&gt;Price&lt;/b&gt; &amp; change');
      expect(text).toContain('https://client.example/?a=1&amp;b=2');
    }

    const jsonText = await (
      await app.request(`https://alertlark.test/feeds/${created.token}.json`, undefined, makeEnv())
    ).text();
    const parsed = JSON.parse(jsonText) as {
      items: { title: string; content_text: string }[];
    };
    expect(parsed.items[0]!.title).toBe(monitorName);
    expect(parsed.items[0]!.content_text).toBe(diff);
    expect(jsonText).not.toContain('content_html');
  });

  it('C6-12 sets no-store, noindex and no-referrer headers on feed responses', async () => {
    const user = await seedUser('starter');
    const monitor = await seedMonitor(user.userId);
    await seedEvent(monitor.id);
    const created = await createFeedToken(env.DB, user.userId, 'starter', {
      expires_in_days: 90,
    });
    const response = await app.request(
      `https://alertlark.test/feeds/${created.token}.json`,
      undefined,
      makeEnv(),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('x-robots-tag')).toBe('noindex, nofollow');
    expect(response.headers.get('referrer-policy')).toBe('no-referrer');
  });

  it('C6-13 returns generic 404 for unknown, malformed, expired, revoked and non-plan tokens', async () => {
    const user = await seedUser('starter');
    const monitor = await seedMonitor(user.userId);
    await seedEvent(monitor.id, { diff: 'Hello' });
    const active = await createFeedToken(env.DB, user.userId, 'starter', {
      expires_in_days: 30,
    });

    const unknown = await app.request(
      'https://alertlark.test/feeds/not-a-real-token-value.json',
      undefined,
      makeEnv(),
    );
    expect(unknown.status).toBe(404);
    expect(await unknown.text()).not.toContain('items');

    const unsupported = await app.request(
      `https://alertlark.test/feeds/${active.token}.xml`,
      undefined,
      makeEnv(),
    );
    expect(unsupported.status).toBe(404);

    const noExtension = await app.request(
      `https://alertlark.test/feeds/${active.token}`,
      undefined,
      makeEnv(),
    );
    expect(noExtension.status).toBe(404);

    const expired = await createFeedToken(env.DB, user.userId, 'starter', {
      expires_in_days: 30,
    });
    await env.DB.prepare('UPDATE change_feed_tokens SET expires_at = ? WHERE id = ?')
      .bind(Date.now() - 1000, expired.feedToken.id)
      .run();
    const expiredResponse = await app.request(
      `https://alertlark.test/feeds/${expired.token}.json`,
      undefined,
      makeEnv(),
    );
    expect(expiredResponse.status).toBe(404);

    await revokeFeedToken(env.DB, user.userId, active.feedToken.id);
    const revokedResponse = await app.request(
      `https://alertlark.test/feeds/${active.token}.json`,
      undefined,
      makeEnv(),
    );
    expect(revokedResponse.status).toBe(404);
    expect(await revokedResponse.text()).not.toContain('Hello');

    const downgraded = await createFeedToken(env.DB, user.userId, 'starter', {
      expires_in_days: 30,
    });
    await env.DB.prepare('UPDATE users SET plan = ? WHERE id = ?').bind('free', user.userId).run();
    const freeResponse = await app.request(
      `https://alertlark.test/feeds/${downgraded.token}.json`,
      undefined,
      makeEnv(),
    );
    expect(freeResponse.status).toBe(404);
  });

  it('C6-14 rate limits feed requests to 60 per minute per IP', async () => {
    const remaining = 60000 - (Date.now() % 60000);
    if (remaining < 10000) await new Promise((resolve) => setTimeout(resolve, remaining + 100));
    const user = await seedUser('starter');
    const monitor = await seedMonitor(user.userId);
    await seedEvent(monitor.id);
    const created = await createFeedToken(env.DB, user.userId, 'starter', {
      expires_in_days: 90,
    });
    const ip = '203.0.113.88';
    for (let index = 0; index < 60; index += 1) {
      const response = await app.request(
        `https://alertlark.test/feeds/${created.token}.json`,
        { headers: { 'cf-connecting-ip': ip } },
        makeEnv(),
      );
      expect(response.status).toBe(200);
    }
    const blocked = await app.request(
      `https://alertlark.test/feeds/${created.token}.json`,
      { headers: { 'cf-connecting-ip': ip } },
      makeEnv(),
    );
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get('retry-after'))).toBeGreaterThan(0);
    expect(await blocked.text()).not.toContain('"items"');
  });

  it('C6-15 revokes active feed tokens when the plan expires to Free', async () => {
    const user = await seedUser('starter', { planExpiresAt: Date.now() - 1000 });
    const created = await createFeedToken(env.DB, user.userId, 'starter', {
      expires_in_days: 90,
    });
    const result = await expirePlans(env.DB, Date.now());
    expect(result.expiredUsers).toBe(1);
    expect(result.revokedFeedTokens).toBe(1);
    const row = await env.DB.prepare('SELECT revoked_at FROM change_feed_tokens WHERE id = ?')
      .bind(created.feedToken.id)
      .first<{ revoked_at: number | null }>();
    expect(row?.revoked_at).not.toBeNull();
    const feed = await app.request(
      `https://alertlark.test/feeds/${created.token}.json`,
      undefined,
      makeEnv(),
    );
    expect(feed.status).toBe(404);
  });
});

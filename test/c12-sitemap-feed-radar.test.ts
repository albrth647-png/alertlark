import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { SESSION_COOKIE } from '../src/modules/auth/session';
import { sha256Hex } from '../src/modules/auth/tokens';
import { runScheduledTick } from '../src/modules/checker';
import { fetchPage, parseSitemapOrFeed } from '../src/modules/checker/fetch';
import { MAX_RADAR_ENTRIES } from '../src/modules/checker/radar';
import { createMonitor } from '../src/modules/monitors/service';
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
  cookie: string;
}

async function seedUser(plan: 'free' | 'starter' | 'pro' = 'free'): Promise<SeededUser> {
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

async function createApiKey(cookie: string): Promise<string> {
  const response = await app.request(
    'https://alertlark.test/api/v1/api-keys',
    {
      method: 'POST',
      headers: { cookie, 'content-type': 'application/json' },
      body: JSON.stringify({ label: 'radar' }),
    },
    makeEnv(),
  );
  expect(response.status).toBe(201);
  const body = (await response.json()) as { data: { key: string } };
  return body.data.key;
}

const baseSitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>https://example.com/a</loc><lastmod>2026-01-01</lastmod></url>
  <url><loc>https://example.com/b</loc></url>
</urlset>`;

beforeEach(async () => {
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

describe('C12 sitemap/feed RADAR parser', () => {
  it('C12-01 extracts sorted unique URLs from a sitemap', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>https://example.com/b</loc><lastmod>2026-01-02</lastmod></url>
  <url><loc>https://example.com/a</loc></url>
  <url><loc>https://example.com/b</loc></url>
</urlset>`;
    expect(parseSitemapOrFeed(xml)).toEqual([
      'https://example.com/a',
      'https://example.com/b | lastmod=2026-01-02',
    ]);
  });

  it('C12-01b extracts priority and changefreq from sitemap entries', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>https://example.com/a</loc><lastmod>2026-01-01</lastmod><priority>0.8</priority><changefreq>weekly</changefreq></url>
  <url><loc>https://example.com/b</loc></url>
</urlset>`;
    expect(parseSitemapOrFeed(xml)).toEqual([
      'https://example.com/a | lastmod=2026-01-01 | priority=0.8 | changefreq=weekly',
      'https://example.com/b',
    ]);
  });

  it('C12-02 extracts URLs from a sitemap index and namespaced elements', () => {
    const xml = `<sm:sitemapindex xmlns:sm="http://www.sitemaps.org/schemas/sitemap/0.9">
      <sm:sitemap><sm:loc>https://example.com/sitemap-1.xml</sm:loc></sm:sitemap>
    </sm:sitemapindex>`;
    expect(parseSitemapOrFeed(xml)).toEqual(['https://example.com/sitemap-1.xml']);
  });

  it('C12-03 extracts links from an RSS feed including dc:date and CDATA', () => {
    const xml = `<rss version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/"><channel>
      <item><title>A</title><link><![CDATA[https://example.com/a?x=1&y=2]]></link><dc:date>Mon, 01 Jan 2026</dc:date></item>
      <item><title>B</title><link>https://example.com/b?x=1&amp;y=2</link></item>
    </channel></rss>`;
    expect(parseSitemapOrFeed(xml)).toEqual([
      'https://example.com/a?x=1&y=2 | pubDate=Mon, 01 Jan 2026',
      'https://example.com/b?x=1&y=2',
    ]);
  });

  it('C12-04 extracts entries from an Atom feed and prefers alternate links', () => {
    const xml = `<feed xmlns="http://www.w3.org/2005/Atom">
      <entry>
        <title>A</title>
        <link rel="self" href="https://example.com/self"/>
        <link rel="alternate" href="https://example.com/a"/>
        <updated>2026-01-01T00:00:00Z</updated>
      </entry>
      <entry>
        <title>B</title>
        <link href="https://example.com/b"/>
        <published>2025-12-31T00:00:00Z</published>
      </entry>
    </feed>`;
    expect(parseSitemapOrFeed(xml)).toEqual([
      'https://example.com/a | updated=2026-01-01T00:00:00Z',
      'https://example.com/b | updated=2025-12-31T00:00:00Z',
    ]);
  });

  it('C12-05 returns null for ordinary HTML and malformed XML', () => {
    expect(parseSitemapOrFeed('<html><body>Hello</body></html>')).toBeNull();
    expect(parseSitemapOrFeed('<urlset><url><loc>https://example.com/a</loc></url>')).toBeNull();
    expect(
      parseSitemapOrFeed('<urlset><url><loc>https://example.com/a</loc></url></urlset'),
    ).toBeNull();
    expect(
      parseSitemapOrFeed('<urlset><url><loc>https://example.com/a?x=1&y=2</loc></url></urlset>'),
    ).toBeNull();
    expect(
      parseSitemapOrFeed('<urlset><url><loc>https://example.com/a</loc></url></urlset>extra'),
    ).toBeNull();
  });

  it('C12-05b rejects DOCTYPE/ENTITY, oversized documents and excessive entries', () => {
    expect(
      parseSitemapOrFeed(
        '<!DOCTYPE x [<!ENTITY e "boom">]><urlset><url><loc>https://example.com/a</loc></url></urlset>',
      ),
    ).toBeNull();
    const tooLarge = `<urlset>${' '.repeat(1024 * 1024 + 1)}<url><loc>https://example.com/a</loc></url></urlset>`;
    expect(parseSitemapOrFeed(tooLarge)).toBeNull();
    const items = Array.from(
      { length: MAX_RADAR_ENTRIES + 1 },
      (_, index) => `<url><loc>https://example.com/${index}</loc></url>`,
    ).join('');
    expect(parseSitemapOrFeed(`<urlset>${items}</urlset>`)).toBeNull();
  });

  it('C12-06 fetchPage normalizes a sitemap through the checker and supports explicit radar mode', async () => {
    const fetcher = async () =>
      new Response(baseSitemap, { status: 200, headers: { 'content-type': 'application/xml' } });
    const result = await fetchPage('https://example.com/sitemap.xml', null, 0, fetcher);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.page.content).toBe(
        'https://example.com/a | lastmod=2026-01-01\nhttps://example.com/b',
      );
      expect(result.page.selectorFound).toBe(true);
    }
    const explicit = await fetchPage(
      'https://example.com/sitemap.xml',
      null,
      0,
      fetcher,
      'sitemap',
    );
    expect(explicit.ok).toBe(true);
    if (explicit.ok) {
      expect(explicit.page.content).toBe(
        'https://example.com/a | lastmod=2026-01-01\nhttps://example.com/b',
      );
    }
  });

  it('C12-07 radar mode rejects invalid, mismatched, empty and truncated documents', async () => {
    const invalid = await fetchPage(
      'https://example.com/sitemap.xml',
      null,
      0,
      async () =>
        new Response('<urlset><url>', {
          status: 200,
          headers: { 'content-type': 'application/xml' },
        }),
      'sitemap',
    );
    expect(invalid).toEqual({
      ok: false,
      kind: 'structural',
      reason: 'radar_invalid_document',
    });

    const mismatch = await fetchPage(
      'https://example.com/feed.xml',
      null,
      0,
      async () =>
        new Response(
          '<feed xmlns="http://www.w3.org/2005/Atom"><entry><link href="https://example.com/a"/></entry></feed>',
          {
            status: 200,
            headers: { 'content-type': 'application/xml' },
          },
        ),
      'sitemap',
    );
    expect(mismatch).toEqual({
      ok: false,
      kind: 'structural',
      reason: 'radar_invalid_document',
    });

    const empty = await fetchPage(
      'https://example.com/sitemap.xml',
      null,
      0,
      async () => new Response('<urlset></urlset>', { status: 200 }),
      'sitemap',
    );
    expect(empty).toEqual({ ok: false, kind: 'structural', reason: 'radar_empty' });

    const huge = `<urlset><url><loc>https://example.com/a</loc></url>${' '.repeat(1024 * 1024 + 10)}</urlset>`;
    const truncated = await fetchPage(
      'https://example.com/sitemap.xml',
      null,
      0,
      async () =>
        new Response(huge, { status: 200, headers: { 'content-type': 'application/xml' } }),
      'sitemap',
    );
    expect(truncated).toEqual({ ok: false, kind: 'structural', reason: 'response_too_large' });
  });

  it('C12-08 radar fetch rejects a baseline shrink guard as structural', async () => {
    const shrink = await fetchPage(
      'https://example.com/sitemap.xml',
      null,
      1000,
      async () =>
        new Response(baseSitemap, { status: 200, headers: { 'content-type': 'application/xml' } }),
      'sitemap',
    );
    expect(shrink).toEqual({ ok: false, kind: 'structural', reason: 'content_shrunk' });
  });
});

describe('C12 Radar monitor API, plan limits and check pipeline', () => {
  it('C12-09 API creates and updates a dedicated Radar monitor', async () => {
    const user = await seedUser('starter');
    const key = await createApiKey(user.cookie);
    const headers = { authorization: `Bearer ${key}`, 'content-type': 'application/json' };
    const created = await app.request(
      'https://alertlark.test/api/v1/monitors',
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          name: 'Sitemap radar',
          url: 'https://example.com/sitemap.xml',
          interval_minutes: 60,
          webhook_url: 'https://hooks.example/alertlark',
          monitor_kind: 'radar',
          radar_mode: 'sitemap',
        }),
      },
      makeEnv(),
    );
    expect(created.status).toBe(201);
    const createdBody = (await created.json()) as {
      data: { id: string; monitor_kind: string; radar_mode: string | null };
    };
    expect(createdBody.data.monitor_kind).toBe('radar');
    expect(createdBody.data.radar_mode).toBe('sitemap');

    const updated = await app.request(
      `https://alertlark.test/api/v1/monitors/${createdBody.data.id}`,
      {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ radar_mode: 'feed' }),
      },
      makeEnv(),
    );
    expect(updated.status).toBe(200);
    const updatedBody = (await updated.json()) as {
      data: { monitor_kind: string; radar_mode: string | null };
    };
    expect(updatedBody.data.monitor_kind).toBe('radar');
    expect(updatedBody.data.radar_mode).toBe('feed');
  });

  it('C12-10 rejects radar with a selector or invalid mode and keeps plan limits', async () => {
    const user = await seedUser('free');
    const key = await createApiKey(user.cookie);
    const headers = { authorization: `Bearer ${key}`, 'content-type': 'application/json' };
    const withSelector = await app.request(
      'https://alertlark.test/api/v1/monitors',
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          name: 'Bad radar',
          url: 'https://example.com/sitemap.xml',
          selector: '.item',
          interval_minutes: 360,
          webhook_url: 'https://hooks.example/alertlark',
          monitor_kind: 'radar',
          radar_mode: 'sitemap',
        }),
      },
      makeEnv(),
    );
    expect(withSelector.status).toBe(400);
    expect(((await withSelector.json()) as { error: { code: string } }).error.code).toBe(
      'invalid_monitor',
    );

    const badMode = await app.request(
      'https://alertlark.test/api/v1/monitors',
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          name: 'Bad mode',
          url: 'https://example.com/sitemap.xml',
          interval_minutes: 360,
          webhook_url: 'https://hooks.example/alertlark',
          monitor_kind: 'radar',
          radar_mode: 'json',
        }),
      },
      makeEnv(),
    );
    expect(badMode.status).toBe(422);

    const first = await app.request(
      'https://alertlark.test/api/v1/monitors',
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          name: 'Radar one',
          url: 'https://example.com/sitemap.xml',
          interval_minutes: 360,
          webhook_url: 'https://hooks.example/alertlark',
          monitor_kind: 'radar',
          radar_mode: 'auto',
        }),
      },
      makeEnv(),
    );
    expect(first.status).toBe(201);
    const second = await app.request(
      'https://alertlark.test/api/v1/monitors',
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          name: 'Radar two',
          url: 'https://example.com/feed.xml',
          interval_minutes: 360,
          webhook_url: 'https://hooks.example/alertlark',
          monitor_kind: 'radar',
          radar_mode: 'feed',
        }),
      },
      makeEnv(),
    );
    expect(second.status).toBe(403);
    expect(((await second.json()) as { error: { code: string } }).error.code).toBe('plan_limit');

    const starter = await seedUser('starter');
    const starterKey = await createApiKey(starter.cookie);
    const starterHeaders = {
      authorization: `Bearer ${starterKey}`,
      'content-type': 'application/json',
    };
    for (let index = 0; index < 2; index += 1) {
      const response = await app.request(
        'https://alertlark.test/api/v1/monitors',
        {
          method: 'POST',
          headers: starterHeaders,
          body: JSON.stringify({
            name: `Starter radar ${index}`,
            url: `https://example.com/sitemap-${index}.xml`,
            interval_minutes: 60,
            webhook_url: 'https://hooks.example/alertlark',
            monitor_kind: 'radar',
            radar_mode: 'sitemap',
          }),
        },
        makeEnv(),
      );
      expect(response.status).toBe(201);
    }
  });

  it('C12-11 web form and detail page expose Radar fields', async () => {
    const user = await seedUser('starter');
    const form = await app.request(
      'https://alertlark.test/app/monitors/new',
      { headers: { cookie: user.cookie } },
      makeEnv(),
    );
    expect(form.status).toBe(200);
    const formHtml = await form.text();
    expect(formHtml).toContain('name="monitor_kind"');
    expect(formHtml).toContain('name="radar_mode"');
    expect(formHtml).toContain('Sitemap / Feed Radar');

    const created = await app.request(
      'https://alertlark.test/app/monitors',
      {
        method: 'POST',
        headers: {
          cookie: user.cookie,
          'content-type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          name: 'Feed radar',
          client_label: '',
          url: 'https://example.com/feed.xml',
          selector: '',
          interval_minutes: '60',
          webhook_url: 'https://hooks.example/alertlark',
          verify_enabled: '1',
          verify_delay_seconds: '60',
          monitor_kind: 'radar',
          radar_mode: 'feed',
        }).toString(),
      },
      makeEnv(),
    );
    expect(created.status).toBe(303);
    const row = await env.DB.prepare(
      'SELECT id, monitor_kind, radar_mode FROM monitors WHERE user_id = ?',
    )
      .bind(user.userId)
      .first<{ id: string; monitor_kind: string; radar_mode: string }>();
    expect(row).toMatchObject({ monitor_kind: 'radar', radar_mode: 'feed' });
    const detail = await app.request(
      `https://alertlark.test/app/monitors/${row?.id}`,
      { headers: { cookie: user.cookie } },
      makeEnv(),
    );
    expect(detail.status).toBe(200);
    expect(await detail.text()).toContain('Sitemap / Feed Radar (feed)');
  });

  it('C12-12 checker detects added and removed Radar entries', async () => {
    const user = await seedUser('starter');
    const monitor = await createMonitor(
      env.DB,
      user.userId,
      'starter',
      {
        name: 'Radar change monitor',
        url: 'https://example.com/sitemap.xml',
        selector: null,
        client_label: null,
        interval_minutes: 60,
        webhook_url: 'https://hooks.example/alertlark',
        verify_enabled: 0,
        verify_delay_seconds: 30,
        monitor_kind: 'radar',
        radar_mode: 'sitemap',
      },
      Date.now(),
      makeEnv(),
    );

    let xml = baseSitemap;
    const fetcher = async (url: string): Promise<Response> => {
      if (url.includes('hooks.example')) return new Response('', { status: 200 });
      return new Response(xml, { status: 200, headers: { 'content-type': 'application/xml' } });
    };
    await runScheduledTick(env.DB, Date.now(), fetcher);
    const baseline = await env.DB.prepare(
      'SELECT content FROM snapshots WHERE monitor_id = ? AND kind = ?',
    )
      .bind(monitor.id, 'baseline')
      .first<{ content: string }>();
    expect(baseline?.content).toBe(
      'https://example.com/a | lastmod=2026-01-01\nhttps://example.com/b',
    );

    xml = `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
      <url><loc>https://example.com/a</loc><lastmod>2026-01-01</lastmod></url>
      <url><loc>https://example.com/b</loc></url>
      <url><loc>https://example.com/c</loc><lastmod>2026-01-03</lastmod></url>
    </urlset>`;
    await env.DB.prepare('UPDATE monitors SET next_check_at = 0 WHERE id = ?')
      .bind(monitor.id)
      .run();
    await runScheduledTick(env.DB, Date.now() + 1000, fetcher);
    const added = await env.DB.prepare(
      "SELECT diff FROM events WHERE monitor_id = ? AND type = 'change.detected' ORDER BY created_at DESC LIMIT 1",
    )
      .bind(monitor.id)
      .first<{ diff: string }>();
    expect(added?.diff).toContain('com/c | lastmod=2026-01-03');
    expect(added?.diff).toContain('+');

    xml = `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
      <url><loc>https://example.com/a</loc><lastmod>2026-01-01</lastmod></url>
    </urlset>`;
    await env.DB.prepare('UPDATE monitors SET next_check_at = 0 WHERE id = ?')
      .bind(monitor.id)
      .run();
    await runScheduledTick(env.DB, Date.now() + 2000, fetcher);
    const events = await env.DB.prepare(
      "SELECT diff FROM events WHERE monitor_id = ? AND type = 'change.detected' ORDER BY created_at DESC",
    )
      .bind(monitor.id)
      .all<{ diff: string }>();
    expect(events.results.some((event) => event.diff.includes('com/b'))).toBe(true);
    expect(events.results.some((event) => event.diff.includes('-'))).toBe(true);
  });
});

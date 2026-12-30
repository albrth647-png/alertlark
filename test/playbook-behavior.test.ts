import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { runScheduledTick } from '../src/modules/checker';
import { createMonitor } from '../src/modules/monitors/service';
import { createRule } from '../src/modules/monitors/rules';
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

async function seedUser(plan: 'free' | 'starter' | 'pro' = 'starter'): Promise<{ userId: string }> {
  const userId = `usr_${crypto.randomUUID()}`;
  const suffix = crypto.randomUUID().slice(0, 8);
  const now = Date.now();
  await env.DB.prepare(
    'INSERT INTO users (id, github_id, github_login, email, plan, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
  )
    .bind(userId, `gh_${suffix}`, `user_${suffix}`, `user_${suffix}@example.com`, plan, now, now)
    .run();
  return { userId };
}

async function cleanup() {
  await env.DB.prepare('DELETE FROM webhook_deliveries').run();
  await env.DB.prepare('DELETE FROM events').run();
  await env.DB.prepare('DELETE FROM change_candidates').run();
  await env.DB.prepare('DELETE FROM snapshots').run();
  await env.DB.prepare('DELETE FROM monitor_daily_stats').run();
  await env.DB.prepare('DELETE FROM monitor_rules').run();
  await env.DB.prepare('DELETE FROM monitors').run();
  await env.DB.prepare('DELETE FROM api_keys').run();
  await env.DB.prepare('DELETE FROM sessions').run();
  await env.DB.prepare('DELETE FROM users').run();
}

beforeEach(async () => {
  await cleanup();
});

describe('PB-BEH robots-txt', () => {
  it('detects a Disallow change in a robots.txt fixture', async () => {
    const user = await seedUser('starter');
    const monitor = await createMonitor(
      env.DB,
      user.userId,
      'starter',
      {
        name: 'Robots.txt',
        url: 'https://example.com/robots.txt',
        selector: null,
        client_label: null,
        interval_minutes: 360,
        webhook_url: 'https://hooks.example/alertlark',
        verify_enabled: 0,
        verify_delay_seconds: 60,
        monitor_kind: 'page',
        radar_mode: 'auto',
      },
      Date.now(),
      makeEnv(),
    );

    let body = 'User-agent: *\nDisallow: /admin\nSitemap: https://example.com/sitemap.xml';
    const fetcher = async (url: string) => {
      if (url.includes('hooks.example')) return new Response('', { status: 200 });
      return new Response(body, { status: 200, headers: { 'content-type': 'text/plain' } });
    };
    await runScheduledTick(env.DB, Date.now(), fetcher);
    body = 'User-agent: *\nDisallow: /secret\nSitemap: https://example.com/sitemap.xml';
    await env.DB.prepare('UPDATE monitors SET next_check_at = 0 WHERE id = ?')
      .bind(monitor.id)
      .run();
    await runScheduledTick(env.DB, Date.now() + 1000, fetcher);
    const evt = await env.DB.prepare(
      "SELECT diff FROM events WHERE monitor_id = ? AND type = 'change.detected' ORDER BY created_at DESC LIMIT 1",
    )
      .bind(monitor.id)
      .first<{ diff: string }>();
    expect(evt).not.toBeNull();
    expect(evt!.diff).toContain('Disallow');
    expect(evt!.diff).toContain('+');
  });
});

describe('PB-BEH security-txt', () => {
  it('detects an Expires change in a security.txt fixture', async () => {
    const user = await seedUser('starter');
    const monitor = await createMonitor(
      env.DB,
      user.userId,
      'starter',
      {
        name: 'Security.txt',
        url: 'https://example.com/.well-known/security.txt',
        selector: null,
        client_label: null,
        interval_minutes: 1440,
        webhook_url: 'https://hooks.example/alertlark',
        verify_enabled: 0,
        verify_delay_seconds: 60,
        monitor_kind: 'page',
        radar_mode: 'auto',
      },
      Date.now(),
      makeEnv(),
    );

    let body =
      'Contact: mailto:sec@example.com\nExpires: 2027-01-01T00:00:00.000Z\nPolicy: https://example.com/policy';
    const fetcher = async (url: string) => {
      if (url.includes('hooks.example')) return new Response('', { status: 200 });
      return new Response(body, { status: 200, headers: { 'content-type': 'text/plain' } });
    };
    await runScheduledTick(env.DB, Date.now(), fetcher);
    body =
      'Contact: mailto:sec@example.com\nExpires: 2028-01-01T00:00:00.000Z\nPolicy: https://example.com/policy';
    await env.DB.prepare('UPDATE monitors SET next_check_at = 0 WHERE id = ?')
      .bind(monitor.id)
      .run();
    await runScheduledTick(env.DB, Date.now() + 1000, fetcher);
    const evt = await env.DB.prepare(
      "SELECT diff FROM events WHERE monitor_id = ? AND type = 'change.detected' ORDER BY created_at DESC LIMIT 1",
    )
      .bind(monitor.id)
      .first<{ diff: string }>();
    expect(evt).not.toBeNull();
    expect(evt!.diff).toContain('Expires');
  });
});

describe('PB-BEH llms-txt', () => {
  it('detects a section change in an llms.txt fixture', async () => {
    const user = await seedUser('starter');
    const monitor = await createMonitor(
      env.DB,
      user.userId,
      'starter',
      {
        name: 'llms.txt',
        url: 'https://example.com/llms.txt',
        selector: null,
        client_label: null,
        interval_minutes: 360,
        webhook_url: 'https://hooks.example/alertlark',
        verify_enabled: 0,
        verify_delay_seconds: 60,
        monitor_kind: 'page',
        radar_mode: 'auto',
      },
      Date.now(),
      makeEnv(),
    );

    let body =
      '# Acme\n## Docs\n- https://example.com/docs\n## Optional\n- https://example.com/extra';
    const fetcher = async (url: string) => {
      if (url.includes('hooks.example')) return new Response('', { status: 200 });
      return new Response(body, { status: 200, headers: { 'content-type': 'text/plain' } });
    };
    await runScheduledTick(env.DB, Date.now(), fetcher);
    body =
      '# Acme\n## Docs\n- https://example.com/docs\n## Optional\n- https://example.com/changed';
    await env.DB.prepare('UPDATE monitors SET next_check_at = 0 WHERE id = ?')
      .bind(monitor.id)
      .run();
    await runScheduledTick(env.DB, Date.now() + 1000, fetcher);
    const evt = await env.DB.prepare(
      "SELECT diff FROM events WHERE monitor_id = ? AND type = 'change.detected' ORDER BY created_at DESC LIMIT 1",
    )
      .bind(monitor.id)
      .first<{ diff: string }>();
    expect(evt).not.toBeNull();
    expect(evt!.diff).toContain('changed');
  });
});

describe('PB-BEH json-ld', () => {
  it('detects a price change in a JSON-LD fixture', async () => {
    const user = await seedUser('starter');
    const monitor = await createMonitor(
      env.DB,
      user.userId,
      'starter',
      {
        name: 'JSON-LD',
        url: 'https://example.com/product',
        selector: 'script[type="application/ld+json"]',
        client_label: null,
        interval_minutes: 360,
        webhook_url: 'https://hooks.example/alertlark',
        verify_enabled: 0,
        verify_delay_seconds: 60,
        monitor_kind: 'page',
        radar_mode: 'auto',
      },
      Date.now(),
      makeEnv(),
    );

    const html = (price: string) =>
      `<html><body><script type="application/ld+json">{"@type":"Product","offers":{"price":"${price}","availability":"InStock"}}</script></body></html>`;
    let body = html('10.00');
    const fetcher = async (url: string) => {
      if (url.includes('hooks.example')) return new Response('', { status: 200 });
      return new Response(body, { status: 200, headers: { 'content-type': 'text/html' } });
    };
    await runScheduledTick(env.DB, Date.now(), fetcher);
    body = html('12.00');
    await env.DB.prepare('UPDATE monitors SET next_check_at = 0 WHERE id = ?')
      .bind(monitor.id)
      .run();
    await runScheduledTick(env.DB, Date.now() + 1000, fetcher);
    const evt = await env.DB.prepare(
      "SELECT diff FROM events WHERE monitor_id = ? AND type = 'change.detected' ORDER BY created_at DESC LIMIT 1",
    )
      .bind(monitor.id)
      .first<{ diff: string }>();
    expect(evt).not.toBeNull();
    expect(evt!.diff).toContain('"price":"12.');
  });
});

describe('PB-BEH sitemap', () => {
  it('detects a new URL and priority/changefreq changes', async () => {
    const user = await seedUser('starter');
    const monitor = await createMonitor(
      env.DB,
      user.userId,
      'starter',
      {
        name: 'Sitemap',
        url: 'https://example.com/sitemap.xml',
        selector: null,
        client_label: null,
        interval_minutes: 360,
        webhook_url: 'https://hooks.example/alertlark',
        verify_enabled: 0,
        verify_delay_seconds: 60,
        monitor_kind: 'radar',
        radar_mode: 'sitemap',
      },
      Date.now(),
      makeEnv(),
    );

    let xml = `<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
      <url><loc>https://example.com/a</loc><lastmod>2026-01-01</lastmod><priority>0.8</priority><changefreq>weekly</changefreq></url>
    </urlset>`;
    const fetcher = async (url: string) => {
      if (url.includes('hooks.example')) return new Response('', { status: 200 });
      return new Response(xml, { status: 200, headers: { 'content-type': 'application/xml' } });
    };
    await runScheduledTick(env.DB, Date.now(), fetcher);
    const baseline = await env.DB.prepare(
      'SELECT content FROM snapshots WHERE monitor_id = ? AND kind = ?',
    )
      .bind(monitor.id, 'baseline')
      .first<{ content: string }>();
    expect(baseline?.content).toContain('priority=0.8');
    expect(baseline?.content).toContain('changefreq=weekly');

    xml = `<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
      <url><loc>https://example.com/a</loc><lastmod>2026-01-01</lastmod><priority>0.5</priority><changefreq>daily</changefreq></url>
      <url><loc>https://example.com/b</loc><lastmod>2026-01-02</lastmod></url>
    </urlset>`;
    await env.DB.prepare('UPDATE monitors SET next_check_at = 0 WHERE id = ?')
      .bind(monitor.id)
      .run();
    await runScheduledTick(env.DB, Date.now() + 1000, fetcher);
    const evt = await env.DB.prepare(
      "SELECT diff FROM events WHERE monitor_id = ? AND type = 'change.detected' ORDER BY created_at DESC LIMIT 1",
    )
      .bind(monitor.id)
      .first<{ diff: string }>();
    expect(evt).not.toBeNull();
    expect(evt!.diff).toContain('changefreq=daily');
  });
});

describe('PB-BEH rss-atom', () => {
  it('detects a new entry in an RSS feed', async () => {
    const user = await seedUser('starter');
    const monitor = await createMonitor(
      env.DB,
      user.userId,
      'starter',
      {
        name: 'RSS feed',
        url: 'https://example.com/feed.xml',
        selector: null,
        client_label: null,
        interval_minutes: 60,
        webhook_url: 'https://hooks.example/alertlark',
        verify_enabled: 0,
        verify_delay_seconds: 60,
        monitor_kind: 'radar',
        radar_mode: 'feed',
      },
      Date.now(),
      makeEnv(),
    );

    let xml = `<rss version="2.0"><channel><item><title>A</title><link>https://example.com/a</link><pubDate>Mon, 01 Jan 2026</pubDate></item></channel></rss>`;
    const fetcher = async (url: string) => {
      if (url.includes('hooks.example')) return new Response('', { status: 200 });
      return new Response(xml, { status: 200, headers: { 'content-type': 'application/xml' } });
    };
    await runScheduledTick(env.DB, Date.now(), fetcher);
    xml = `<rss version="2.0"><channel><item><title>A</title><link>https://example.com/a</link><pubDate>Mon, 01 Jan 2026</pubDate></item><item><title>B</title><link>https://example.com/b</link></item></channel></rss>`;
    await env.DB.prepare('UPDATE monitors SET next_check_at = 0 WHERE id = ?')
      .bind(monitor.id)
      .run();
    await runScheduledTick(env.DB, Date.now() + 1000, fetcher);
    const evt = await env.DB.prepare(
      "SELECT diff FROM events WHERE monitor_id = ? AND type = 'change.detected' ORDER BY created_at DESC LIMIT 1",
    )
      .bind(monitor.id)
      .first<{ diff: string }>();
    expect(evt).not.toBeNull();
    expect(evt!.diff).toContain('com/b');
  });
});

describe('PB-BEH docs noise does not suppress', () => {
  it('detects a version change even with Edit this page noise rule', async () => {
    const user = await seedUser('starter');
    const monitor = await createMonitor(
      env.DB,
      user.userId,
      'starter',
      {
        name: 'Docs',
        url: 'https://example.com/docs',
        selector: 'main',
        client_label: null,
        interval_minutes: 360,
        webhook_url: 'https://hooks.example/alertlark',
        verify_enabled: 0,
        verify_delay_seconds: 60,
        monitor_kind: 'page',
        radar_mode: 'auto',
      },
      Date.now(),
      makeEnv(),
    );
    await createRule(env.DB, user.userId, monitor.id, {
      type: 'ignore_line_contains',
      pattern: 'Edit this page',
      active: 1,
    });

    const html = (version: string) =>
      `<html><body><main><h1>Docs</h1><p>Version ${version}</p><a>Edit this page</a></main></body></html>`;
    let body = html('1.0');
    const fetcher = async (url: string) => {
      if (url.includes('hooks.example')) return new Response('', { status: 200 });
      return new Response(body, { status: 200, headers: { 'content-type': 'text/html' } });
    };
    await runScheduledTick(env.DB, Date.now(), fetcher);
    body = html('2.0');
    await env.DB.prepare('UPDATE monitors SET next_check_at = 0 WHERE id = ?')
      .bind(monitor.id)
      .run();
    await runScheduledTick(env.DB, Date.now() + 1000, fetcher);
    const evt = await env.DB.prepare(
      "SELECT diff FROM events WHERE monitor_id = ? AND type = 'change.detected' ORDER BY created_at DESC LIMIT 1",
    )
      .bind(monitor.id)
      .first<{ diff: string }>();
    expect(evt).not.toBeNull();
    expect(evt!.diff).toContain('Version 2.');
  });
});

import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { SESSION_COOKIE } from '../src/modules/auth/session';
import { sha256Hex } from '../src/modules/auth/tokens';
import { PLAYBOOKS } from '../src/modules/web/playbooks';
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

async function seedUser(plan: 'free' | 'starter' | 'pro' = 'free'): Promise<string> {
  const userId = `usr_${crypto.randomUUID()}`;
  const suffix = crypto.randomUUID().slice(0, 8);
  const now = Date.now();
  await env.DB.prepare(
    'INSERT INTO users (id, github_id, github_login, email, plan, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
  )
    .bind(userId, `gh_${suffix}`, `user_${suffix}`, `user_${suffix}@example.com`, plan, now, now)
    .run();
  const token = `token_${crypto.randomUUID()}`;
  await env.DB.prepare(
    'INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)',
  )
    .bind(`ses_${crypto.randomUUID()}`, userId, await sha256Hex(token), now + 86400000, now)
    .run();
  return `${SESSION_COOKIE}=${token}`;
}

const app = createApp();

async function countRows(table: 'monitors' | 'monitor_rules'): Promise<number> {
  const row = await env.DB.prepare(`SELECT COUNT(*) AS total FROM ${table}`).first<{
    total: number;
  }>();
  return row?.total ?? 0;
}

beforeEach(async () => {
  await env.DB.prepare('DELETE FROM audit_logs').run();
  await env.DB.prepare('DELETE FROM monitor_rules').run();
  await env.DB.prepare('DELETE FROM monitors').run();
  await env.DB.prepare('DELETE FROM sessions').run();
  await env.DB.prepare('DELETE FROM users').run();
});

describe('PB-01 playbook catalog', () => {
  it('PB-01 lists all four playbooks without creating monitors or rules', async () => {
    expect(PLAYBOOKS.map((playbook) => playbook.title)).toEqual([
      'Pricing Page',
      'Terms/Policy',
      'Client Critical Pages',
      'Docs/Changelog',
      'Robots.txt (RFC 9309)',
      'Sitemap (sitemap.xml)',
      'Security.txt (RFC 9116)',
      'JSON-LD / schema.org',
      'llms.txt (proposal, not a standard)',
    ]);
    const cookie = await seedUser('free');
    const response = await app.request(
      'https://alertlark.test/app/playbooks',
      { headers: { cookie } },
      makeEnv(),
    );
    expect(response.status).toBe(200);
    const html = await response.text();
    for (const playbook of PLAYBOOKS) {
      expect(html).toContain(playbook.title);
      expect(html).toContain(`/app/monitors/new?playbook=${playbook.id}`);
      expect(html).toContain(playbook.suggestedName);
    }
    expect(await countRows('monitors')).toBe(0);
    expect(await countRows('monitor_rules')).toBe(0);
  });
});

describe('PB-02 playbook prefill', () => {
  it('PB-02 prefills editable fields, checklist and plan-adjusted interval', async () => {
    const cookie = await seedUser('free');
    const pricing = PLAYBOOKS.find((playbook) => playbook.id === 'pricing')!;
    const freeResponse = await app.request(
      'https://alertlark.test/app/monitors/new?playbook=pricing',
      { headers: { cookie } },
      makeEnv(),
    );
    expect(freeResponse.status).toBe(200);
    const freeHtml = await freeResponse.text();
    expect(freeHtml).toContain(pricing.title);
    expect(freeHtml).toContain('Checklist: what to watch');
    for (const item of pricing.checklist) expect(freeHtml).toContain(item);
    expect(freeHtml).toContain(`value="${pricing.suggestedName}"`);
    expect(freeHtml).toContain(`value="${pricing.suggestedSelector}"`);
    expect(freeHtml).toContain('value="360"');
    expect(freeHtml).not.toContain('readonly');
    for (const rule of pricing.suggestedRules) {
      expect(freeHtml).toContain(`name="rule" value="${rule}"`);
    }
    expect(await countRows('monitors')).toBe(0);
    expect(await countRows('monitor_rules')).toBe(0);

    const starterCookie = await seedUser('starter');
    const starterResponse = await app.request(
      'https://alertlark.test/app/monitors/new?playbook=pricing',
      { headers: { cookie: starterCookie } },
      makeEnv(),
    );
    const starterHtml = await starterResponse.text();
    expect(starterHtml).toContain(`value="${pricing.recommendedIntervalMinutes}"`);
  });
});

describe('PB-03 playbook creation', () => {
  it('PB-03 creates only checked suggested rules and respects plan limits', async () => {
    const cookie = await seedUser('free');
    const pricing = PLAYBOOKS.find((playbook) => playbook.id === 'pricing')!;
    const body = new URLSearchParams({
      name: 'Edited playbook monitor',
      client_label: 'Acme',
      url: 'https://example.com/pricing',
      selector: '.pricing',
      interval_minutes: '360',
      webhook_url: 'https://hooks.example/alertlark',
      verify_enabled: '1',
      verify_delay_seconds: '60',
    });
    body.append('rule', pricing.suggestedRules[0]!);
    body.append('rule', pricing.suggestedRules[1]!);
    const created = await app.request(
      'https://alertlark.test/app/monitors',
      {
        method: 'POST',
        headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' },
        body: body.toString(),
      },
      makeEnv(),
    );
    expect(created.status).toBe(303);
    const monitor = await env.DB.prepare('SELECT name, selector FROM monitors').first<{
      name: string;
      selector: string;
    }>();
    expect(monitor).toEqual({ name: 'Edited playbook monitor', selector: '.pricing' });
    const rules = await env.DB.prepare('SELECT pattern FROM monitor_rules ORDER BY pattern').all<{
      pattern: string;
    }>();
    expect(rules.results.map((row) => row.pattern).sort()).toEqual(
      pricing.suggestedRules.slice(0, 2).sort(),
    );

    const second = await app.request(
      'https://alertlark.test/app/monitors',
      {
        method: 'POST',
        headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          ...Object.fromEntries(body),
          name: 'Second monitor',
          url: 'https://example.com/other',
        }).toString(),
      },
      makeEnv(),
    );
    expect(second.status).toBe(303);
    expect(await countRows('monitors')).toBe(2);

    const third = await app.request(
      'https://alertlark.test/app/monitors',
      {
        method: 'POST',
        headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          ...Object.fromEntries(body),
          name: 'Over limit monitor',
          url: 'https://example.com/third',
        }).toString(),
      },
      makeEnv(),
    );
    expect(third.status).toBe(403);
    expect(await third.text()).toContain('Pause or delete one first');
    expect(await countRows('monitors')).toBe(2);
  });
});

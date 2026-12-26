import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { generateKeyBytes } from '../src/modules/connectors/crypto';
import { createConnection } from '../src/modules/connectors/service';
import { notionAdapter } from '../src/modules/connectors/providers/notion';
import { stripeAdapter } from '../src/modules/connectors/providers/stripe';
import { hubspotAdapter } from '../src/modules/connectors/providers/hubspot';
import { atlassianAdapter } from '../src/modules/connectors/providers/atlassian';
import { customApiAdapter } from '../src/modules/connectors/providers/custom_api';
import { customOauthAdapter } from '../src/modules/connectors/providers/custom_oauth';
import { microsoft365Adapter } from '../src/modules/connectors/providers/microsoft365';
import { recordUsage } from '../src/modules/connectors/usage';

function makeKeyring() {
  const key = generateKeyBytes();
  return { 1: key };
}

async function seedUser(id: string) {
  const now = Date.now();
  await env.DB.prepare(
    'INSERT INTO users (id, github_id, github_login, email, plan, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
  )
    .bind(id, `gh_${id}`, id, `${id}@example.com`, 'starter', now, now)
    .run();
  return id;
}

beforeEach(async () => {
  await env.DB.prepare('DELETE FROM connector_usage_daily').run();
  await env.DB.prepare('DELETE FROM connections').run();
  await env.DB.prepare('DELETE FROM users').run();
});

describe('connectors h3 providers', () => {
  it('NOTION-01 reads a database', async () => {
    const userId = await seedUser('n1');
    const keyring = makeKeyring();
    const conn = await createConnection(
      env.DB,
      userId,
      {
        provider: 'notion',
        authType: 'oauth',
        displayName: 'Notion',
        accessToken: 'ntn_x',
      },
      keyring,
    );
    const fetcher = async () => new Response(JSON.stringify({ results: [] }), { status: 200 });
    const snap = await notionAdapter.getSnapshot(
      conn,
      { connectionId: conn.id, resource: 'database', id: 'db1' },
      keyring,
      fetcher,
    );
    expect(snap.status).toBe(200);
  });

  it('STRIPE-01 reads customers', async () => {
    const userId = await seedUser('st1');
    const keyring = makeKeyring();
    const conn = await createConnection(
      env.DB,
      userId,
      {
        provider: 'stripe',
        authType: 'oauth',
        displayName: 'Stripe',
        accessToken: 'sk_test_x',
      },
      keyring,
    );
    const fetcher = async () => new Response(JSON.stringify({ data: [] }), { status: 200 });
    const snap = await stripeAdapter.getSnapshot(
      conn,
      { connectionId: conn.id, resource: 'customers' },
      keyring,
      fetcher,
    );
    expect(snap.content).toContain('data');
  });

  it('HUBSPOT-01 reads contacts', async () => {
    const userId = await seedUser('h1');
    const keyring = makeKeyring();
    const conn = await createConnection(
      env.DB,
      userId,
      {
        provider: 'hubspot',
        authType: 'oauth',
        displayName: 'HubSpot',
        accessToken: 'pat_x',
      },
      keyring,
    );
    const fetcher = async () => new Response(JSON.stringify({ results: [] }), { status: 200 });
    const snap = await hubspotAdapter.getSnapshot(
      conn,
      { connectionId: conn.id, object: 'contacts' },
      keyring,
      fetcher,
    );
    expect(snap.status).toBe(200);
  });

  it('ATLASSIAN-01 reads jira issues', async () => {
    const userId = await seedUser('a1');
    const keyring = makeKeyring();
    const conn = await createConnection(
      env.DB,
      userId,
      {
        provider: 'atlassian',
        authType: 'oauth',
        displayName: 'Jira',
        accessToken: 'at_x',
        externalAccountId: 'cloud-1',
      },
      keyring,
    );
    const fetcher = async () => new Response(JSON.stringify({ issues: [] }), { status: 200 });
    const snap = await atlassianAdapter.getSnapshot(
      conn,
      { connectionId: conn.id, cloudId: 'cloud-1', product: 'jira' },
      keyring,
      fetcher,
    );
    expect(snap.status).toBe(200);
  });

  it('CUSTOM-API-01 fetches a public url', async () => {
    const userId = await seedUser('c1');
    const keyring = makeKeyring();
    const conn = await createConnection(
      env.DB,
      userId,
      {
        provider: 'custom_api',
        authType: 'custom_api',
        displayName: 'Custom',
        accessToken: 'tok_custom',
      },
      keyring,
    );
    const fetcher = async () => new Response(JSON.stringify({ ok: true }), { status: 200 });
    const snap = await customApiAdapter.getSnapshot(
      conn,
      { connectionId: conn.id, url: 'https://api.example.com/data' },
      keyring,
      fetcher,
    );
    expect(snap.content).toContain('ok');
  });

  it('CUSTOM-API-02 rejects private url (SSRF)', async () => {
    const userId = await seedUser('c2');
    const keyring = makeKeyring();
    const conn = await createConnection(
      env.DB,
      userId,
      {
        provider: 'custom_api',
        authType: 'custom_api',
        displayName: 'Custom',
        accessToken: 'tok',
      },
      keyring,
    );
    const fetcher = async () => new Response('{}', { status: 200 });
    await expect(
      customApiAdapter.getSnapshot(
        conn,
        { connectionId: conn.id, url: 'http://127.0.0.1/secret' },
        keyring,
        fetcher,
      ),
    ).rejects.toThrow('invalid_url');
  });

  it('CUSTOM-OAUTH-01 requires token', async () => {
    const userId = await seedUser('co1');
    const keyring = makeKeyring();
    const conn = await createConnection(
      env.DB,
      userId,
      {
        provider: 'custom_oauth',
        authType: 'custom_oauth',
        displayName: 'Custom OAuth',
      },
      keyring,
    );
    const fetcher = async () => new Response('{}', { status: 200 });
    await expect(
      customOauthAdapter.getSnapshot(
        conn,
        { connectionId: conn.id, url: 'https://api.example.com/data' },
        keyring,
        fetcher,
      ),
    ).rejects.toThrow('missing_access_token');
  });

  it('M365-01 reads a graph resource', async () => {
    const userId = await seedUser('m1');
    const keyring = makeKeyring();
    const conn = await createConnection(
      env.DB,
      userId,
      {
        provider: 'microsoft365',
        authType: 'oauth',
        displayName: 'M365',
        accessToken: 'ms_tok',
      },
      keyring,
    );
    const fetcher = async () => new Response(JSON.stringify({ value: [] }), { status: 200 });
    const snap = await microsoft365Adapter.getSnapshot(
      conn,
      { connectionId: conn.id, path: '/me/drive/root/children' },
      keyring,
      fetcher,
    );
    expect(snap.status).toBe(200);
    expect(snap.content).toContain('value');
  });

  it('M365-02 surfaces 401', async () => {
    const userId = await seedUser('m2');
    const keyring = makeKeyring();
    const conn = await createConnection(
      env.DB,
      userId,
      {
        provider: 'microsoft365',
        authType: 'oauth',
        displayName: 'M365',
        accessToken: 'ms_tok',
      },
      keyring,
    );
    const fetcher = async () => new Response('unauth', { status: 401 });
    await expect(
      microsoft365Adapter.getSnapshot(
        conn,
        { connectionId: conn.id, path: '/me/drive/root/children' },
        keyring,
        fetcher,
      ),
    ).rejects.toThrow('m365_unauthorized');
  });

  it('M365-03 surfaces 429', async () => {
    const userId = await seedUser('m3');
    const keyring = makeKeyring();
    const conn = await createConnection(
      env.DB,
      userId,
      {
        provider: 'microsoft365',
        authType: 'oauth',
        displayName: 'M365',
        accessToken: 'ms_tok',
      },
      keyring,
    );
    const fetcher = async () => new Response('rate', { status: 429 });
    await expect(
      microsoft365Adapter.getSnapshot(
        conn,
        { connectionId: conn.id, path: '/me/drive/root/children' },
        keyring,
        fetcher,
      ),
    ).rejects.toThrow('m365_rate_limited');
  });

  it('USAGE-01 records and increments daily usage', async () => {
    const userId = await seedUser('u1');
    const keyring = makeKeyring();
    const conn = await createConnection(
      env.DB,
      userId,
      {
        provider: 'notion',
        authType: 'oauth',
        displayName: 'N',
        accessToken: 't',
      },
      keyring,
    );
    const day = Date.now() - (Date.now() % 86400000);
    await recordUsage(env.DB, conn.id, day, {
      checksTotal: 1,
      checksSuccess: 1,
      providerCalls: 1,
      bytesRead: 10,
    });
    await recordUsage(env.DB, conn.id, day, { checksTotal: 1, checksFailed: 1 });
    const row = await env.DB.prepare(
      'SELECT checks_total, checks_success, checks_failed, provider_calls, bytes_read FROM connector_usage_daily WHERE connection_id = ?',
    )
      .bind(conn.id)
      .first<{
        checks_total: number;
        checks_success: number;
        checks_failed: number;
        provider_calls: number;
        bytes_read: number;
      }>();
    expect(row!.checks_total).toBe(2);
    expect(row!.checks_success).toBe(1);
    expect(row!.checks_failed).toBe(1);
    expect(row!.provider_calls).toBe(1);
    expect(row!.bytes_read).toBe(10);
  });
});

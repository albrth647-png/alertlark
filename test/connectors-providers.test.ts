import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { generateKeyBytes } from '../src/modules/connectors/crypto';
import { createConnection } from '../src/modules/connectors/service';
import { googleAdapter } from '../src/modules/connectors/providers/google';
import { shopifyAdapter } from '../src/modules/connectors/providers/shopify';
import { woocommerceAdapter } from '../src/modules/connectors/providers/woocommerce';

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
  await env.DB.prepare('DELETE FROM connections').run();
  await env.DB.prepare('DELETE FROM users').run();
});

describe('connectors providers (H2)', () => {
  it('GOOGLE-01 reads a sheet snapshot', async () => {
    const userId = await seedUser('g1');
    const keyring = makeKeyring();
    const conn = await createConnection(
      env.DB,
      userId,
      {
        provider: 'google_workspace',
        authType: 'oauth',
        displayName: 'Google',
        accessToken: 'tok_google',
        scopes: 'https://www.googleapis.com/auth/spreadsheets.readonly',
      },
      keyring,
    );

    const fetcher = async () =>
      new Response(
        JSON.stringify({
          values: [
            ['a', 'b'],
            ['1', '2'],
          ],
        }),
        { status: 200 },
      );
    const snapshot = await googleAdapter.getSnapshot(
      conn,
      { connectionId: conn.id, resourceType: 'sheet', id: 'sheet1', range: 'A1:B2' },
      keyring,
      fetcher,
    );
    expect(snapshot.content).toContain('a\tb');
    expect(snapshot.status).toBe(200);
  });

  it('GOOGLE-02 surfaces 401', async () => {
    const userId = await seedUser('g2');
    const keyring = makeKeyring();
    const conn = await createConnection(
      env.DB,
      userId,
      {
        provider: 'google_workspace',
        authType: 'oauth',
        displayName: 'Google',
        accessToken: 'tok',
      },
      keyring,
    );
    const fetcher = async () => new Response('unauth', { status: 401 });
    await expect(
      googleAdapter.getSnapshot(
        conn,
        { connectionId: conn.id, resourceType: 'sheet', id: 's' },
        keyring,
        fetcher,
      ),
    ).rejects.toThrow('google_unauthorized');
  });

  it('GOOGLE-03 surfaces 429', async () => {
    const userId = await seedUser('g3');
    const keyring = makeKeyring();
    const conn = await createConnection(
      env.DB,
      userId,
      {
        provider: 'google_workspace',
        authType: 'oauth',
        displayName: 'Google',
        accessToken: 'tok',
      },
      keyring,
    );
    const fetcher = async () => new Response('rate', { status: 429 });
    await expect(
      googleAdapter.getSnapshot(
        conn,
        { connectionId: conn.id, resourceType: 'doc', id: 'd' },
        keyring,
        fetcher,
      ),
    ).rejects.toThrow('google_rate_limited');
  });

  it('SHOPIFY-01 reads products', async () => {
    const userId = await seedUser('s1');
    const keyring = makeKeyring();
    const conn = await createConnection(
      env.DB,
      userId,
      {
        provider: 'shopify',
        authType: 'oauth',
        displayName: 'Shop',
        accessToken: 'shpat_x',
        externalAccountId: 'mystore.myshopify.com',
      },
      keyring,
    );
    const fetcher = async () =>
      new Response(
        JSON.stringify({
          products: [
            {
              id: 1,
              title: 'Widget',
              variants: [{ id: 10, price: '9.99', inventory_quantity: 5 }],
            },
          ],
        }),
        { status: 200 },
      );
    const snapshot = await shopifyAdapter.getSnapshot(
      conn,
      { connectionId: conn.id, shop: 'mystore.myshopify.com', resource: 'products' },
      keyring,
      fetcher,
    );
    expect(snapshot.content).toContain('Widget');
    expect(snapshot.content).toContain('9.99');
  });

  it('SHOPIFY-02 rejects invalid shop domain', async () => {
    const userId = await seedUser('s2');
    const keyring = makeKeyring();
    const conn = await createConnection(
      env.DB,
      userId,
      { provider: 'shopify', authType: 'oauth', displayName: 'Shop', accessToken: 'tok' },
      keyring,
    );
    const fetcher = async () => new Response('{}', { status: 200 });
    await expect(
      shopifyAdapter.getSnapshot(
        conn,
        { connectionId: conn.id, shop: 'evil.com', resource: 'products' },
        keyring,
        fetcher,
      ),
    ).rejects.toThrow('invalid_shop_domain');
  });

  it('SHOPIFY-03 surfaces 401', async () => {
    const userId = await seedUser('s3');
    const keyring = makeKeyring();
    const conn = await createConnection(
      env.DB,
      userId,
      {
        provider: 'shopify',
        authType: 'oauth',
        displayName: 'Shop',
        accessToken: 'tok',
        externalAccountId: 'mystore.myshopify.com',
      },
      keyring,
    );
    const fetcher = async () => new Response('unauth', { status: 401 });
    await expect(
      shopifyAdapter.getSnapshot(
        conn,
        { connectionId: conn.id, shop: 'mystore.myshopify.com', resource: 'products' },
        keyring,
        fetcher,
      ),
    ).rejects.toThrow('shopify_unauthorized');
  });

  it('WOO-01 reads products', async () => {
    const userId = await seedUser('w1');
    const keyring = makeKeyring();
    const conn = await createConnection(
      env.DB,
      userId,
      {
        provider: 'wordpress_woocommerce',
        authType: 'api_key',
        displayName: 'Woo',
        clientId: 'ck_123',
        clientSecret: 'cs_456',
      },
      keyring,
    );
    const fetcher = async () =>
      new Response(JSON.stringify([{ id: 7, name: 'Tee', price: '12.00', stock_quantity: 3 }]), {
        status: 200,
      });
    const snapshot = await woocommerceAdapter.getSnapshot(
      conn,
      { connectionId: conn.id, baseUrl: 'https://shop.example.com', resource: 'products' },
      keyring,
      fetcher,
    );
    expect(snapshot.content).toContain('Tee');
    expect(snapshot.content).toContain('12.00');
  });

  it('WOO-02 rejects private base url (SSRF)', async () => {
    const userId = await seedUser('w2');
    const keyring = makeKeyring();
    const conn = await createConnection(
      env.DB,
      userId,
      {
        provider: 'wordpress_woocommerce',
        authType: 'api_key',
        displayName: 'Woo',
        clientId: 'ck_123',
        clientSecret: 'cs_456',
      },
      keyring,
    );
    const fetcher = async () => new Response('[]', { status: 200 });
    await expect(
      woocommerceAdapter.getSnapshot(
        conn,
        { connectionId: conn.id, baseUrl: 'http://127.0.0.1', resource: 'products' },
        keyring,
        fetcher,
      ),
    ).rejects.toThrow('invalid_base_url');
  });

  it('WOO-03 surfaces 401', async () => {
    const userId = await seedUser('w3');
    const keyring = makeKeyring();
    const conn = await createConnection(
      env.DB,
      userId,
      {
        provider: 'wordpress_woocommerce',
        authType: 'api_key',
        displayName: 'Woo',
        clientId: 'ck_123',
        clientSecret: 'cs_456',
      },
      keyring,
    );
    const fetcher = async () => new Response('unauth', { status: 401 });
    await expect(
      woocommerceAdapter.getSnapshot(
        conn,
        { connectionId: conn.id, baseUrl: 'https://shop.example.com', resource: 'products' },
        keyring,
        fetcher,
      ),
    ).rejects.toThrow('woocommerce_unauthorized');
  });
});

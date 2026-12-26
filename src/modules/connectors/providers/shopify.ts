import { readAccessToken } from '../service';
import type { ConnectorAdapter } from '../adapters';
import { normalizeShopifyProduct, serializeProducts } from '../normalization';
import { fetchLimited, readTextLimited, clampLimit } from '../http';

function validShopDomain(shop: string): boolean {
  return /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/i.test(shop);
}

export const shopifyAdapter: ConnectorAdapter = {
  provider: 'shopify',
  async listResources(connection, keyring, fetcher) {
    const shop = String(connection.external_account_id ?? '')
      .trim()
      .toLowerCase();
    if (!validShopDomain(shop)) throw new Error('invalid_shop_domain');
    const token = await readAccessToken(connection, keyring);
    const apiVersion = '2024-10';
    const limit = clampLimit(100);
    const url = `https://${shop}/admin/api/${apiVersion}/products.json?limit=${limit}`;
    const headers: Record<string, string> = { 'content-type': 'application/json' };
    if (token) headers['X-Shopify-Access-Token'] = token;
    const response = await fetchLimited(fetcher, url, { headers });
    if (response.status === 401) throw new Error('shopify_unauthorized');
    if (response.status === 403) throw new Error('shopify_forbidden');
    if (response.status === 429) throw new Error('shopify_rate_limited');
    if (!response.ok) throw new Error(`shopify_http_${response.status}`);
    const text = await readTextLimited(response);
    const data = JSON.parse(text) as { products?: Array<{ id: number; title: string }> };
    return (data.products ?? []).map((product) => ({
      id: product.id,
      name: product.title,
      type: 'product',
    }));
  },
  async getSnapshot(connection, config, keyring, fetcher) {
    const shop = String(config.shop ?? connection.external_account_id ?? '')
      .trim()
      .toLowerCase();
    if (!validShopDomain(shop)) throw new Error('invalid_shop_domain');

    const token = await readAccessToken(connection, keyring);
    const apiVersion = String(config.apiVersion ?? '2024-10');
    const resource = String(config.resource ?? 'products');
    const url = `https://${shop}/admin/api/${apiVersion}/${resource}.json?limit=250`;

    const headers: Record<string, string> = { 'content-type': 'application/json' };
    if (token) headers['X-Shopify-Access-Token'] = token;

    const response = await fetchLimited(fetcher, url, { headers });
    if (response.status === 401) throw new Error('shopify_unauthorized');
    if (response.status === 403) throw new Error('shopify_forbidden');
    if (response.status === 429) throw new Error('shopify_rate_limited');
    if (!response.ok) throw new Error(`shopify_http_${response.status}`);

    const text = await readTextLimited(response);
    const data = JSON.parse(text) as Record<string, unknown>;
    const items = Array.isArray(data[resource]) ? (data[resource] as unknown[]) : [];
    if (resource === 'products') {
      const products = items.map(normalizeShopifyProduct);
      const content = serializeProducts(products);
      return { content, rawContent: JSON.stringify(data), status: response.status };
    }
    const content = JSON.stringify(data);
    if (content.trim().length === 0) throw new Error('content_empty');
    return { content: content.trim(), rawContent: JSON.stringify(data), status: response.status };
  },
};

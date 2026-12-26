import { openSecret, buildTokenAad } from '../crypto';
import { validatePublicUrl } from '../../shared/url';
import type { ConnectorAdapter } from '../adapters';
import type { Keyring } from '../crypto';
import { normalizeWooProduct, serializeProducts } from '../normalization';
import type { ConnectionRow } from '../service';
import { fetchLimited, readTextLimited, clampLimit } from '../http';

async function readClientSecret(
  connection: ConnectionRow,
  keyring: Keyring,
): Promise<string | null> {
  if (!connection.client_secret_enc) return null;
  return openSecret(
    connection.client_secret_enc,
    keyring,
    buildTokenAad(connection.id, connection.provider, 'client_secret'),
  );
}

function baseUrlFromConnection(connection: ConnectionRow): string {
  try {
    const parsed = JSON.parse(connection.config_json ?? '{}') as Record<string, unknown>;
    if (typeof parsed.baseUrl === 'string') return parsed.baseUrl;
    if (typeof parsed.url === 'string') return parsed.url;
  } catch {
    // ignore
  }
  return '';
}

export const woocommerceAdapter: ConnectorAdapter = {
  provider: 'wordpress_woocommerce',
  async listResources(connection, keyring, fetcher) {
    const baseUrl = baseUrlFromConnection(connection);
    const validation = validatePublicUrl(baseUrl);
    if (!validation.ok) throw new Error('invalid_base_url');

    const consumerKey = connection.client_id;
    if (!consumerKey) throw new Error('missing_consumer_key');
    const consumerSecret = await readClientSecret(connection, keyring);
    if (!consumerSecret) throw new Error('missing_consumer_secret');

    const limit = clampLimit(100);
    const url = `${validation.url.origin}/wp-json/wc/v3/products?per_page=${limit}`;
    const auth = btoa(`${consumerKey}:${consumerSecret}`);
    const response = await fetchLimited(fetcher, url, {
      headers: { Authorization: `Basic ${auth}`, 'content-type': 'application/json' },
    });
    if (response.status === 401) throw new Error('woocommerce_unauthorized');
    if (response.status === 403) throw new Error('woocommerce_forbidden');
    if (response.status === 429) throw new Error('woocommerce_rate_limited');
    if (!response.ok) throw new Error(`woocommerce_http_${response.status}`);
    const text = await readTextLimited(response);
    const data = JSON.parse(text) as Array<{ id: number; name: string; price?: string }>;
    return (Array.isArray(data) ? data : []).map((item) => ({
      id: item.id,
      name: item.name,
      price: item.price,
      type: 'product',
    }));
  },
  async getSnapshot(connection, config, keyring, fetcher) {
    const baseUrl = String(config.baseUrl ?? config.url ?? baseUrlFromConnection(connection));
    const validation = validatePublicUrl(baseUrl);
    if (!validation.ok) throw new Error('invalid_base_url');

    const consumerKey = connection.client_id;
    if (!consumerKey) throw new Error('missing_consumer_key');
    const consumerSecret = await readClientSecret(connection, keyring);
    if (!consumerSecret) throw new Error('missing_consumer_secret');

    const resource = String(config.resource ?? 'products');
    const url = `${validation.url.origin}/wp-json/wc/v3/${resource}?per_page=100`;
    const auth = btoa(`${consumerKey}:${consumerSecret}`);

    const response = await fetchLimited(fetcher, url, {
      headers: { Authorization: `Basic ${auth}`, 'content-type': 'application/json' },
    });
    if (response.status === 401) throw new Error('woocommerce_unauthorized');
    if (response.status === 403) throw new Error('woocommerce_forbidden');
    if (response.status === 429) throw new Error('woocommerce_rate_limited');
    if (!response.ok) throw new Error(`woocommerce_http_${response.status}`);

    const text = await readTextLimited(response);
    const data = JSON.parse(text) as unknown;
    const items = Array.isArray(data) ? data : [];
    if (resource === 'products') {
      const products = items.map(normalizeWooProduct);
      const content = serializeProducts(products);
      if (items.length === 0) throw new Error('content_empty');
      return { content, rawContent: JSON.stringify(data), status: response.status };
    }
    const content = JSON.stringify(data).trim();
    if (content.length === 0) throw new Error('content_empty');
    return { content, rawContent: JSON.stringify(data), status: response.status };
  },
};

import { readAccessToken } from '../service';
import type { ConnectorAdapter } from '../adapters';

export const stripeAdapter: ConnectorAdapter = {
  provider: 'stripe',
  async listResources() {
    return [];
  },
  async getSnapshot(connection, config, keyring, fetcher) {
    const token = await readAccessToken(connection, keyring);
    if (!token) throw new Error('missing_access_token');

    const resource = String(config.resource ?? 'customers');
    const limit = Number(config.limit ?? 100);
    const url = `https://api.stripe.com/v1/${encodeURIComponent(resource)}?limit=${limit}`;

    const response = await fetcher(url, { headers: { Authorization: `Bearer ${token}` } });
    if (response.status === 401) throw new Error('stripe_unauthorized');
    if (response.status === 429) throw new Error('stripe_rate_limited');
    if (!response.ok) throw new Error(`stripe_http_${response.status}`);
    const text = await response.text();
    if (text.trim().length === 0) throw new Error('content_empty');
    return { content: text.trim(), rawContent: text, status: response.status };
  },
};

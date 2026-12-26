import { readAccessToken } from '../service';
import type { ConnectorAdapter } from '../adapters';

export const hubspotAdapter: ConnectorAdapter = {
  provider: 'hubspot',
  async listResources() {
    return [];
  },
  async getSnapshot(connection, config, keyring, fetcher) {
    const token = await readAccessToken(connection, keyring);
    if (!token) throw new Error('missing_access_token');

    const object = String(config.object ?? config.resource ?? 'contacts');
    const limit = Number(config.limit ?? 100);
    const url = `https://api.hubapi.com/crm/v3/objects/${encodeURIComponent(object)}?limit=${limit}`;

    const response = await fetcher(url, { headers: { Authorization: `Bearer ${token}` } });
    if (response.status === 401) throw new Error('hubspot_unauthorized');
    if (response.status === 429) throw new Error('hubspot_rate_limited');
    if (!response.ok) throw new Error(`hubspot_http_${response.status}`);
    const text = await response.text();
    if (text.trim().length === 0) throw new Error('content_empty');
    return { content: text.trim(), rawContent: text, status: response.status };
  },
};

import { readAccessToken } from '../service';
import type { ConnectorAdapter } from '../adapters';
import { fetchLimited, readTextLimited, clampLimit } from '../http';

export const hubspotAdapter: ConnectorAdapter = {
  provider: 'hubspot',
  async listResources(connection, keyring, fetcher) {
    const token = await readAccessToken(connection, keyring);
    if (!token) throw new Error('missing_access_token');
    let object = 'contacts';
    try {
      const parsed = JSON.parse(connection.config_json ?? '{}') as Record<string, unknown>;
      if (typeof parsed.object === 'string') object = parsed.object;
    } catch {
      // ignore
    }
    const limit = clampLimit(100);
    const url = `https://api.hubapi.com/crm/v3/objects/${encodeURIComponent(object)}?limit=${limit}`;
    const response = await fetchLimited(fetcher, url, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (response.status === 401) throw new Error('hubspot_unauthorized');
    if (response.status === 429) throw new Error('hubspot_rate_limited');
    if (!response.ok) throw new Error(`hubspot_http_${response.status}`);
    const text = await readTextLimited(response);
    const data = JSON.parse(text) as { results?: Array<{ id: string }> };
    return (data.results ?? []).map((item) => ({ id: item.id, type: object }));
  },
  async getSnapshot(connection, config, keyring, fetcher) {
    const token = await readAccessToken(connection, keyring);
    if (!token) throw new Error('missing_access_token');

    const object = String(config.object ?? config.resource ?? 'contacts');
    const limit = Number(config.limit ?? 100);
    const url = `https://api.hubapi.com/crm/v3/objects/${encodeURIComponent(object)}?limit=${limit}`;

    const response = await fetchLimited(fetcher, url, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (response.status === 401) throw new Error('hubspot_unauthorized');
    if (response.status === 429) throw new Error('hubspot_rate_limited');
    if (!response.ok) throw new Error(`hubspot_http_${response.status}`);
    const text = await readTextLimited(response);
    if (text.trim().length === 0) throw new Error('content_empty');
    return { content: text.trim(), rawContent: text, status: response.status };
  },
};

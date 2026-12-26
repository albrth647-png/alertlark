import { readAccessToken } from '../service';
import type { ConnectorAdapter } from '../adapters';
import { fetchLimited, readTextLimited, clampLimit } from '../http';

export const microsoft365Adapter: ConnectorAdapter = {
  provider: 'microsoft365',
  async listResources(connection, keyring, fetcher) {
    const token = await readAccessToken(connection, keyring);
    if (!token) throw new Error('missing_access_token');
    const limit = clampLimit(100);
    const url = `https://graph.microsoft.com/v1.0/me/drive/root/children?$top=${limit}`;
    const response = await fetchLimited(fetcher, url, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (response.status === 401) throw new Error('m365_unauthorized');
    if (response.status === 429) throw new Error('m365_rate_limited');
    if (!response.ok) throw new Error(`m365_http_${response.status}`);
    const text = await readTextLimited(response);
    const data = JSON.parse(text) as { value?: Array<{ id: string; name: string }> };
    return (data.value ?? []).map((item) => ({ id: item.id, name: item.name, type: 'drive_item' }));
  },
  async getSnapshot(connection, config, keyring, fetcher) {
    const token = await readAccessToken(connection, keyring);
    if (!token) throw new Error('missing_access_token');

    const path = String(config.path ?? config.resource ?? '/me/drive/root/children');
    const normalizedPath = path.startsWith('/') ? path : `/${path}`;
    const url = `https://graph.microsoft.com/v1.0${normalizedPath}`;

    const response = await fetchLimited(fetcher, url, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (response.status === 401) throw new Error('m365_unauthorized');
    if (response.status === 429) throw new Error('m365_rate_limited');
    if (!response.ok) throw new Error(`m365_http_${response.status}`);
    const text = await readTextLimited(response);
    if (text.trim().length === 0) throw new Error('content_empty');
    return { content: text.trim(), rawContent: text, status: response.status };
  },
};

import { readAccessToken } from '../service';
import type { ConnectorAdapter } from '../adapters';
import { fetchLimited, readTextLimited, clampLimit } from '../http';

export const notionAdapter: ConnectorAdapter = {
  provider: 'notion',
  async listResources(connection, keyring, fetcher) {
    const token = await readAccessToken(connection, keyring);
    if (!token) throw new Error('missing_access_token');
    const limit = clampLimit(100);
    const response = await fetchLimited(fetcher, 'https://api.notion.com/v1/search', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Notion-Version': '2022-06-28',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ page_size: limit }),
    });
    if (response.status === 401) throw new Error('notion_unauthorized');
    if (response.status === 429) throw new Error('notion_rate_limited');
    if (!response.ok) throw new Error(`notion_http_${response.status}`);
    const text = await readTextLimited(response);
    const data = JSON.parse(text) as { results?: Array<{ id: string; object: string }> };
    return (data.results ?? []).map((item) => ({ id: item.id, type: item.object }));
  },
  async getSnapshot(connection, config, keyring, fetcher) {
    const token = await readAccessToken(connection, keyring);
    if (!token) throw new Error('missing_access_token');

    const resource = String(config.resource ?? 'database');
    const id = String(config.id ?? config.databaseId ?? config.pageId ?? '');
    let url: string;
    if (resource === 'database') {
      url = `https://api.notion.com/v1/databases/${encodeURIComponent(id)}/query`;
    } else if (resource === 'page') {
      url = `https://api.notion.com/v1/pages/${encodeURIComponent(id)}`;
    } else {
      url = `https://api.notion.com/v1/${resource}`;
    }

    const method = resource === 'database' ? 'POST' : 'GET';
    const init: RequestInit = {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        'Notion-Version': '2022-06-28',
        'content-type': 'application/json',
      },
    };
    if (method === 'POST') init.body = JSON.stringify({ page_size: 100 });

    const response = await fetchLimited(fetcher, url, init);
    if (response.status === 401) throw new Error('notion_unauthorized');
    if (response.status === 429) throw new Error('notion_rate_limited');
    if (!response.ok) throw new Error(`notion_http_${response.status}`);
    const text = await readTextLimited(response);
    if (text.trim().length === 0) throw new Error('content_empty');
    return { content: text.trim(), rawContent: text, status: response.status };
  },
};

import { readAccessToken } from '../service';
import type { ConnectorAdapter } from '../adapters';
import { fetchLimited, readTextLimited } from '../http';

export const atlassianAdapter: ConnectorAdapter = {
  provider: 'atlassian',
  async listResources(connection, keyring, fetcher) {
    const token = await readAccessToken(connection, keyring);
    if (!token) throw new Error('missing_access_token');
    const response = await fetchLimited(
      fetcher,
      'https://api.atlassian.com/oauth/token/accessible-resources',
      {
        headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
      },
    );
    if (response.status === 401) throw new Error('atlassian_unauthorized');
    if (response.status === 429) throw new Error('atlassian_rate_limited');
    if (!response.ok) throw new Error(`atlassian_http_${response.status}`);
    const text = await readTextLimited(response);
    const data = JSON.parse(text) as Array<{ id: string; name: string; url?: string }>;
    return (Array.isArray(data) ? data : []).map((item) => ({
      id: item.id,
      name: item.name,
      url: item.url,
      type: 'site',
    }));
  },
  async getSnapshot(connection, config, keyring, fetcher) {
    const token = await readAccessToken(connection, keyring);
    if (!token) throw new Error('missing_access_token');

    const cloudId = String(config.cloudId ?? connection.external_account_id ?? '');
    const product = String(config.product ?? 'jira');
    let url: string;
    if (product === 'confluence') {
      const space = String(config.space ?? '');
      url = `https://api.atlassian.com/ex/confluence/${encodeURIComponent(cloudId)}/wiki/rest/api/content?spaceKey=${encodeURIComponent(space)}&limit=50`;
    } else {
      const jql = String(config.jql ?? 'order by updated DESC');
      url = `https://api.atlassian.com/ex/jira/${encodeURIComponent(cloudId)}/rest/api/3/search?jql=${encodeURIComponent(jql)}&maxResults=50`;
    }

    const response = await fetchLimited(fetcher, url, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
    });
    if (response.status === 401) throw new Error('atlassian_unauthorized');
    if (response.status === 429) throw new Error('atlassian_rate_limited');
    if (!response.ok) throw new Error(`atlassian_http_${response.status}`);
    const text = await readTextLimited(response);
    if (text.trim().length === 0) throw new Error('content_empty');
    return { content: text.trim(), rawContent: text, status: response.status };
  },
};

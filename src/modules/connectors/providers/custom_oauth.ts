import { readAccessToken } from '../service';
import { validatePublicUrl } from '../../shared/url';
import type { ConnectorAdapter } from '../adapters';

export const customOauthAdapter: ConnectorAdapter = {
  provider: 'custom_oauth',
  async listResources() {
    return [];
  },
  async getSnapshot(connection, config, keyring, fetcher) {
    const rawUrl = String(config.url ?? '');
    const validation = validatePublicUrl(rawUrl);
    if (!validation.ok) throw new Error('invalid_url');

    const token = await readAccessToken(connection, keyring);
    if (!token) throw new Error('missing_access_token');

    const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
    const configHeaders = (config.headers ?? {}) as Record<string, unknown>;
    for (const [key, value] of Object.entries(configHeaders)) {
      headers[key] = String(value);
    }

    const response = await fetcher(validation.url.toString(), { headers });
    if (response.status === 401) throw new Error('custom_oauth_unauthorized');
    if (response.status === 429) throw new Error('custom_oauth_rate_limited');
    if (!response.ok) throw new Error(`custom_oauth_http_${response.status}`);
    const text = await response.text();
    if (text.trim().length === 0) throw new Error('content_empty');
    return { content: text.trim(), rawContent: text, status: response.status };
  },
};

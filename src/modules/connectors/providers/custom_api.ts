import { readAccessToken } from '../service';
import { validatePublicUrl } from '../../shared/url';
import type { ConnectorAdapter } from '../adapters';

export const customApiAdapter: ConnectorAdapter = {
  provider: 'custom_api',
  async listResources() {
    return [];
  },
  async getSnapshot(connection, config, keyring, fetcher) {
    const rawUrl = String(config.url ?? '');
    const validation = validatePublicUrl(rawUrl);
    if (!validation.ok) throw new Error('invalid_url');

    const method = String(config.method ?? 'GET').toUpperCase();
    const headers: Record<string, string> = {};
    const configHeaders = (config.headers ?? {}) as Record<string, unknown>;
    for (const [key, value] of Object.entries(configHeaders)) {
      headers[key] = String(value);
    }

    const token = await readAccessToken(connection, keyring);
    if (token && !Object.keys(headers).some((k) => k.toLowerCase() === 'authorization')) {
      headers.Authorization = `Bearer ${token}`;
    }

    const init: RequestInit = { method, headers };
    if (config.body !== undefined && method !== 'GET') {
      init.body = typeof config.body === 'string' ? config.body : JSON.stringify(config.body);
      if (!headers['content-type'] && !headers['Content-Type']) {
        headers['content-type'] = 'application/json';
      }
    }

    const response = await fetcher(validation.url.toString(), init);
    if (response.status === 401) throw new Error('custom_unauthorized');
    if (response.status === 429) throw new Error('custom_rate_limited');
    if (!response.ok) throw new Error(`custom_http_${response.status}`);
    const text = await response.text();
    if (text.trim().length === 0) throw new Error('content_empty');
    return { content: text.trim(), rawContent: text, status: response.status };
  },
};

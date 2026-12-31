import { readAccessToken } from '../service';
import { validatePublicUrl } from '../../shared/url';
import type { ConnectorAdapter } from '../adapters';
import type { ConnectionRow } from '../service';
import { readTextLimited, clampLimit } from '../http';

const MAX_REDIRECTS = 5;
const MAX_RESPONSE_BYTES = 200 * 1024;
const REQUEST_TIMEOUT_MS = 10_000;

async function fetchWithValidatedRedirects(
  fetcher: (url: string, init?: RequestInit) => Promise<Response>,
  initialUrl: URL,
  init: RequestInit,
): Promise<{ response: Response; url: URL }> {
  let url = initialUrl;
  let currentInit = init;
  for (let i = 0; i <= MAX_REDIRECTS; i++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    let response: Response;
    try {
      response = await fetcher(url.toString(), {
        ...currentInit,
        redirect: 'manual',
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) throw new Error('invalid_redirect');
      const next = validatePublicUrl(new URL(location, url).toString());
      if (!next.ok) throw new Error('invalid_url');
      if (response.status === 301 || response.status === 302 || response.status === 303) {
        currentInit = { ...currentInit, method: 'GET' };
        delete currentInit.body;
      }
      url = next.url;
      continue;
    }
    return { response, url };
  }
  throw new Error('too_many_redirects');
}

function configUrl(connection: ConnectionRow): string {
  try {
    const parsed = JSON.parse(connection.config_json ?? '{}') as Record<string, unknown>;
    if (typeof parsed.url === 'string') return parsed.url;
    if (typeof parsed.listUrl === 'string') return parsed.listUrl;
  } catch {
    // ignore
  }
  return '';
}

export const customApiAdapter: ConnectorAdapter = {
  provider: 'custom_api',
  async listResources(connection, keyring, fetcher) {
    const rawUrl = configUrl(connection);
    if (!rawUrl) return [];
    const validation = validatePublicUrl(rawUrl);
    if (!validation.ok) throw new Error('invalid_url');
    const token = await readAccessToken(connection, keyring);
    const headers: Record<string, string> = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    const { response } = await fetchWithValidatedRedirects(fetcher, validation.url, {
      headers,
      method: 'GET',
    });
    if (response.status === 401) throw new Error('custom_unauthorized');
    if (response.status === 429) throw new Error('custom_rate_limited');
    if (!response.ok) throw new Error(`custom_http_${response.status}`);
    const text = await readTextLimited(response);
    if (new TextEncoder().encode(text).length > MAX_RESPONSE_BYTES)
      throw new Error('content_too_large');
    try {
      const data = JSON.parse(text);
      if (Array.isArray(data)) return data.slice(0, clampLimit(data.length));
      return [{ type: 'response', status: response.status }];
    } catch {
      return [{ type: 'response', status: response.status }];
    }
  },
  async getSnapshot(connection, config, keyring, fetcher) {
    const rawUrl = String(config.url ?? '');
    const validation = validatePublicUrl(rawUrl);
    if (!validation.ok) throw new Error('invalid_url');

    const method = String(config.method ?? 'GET').toUpperCase();
    if (method !== 'GET' && method !== 'HEAD') {
      throw new Error('method_not_allowed');
    }
    const sensitive = new Set(['authorization', 'cookie', 'host', 'content-length']);
    const headers: Record<string, string> = {};
    const configHeaders = (config.headers ?? {}) as Record<string, unknown>;
    for (const [key, value] of Object.entries(configHeaders)) {
      if (sensitive.has(key.toLowerCase())) {
        throw new Error('forbidden_header');
      }
      headers[key] = String(value);
    }

    const token = await readAccessToken(connection, keyring);
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const init: RequestInit = { method, headers };
    if (config.body !== undefined && method !== 'GET' && method !== 'HEAD') {
      init.body = typeof config.body === 'string' ? config.body : JSON.stringify(config.body);
      if (!headers['content-type'] && !headers['Content-Type']) {
        headers['content-type'] = 'application/json';
      }
    }

    const { response } = await fetchWithValidatedRedirects(fetcher, validation.url, init);
    if (response.status === 401) throw new Error('custom_unauthorized');
    if (response.status === 429) throw new Error('custom_rate_limited');
    if (!response.ok) throw new Error(`custom_http_${response.status}`);
    const text = await readTextLimited(response);
    if (new TextEncoder().encode(text).length > MAX_RESPONSE_BYTES)
      throw new Error('content_too_large');
    if (text.trim().length === 0) throw new Error('content_empty');
    return { content: text.trim(), rawContent: text, status: response.status };
  },
};

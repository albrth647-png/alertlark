import { readAccessToken } from '../service';
import type { ConnectorAdapter, Fetcher } from '../adapters';
import type { ConnectionRow } from '../service';

function extractDocText(document: unknown): string {
  const parts: string[] = [];
  const doc = (document ?? {}) as Record<string, unknown>;
  const body = (doc.body ?? {}) as Record<string, unknown>;
  const content = Array.isArray(body.content) ? body.content : [];
  for (const rawBlock of content) {
    const block = (rawBlock ?? {}) as Record<string, unknown>;
    const paragraphObj = (block.paragraph ?? {}) as Record<string, unknown>;
    const elements = Array.isArray(paragraphObj.elements) ? paragraphObj.elements : [];
    for (const rawElement of elements) {
      const element = (rawElement ?? {}) as Record<string, unknown>;
      const textRun = (element.textRun ?? {}) as Record<string, unknown>;
      if (typeof textRun.content === 'string') parts.push(textRun.content);
    }
    const table = block.table as Record<string, unknown> | undefined;
    if (table) {
      const rows = Array.isArray(table.tableRows) ? table.tableRows : [];
      for (const rawRow of rows) {
        const row = (rawRow ?? {}) as Record<string, unknown>;
        const cells = Array.isArray(row.tableCells) ? row.tableCells : [];
        for (const rawCell of cells) {
          const cell = (rawCell ?? {}) as Record<string, unknown>;
          const cellContent = Array.isArray(cell.content) ? cell.content : [];
          for (const rawC of cellContent) {
            const c = (rawC ?? {}) as Record<string, unknown>;
            const pObj = (c.paragraph ?? {}) as Record<string, unknown>;
            const els = Array.isArray(pObj.elements) ? pObj.elements : [];
            for (const rawEl of els) {
              const el = (rawEl ?? {}) as Record<string, unknown>;
              const tr = (el.textRun ?? {}) as Record<string, unknown>;
              if (typeof tr.content === 'string') parts.push(tr.content);
            }
          }
        }
      }
    }
  }
  return parts.join('').trim();
}

export async function refreshGoogleAccessToken(
  refreshToken: string,
  clientId: string,
  clientSecret: string,
  fetcher: Fetcher = fetch,
): Promise<{ accessToken: string; expiresIn: number } | null> {
  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    refresh_token: refreshToken,
    grant_type: 'refresh_token',
  });
  const response = await fetcher('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body,
  });
  if (!response.ok) return null;
  const data = (await response.json()) as { access_token?: string; expires_in?: number };
  if (!data.access_token) return null;
  return { accessToken: data.access_token, expiresIn: data.expires_in ?? 3600 };
}

export const googleAdapter: ConnectorAdapter = {
  provider: 'google_workspace',
  async listResources() {
    return [];
  },
  async getSnapshot(connection, config, keyring, fetcher) {
    const token = await readAccessToken(connection, keyring);
    if (!token) throw new Error('missing_access_token');

    const resourceType = String(config.resourceType ?? config.resource ?? '').toLowerCase();
    const id = String(config.id ?? config.resourceId ?? '');

    if (resourceType === 'sheet' || resourceType === 'sheets') {
      const range = String(config.range ?? 'A1:Z1000');
      const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(id)}/values/${encodeURIComponent(range)}`;
      const response = await fetcher(url, { headers: { Authorization: `Bearer ${token}` } });
      if (response.status === 401) throw new Error('google_unauthorized');
      if (response.status === 429) throw new Error('google_rate_limited');
      if (!response.ok) throw new Error(`google_http_${response.status}`);
      const data = (await response.json()) as { values?: unknown[][] };
      const rows = Array.isArray(data.values) ? data.values : [];
      const lines = rows.map((row) => (Array.isArray(row) ? row.join('\t') : String(row)));
      const content = lines.join('\n').trim();
      if (content.length === 0) throw new Error('content_empty');
      return { content, rawContent: JSON.stringify(data), status: response.status };
    }

    if (resourceType === 'doc' || resourceType === 'docs') {
      const url = `https://docs.googleapis.com/v1/documents/${encodeURIComponent(id)}`;
      const response = await fetcher(url, { headers: { Authorization: `Bearer ${token}` } });
      if (response.status === 401) throw new Error('google_unauthorized');
      if (response.status === 429) throw new Error('google_rate_limited');
      if (!response.ok) throw new Error(`google_http_${response.status}`);
      const data = await response.json();
      const content = extractDocText(data);
      if (content.length === 0) throw new Error('content_empty');
      return { content, rawContent: JSON.stringify(data), status: response.status };
    }

    if (resourceType === 'drive') {
      const url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?alt=media`;
      const response = await fetcher(url, { headers: { Authorization: `Bearer ${token}` } });
      if (response.status === 401) throw new Error('google_unauthorized');
      if (response.status === 429) throw new Error('google_rate_limited');
      if (!response.ok) throw new Error(`google_http_${response.status}`);
      const text = await response.text();
      if (text.trim().length === 0) throw new Error('content_empty');
      return { content: text.trim(), rawContent: text, status: response.status };
    }

    throw new Error('invalid_resource_type');
  },
};

export type { ConnectionRow };

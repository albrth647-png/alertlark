import { readAccessToken } from '../service';
import type { ConnectorAdapter } from '../adapters';
import { fetchLimited, readTextLimited, clampLimit } from '../http';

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

export const googleAdapter: ConnectorAdapter = {
  provider: 'google_workspace',
  async listResources(connection, keyring, fetcher) {
    const token = await readAccessToken(connection, keyring);
    if (!token) throw new Error('missing_access_token');
    const limit = clampLimit(100);
    const url = `https://www.googleapis.com/drive/v3/files?pageSize=${limit}&fields=files(id,name,mimeType)`;
    const response = await fetchLimited(fetcher, url, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (response.status === 401) throw new Error('google_unauthorized');
    if (response.status === 429) throw new Error('google_rate_limited');
    if (!response.ok) throw new Error(`google_http_${response.status}`);
    const text = await readTextLimited(response);
    const data = JSON.parse(text) as {
      files?: Array<{ id: string; name: string; mimeType: string }>;
    };
    return (data.files ?? []).map((file) => ({
      id: file.id,
      name: file.name,
      mimeType: file.mimeType,
      type: 'drive_file',
    }));
  },
  async getSnapshot(connection, config, keyring, fetcher) {
    const token = await readAccessToken(connection, keyring);
    if (!token) throw new Error('missing_access_token');

    const resourceType = String(config.resourceType ?? config.resource ?? '').toLowerCase();
    const id = String(config.id ?? config.resourceId ?? '');

    if (resourceType === 'sheet' || resourceType === 'sheets') {
      const range = String(config.range ?? 'A1:Z1000');
      const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(id)}/values/${encodeURIComponent(range)}`;
      const response = await fetchLimited(fetcher, url, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (response.status === 401) throw new Error('google_unauthorized');
      if (response.status === 429) throw new Error('google_rate_limited');
      if (!response.ok) throw new Error(`google_http_${response.status}`);
      const text = await readTextLimited(response);
      const data = JSON.parse(text) as { values?: unknown[][] };
      const rows = Array.isArray(data.values) ? data.values : [];
      const lines = rows.map((row) => (Array.isArray(row) ? row.join('\t') : String(row)));
      const content = lines.join('\n').trim();
      if (content.length === 0) throw new Error('content_empty');
      return { content, rawContent: JSON.stringify(data), status: response.status };
    }

    if (resourceType === 'doc' || resourceType === 'docs') {
      const url = `https://docs.googleapis.com/v1/documents/${encodeURIComponent(id)}`;
      const response = await fetchLimited(fetcher, url, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (response.status === 401) throw new Error('google_unauthorized');
      if (response.status === 429) throw new Error('google_rate_limited');
      if (!response.ok) throw new Error(`google_http_${response.status}`);
      const text = await readTextLimited(response);
      const data = JSON.parse(text);
      const content = extractDocText(data);
      if (content.length === 0) throw new Error('content_empty');
      return { content, rawContent: JSON.stringify(data), status: response.status };
    }

    if (resourceType === 'drive') {
      const url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?alt=media`;
      const response = await fetchLimited(fetcher, url, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (response.status === 401) throw new Error('google_unauthorized');
      if (response.status === 429) throw new Error('google_rate_limited');
      if (!response.ok) throw new Error(`google_http_${response.status}`);
      const text = await readTextLimited(response);
      if (text.trim().length === 0) throw new Error('content_empty');
      return { content: text.trim(), rawContent: text, status: response.status };
    }

    throw new Error('invalid_resource_type');
  },
};

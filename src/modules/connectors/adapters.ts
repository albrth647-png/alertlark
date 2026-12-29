import type { ConnectionRow } from './service';
import type { Keyring } from './crypto';
import { openSecret, buildTokenAad } from './crypto';
import { mcpCallTool, mcpInitialize, mcpListResources, mcpListTools, mcpReadResource } from './mcp';
import { extractTokenAudience, validateMcpAudience } from './mcp-oauth';

export interface ConnectedSnapshot {
  content: string;
  rawContent: string;
  status?: number;
}

export interface ConnectorAdapter {
  provider: string;
  listResources(connection: ConnectionRow, keyring: Keyring, fetcher: Fetcher): Promise<unknown[]>;
  getSnapshot(
    connection: ConnectionRow,
    config: Record<string, unknown>,
    keyring: Keyring,
    fetcher: Fetcher,
  ): Promise<ConnectedSnapshot>;
}

export type Fetcher = (url: string, init?: RequestInit) => Promise<Response>;

function parseConnectionConfig(connection: ConnectionRow): Record<string, unknown> {
  if (!connection.config_json) return {};
  try {
    const parsed = JSON.parse(connection.config_json);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // ignore
  }
  return {};
}

function mcpServerUrl(connection: ConnectionRow): string {
  const config = parseConnectionConfig(connection);
  const url = config.url;
  if (typeof url !== 'string' || url.trim() === '') {
    throw new Error('mcp_missing_server_url');
  }
  return url.trim();
}

async function mcpHeaders(
  connection: ConnectionRow,
  keyring: Keyring,
): Promise<Record<string, string>> {
  const headers: Record<string, string> = {};
  if (connection.access_token_enc) {
    const aad = buildTokenAad(connection.id, connection.provider, 'access');
    let token: string;
    try {
      token = await openSecret(connection.access_token_enc, keyring, aad);
    } catch {
      throw new Error('mcp_token_decrypt_failed');
    }
    if (token) {
      const aud = extractTokenAudience(token);
      if (aud && !validateMcpAudience(aud, mcpServerUrl(connection))) {
        throw new Error('mcp_token_audience_mismatch');
      }
      headers.Authorization = `Bearer ${token}`;
    }
  }
  return headers;
}

// Fake adapter used for H1 tests and local development. Returns content from
// config.content (string) or a default marker so the checker pipeline can run.
export const fakeAdapter: ConnectorAdapter = {
  provider: 'fake',
  async listResources() {
    return [];
  },
  async getSnapshot(_connection, config) {
    const content = typeof config.content === 'string' ? config.content : 'fake connected content';
    return { content, rawContent: content, status: 200 };
  },
};

function negotiatedHeaders(
  base: Record<string, string>,
  init: { sessionId: string | null; protocolVersion?: string },
): Record<string, string> {
  const headers = { ...base };
  if (init.protocolVersion) headers['MCP-Protocol-Version'] = init.protocolVersion;
  if (init.sessionId) headers['Mcp-Session-Id'] = init.sessionId;
  return headers;
}

export const mcpAdapter: ConnectorAdapter = {
  provider: 'mcp',
  async listResources(connection, keyring, fetcher) {
    const url = mcpServerUrl(connection);
    const headers = await mcpHeaders(connection, keyring);
    const init = await mcpInitialize(fetcher, url, headers);
    return mcpListResources(
      fetcher,
      url,
      negotiatedHeaders(headers, init),
      undefined,
      init.sessionId ?? undefined,
    );
  },
  async getSnapshot(connection, config, keyring, fetcher) {
    const url = mcpServerUrl(connection);
    const headers = await mcpHeaders(connection, keyring);
    const init = await mcpInitialize(fetcher, url, headers);
    const sessionId = init.sessionId ?? undefined;
    const sessionHeaders = negotiatedHeaders(headers, init);

    const resourceUri = typeof config.resourceUri === 'string' ? config.resourceUri : undefined;
    const toolName = typeof config.toolName === 'string' ? config.toolName : undefined;
    const toolArgs =
      config.toolArgs && typeof config.toolArgs === 'object' && !Array.isArray(config.toolArgs)
        ? (config.toolArgs as Record<string, unknown>)
        : {};

    let content: string;
    if (resourceUri) {
      content = await mcpReadResource(
        fetcher,
        url,
        resourceUri,
        sessionHeaders,
        undefined,
        sessionId,
      );
    } else if (toolName) {
      content = await mcpCallTool(
        fetcher,
        url,
        toolName,
        toolArgs,
        sessionHeaders,
        undefined,
        sessionId,
      );
    } else {
      const resources = await mcpListResources(fetcher, url, sessionHeaders, undefined, sessionId);
      if (resources.length > 0 && resources[0]?.uri) {
        content = await mcpReadResource(
          fetcher,
          url,
          resources[0].uri,
          sessionHeaders,
          undefined,
          sessionId,
        );
      } else {
        const tools = await mcpListTools(fetcher, url, sessionHeaders, undefined, sessionId);
        if (tools.length === 0 || !tools[0]?.name) {
          throw new Error('mcp_no_resources_or_tools');
        }
        content = await mcpCallTool(
          fetcher,
          url,
          tools[0].name,
          {},
          sessionHeaders,
          undefined,
          sessionId,
        );
      }
    }

    return { content, rawContent: content, status: 200 };
  },
};

export const webmcpAdapter: ConnectorAdapter = {
  ...mcpAdapter,
  provider: 'webmcp',
};

const adapters = new Map<string, ConnectorAdapter>([
  ['fake', fakeAdapter],
  ['mcp', mcpAdapter],
  ['webmcp', webmcpAdapter],
]);

export function registerAdapter(adapter: ConnectorAdapter): void {
  adapters.set(adapter.provider, adapter);
}

export function getAdapter(provider: string): ConnectorAdapter | undefined {
  return adapters.get(provider);
}

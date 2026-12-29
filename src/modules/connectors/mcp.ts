import type { Fetcher } from './mcp-oauth';

export interface McpJsonRpcError {
  code: number;
  message: string;
  data?: unknown;
}

export interface McpJsonRpcResponse {
  jsonrpc: '2.0';
  id: number | string | null;
  result?: unknown;
  error?: McpJsonRpcError;
}

export interface McpResource {
  uri: string;
  name?: string;
  description?: string;
  mimeType?: string;
}

export interface McpResourceContent {
  uri?: string;
  mimeType?: string;
  text?: string;
  blob?: string;
}

export interface McpTool {
  name: string;
  description?: string;
  inputSchema?: unknown;
}

export type McpHeaders = Record<string, string>;

export * from './mcp-oauth';

let nextId = 1;

export const MCP_SUPPORTED_PROTOCOL_VERSIONS = [
  '2025-11-25',
  '2025-06-18',
  '2025-03-26',
  '2024-11-05',
] as const;
export const MCP_LATEST_PROTOCOL_VERSION = MCP_SUPPORTED_PROTOCOL_VERSIONS[0];

function combineSignals(a: AbortSignal, b: AbortSignal): AbortSignal {
  if (typeof AbortSignal !== 'undefined' && 'any' in AbortSignal) {
    return (AbortSignal as unknown as { any(signals: AbortSignal[]): AbortSignal }).any([a, b]);
  }
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  if (a.aborted || b.aborted) controller.abort();
  a.addEventListener('abort', onAbort, { once: true });
  b.addEventListener('abort', onAbort, { once: true });
  return controller.signal;
}

export function resetMcpIdCounter(): void {
  nextId = 1;
}

const MCP_DEFAULT_TIMEOUT_MS = 30_000;
const MCP_MAX_RESPONSE_BYTES = 1_048_576;

async function readResponseText(response: Response): Promise<string> {
  if (!response.body) {
    return response.text();
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      total += value.byteLength;
      if (total > MCP_MAX_RESPONSE_BYTES) {
        reader.cancel();
        throw new Error('mcp_response_too_large');
      }
      chunks.push(value);
    }
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(merged);
}

function parseSseJsonRpc(text: string): McpJsonRpcResponse {
  const events: string[] = [];
  let current: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    if (line.trim() === '') {
      if (current.length > 0) {
        events.push(current.join('\n'));
        current = [];
      }
      continue;
    }
    if (line.startsWith('data:')) current.push(line.slice(5).trim());
  }
  if (current.length > 0) events.push(current.join('\n'));
  for (let i = events.length - 1; i >= 0; i--) {
    try {
      const parsed: unknown = JSON.parse(events[i] ?? '');
      if (parsed && typeof parsed === 'object') return parsed as McpJsonRpcResponse;
    } catch {
      // try previous event
    }
  }
  throw new Error('mcp_empty_sse');
}

function assertJsonRpcResponse(value: unknown): McpJsonRpcResponse {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('mcp_invalid_response');
  }
  const obj = value as Record<string, unknown>;
  if (obj.jsonrpc !== '2.0') throw new Error('mcp_invalid_response');
  const hasResult = 'result' in obj;
  const hasError = 'error' in obj;
  if (!hasResult && !hasError) throw new Error('mcp_invalid_response');
  if (hasError) {
    const err = obj.error as Record<string, unknown> | null;
    if (
      !err ||
      typeof err !== 'object' ||
      typeof err.code !== 'number' ||
      typeof err.message !== 'string'
    ) {
      throw new Error('mcp_invalid_response');
    }
  }
  return obj as unknown as McpJsonRpcResponse;
}

export async function mcpRpc(
  fetcher: Fetcher,
  url: string,
  method: string,
  params: unknown = {},
  headers: McpHeaders = {},
  signal?: AbortSignal,
  timeoutMs: number = MCP_DEFAULT_TIMEOUT_MS,
  sessionId?: string,
  onSessionId?: (id: string) => void,
): Promise<unknown> {
  const requestHeaders: McpHeaders = { ...headers };
  if (sessionId) requestHeaders['Mcp-Session-Id'] = sessionId;
  const id = nextId++;
  const body = { jsonrpc: '2.0', id, method, params };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const combinedSignal = signal ? combineSignals(signal, controller.signal) : controller.signal;
  let response: Response;
  try {
    response = await fetcher(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        ...requestHeaders,
      },
      body: JSON.stringify(body),
      signal: combinedSignal,
    });
  } finally {
    // timer cleared after response received
  }
  clearTimeout(timer);
  if (!response.ok) {
    throw new Error(`mcp_http_error:${response.status}`);
  }
  const responseSessionId = response.headers.get('mcp-session-id');
  if (responseSessionId && onSessionId) onSessionId(responseSessionId);
  const contentType = response.headers.get('content-type') ?? '';
  const text = await readResponseText(response);
  let raw: unknown;
  if (contentType.includes('text/event-stream')) {
    raw = parseSseJsonRpc(text);
  } else {
    raw = JSON.parse(text);
  }
  const json = assertJsonRpcResponse(raw);
  if (json.error) {
    throw new Error(`mcp_rpc_error:${json.error.code}:${json.error.message}`);
  }
  return json.result;
}

export async function mcpNotify(
  fetcher: Fetcher,
  url: string,
  method: string,
  params: unknown = {},
  headers: McpHeaders = {},
  signal?: AbortSignal,
): Promise<void> {
  const response = await fetcher(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...headers },
    body: JSON.stringify({ jsonrpc: '2.0', method, params }),
    signal,
  });
  if (!response.ok) {
    throw new Error(`mcp_http_error:${response.status}`);
  }
}

export async function mcpInitialize(
  fetcher: Fetcher,
  url: string,
  headers: McpHeaders = {},
  signal?: AbortSignal,
  sessionId?: string,
  onSessionId?: (id: string) => void,
  requestedProtocolVersion: string = MCP_LATEST_PROTOCOL_VERSION,
): Promise<{ result: unknown; sessionId: string | null; protocolVersion: string }> {
  if (!(MCP_SUPPORTED_PROTOCOL_VERSIONS as readonly string[]).includes(requestedProtocolVersion)) {
    throw new Error(`mcp_unsupported_protocol_version:${requestedProtocolVersion}`);
  }
  let capturedSessionId: string | null = sessionId ?? null;
  const result = await mcpRpc(
    fetcher,
    url,
    'initialize',
    {
      protocolVersion: requestedProtocolVersion,
      capabilities: {},
      clientInfo: { name: 'AlertLark', version: '0.1.0' },
    },
    headers,
    signal,
    MCP_DEFAULT_TIMEOUT_MS,
    sessionId,
    (id) => {
      capturedSessionId = id;
      if (onSessionId) onSessionId(id);
    },
  );
  const negotiatedRaw =
    result && typeof result === 'object'
      ? (result as Record<string, unknown>).protocolVersion
      : undefined;
  const negotiatedProtocolVersion =
    typeof negotiatedRaw === 'string' ? negotiatedRaw : requestedProtocolVersion;
  if (!(MCP_SUPPORTED_PROTOCOL_VERSIONS as readonly string[]).includes(negotiatedProtocolVersion)) {
    throw new Error(`mcp_unsupported_protocol_version:${negotiatedProtocolVersion}`);
  }
  const initializedHeaders: McpHeaders = {
    ...headers,
    'MCP-Protocol-Version': negotiatedProtocolVersion,
  };
  if (capturedSessionId) initializedHeaders['Mcp-Session-Id'] = capturedSessionId;
  await mcpNotify(fetcher, url, 'notifications/initialized', {}, initializedHeaders, signal);
  return { result, sessionId: capturedSessionId, protocolVersion: negotiatedProtocolVersion };
}

export async function mcpListResources(
  fetcher: Fetcher,
  url: string,
  headers: McpHeaders = {},
  signal?: AbortSignal,
  sessionId?: string,
): Promise<McpResource[]> {
  const result = (await mcpRpc(
    fetcher,
    url,
    'resources/list',
    {},
    headers,
    signal,
    MCP_DEFAULT_TIMEOUT_MS,
    sessionId,
  )) as {
    resources?: McpResource[];
  } | null;
  return result?.resources ?? [];
}

export async function mcpReadResource(
  fetcher: Fetcher,
  url: string,
  uri: string,
  headers: McpHeaders = {},
  signal?: AbortSignal,
  sessionId?: string,
): Promise<string> {
  const result = (await mcpRpc(
    fetcher,
    url,
    'resources/read',
    { uri },
    headers,
    signal,
    MCP_DEFAULT_TIMEOUT_MS,
    sessionId,
  )) as {
    contents?: McpResourceContent[];
  } | null;
  const contents = result?.contents ?? [];
  const texts = contents
    .map((content) => (typeof content.text === 'string' ? content.text : ''))
    .filter((text) => text.length > 0);
  if (texts.length === 0) {
    throw new Error('mcp_empty_resource');
  }
  return texts.join('\n');
}

export async function mcpListTools(
  fetcher: Fetcher,
  url: string,
  headers: McpHeaders = {},
  signal?: AbortSignal,
  sessionId?: string,
): Promise<McpTool[]> {
  const result = (await mcpRpc(
    fetcher,
    url,
    'tools/list',
    {},
    headers,
    signal,
    MCP_DEFAULT_TIMEOUT_MS,
    sessionId,
  )) as {
    tools?: McpTool[];
  } | null;
  return result?.tools ?? [];
}

export async function mcpCallTool(
  fetcher: Fetcher,
  url: string,
  name: string,
  args: Record<string, unknown> = {},
  headers: McpHeaders = {},
  signal?: AbortSignal,
  sessionId?: string,
): Promise<string> {
  const result = (await mcpRpc(
    fetcher,
    url,
    'tools/call',
    { name, arguments: args },
    headers,
    signal,
    MCP_DEFAULT_TIMEOUT_MS,
    sessionId,
  )) as { content?: Array<{ type?: string; text?: string }>; isError?: boolean } | null;
  if (result?.isError) {
    throw new Error('mcp_tool_error');
  }
  const texts = (result?.content ?? [])
    .filter((item) => item.type === 'text' && typeof item.text === 'string')
    .map((item) => item.text as string);
  if (texts.length === 0) {
    throw new Error('mcp_empty_tool_result');
  }
  return texts.join('\n');
}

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
  let lastData = '';
  for (const line of text.split(/\r?\n/)) {
    if (line.startsWith('data:')) {
      lastData = line.slice(5).trim();
    }
  }
  if (!lastData) throw new Error('mcp_empty_sse');
  return JSON.parse(lastData) as McpJsonRpcResponse;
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
  let json: McpJsonRpcResponse;
  if (contentType.includes('text/event-stream')) {
    json = parseSseJsonRpc(text);
  } else {
    json = JSON.parse(text) as McpJsonRpcResponse;
  }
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
  await fetcher(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...headers },
    body: JSON.stringify({ jsonrpc: '2.0', method, params }),
    signal,
  });
}

export async function mcpInitialize(
  fetcher: Fetcher,
  url: string,
  headers: McpHeaders = {},
  signal?: AbortSignal,
  sessionId?: string,
  onSessionId?: (id: string) => void,
): Promise<{ result: unknown; sessionId: string | null }> {
  let capturedSessionId: string | null = sessionId ?? null;
  const result = await mcpRpc(
    fetcher,
    url,
    'initialize',
    {
      protocolVersion: '2025-03-26',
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
  try {
    await mcpNotify(fetcher, url, 'notifications/initialized', {}, headers, signal);
  } catch {
    // Notifications are best-effort; ignore transport errors.
  }
  return { result, sessionId: capturedSessionId };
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

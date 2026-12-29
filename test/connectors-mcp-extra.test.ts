import { beforeEach, describe, expect, it } from 'vitest';
import { mcpRpc, resetMcpIdCounter } from '../src/modules/connectors/mcp';
import type { Fetcher } from '../src/modules/connectors/adapters';

describe('connectors MCP client (extra)', () => {
  beforeEach(() => {
    resetMcpIdCounter();
  });

  it('MCP-X01 parses SSE stream response', async () => {
    const fetcher: Fetcher = async () =>
      new Response('event: message\ndata: {"jsonrpc":"2.0","id":1,"result":{"ok":true}}\n\n', {
        status: 200,
        headers: { 'content-type': 'text/event-stream' },
      });
    const result = await mcpRpc(fetcher, 'https://mcp.example/mcp', 'ping', {});
    expect(result).toEqual({ ok: true });
  });

  it('MCP-X02 throws on oversized response', async () => {
    const big = 'a'.repeat(1_100_000);
    const fetcher: Fetcher = async () =>
      new Response(big, { status: 200, headers: { 'content-type': 'application/json' } });
    await expect(mcpRpc(fetcher, 'https://mcp.example/mcp', 'ping', {})).rejects.toThrow(
      /mcp_response_too_large/,
    );
  });

  it('MCP-X03 throws on invalid JSON body', async () => {
    const fetcher: Fetcher = async () =>
      new Response('not-json', { status: 200, headers: { 'content-type': 'application/json' } });
    await expect(mcpRpc(fetcher, 'https://mcp.example/mcp', 'ping', {})).rejects.toThrow();
  });

  it('MCP-X04 sends and captures Mcp-Session-Id', async () => {
    let seenSession: string | null = null;
    const fetcher: Fetcher = async (_url, init) => {
      const h = (init?.headers ?? {}) as Record<string, string>;
      seenSession = h['Mcp-Session-Id'] ?? null;
      return new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, result: { ok: true } }), {
        status: 200,
        headers: { 'content-type': 'application/json', 'mcp-session-id': 'sess-abc' },
      });
    };
    let captured: string | undefined;
    await mcpRpc(
      fetcher,
      'https://mcp.example/mcp',
      'ping',
      {},
      {},
      undefined,
      30000,
      'sess-in',
      (id) => {
        captured = id;
      },
    );
    expect(seenSession).toBe('sess-in');
    expect(captured).toBe('sess-abc');
  });

  it('MCP-X05 throws on session expired (401)', async () => {
    const fetcher: Fetcher = async () => new Response('unauthorized', { status: 401 });
    await expect(mcpRpc(fetcher, 'https://mcp.example/mcp', 'ping', {})).rejects.toThrow(
      /mcp_http_error:401/,
    );
  });
});

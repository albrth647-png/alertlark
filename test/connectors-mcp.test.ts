import { beforeEach, describe, expect, it } from 'vitest';
import {
  mcpCallTool,
  mcpInitialize,
  mcpListResources,
  mcpListTools,
  mcpReadResource,
  mcpRpc,
  resetMcpIdCounter,
} from '../src/modules/connectors/mcp';
import type { Fetcher } from '../src/modules/connectors/adapters';

function makeFetcher(
  handler: (
    method: string,
    params: unknown,
  ) => unknown | { __error: { code: number; message: string } },
): Fetcher {
  return async (_url, init) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as { method: string; params?: unknown };
    const outcome = handler(body.method, body.params);
    const response =
      outcome && typeof outcome === 'object' && '__error' in (outcome as Record<string, unknown>)
        ? {
            jsonrpc: '2.0',
            id: 1,
            error: (outcome as { __error: { code: number; message: string } }).__error,
          }
        : { jsonrpc: '2.0', id: 1, result: outcome };
    return new Response(JSON.stringify(response), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  };
}

describe('connectors MCP client', () => {
  beforeEach(() => {
    resetMcpIdCounter();
  });

  it('MCP-01 mcpRpc returns the result on success', async () => {
    const fetcher = makeFetcher(() => ({ ok: true, value: 42 }));
    const result = await mcpRpc(fetcher, 'https://mcp.example/mcp', 'ping', {});
    expect(result).toEqual({ ok: true, value: 42 });
  });

  it('MCP-02 mcpRpc throws on JSON-RPC error', async () => {
    const fetcher = makeFetcher(() => ({ __error: { code: -32601, message: 'Method not found' } }));
    await expect(mcpRpc(fetcher, 'https://mcp.example/mcp', 'nope', {})).rejects.toThrow(
      /mcp_rpc_error:-32601:Method not found/,
    );
  });

  it('MCP-03 mcpRpc throws on HTTP error', async () => {
    const fetcher: Fetcher = async () => new Response('nope', { status: 500 });
    await expect(mcpRpc(fetcher, 'https://mcp.example/mcp', 'ping', {})).rejects.toThrow(
      /mcp_http_error:500/,
    );
  });

  it('MCP-04 mcpInitialize calls initialize and notifies initialized', async () => {
    const calls: string[] = [];
    const fetcher: Fetcher = async (_url, init) => {
      const body = JSON.parse(String(init?.body ?? '{}')) as { method: string };
      calls.push(body.method);
      return new Response(
        JSON.stringify({ jsonrpc: '2.0', id: 1, result: { protocolVersion: '2025-03-26' } }),
        {
          status: 200,
          headers: { 'content-type': 'application/json' },
        },
      );
    };
    const result = await mcpInitialize(fetcher, 'https://mcp.example/mcp');
    expect(result.result).toEqual({ protocolVersion: '2025-03-26' });
    expect(calls).toContain('initialize');
    expect(calls).toContain('notifications/initialized');
  });

  it('MCP-05 mcpListResources returns resources', async () => {
    const fetcher = makeFetcher((method) => {
      if (method === 'resources/list') {
        return { resources: [{ uri: 'file:///a.txt', name: 'a' }] };
      }
      return {};
    });
    const resources = await mcpListResources(fetcher, 'https://mcp.example/mcp');
    expect(resources).toEqual([{ uri: 'file:///a.txt', name: 'a' }]);
  });

  it('MCP-06 mcpReadResource joins text contents', async () => {
    const fetcher = makeFetcher((method, params) => {
      if (method === 'resources/read') {
        expect(params).toEqual({ uri: 'file:///a.txt' });
        return { contents: [{ uri: 'file:///a.txt', text: 'hello' }, { text: 'world' }] };
      }
      return {};
    });
    const text = await mcpReadResource(fetcher, 'https://mcp.example/mcp', 'file:///a.txt');
    expect(text).toBe('hello\nworld');
  });

  it('MCP-07 mcpReadResource throws when empty', async () => {
    const fetcher = makeFetcher(() => ({ contents: [] }));
    await expect(
      mcpReadResource(fetcher, 'https://mcp.example/mcp', 'file:///a.txt'),
    ).rejects.toThrow(/mcp_empty_resource/);
  });

  it('MCP-08 mcpListTools returns tools', async () => {
    const fetcher = makeFetcher(() => ({ tools: [{ name: 'search' }] }));
    const tools = await mcpListTools(fetcher, 'https://mcp.example/mcp');
    expect(tools).toEqual([{ name: 'search' }]);
  });

  it('MCP-09 mcpCallTool joins text content', async () => {
    const fetcher = makeFetcher((method, params) => {
      if (method === 'tools/call') {
        expect(params).toEqual({ name: 'search', arguments: { q: 'x' } });
        return { content: [{ type: 'text', text: 'result line' }], isError: false };
      }
      return {};
    });
    const text = await mcpCallTool(fetcher, 'https://mcp.example/mcp', 'search', { q: 'x' });
    expect(text).toBe('result line');
  });

  it('MCP-10 mcpCallTool throws on tool error', async () => {
    const fetcher = makeFetcher(() => ({
      content: [{ type: 'text', text: 'boom' }],
      isError: true,
    }));
    await expect(mcpCallTool(fetcher, 'https://mcp.example/mcp', 'search', {})).rejects.toThrow(
      /mcp_tool_error/,
    );
  });
});

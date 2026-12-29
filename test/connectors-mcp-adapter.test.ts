import { describe, expect, it } from 'vitest';
import type { ConnectionRow } from '../src/modules/connectors/service';
import { mcpAdapter } from '../src/modules/connectors/adapters';
import type { Keyring } from '../src/modules/connectors/crypto';

function makeConnection(overrides: Partial<ConnectionRow> = {}): ConnectionRow {
  return {
    id: 'conn_1',
    user_id: 'usr_1',
    provider: 'mcp',
    auth_type: 'mcp',
    external_account_id: null,
    display_name: 'MCP',
    scopes: null,
    status: 'active',
    access_token_enc: null,
    refresh_token_enc: null,
    token_key_version: 1,
    client_id: null,
    client_secret_enc: null,
    config_json: JSON.stringify({ url: 'https://mcp.example/mcp' }),
    access_expires_at: null,
    refresh_expires_at: null,
    last_refreshed_at: null,
    last_used_at: null,
    last_error_code: null,
    last_error_at: null,
    created_at: Date.now(),
    updated_at: Date.now(),
    revoked_at: null,
    ...overrides,
  };
}

describe('connectors MCP adapter', () => {
  it('MCPA-01 reads a resource when resourceUri is provided', async () => {
    const fetcher = async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? '{}')) as {
        method: string;
        params?: { uri?: string };
      };
      let result: unknown;
      if (body.method === 'initialize') result = { protocolVersion: '2025-03-26' };
      else if (body.method === 'resources/read') result = { contents: [{ text: 'resource body' }] };
      else if (body.method === 'notifications/initialized') result = {};
      else result = {};
      return new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, result }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    };
    const keyring: Keyring = {};
    const snapshot = await mcpAdapter.getSnapshot(
      makeConnection(),
      { connectionId: 'conn_1', resourceUri: 'file:///x.txt' },
      keyring,
      fetcher,
    );
    expect(snapshot.content).toBe('resource body');
  });

  it('MCPA-03 fails closed when an encrypted token cannot be decrypted', async () => {
    const fetcher = async () =>
      new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, result: {} }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    const keyring: Keyring = {};
    await expect(
      mcpAdapter.getSnapshot(
        makeConnection({ access_token_enc: 'enc:bad' }),
        { connectionId: 'conn_1', resourceUri: 'file:///x.txt' },
        keyring,
        fetcher,
      ),
    ).rejects.toThrow('mcp_token_decrypt_failed');
  });

  it('MCPA-02 calls a tool when toolName is provided', async () => {
    const fetcher = async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? '{}')) as { method: string };
      let result: unknown;
      if (body.method === 'initialize') result = { protocolVersion: '2025-03-26' };
      else if (body.method === 'tools/call')
        result = { content: [{ type: 'text', text: 'tool body' }] };
      else result = {};
      return new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, result }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    };
    const keyring: Keyring = {};
    const snapshot = await mcpAdapter.getSnapshot(
      makeConnection(),
      { connectionId: 'conn_1', toolName: 'search', toolArgs: { q: 'hi' } },
      keyring,
      fetcher,
    );
    expect(snapshot.content).toBe('tool body');
  });
});

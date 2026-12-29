import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import {
  MCP_LATEST_PROTOCOL_VERSION,
  mcpInitialize,
  mcpNotify,
  mcpRpc,
  resetMcpIdCounter,
} from '../src/modules/connectors/mcp';
import { mcpAdapter } from '../src/modules/connectors/adapters';
import { generateKeyBytes, sealSecret, buildTokenAad } from '../src/modules/connectors/crypto';
import type { ConnectionRow } from '../src/modules/connectors/service';
import { createConnection } from '../src/modules/connectors/service';

function makeConnection(overrides: Partial<ConnectionRow> = {}): ConnectionRow {
  return {
    id: 'conn_h1',
    user_id: 'usr_h1',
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

describe('connectors MCP hardening (S12)', () => {
  it('MCP-NEG-01 negotiates protocol version and sends MCP-Protocol-Version afterwards', async () => {
    resetMcpIdCounter();
    const seenHeaders: Record<string, string>[] = [];
    const fetcher = async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? '{}')) as {
        method: string;
        id?: number;
        params?: { protocolVersion?: string };
      };
      seenHeaders.push((init?.headers ?? {}) as Record<string, string>);
      if (body.method === 'initialize') {
        return new Response(
          JSON.stringify({
            jsonrpc: '2.0',
            id: body.id,
            result: { protocolVersion: '2025-06-18' },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      if (body.method === 'resources/read') {
        return new Response(
          JSON.stringify({
            jsonrpc: '2.0',
            id: body.id,
            result: { contents: [{ text: 'negotiated' }] },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({ jsonrpc: '2.0', id: body.id, result: {} }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    };
    const keyring = {};
    const snapshot = await mcpAdapter.getSnapshot(
      makeConnection(),
      { resourceUri: 'file:///x.txt' },
      keyring,
      fetcher,
    );
    expect(snapshot.content).toBe('negotiated');
    const readHeader = seenHeaders.find((h) => h['MCP-Protocol-Version'] === '2025-06-18');
    expect(readHeader).toBeTruthy();
  });

  it('MCP-NEG-02 sends the latest supported version in initialize and rejects unsupported server versions', async () => {
    resetMcpIdCounter();
    let sentVersion = '';
    const okFetcher = async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? '{}')) as {
        method: string;
        id?: number;
        params?: { protocolVersion?: string };
      };
      if (body.method === 'initialize') {
        sentVersion = String(body.params?.protocolVersion ?? '');
        return new Response(
          JSON.stringify({
            jsonrpc: '2.0',
            id: body.id,
            result: { protocolVersion: '2025-03-26' },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({ jsonrpc: '2.0', id: body.id, result: {} }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    };
    const init = await mcpInitialize(okFetcher, 'https://mcp.example/mcp');
    expect(sentVersion).toBe(MCP_LATEST_PROTOCOL_VERSION);
    expect(init.protocolVersion).toBe('2025-03-26');

    const badFetcher = async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? '{}')) as { method: string; id?: number };
      return new Response(
        JSON.stringify({
          jsonrpc: '2.0',
          id: body.id,
          result: { protocolVersion: '1999-01-01' },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    };
    await expect(mcpInitialize(badFetcher, 'https://mcp.example/mcp')).rejects.toThrow(
      /mcp_unsupported_protocol_version/,
    );
  });

  it('MCP-NOTIFY-01 checks notification HTTP status', async () => {
    const fetcher = async () => new Response('expired', { status: 404 });
    await expect(
      mcpNotify(fetcher, 'https://mcp.example/mcp', 'notifications/initialized'),
    ).rejects.toThrow(/mcp_http_error:404/);
  });

  it('MCP-SHAPE-01 rejects invalid JSON-RPC responses', async () => {
    const fetcher = async () =>
      new Response(JSON.stringify({ nope: true }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    await expect(mcpRpc(fetcher, 'https://mcp.example/mcp', 'ping')).rejects.toThrow(
      /mcp_invalid_response/,
    );
  });

  it('MCP-AUD-01 rejects a token whose audience does not match the MCP server URL', async () => {
    const key = generateKeyBytes();
    const keyring = { 1: key };
    const header = btoa(JSON.stringify({ alg: 'none', typ: 'JWT' })).replace(/=+$/, '');
    const payload = btoa(JSON.stringify({ aud: 'https://other.example/mcp' })).replace(/=+$/, '');
    const token = `${header}.${payload}.sig`;
    const conn = makeConnection({ id: 'conn_aud', provider: 'mcp' });
    const enc = await sealSecret(
      token,
      keyring,
      1,
      buildTokenAad(conn.id, conn.provider, 'access'),
    );
    const fetcher = async () =>
      new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, result: {} }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    await expect(
      mcpAdapter.getSnapshot(
        { ...conn, access_token_enc: enc },
        { resourceUri: 'file:///x' },
        keyring,
        fetcher,
      ),
    ).rejects.toThrow('mcp_token_audience_mismatch');
  });

  it('MCP-SSRF-01 rejects a private MCP server URL in connection config', async () => {
    const now = Date.now();
    await env.DB.prepare(
      'INSERT INTO users (id, github_id, github_login, email, plan, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    )
      .bind('usr_ssrf', 'gh_ssrf', 'ssrf', 'ssrf@example.com', 'starter', now, now)
      .run();
    const keyring = { 1: generateKeyBytes() };
    await expect(
      createConnection(
        env.DB,
        'usr_ssrf',
        {
          provider: 'mcp',
          authType: 'mcp',
          displayName: 'MCP',
          configJson: JSON.stringify({ url: 'http://127.0.0.1/mcp' }),
        },
        keyring,
      ),
    ).rejects.toMatchObject({ status: 400, code: 'invalid_input' });
    await env.DB.prepare('DELETE FROM users WHERE id = ?').bind('usr_ssrf').run();
  });
});

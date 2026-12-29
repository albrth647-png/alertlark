import { describe, expect, it } from 'vitest';
import { getMcpOAuthConfig } from '../src/modules/connectors/oauth-config';

describe('connectors MCP OAuth discovery', () => {
  it('MCP-OAUTH-01 discovers endpoints from protected resource metadata', async () => {
    const fetcher = async (url: string) => {
      if (url.includes('oauth-protected-resource')) {
        return new Response(
          JSON.stringify({
            authorization_servers: ['https://auth.example'],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      if (url.includes('oauth-authorization-server')) {
        return new Response(
          JSON.stringify({
            authorization_endpoint: 'https://auth.example/authorize',
            token_endpoint: 'https://auth.example/token',
            revocation_endpoint: 'https://auth.example/revoke',
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      return new Response('not found', { status: 404 });
    };
    const config = await getMcpOAuthConfig(
      'https://mcp.example/mcp',
      'client_123',
      fetcher as unknown as typeof fetch,
    );
    expect(config).not.toBeNull();
    expect(config!.authorizationEndpoint).toBe('https://auth.example/authorize');
    expect(config!.tokenEndpoint).toBe('https://auth.example/token');
    expect(config!.revokeEndpoint).toBe('https://auth.example/revoke');
    expect(config!.clientId).toBe('client_123');
    expect(config!.extraAuthorizeParams).toEqual({ resource: 'https://mcp.example/mcp' });
  });

  it('MCP-OAUTH-02 returns null when discovery fails', async () => {
    const fetcher = async () => new Response('not found', { status: 404 });
    const config = await getMcpOAuthConfig(
      'https://mcp.example/mcp',
      'client_123',
      fetcher as unknown as typeof fetch,
    );
    expect(config).toBeNull();
  });
});

import { describe, expect, it } from 'vitest';
import {
  exchangeAuthorizationCode,
  refreshAccessToken,
  revokeToken,
} from '../src/modules/connectors/oauth';

describe('connectors oauth (OAUTH)', () => {
  it('OAUTH-01 exchanges code for tokens', async () => {
    const fetcher = async () =>
      new Response(
        JSON.stringify({
          access_token: 'acc',
          refresh_token: 'ref',
          expires_in: 3600,
          scope: 'read',
        }),
        { status: 200 },
      );
    const result = await exchangeAuthorizationCode({
      tokenUrl: 'https://auth.example.com/token',
      clientId: 'client-1',
      code: 'code-123',
      redirectUri: 'https://app.example/cb',
      codeVerifier: 'verifier',
      fetcher,
    });
    expect(result.access_token).toBe('acc');
    expect(result.refresh_token).toBe('ref');
  });

  it('OAUTH-02 surfaces http errors', async () => {
    const fetcher = async () => new Response('bad', { status: 400 });
    await expect(
      exchangeAuthorizationCode({
        tokenUrl: 'https://auth.example.com/token',
        clientId: 'client-1',
        code: 'code',
        redirectUri: 'https://app.example/cb',
        codeVerifier: 'v',
        fetcher,
      }),
    ).rejects.toThrow('oauth_http_400');
  });

  it('OAUTH-03 refreshes access token', async () => {
    const fetcher = async () =>
      new Response(JSON.stringify({ access_token: 'new-acc', expires_in: 1800 }), { status: 200 });
    const result = await refreshAccessToken({
      tokenUrl: 'https://auth.example.com/token',
      clientId: 'client-1',
      refreshToken: 'ref',
      fetcher,
    });
    expect(result.access_token).toBe('new-acc');
  });

  it('OAUTH-04 revokes token', async () => {
    let called = false;
    const fetcher = async () => {
      called = true;
      return new Response('', { status: 200 });
    };
    await revokeToken({
      revokeUrl: 'https://auth.example.com/revoke',
      token: 'acc',
      fetcher,
    });
    expect(called).toBe(true);
  });
});

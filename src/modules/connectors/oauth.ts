import { sha256Hex } from '../shared/tokens';

export interface PkcePair {
  verifier: string;
  challenge: string;
}

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function generateOAuthState(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return base64UrlEncode(bytes);
}

export async function generatePkce(): Promise<PkcePair> {
  const verifierBytes = new Uint8Array(32);
  crypto.getRandomValues(verifierBytes);
  const verifier = base64UrlEncode(verifierBytes);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  const challenge = base64UrlEncode(new Uint8Array(digest));
  return { verifier, challenge };
}

export async function stateHash(state: string): Promise<string> {
  return sha256Hex(state);
}

export function buildAuthorizeUrl(params: {
  authorizationEndpoint: string;
  clientId: string;
  redirectUri: string;
  scopes: string;
  state: string;
  codeChallenge: string;
  extra?: Record<string, string>;
}): string {
  const url = new URL(params.authorizationEndpoint);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('client_id', params.clientId);
  url.searchParams.set('redirect_uri', params.redirectUri);
  if (params.scopes) url.searchParams.set('scope', params.scopes);
  url.searchParams.set('state', params.state);
  url.searchParams.set('code_challenge', params.codeChallenge);
  url.searchParams.set('code_challenge_method', 'S256');
  if (params.extra) {
    for (const [key, value] of Object.entries(params.extra)) url.searchParams.set(key, value);
  }
  return url.toString();
}

export function isExpired(expiresAt: number, now = Date.now()): boolean {
  return expiresAt < now;
}

export type Fetcher = (url: string, init?: RequestInit) => Promise<Response>;

export interface TokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in?: number;
  scope?: string;
  token_type?: string;
}

async function postForm(
  url: string,
  body: Record<string, string>,
  fetcher: Fetcher,
): Promise<TokenResponse> {
  const response = await fetcher(url, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
    body: new URLSearchParams(body).toString(),
  });
  if (!response.ok) {
    throw new Error(`oauth_http_${response.status}`);
  }
  const json = (await response.json()) as TokenResponse;
  if (!json || typeof json.access_token !== 'string') {
    throw new Error('oauth_invalid_response');
  }
  return json;
}

export async function exchangeAuthorizationCode(params: {
  tokenUrl: string;
  clientId: string;
  clientSecret?: string | null;
  code: string;
  redirectUri: string;
  codeVerifier: string;
  fetcher?: Fetcher;
}): Promise<TokenResponse> {
  const fetcher = params.fetcher ?? ((url, init) => fetch(url, init));
  const body: Record<string, string> = {
    grant_type: 'authorization_code',
    code: params.code,
    redirect_uri: params.redirectUri,
    client_id: params.clientId,
    code_verifier: params.codeVerifier,
  };
  if (params.clientSecret) body.client_secret = params.clientSecret;
  return postForm(params.tokenUrl, body, fetcher);
}

export async function refreshAccessToken(params: {
  tokenUrl: string;
  clientId: string;
  clientSecret?: string | null;
  refreshToken: string;
  fetcher?: Fetcher;
}): Promise<TokenResponse> {
  const fetcher = params.fetcher ?? ((url, init) => fetch(url, init));
  const body: Record<string, string> = {
    grant_type: 'refresh_token',
    refresh_token: params.refreshToken,
    client_id: params.clientId,
  };
  if (params.clientSecret) body.client_secret = params.clientSecret;
  return postForm(params.tokenUrl, body, fetcher);
}

export async function revokeToken(params: {
  revokeUrl: string;
  token: string;
  tokenTypeHint?: 'access_token' | 'refresh_token';
  clientId?: string;
  clientSecret?: string | null;
  fetcher?: Fetcher;
}): Promise<void> {
  const fetcher = params.fetcher ?? ((url, init) => fetch(url, init));
  const body: Record<string, string> = { token: params.token };
  if (params.tokenTypeHint) body.token_type_hint = params.tokenTypeHint;
  if (params.clientId) body.client_id = params.clientId;
  if (params.clientSecret) body.client_secret = params.clientSecret;
  const response = await fetcher(params.revokeUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(body).toString(),
  });
  if (!response.ok && response.status !== 200) {
    throw new Error(`oauth_revoke_http_${response.status}`);
  }
}

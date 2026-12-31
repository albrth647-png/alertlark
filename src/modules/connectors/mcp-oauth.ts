import { buildAuthorizeUrl } from './oauth';
import { validatePublicUrl } from '../shared/url';

export type Fetcher = (url: string, init?: RequestInit) => Promise<Response>;

export interface ProtectedResourceMetadata {
  resource?: string;
  authorization_servers?: string[];
  bearer_methods_supported?: string[];
  resource_documentation?: string;
  [key: string]: unknown;
}

export interface AuthorizationServerMetadata {
  issuer?: string;
  authorization_endpoint?: string;
  token_endpoint?: string;
  revocation_endpoint?: string;
  registration_endpoint?: string;
  scopes_supported?: string[];
  response_types_supported?: string[];
  grant_types_supported?: string[];
  code_challenge_methods_supported?: string[];
  [key: string]: unknown;
}

export interface McpOAuthDiscovery {
  protectedResource: ProtectedResourceMetadata;
  authorizationServer: AuthorizationServerMetadata;
  issuer: string | null;
  authorizationEndpoint: string | null;
  tokenEndpoint: string | null;
  revocationEndpoint: string | null;
}

const MCP_FETCH_TIMEOUT_MS = 10_000;
const MCP_MAX_RESPONSE_BYTES = 256 * 1024;

async function fetchJson(url: string, fetcher: Fetcher): Promise<unknown> {
  const validation = validatePublicUrl(url);
  if (!validation.ok) throw new Error('mcp_oauth_invalid_url');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), MCP_FETCH_TIMEOUT_MS);
  let response: Response;
  try {
    response = await fetcher(validation.url.toString(), {
      method: 'GET',
      headers: { Accept: 'application/json' },
      redirect: 'manual',
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
  if (response.status >= 300 && response.status < 400) {
    throw new Error('mcp_oauth_redirect_not_allowed');
  }
  if (!response.ok) {
    throw new Error(`mcp_oauth_http_${response.status}`);
  }
  const text = await response.text();
  if (new TextEncoder().encode(text).length > MCP_MAX_RESPONSE_BYTES) {
    throw new Error('mcp_oauth_response_too_large');
  }
  return JSON.parse(text);
}

export async function discoverProtectedResource(
  serverUrl: string,
  fetcher: Fetcher = fetch,
): Promise<ProtectedResourceMetadata> {
  const base = new URL(serverUrl);
  const candidates = [
    new URL(
      '/.well-known/oauth-protected-resource',
      base.origin + base.pathname.replace(/\/$/, ''),
    ),
    new URL('/.well-known/oauth-protected-resource', base.origin),
  ];
  for (const url of candidates) {
    try {
      const result = await fetchJson(url.toString(), fetcher);
      if (result && typeof result === 'object') {
        return result as ProtectedResourceMetadata;
      }
    } catch {
      // try next candidate
    }
  }
  throw new Error('mcp_oauth_protected_resource_not_found');
}

export async function discoverAuthorizationServer(
  issuer: string,
  fetcher: Fetcher = fetch,
): Promise<AuthorizationServerMetadata> {
  const base = new URL(issuer);
  const url = new URL(
    '/.well-known/oauth-authorization-server',
    base.origin + base.pathname.replace(/\/$/, ''),
  );
  try {
    const result = await fetchJson(url.toString(), fetcher);
    if (result && typeof result === 'object') {
      return result as AuthorizationServerMetadata;
    }
  } catch {
    // fall through
  }
  const fallback = new URL('/.well-known/oauth-authorization-server', base.origin);
  const result = await fetchJson(fallback.toString(), fetcher);
  if (!result || typeof result !== 'object') {
    throw new Error('mcp_oauth_authorization_server_not_found');
  }
  return result as AuthorizationServerMetadata;
}

export async function discoverMcpOAuth(
  serverUrl: string,
  fetcher: Fetcher = fetch,
): Promise<McpOAuthDiscovery> {
  const protectedResource = await discoverProtectedResource(serverUrl, fetcher);
  const issuer =
    Array.isArray(protectedResource.authorization_servers) &&
    protectedResource.authorization_servers.length > 0
      ? String(protectedResource.authorization_servers[0])
      : null;
  if (!issuer) {
    throw new Error('mcp_oauth_no_authorization_server');
  }
  const issuerValidation = validatePublicUrl(issuer);
  if (!issuerValidation.ok) {
    throw new Error('mcp_oauth_invalid_authorization_server');
  }
  const authorizationServer = await discoverAuthorizationServer(issuer, fetcher);
  return {
    protectedResource,
    authorizationServer,
    issuer,
    authorizationEndpoint:
      typeof authorizationServer.authorization_endpoint === 'string'
        ? authorizationServer.authorization_endpoint
        : null,
    tokenEndpoint:
      typeof authorizationServer.token_endpoint === 'string'
        ? authorizationServer.token_endpoint
        : null,
    revocationEndpoint:
      typeof authorizationServer.revocation_endpoint === 'string'
        ? authorizationServer.revocation_endpoint
        : null,
  };
}

export function buildMcpAuthorizeUrl(params: {
  authorizationEndpoint: string;
  clientId: string;
  redirectUri: string;
  scopes: string;
  state: string;
  codeChallenge: string;
  resource: string;
  extra?: Record<string, string>;
}): string {
  return buildAuthorizeUrl({
    authorizationEndpoint: params.authorizationEndpoint,
    clientId: params.clientId,
    redirectUri: params.redirectUri,
    scopes: params.scopes,
    state: params.state,
    codeChallenge: params.codeChallenge,
    extra: {
      ...(params.extra ?? {}),
      resource: params.resource,
    },
  });
}

export function validateMcpAudience(
  tokenAudience: string | string[] | null | undefined,
  expectedResource: string,
): boolean {
  if (!tokenAudience) return false; // no aud claim => reject (fail closed)
  if (Array.isArray(tokenAudience)) {
    return tokenAudience.includes(expectedResource);
  }
  return tokenAudience === expectedResource;
}

/** Decode a JWT payload (no signature verification) and return its `aud` claim. */
export function extractTokenAudience(token: string): string | string[] | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const part = parts[1];
    if (!part) return null;
    const payload = part.replace(/-/g, '+').replace(/_/g, '/');
    const padded = payload + '='.repeat((4 - (payload.length % 4)) % 4);
    const json = JSON.parse(atob(padded));
    if (json && typeof json === 'object' && 'aud' in json) {
      const aud = (json as { aud: unknown }).aud;
      if (typeof aud === 'string' || Array.isArray(aud)) return aud as string | string[];
    }
    return null;
  } catch {
    return null;
  }
}

import type { Env } from '../shared/env';
import { validatePublicUrl } from '../shared/url';
import { discoverMcpOAuth } from './mcp-oauth';
import type { Fetcher } from './mcp-oauth';

export interface OAuthProviderConfig {
  authorizationEndpoint: string;
  tokenEndpoint: string;
  revokeEndpoint?: string;
  clientId: string;
  clientSecret?: string;
  scopes: string;
  supportsPkce: boolean;
  extraAuthorizeParams?: Record<string, string>;
}

const ENDPOINTS: Record<
  string,
  Omit<OAuthProviderConfig, 'clientId' | 'clientSecret' | 'scopes'> & { scopes?: string }
> = {
  google_workspace: {
    authorizationEndpoint: 'https://accounts.google.com/o/oauth2/v2/auth',
    tokenEndpoint: 'https://oauth2.googleapis.com/token',
    revokeEndpoint: 'https://oauth2.googleapis.com/revoke',
    scopes: 'https://www.googleapis.com/auth/drive.readonly',
    supportsPkce: true,
  },
  microsoft365: {
    authorizationEndpoint: 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize',
    tokenEndpoint: 'https://login.microsoftonline.com/common/oauth2/v2.0/token',
    scopes: 'Files.Read Sites.Read.All offline_access',
    supportsPkce: true,
  },
  notion: {
    authorizationEndpoint: 'https://api.notion.com/v1/oauth/authorize',
    tokenEndpoint: 'https://api.notion.com/v1/oauth/token',
    scopes: '',
    supportsPkce: false,
  },
  shopify: {
    authorizationEndpoint: '',
    tokenEndpoint: '',
    scopes: 'read_products read_inventory',
    supportsPkce: false,
  },
  hubspot: {
    authorizationEndpoint: 'https://app.hubspot.com/oauth/authorize',
    tokenEndpoint: 'https://api.hubapi.com/oauth/v1/token',
    scopes: 'content',
    supportsPkce: false,
  },
  atlassian: {
    authorizationEndpoint: 'https://auth.atlassian.com/authorize',
    tokenEndpoint: 'https://auth.atlassian.com/oauth/token',
    revokeEndpoint: 'https://auth.atlassian.com/oauth/revoke',
    scopes: 'read:jira-work read:confluence-content.all offline_access',
    supportsPkce: true,
    extraAuthorizeParams: { audience: 'api.atlassian.com', prompt: 'consent' },
  },
  stripe: {
    authorizationEndpoint: 'https://connect.stripe.com/oauth/authorize',
    tokenEndpoint: 'https://connect.stripe.com/oauth/token',
    scopes: 'read_only',
    supportsPkce: false,
  },
};

function clientCredentials(provider: string, env: Env): { id?: string; secret?: string } {
  const upper = provider.toUpperCase().replace(/[^A-Z0-9]/g, '_');
  const envRecord = env as unknown as Record<string, string | undefined>;
  const id = envRecord[`CONNECTOR_${upper}_CLIENT_ID`];
  const secret = envRecord[`CONNECTOR_${upper}_CLIENT_SECRET`];
  return { id, secret };
}

export function getOAuthConfig(
  provider: string,
  env: Env,
  shop?: string,
): OAuthProviderConfig | null {
  const base = ENDPOINTS[provider];
  if (!base) return null;
  const creds = clientCredentials(provider, env);
  if (!creds.id) return null;
  let authorizationEndpoint = base.authorizationEndpoint;
  let tokenEndpoint = base.tokenEndpoint;
  if (provider === 'shopify') {
    if (!shop) return null;
    const domain = shop.replace(/^https?:\/\//, '').replace(/\/.*$/, '');
    if (!/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(domain)) return null;
    authorizationEndpoint = `https://${domain}/admin/oauth/authorize`;
    tokenEndpoint = `https://${domain}/admin/oauth/access_token`;
  }
  return {
    authorizationEndpoint,
    tokenEndpoint,
    revokeEndpoint: base.revokeEndpoint,
    clientId: creds.id,
    clientSecret: creds.secret,
    scopes: base.scopes ?? '',
    supportsPkce: base.supportsPkce,
    extraAuthorizeParams: base.extraAuthorizeParams,
  };
}

export async function getMcpOAuthConfig(
  serverUrl: string,
  clientId: string,
  fetcher: Fetcher = fetch,
): Promise<OAuthProviderConfig | null> {
  try {
    const discovery = await discoverMcpOAuth(serverUrl, fetcher);
    if (!discovery.authorizationEndpoint || !discovery.tokenEndpoint) return null;
    if (!validatePublicUrl(discovery.authorizationEndpoint).ok) return null;
    if (!validatePublicUrl(discovery.tokenEndpoint).ok) return null;
    if (discovery.revocationEndpoint && !validatePublicUrl(discovery.revocationEndpoint).ok)
      return null;
    return {
      authorizationEndpoint: discovery.authorizationEndpoint,
      tokenEndpoint: discovery.tokenEndpoint,
      revokeEndpoint: discovery.revocationEndpoint ?? undefined,
      clientId,
      scopes: 'mcp:tools mcp:resources',
      supportsPkce: true,
      extraAuthorizeParams: { resource: serverUrl },
    };
  } catch {
    return null;
  }
}

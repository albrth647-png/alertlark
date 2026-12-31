import type { Env } from '../shared/env';

export type ConnectorAuthType =
  'oauth' | 'api_key' | 'custom_oauth' | 'custom_api' | 'mcp' | 'webmcp';

export interface ProviderMetadata {
  id: string;
  displayName: string;
  authType: ConnectorAuthType;
  /** Scopes requested by default (space separated). */
  defaultScopes: string;
  /** Whether the provider supports OAuth refresh tokens. */
  supportsRefresh: boolean;
  /** Whether the provider is considered a pilot (P0/P1). */
  pilot: boolean;
}

export const PROVIDERS: readonly ProviderMetadata[] = [
  {
    id: 'google_workspace',
    displayName: 'Google Workspace',
    authType: 'oauth',
    defaultScopes: 'https://www.googleapis.com/auth/drive.readonly',
    supportsRefresh: true,
    pilot: true,
  },
  {
    id: 'notion',
    displayName: 'Notion',
    authType: 'oauth',
    defaultScopes: '',
    supportsRefresh: false,
    pilot: true,
  },
  {
    id: 'shopify',
    displayName: 'Shopify',
    authType: 'oauth',
    defaultScopes: 'read_products read_inventory',
    supportsRefresh: false,
    pilot: true,
  },
  {
    id: 'wordpress_woocommerce',
    displayName: 'WordPress + WooCommerce',
    authType: 'api_key',
    defaultScopes: 'read',
    supportsRefresh: false,
    pilot: true,
  },
  {
    id: 'stripe',
    displayName: 'Stripe',
    authType: 'oauth',
    defaultScopes: 'read_only',
    supportsRefresh: false,
    pilot: true,
  },
  {
    id: 'hubspot',
    displayName: 'HubSpot',
    authType: 'oauth',
    defaultScopes: 'content',
    supportsRefresh: true,
    pilot: false,
  },
  {
    id: 'atlassian',
    displayName: 'Atlassian (Jira + Confluence)',
    authType: 'oauth',
    defaultScopes: 'read:jira-work read:confluence-content.all',
    supportsRefresh: true,
    pilot: false,
  },
  {
    id: 'microsoft365',
    displayName: 'Microsoft 365',
    authType: 'oauth',
    defaultScopes: 'Files.Read Sites.Read.All',
    supportsRefresh: true,
    pilot: false,
  },
  {
    id: 'custom_api',
    displayName: 'Custom API (token)',
    authType: 'custom_api',
    defaultScopes: 'read',
    supportsRefresh: false,
    pilot: true,
  },
  {
    id: 'custom_oauth',
    displayName: 'Custom OAuth',
    authType: 'custom_oauth',
    defaultScopes: 'read',
    supportsRefresh: true,
    pilot: true,
  },
  {
    id: 'mcp',
    displayName: 'MCP server',
    authType: 'mcp',
    defaultScopes: 'read',
    supportsRefresh: true,
    pilot: false,
  },
  {
    id: 'webmcp',
    displayName: 'WebMCP (browser)',
    authType: 'webmcp',
    defaultScopes: 'read',
    supportsRefresh: false,
    pilot: false,
  },
  {
    id: 'fake',
    displayName: 'Fake (dev/test)',
    authType: 'api_key',
    defaultScopes: 'read',
    supportsRefresh: false,
    pilot: false,
  },
];

export function findProvider(id: string): ProviderMetadata | undefined {
  return PROVIDERS.find((provider) => provider.id === id);
}

export function connectorsEnabled(env: Env): boolean {
  const raw = env.CONNECTORS_ENABLED;
  if (raw === undefined || raw.trim() === '') return false;
  const normalized = raw.trim().toLowerCase();
  return (
    normalized !== 'false' && normalized !== '0' && normalized !== 'off' && normalized !== 'no'
  );
}

function parseAllowlist(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

export function connectorsProvidersAllowlist(env: Env): string[] {
  return parseAllowlist(env.CONNECTORS_PROVIDERS);
}

export function connectorsBetaUsers(env: Env): string[] {
  return parseAllowlist(env.CONNECTORS_BETA_ALLOWLIST ?? env.CONNECTORS_BETA_USER_IDS);
}

export function connectorsBetaAllowed(env: Env, userId?: string): boolean {
  if (!connectorsEnabled(env)) return false;
  const allowlist = connectorsBetaUsers(env);
  if (allowlist.length === 0) return false;
  if (!userId) return false;
  return allowlist.includes(userId);
}

export function customConnectorsEnabled(env: Env): boolean {
  if (!connectorsEnabled(env)) return false;
  const raw = env.CONNECTORS_CUSTOM_ENABLED;
  if (raw === undefined || raw.trim() === '') return false;
  const normalized = raw.trim().toLowerCase();
  return (
    normalized !== 'false' && normalized !== '0' && normalized !== 'off' && normalized !== 'no'
  );
}

export function providerAllowedByAllowlist(env: Env, providerId: string): boolean {
  const allowlist = connectorsProvidersAllowlist(env);
  if (allowlist.length === 0) return false;
  return allowlist.includes(providerId);
}

export function providerEnabled(env: Env, providerId: string): boolean {
  if (!connectorsEnabled(env)) return false;
  if (!providerAllowedByAllowlist(env, providerId)) return false;
  if (
    (providerId === 'custom_api' ||
      providerId === 'custom_oauth' ||
      providerId === 'mcp' ||
      providerId === 'webmcp') &&
    !customConnectorsEnabled(env)
  ) {
    return false;
  }
  const key = `CONNECTORS_${providerId.toUpperCase().replace(/[^A-Z0-9]/g, '_')}_ENABLED`;
  const raw = (env as unknown as Record<string, string | undefined>)[key];
  if (raw === undefined || raw.trim() === '') {
    // MCP/WebMCP stay disabled by default until explicitly enabled.
    if (providerId === 'mcp' || providerId === 'webmcp') return false;
    return true;
  }
  const normalized = raw.trim().toLowerCase();
  return (
    normalized !== 'false' && normalized !== '0' && normalized !== 'off' && normalized !== 'no'
  );
}

export function listEnabledProviders(env: Env): ProviderMetadata[] {
  if (!connectorsEnabled(env)) return [];
  return PROVIDERS.filter((provider) => providerEnabled(env, provider.id));
}

/**
 * Source types with a real, supported extraction path. WebMCP is deliberately
 * excluded until a genuine browser/WebMCP adapter exists; the HTTP MCP alias is
 * not sufficient.
 */
function monitorSourceTypeSupported(sourceType: string): boolean {
  return sourceType === 'web_html' || sourceType === 'connected_app' || sourceType === 'mcp';
}

export function monitorSourceTypeEnabled(
  env: Env | undefined,
  sourceType: string,
  userId?: string,
): boolean {
  if (sourceType === 'web_html' || sourceType === 'connected_app') return true;
  if (!monitorSourceTypeSupported(sourceType)) return false;
  if (!env) return false;
  if (!connectorsBetaAllowed(env, userId)) return false;
  return providerEnabled(env, sourceType);
}

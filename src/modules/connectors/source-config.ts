import { DomainError } from '../shared/errors';
import { validatePublicUrl } from '../shared/url';
import { parseConditionSet } from './conditions';

export function parseSourceConfigObject(raw: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null;
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}

export function validateSourceConfig(provider: string, raw: string): void {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new DomainError(400, 'invalid_monitor', 'source_config must be valid JSON.');
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new DomainError(400, 'invalid_monitor', 'source_config must be a JSON object.');
  }
  const config = parsed as Record<string, unknown>;

  const requireString = (field: string): string => {
    const value = config[field];
    if (typeof value !== 'string' || value.trim() === '') {
      throw new DomainError(400, 'invalid_monitor', `source_config.${field} is required.`);
    }
    return value;
  };

  switch (provider) {
    case 'google_workspace': {
      const resourceType = requireString('resourceType').toLowerCase();
      if (!['sheet', 'sheets', 'doc', 'docs', 'drive'].includes(resourceType)) {
        throw new DomainError(400, 'invalid_monitor', 'source_config.resourceType is invalid.');
      }
      requireString('id');
      break;
    }
    case 'notion': {
      const resource = requireString('resource').toLowerCase();
      if (!['database', 'page'].includes(resource)) {
        throw new DomainError(400, 'invalid_monitor', 'source_config.resource is invalid.');
      }
      requireString('id');
      break;
    }
    case 'shopify': {
      const shop = requireString('shop').toLowerCase();
      if (!/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(shop)) {
        throw new DomainError(400, 'invalid_monitor', 'source_config.shop is invalid.');
      }
      if (config.resource !== undefined && typeof config.resource !== 'string') {
        throw new DomainError(400, 'invalid_monitor', 'source_config.resource is invalid.');
      }
      break;
    }
    case 'wordpress_woocommerce': {
      const baseUrl = requireString('baseUrl');
      const validation = validatePublicUrl(baseUrl);
      if (!validation.ok) {
        throw new DomainError(400, 'invalid_monitor', 'source_config.baseUrl is invalid.');
      }
      if (config.resource !== undefined && typeof config.resource !== 'string') {
        throw new DomainError(400, 'invalid_monitor', 'source_config.resource is invalid.');
      }
      break;
    }
    case 'stripe':
    case 'hubspot':
      requireString('resource');
      break;
    case 'atlassian': {
      requireString('cloudId');
      const product = requireString('product').toLowerCase();
      if (!['jira', 'confluence'].includes(product)) {
        throw new DomainError(400, 'invalid_monitor', 'source_config.product is invalid.');
      }
      break;
    }
    case 'microsoft365':
      if (config.path !== undefined && typeof config.path !== 'string') {
        throw new DomainError(400, 'invalid_monitor', 'source_config.path is invalid.');
      }
      break;
    case 'custom_api':
    case 'custom_oauth': {
      const url = requireString('url');
      const validation = validatePublicUrl(url);
      if (!validation.ok) {
        throw new DomainError(400, 'invalid_monitor', 'source_config.url is invalid.');
      }
      if (config.method !== undefined) {
        const m = String(config.method).toUpperCase();
        if (m !== 'GET' && m !== 'HEAD') {
          throw new DomainError(400, 'invalid_monitor', 'source_config.method is invalid.');
        }
      }
      break;
    }
    case 'mcp':
    case 'webmcp': {
      // The MCP server endpoint lives on the connection referenced by
      // monitor.connection_id. A source_config.url is optional (validated when
      // present) but never required or treated as a second source of truth.
      if (config.url !== undefined) {
        if (typeof config.url !== 'string') {
          throw new DomainError(400, 'invalid_monitor', 'source_config.url is invalid.');
        }
        const validation = validatePublicUrl(config.url);
        if (!validation.ok) {
          throw new DomainError(400, 'invalid_monitor', 'source_config.url is invalid.');
        }
      }
      if (
        config.resourceUri !== undefined &&
        (typeof config.resourceUri !== 'string' || config.resourceUri.trim() === '')
      ) {
        throw new DomainError(400, 'invalid_monitor', 'source_config.resourceUri is invalid.');
      }
      if (
        config.toolName !== undefined &&
        (typeof config.toolName !== 'string' || config.toolName.trim() === '')
      ) {
        throw new DomainError(400, 'invalid_monitor', 'source_config.toolName is invalid.');
      }
      if (
        config.toolArgs !== undefined &&
        (typeof config.toolArgs !== 'object' ||
          config.toolArgs === null ||
          Array.isArray(config.toolArgs))
      ) {
        throw new DomainError(400, 'invalid_monitor', 'source_config.toolArgs is invalid.');
      }
      break;
    }
    default:
      break;
  }

  // F7: optional threshold/condition set gating a change alert.
  if (config.conditions !== undefined) {
    if (parseConditionSet(config.conditions) === null) {
      throw new DomainError(400, 'invalid_monitor', 'source_config.conditions is invalid.');
    }
  }
}

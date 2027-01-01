export interface Env {
  DB: D1Database;
  APP_NAME?: string;
  APP_URL?: string;
  BETA_MODE?: string;
  BETA_ALLOWLIST?: string;
  PAYMENTS_ENABLED?: string;
  GITHUB_CLIENT_ID?: string;
  GITHUB_CLIENT_SECRET?: string;
  SESSION_SECRET?: string;
  ADMIN_TOKEN?: string;
  PAYGATE_API_BASE?: string;
  PAYGATE_WALLET?: string;
  PAYGATE_API_ENDPOINT?: string;
  PAYGATE_CHECKOUT_DOMAIN?: string;
  PAYGATE_WALLET_ADDRESS?: string;
  PAYGATE_PUBLIC_KEY?: string;
  PAYGATE_PUBLIC_KEY_ID?: string;
  PAYGATE_PUBLIC_KEY_PREVIOUS?: string;
  PAYGATE_PUBLIC_KEY_ID_PREVIOUS?: string;
  PAYMENT_PROVIDER?: string;
  VERIFICATION_ENABLED?: string;
  EVIDENCE_REPORTS_ENABLED?: string;
  SUPPORT_EMAIL?: string;
  SLO_CRON_STALE_SECONDS?: string;
  CHECK_BATCH_LIMIT?: string;
  CONNECTORS_ENABLED?: string;
  CONNECTORS_PROVIDERS?: string;
  CONNECTORS_BETA_ALLOWLIST?: string;
  /** @deprecated Legacy env name; prefer the CONNECTORS_BETA_ALLOWLIST secret. */
  CONNECTORS_BETA_USER_IDS?: string;
  CONNECTORS_CUSTOM_ENABLED?: string;
  CONNECTOR_TOKEN_KEY?: string;
  CONNECTOR_TOKEN_KEY_PREVIOUS?: string;
  CONNECTOR_TOKEN_KEY_VERSION?: string;
  CONNECTOR_GOOGLE_CLIENT_ID?: string;
  CONNECTOR_GOOGLE_CLIENT_SECRET?: string;
  CONNECTOR_MICROSOFT_CLIENT_ID?: string;
  CONNECTOR_MICROSOFT_CLIENT_SECRET?: string;
  CONNECTOR_NOTION_CLIENT_ID?: string;
  CONNECTOR_NOTION_CLIENT_SECRET?: string;
  CONNECTOR_SHOPIFY_CLIENT_ID?: string;
  CONNECTOR_SHOPIFY_CLIENT_SECRET?: string;
  CONNECTOR_HUBSPOT_CLIENT_ID?: string;
  CONNECTOR_HUBSPOT_CLIENT_SECRET?: string;
  CONNECTOR_ATLASSIAN_CLIENT_ID?: string;
  CONNECTOR_ATLASSIAN_CLIENT_SECRET?: string;
  CONNECTOR_STRIPE_CLIENT_ID?: string;
  CONNECTOR_STRIPE_CLIENT_SECRET?: string;
  CONNECTOR_MCP_CLIENT_ID?: string;
  CONNECTOR_MCP_CLIENT_SECRET?: string;
  AGENT_READER_ENABLED?: string;
  AGENT_READER_BETA_USER_IDS?: string;
  AGENT_CORS_ORIGINS?: string;
  AGENT_UPDATER_MANIFEST?: string;
  WEB_BOT_AUTH_ENABLED?: string;
  WEB_BOT_AUTH_SIGNING_ENABLED?: string;
  WEB_BOT_AUTH_PRIVATE_KEY?: string;
  WEB_BOT_AUTH_KEY_ID?: string;
  WEB_BOT_AUTH_PRIVATE_KEY_PREVIOUS?: string;
  WEB_BOT_AUTH_KEY_ID_PREVIOUS?: string;
  AGENT_VAPID_PUBLIC_KEY?: string;
  AGENT_VAPID_PRIVATE_KEY?: string;
  AGENT_VAPID_SUBJECT?: string;
  B2_ENDPOINT?: string;
  B2_REGION?: string;
  B2_BUCKET?: string;
  B2_APPLICATION_KEY_ID?: string;
  B2_APPLICATION_KEY?: string;
  RECEIPT_PRIVATE_KEY?: string;
  RECEIPT_PRIVATE_KEY_PREVIOUS?: string;
  RECEIPT_KEY_ID?: string;
  RECEIPT_KEY_ID_PREVIOUS?: string;
  TSA_URL?: string;
}

export function flagEnabled(value: string | undefined, defaultValue = true): boolean {
  if (value === undefined || value.trim() === '') return defaultValue;
  const normalized = value.trim().toLowerCase();
  return (
    normalized !== 'false' && normalized !== '0' && normalized !== 'off' && normalized !== 'no'
  );
}

export type AppEnv = {
  Bindings: Env;
  Variables: {
    apiUserId?: string;
    apiKeyId?: string;
    requestId?: string;
  };
};

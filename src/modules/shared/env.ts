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
}

export type AppEnv = {
  Bindings: Env;
  Variables: {
    apiUserId?: string;
    apiKeyId?: string;
  };
};

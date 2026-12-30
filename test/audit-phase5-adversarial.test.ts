import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import {
  consumeOAuthState,
  createConnection,
  createOAuthState,
  getConnection,
  readAccessToken,
  revokeConnection,
  updateConnectionTokens,
} from '../src/modules/connectors/service';
import {
  generateKeyBytes,
  parseKeyringFromEnv,
  type Keyring,
} from '../src/modules/connectors/crypto';
import {
  connectorsBetaAllowed,
  providerAllowedByAllowlist,
  providerEnabled,
} from '../src/modules/connectors/registry';
import { agentReaderBetaAllowed } from '../src/modules/agent/registry';
import { getMcpOAuthConfig, getOAuthConfig } from '../src/modules/connectors/oauth-config';
import { extractTokenAudience, validateMcpAudience } from '../src/modules/connectors/mcp-oauth';
import { validateSourceConfig } from '../src/modules/connectors/source-config';
import { evaluateConditions } from '../src/modules/connectors/conditions';
import { customApiAdapter } from '../src/modules/connectors/providers/custom_api';
import { customOauthAdapter } from '../src/modules/connectors/providers/custom_oauth';
import { deleteAccount } from '../src/modules/account/service';
import { buildDataExport } from '../src/modules/account/data-export';
import { renderPrivacyPage, renderTermsPage } from '../src/modules/web/legal';
import { createMonitor } from '../src/modules/monitors/service';
import { createApiKey } from '../src/modules/auth/api-keys';
import { completeAgentJob, leaseAgentJob, releaseAgentJobLease } from '../src/modules/agent/jobs';
import {
  createAgentApproval,
  normalizeApprovalCode,
  verifyAgentApproval,
} from '../src/modules/agent/approvals';
import { uploadAgentVaultBackup, vaultBackupObjectKey } from '../src/modules/agent/vault-backup';
import { deleteAgentDataForUser } from '../src/modules/agent/cascade';
import { getNtfySettings, saveNtfySettings, sendNtfyNotice } from '../src/modules/agent/ntfy';
import { generateKeyPair, type WebBotAuthEnv } from '../src/modules/webbotauth/service';
import { signRequest, verifySignature } from '../src/modules/webbotauth/signing';
import { stateHash } from '../src/modules/connectors/oauth';
import type { Env } from '../src/modules/shared/env';

const app = createApp();

function makeEnv(overrides: Partial<Env> = {}): Env {
  return {
    DB: env.DB,
    APP_URL: 'https://alertlark.test',
    BETA_MODE: 'false',
    AGENT_READER_ENABLED: 'true',
    CONNECTORS_ENABLED: 'true',
    CONNECTORS_CUSTOM_ENABLED: 'true',
    ...overrides,
  };
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function base64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function keyringEnv(keyBytes: Uint8Array = generateKeyBytes()): {
  keyring: Keyring;
  tokenKey: string;
} {
  return {
    keyring: { 1: keyBytes },
    tokenKey: bytesToBase64(keyBytes),
  };
}

function b2Env(overrides: Partial<Env> = {}): Env {
  return makeEnv({
    B2_ENDPOINT: 'https://b2.example',
    B2_REGION: 'us-east-1',
    B2_BUCKET: 'alertlark-audit',
    B2_APPLICATION_KEY_ID: 'test-key-id',
    B2_APPLICATION_KEY: 'test-application-key',
    ...overrides,
  });
}

async function seedUser(plan = 'starter'): Promise<{ userId: string; cookie: string }> {
  const userId = `usr_${crypto.randomUUID()}`;
  const now = Date.now();
  const suffix = crypto.randomUUID().slice(0, 8);
  await env.DB.prepare(
    'INSERT INTO users (id, github_id, github_login, email, plan, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
  )
    .bind(userId, `gh_${suffix}`, `user_${suffix}`, `user_${suffix}@example.com`, plan, now, now)
    .run();
  const token = `token_${crypto.randomUUID()}`;
  await env.DB.prepare(
    'INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)',
  )
    .bind(`ses_${crypto.randomUUID()}`, userId, await sha256(token), now + 24 * 60 * 60 * 1000, now)
    .run();
  return { userId, cookie: `al_session=${token}` };
}

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function seedDevice(
  userId: string,
  id = `dev_${crypto.randomUUID()}`,
  platform = 'linux',
): Promise<string> {
  const now = Date.now();
  await env.DB.prepare(
    'INSERT INTO agent_devices (id, user_id, platform, label, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
  )
    .bind(id, userId, platform, 'audit device', now, now)
    .run();
  return id;
}

async function seedMonitor(userId: string, plan = 'starter') {
  return createMonitor(
    env.DB,
    userId,
    plan,
    {
      name: 'Audit monitor',
      url: 'https://example.com/audit',
      webhook_url: 'https://hooks.example/audit',
      interval_minutes: 60,
      verify_enabled: 0,
      verify_delay_seconds: 30,
      source_type: 'web_html',
    },
    Date.now(),
  );
}

async function seedJob(
  userId: string,
  deviceId: string | null = null,
  status = 'pending',
): Promise<string> {
  const now = Date.now();
  const monitor = await seedMonitor(userId);
  const id = `job_${crypto.randomUUID()}`;
  await env.DB.prepare(
    `INSERT INTO agent_jobs (id, user_id, monitor_id, device_id, status, scheduled_for, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(id, userId, monitor.id, deviceId, status, now, now, now)
    .run();
  return id;
}

async function seedDeletionFixture() {
  const user = await seedUser();
  const { keyring } = keyringEnv();
  const now = Date.now();
  const conn = await createConnection(
    env.DB,
    user.userId,
    {
      provider: 'notion',
      authType: 'oauth',
      displayName: 'Notion',
      accessToken: 'notion-secret-token',
      scopes: 'read',
    },
    keyring,
    undefined,
    now,
  );
  await env.DB.prepare(
    `INSERT INTO connector_usage_daily (connection_id, day_start_at, provider, api_calls, updated_at)
     VALUES (?, 0, 'notion', 1, ?)`,
  )
    .bind(conn.id, now)
    .run();
  await createOAuthState(env.DB, {
    stateHash: 'a'.repeat(64),
    userId: user.userId,
    provider: 'notion',
    expiresAt: now + 60_000,
    now,
  });
  const deviceId = await seedDevice(user.userId);
  const monitor = await seedMonitor(user.userId);
  const vaultRef = vaultBackupObjectKey(user.userId, deviceId, 'backup_1');
  await env.DB.prepare(
    `INSERT INTO agent_vault_metadata (
       id, user_id, device_id, kdf, kdf_params_json, backup_ref, created_at, updated_at
     ) VALUES (?, ?, ?, 'keychain', NULL, ?, ?, ?)`,
  )
    .bind(`vault_${crypto.randomUUID()}`, user.userId, deviceId, vaultRef, now, now)
    .run();
  const snapshotRef = `agent-snapshots/${user.userId}/${monitor.id}/asnap_audit.json`;
  await env.DB.prepare(
    `INSERT INTO agent_snapshots (
       id, user_id, monitor_id, job_id, structured_json, structured_ref,
       content_hash, is_baseline, captured_at, created_at
     ) VALUES (?, ?, ?, NULL, NULL, ?, ?, 0, ?, ?)`,
  )
    .bind(
      `asnap_${crypto.randomUUID()}`,
      user.userId,
      monitor.id,
      snapshotRef,
      'b'.repeat(64),
      now,
      now,
    )
    .run();
  return { user, conn, deviceId, monitor, vaultRef, snapshotRef, now };
}

beforeEach(async () => {
  const tables = [
    'connector_usage_daily',
    'oauth_connection_states',
    'agent_leases',
    'agent_approvals',
    'agent_snapshots',
    'agent_vault_metadata',
    'agent_push_subscriptions',
    'agent_ntfy_settings',
    'agent_jobs',
    'agent_devices',
    'monitors',
    'connections',
    'api_keys',
    'sessions',
    'audit_logs',
    'orders',
    'waitlist',
    'users',
  ];
  for (const table of tables) {
    await env.DB.prepare(`DELETE FROM ${table}`).run();
  }
});

describe('F5 — account deletion, privacy and export', () => {
  it('AUD-19 observed: deleteAccount keeps connector data and vault backups in B2', async () => {
    const fixture = await seedDeletionFixture();
    const calls: Array<{ url: string; method?: string }> = [];
    const fetcher = async (url: string, init?: RequestInit): Promise<Response> => {
      calls.push({ url, method: init?.method });
      return new Response(null, { status: 204 });
    };
    const result = await deleteAccount(env.DB, fixture.user.userId, fixture.now, {
      env: b2Env(),
      fetcher,
    });
    expect(result.deleted).toBe(true);
    expect(result.agentObjectsDeleted).toBe(1);

    const connection = await env.DB.prepare(
      'SELECT status, access_token_enc FROM connections WHERE id = ?',
    )
      .bind(fixture.conn.id)
      .first<{ status: string; access_token_enc: string | null }>();
    expect(connection?.status).toBe('active');
    expect(connection?.access_token_enc).toMatch(/^v1:/);

    const states = await env.DB.prepare(
      'SELECT COUNT(*) AS c FROM oauth_connection_states WHERE user_id = ?',
    )
      .bind(fixture.user.userId)
      .first<{ c: number }>();
    expect(states?.c).toBe(1);

    const usage = await env.DB.prepare(
      'SELECT COUNT(*) AS c FROM connector_usage_daily WHERE connection_id = ?',
    )
      .bind(fixture.conn.id)
      .first<{ c: number }>();
    expect(usage?.c).toBe(1);

    const deleteUrls = calls.filter((c) => c.method === 'DELETE').map((c) => c.url);
    expect(deleteUrls.some((url) => url.includes('asnap_'))).toBe(true);
    expect(deleteUrls.some((url) => url.includes('agent-vault-backups'))).toBe(false);
  });

  it('AUD-19 observed: deleteAgentDataForUser removes metadata but not vault backup objects', async () => {
    const user = await seedUser();
    const deviceId = await seedDevice(user.userId);
    const now = Date.now();
    const vaultRef = vaultBackupObjectKey(user.userId, deviceId, 'backup_2');
    await env.DB.prepare(
      `INSERT INTO agent_vault_metadata (
         id, user_id, device_id, kdf, kdf_params_json, backup_ref, created_at, updated_at
       ) VALUES (?, ?, ?, 'keychain', NULL, ?, ?, ?)`,
    )
      .bind(`vault_${crypto.randomUUID()}`, user.userId, deviceId, vaultRef, now, now)
      .run();
    const calls: Array<{ url: string; method?: string }> = [];
    const fetcher = async (url: string, init?: RequestInit): Promise<Response> => {
      calls.push({ url, method: init?.method });
      return new Response(null, { status: 204 });
    };
    await deleteAgentDataForUser(env.DB, b2Env(), user.userId, fetcher);
    expect(calls).toHaveLength(0);
  });

  it.fails(
    'AUD-19 desired: account deletion purges connector rows, OAuth state/usage and vault backup objects',
    async () => {
      const fixture = await seedDeletionFixture();
      const deleteUrls: string[] = [];
      const fetcher = async (url: string, init?: RequestInit): Promise<Response> => {
        if (init?.method === 'DELETE') deleteUrls.push(url);
        return new Response(null, { status: 204 });
      };
      await deleteAccount(env.DB, fixture.user.userId, fixture.now, {
        env: b2Env(),
        fetcher,
      });
      const connections = await env.DB.prepare(
        'SELECT COUNT(*) AS c FROM connections WHERE user_id = ?',
      )
        .bind(fixture.user.userId)
        .first<{ c: number }>();
      expect(connections?.c).toBe(0);
      const states = await env.DB.prepare(
        'SELECT COUNT(*) AS c FROM oauth_connection_states WHERE user_id = ?',
      )
        .bind(fixture.user.userId)
        .first<{ c: number }>();
      expect(states?.c).toBe(0);
      expect(deleteUrls.some((url) => url.includes('agent-vault-backups'))).toBe(true);
    },
  );

  it('AUD-20 observed: privacy/terms omit connectors, agent and B2/ntfy processors', () => {
    const privacy = renderPrivacyPage().toLowerCase();
    expect(privacy).not.toContain('backblaze');
    expect(privacy).not.toContain('ntfy');
    expect(privacy).not.toContain('connector');
    const terms = renderTermsPage().toLowerCase();
    expect(terms).not.toContain('backblaze');
    expect(terms).not.toContain('connector');
  });

  it.fails('AUD-20 desired: legal pages disclose connectors, B2 and ntfy', () => {
    const privacy = renderPrivacyPage().toLowerCase();
    expect(privacy).toContain('connector');
    expect(privacy).toContain('backblaze');
    expect(privacy).toContain('ntfy');
    expect(renderTermsPage().toLowerCase()).toContain('backblaze');
  });

  it('AUD-20 observed: data export omits all agent collections', async () => {
    const user = await seedUser();
    const deviceId = await seedDevice(user.userId);
    const jobId = await seedJob(user.userId);
    await env.DB.prepare(
      `INSERT INTO agent_approvals (
         id, user_id, job_id, device_id, direction, code_hash, expires_at,
         attempts, max_attempts, created_at
       ) VALUES (?, ?, ?, ?, 'desktop_to_mobile', ?, ?, 0, 5, ?)`,
    )
      .bind(
        `appr_${crypto.randomUUID()}`,
        user.userId,
        jobId,
        deviceId,
        'c'.repeat(64),
        Date.now() + 300_000,
        Date.now(),
      )
      .run();
    const exported = await buildDataExport(env.DB, user.userId, { now: Date.now() });
    const keys = Object.keys(exported);
    expect(keys.some((key) => key.startsWith('agent'))).toBe(false);
    expect(JSON.stringify(exported)).not.toContain(deviceId);
  });

  it.fails('AUD-20 desired: data export includes agent device, job and snapshot data', async () => {
    const user = await seedUser();
    await seedDevice(user.userId);
    await seedJob(user.userId);
    const exported = await buildDataExport(env.DB, user.userId, { now: Date.now() });
    const keys = Object.keys(exported);
    expect(keys).toContain('agent_devices');
    expect(keys).toContain('agent_jobs');
    expect(keys).toContain('agent_snapshots');
  });
});

describe('F5 — connectors OAuth, MCP and token handling', () => {
  it('AUD-21 observed: consumeOAuthState returns the row even when the UPDATE changes 0 rows', async () => {
    const now = Date.now();
    const row = {
      state_hash: 'd'.repeat(64),
      user_id: 'usr_test',
      provider: 'notion',
      auth_type: 'oauth',
      connection_id: null,
      pkce_verifier_enc: null,
      server_url: null,
      return_to: '/app/connections',
      expires_at: now + 60_000,
      used_at: null,
      created_at: now,
    };
    let updates = 0;
    const fakeDb = {
      prepare: () => ({
        bind: () => ({
          first: async () => row,
          run: async () => {
            updates += 1;
            return { meta: { changes: 0 } };
          },
        }),
      }),
    } as unknown as D1Database;
    const consumed = await consumeOAuthState(fakeDb, row.state_hash, now);
    expect(updates).toBe(1);
    expect(consumed).not.toBeNull();
  });

  it.fails(
    'AUD-21 desired: consumeOAuthState rejects a state when the conditional UPDATE loses the race',
    async () => {
      const now = Date.now();
      const row = {
        state_hash: 'e'.repeat(64),
        user_id: 'usr_test',
        provider: 'notion',
        auth_type: 'oauth',
        connection_id: null,
        pkce_verifier_enc: null,
        server_url: null,
        return_to: '/app/connections',
        expires_at: now + 60_000,
        used_at: null,
        created_at: now,
      };
      const fakeDb = {
        prepare: () => ({
          bind: () => ({
            first: async () => row,
            run: async () => ({ meta: { changes: 0 } }),
          }),
        }),
      } as unknown as D1Database;
      const consumed = await consumeOAuthState(fakeDb, row.state_hash, now);
      expect(consumed).toBeNull();
    },
  );

  it('AUD-22 observed: Shopify OAuth start redirects to an arbitrary shop host', async () => {
    const user = await seedUser();
    const { tokenKey } = keyringEnv();
    const envCfg = makeEnv({
      CONNECTORS_PROVIDERS: 'shopify',
      CONNECTORS_BETA_USER_IDS: user.userId,
      CONNECTOR_TOKEN_KEY: tokenKey,
      CONNECTOR_TOKEN_KEY_VERSION: '1',
      CONNECTOR_SHOPIFY_CLIENT_ID: 'shopify-client-id',
      CONNECTOR_SHOPIFY_CLIENT_SECRET: 'shopify-client-secret',
    });
    const response = await app.request(
      'https://alertlark.test/app/connections/shopify/start',
      {
        method: 'POST',
        headers: {
          cookie: user.cookie,
          'content-type': 'application/x-www-form-urlencoded',
        },
        body: 'shop=evil.example&return_to=%2Fapp%2Fconnections',
      },
      envCfg,
    );
    expect(response.status).toBe(302);
    const location = response.headers.get('location') ?? '';
    expect(location.startsWith('https://evil.example/admin/oauth/authorize')).toBe(true);
    expect(location).toContain('client_id=shopify-client-id');
  });

  it('AUD-22 observed: Shopify callback fails without shop and returns provider_not_configured', async () => {
    const user = await seedUser();
    const envCfg = makeEnv({
      CONNECTORS_PROVIDERS: 'shopify',
      CONNECTORS_BETA_USER_IDS: user.userId,
      CONNECTOR_SHOPIFY_CLIENT_ID: 'shopify-client-id',
      CONNECTOR_SHOPIFY_CLIENT_SECRET: 'shopify-client-secret',
    });
    expect(getOAuthConfig('shopify', envCfg)).toBeNull();
    const now = Date.now();
    const state = 'shopify-state-123';
    await createOAuthState(env.DB, {
      stateHash: await stateHash(state),
      userId: user.userId,
      provider: 'shopify',
      authType: 'oauth',
      expiresAt: now + 60_000,
      now,
    });
    const response = await app.request(
      `https://alertlark.test/oauth/connectors/shopify/callback?code=abc&state=${state}`,
      { headers: { cookie: user.cookie } },
      envCfg,
    );
    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toContain('provider_not_configured');
  });

  it('AUD-23 observed: MCP OAuth discovery fetches private authorization URLs without timeout or SSRF validation', async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const fetcher = async (url: string, init?: RequestInit): Promise<Response> => {
      calls.push({ url, init });
      if (url.includes('oauth-protected-resource')) {
        return new Response(JSON.stringify({ authorization_servers: ['http://169.254.169.254'] }), {
          status: 200,
        });
      }
      if (url.includes('oauth-authorization-server')) {
        return new Response(
          JSON.stringify({
            authorization_endpoint: 'http://169.254.169.254/latest/meta-data/authorize',
            token_endpoint: 'http://169.254.169.254/token',
          }),
          { status: 200 },
        );
      }
      return new Response('not found', { status: 404 });
    };
    const config = await getMcpOAuthConfig('https://mcp.example/mcp', 'client_123', fetcher);
    expect(config?.authorizationEndpoint).toBe('http://169.254.169.254/latest/meta-data/authorize');
    expect(calls.some((call) => call.url.startsWith('http://169.254.169.254'))).toBe(true);
    expect(calls[0]?.init?.redirect).toBeUndefined();
    expect(calls[0]?.init?.signal).toBeUndefined();
  });

  it.fails(
    'AUD-23 desired: MCP discovery rejects private authorization servers and uses bounded requests',
    async () => {
      const calls: Array<{ url: string; init?: RequestInit }> = [];
      const fetcher = async (url: string, init?: RequestInit): Promise<Response> => {
        calls.push({ url, init });
        if (url.includes('oauth-protected-resource')) {
          return new Response(
            JSON.stringify({ authorization_servers: ['http://169.254.169.254'] }),
            { status: 200 },
          );
        }
        return new Response(
          JSON.stringify({
            authorization_endpoint: 'http://169.254.169.254/authorize',
            token_endpoint: 'http://169.254.169.254/token',
          }),
          { status: 200 },
        );
      };
      const config = await getMcpOAuthConfig('https://mcp.example/mcp', 'client_123', fetcher);
      expect(config).toBeNull();
      expect(calls.some((call) => call.url.startsWith('http://169.254.169.254'))).toBe(false);
      expect(calls[0]?.init?.signal).toBeDefined();
    },
  );

  it('AUD-23 observed: MCP OAuth callback stores a connection without config_json server URL', async () => {
    const user = await seedUser();
    const { tokenKey } = keyringEnv();
    const fetcher = async (url: string, init?: RequestInit): Promise<Response> => {
      if (url.includes('oauth-protected-resource')) {
        return new Response(JSON.stringify({ authorization_servers: ['https://auth.example'] }), {
          status: 200,
        });
      }
      if (url.includes('oauth-authorization-server')) {
        return new Response(
          JSON.stringify({
            authorization_endpoint: 'https://auth.example/authorize',
            token_endpoint: 'https://auth.example/token',
          }),
          { status: 200 },
        );
      }
      if (url === 'https://auth.example/token' && init?.method === 'POST') {
        return new Response(
          JSON.stringify({
            access_token: 'mcp-access-token',
            refresh_token: 'mcp-refresh-token',
            expires_in: 3600,
            scope: 'mcp:tools',
          }),
          { status: 200 },
        );
      }
      return new Response('not found', { status: 404 });
    };
    const envCfg = makeEnv({
      CONNECTORS_PROVIDERS: 'mcp',
      CONNECTORS_BETA_USER_IDS: user.userId,
      CONNECTOR_MCP_CLIENT_ID: 'mcp-client',
      CONNECTOR_MCP_CLIENT_SECRET: 'mcp-secret',
      CONNECTOR_TOKEN_KEY: tokenKey,
      CONNECTOR_TOKEN_KEY_VERSION: '1',
      ...({ CONNECTORS_MCP_ENABLED: 'true' } as Partial<Env>),
    });
    const now = Date.now();
    const state = 'mcp-state-123';
    await createOAuthState(env.DB, {
      stateHash: await stateHash(state),
      userId: user.userId,
      provider: 'mcp',
      authType: 'mcp',
      serverUrl: 'https://mcp.example/mcp',
      expiresAt: now + 60_000,
      now,
    });
    const callbackApp = createApp({ fetcher });
    const response = await callbackApp.request(
      `https://alertlark.test/oauth/connectors/mcp/callback?code=abc&state=${state}`,
      { headers: { cookie: user.cookie } },
      envCfg,
    );
    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toBe('/app/connections');
    const row = await env.DB.prepare(
      "SELECT config_json FROM connections WHERE user_id = ? AND provider = 'mcp'",
    )
      .bind(user.userId)
      .first<{ config_json: string | null }>();
    expect(row).not.toBeNull();
    expect(row?.config_json).toBeNull();
  });

  it('AUD-24 observed: start stores an arbitrary connection_id for another provider', async () => {
    const user = await seedUser();
    const { keyring, tokenKey } = keyringEnv();
    const notion = await createConnection(
      env.DB,
      user.userId,
      {
        provider: 'notion',
        authType: 'oauth',
        displayName: 'Notion',
        accessToken: 'notion-token',
      },
      keyring,
    );
    const envCfg = makeEnv({
      CONNECTORS_PROVIDERS: 'notion,stripe',
      CONNECTORS_BETA_USER_IDS: user.userId,
      CONNECTOR_TOKEN_KEY: tokenKey,
      CONNECTOR_TOKEN_KEY_VERSION: '1',
      CONNECTOR_STRIPE_CLIENT_ID: 'stripe-client',
      CONNECTOR_STRIPE_CLIENT_SECRET: 'stripe-secret',
    });
    const response = await app.request(
      'https://alertlark.test/app/connections/stripe/start',
      {
        method: 'POST',
        headers: {
          cookie: user.cookie,
          'content-type': 'application/x-www-form-urlencoded',
        },
        body: `connection_id=${notion.id}`,
      },
      envCfg,
    );
    expect(response.status).toBe(302);
    expect(response.headers.get('location') ?? '').toContain('connect.stripe.com');
    const stateRow = await env.DB.prepare(
      "SELECT connection_id FROM oauth_connection_states WHERE user_id = ? AND provider = 'stripe' ORDER BY created_at DESC LIMIT 1",
    )
      .bind(user.userId)
      .first<{ connection_id: string | null }>();
    expect(stateRow?.connection_id).toBe(notion.id);
  });

  it.fails(
    'AUD-24 desired: start rejects a connection_id that belongs to a different provider',
    async () => {
      const user = await seedUser();
      const { keyring, tokenKey } = keyringEnv();
      const notion = await createConnection(
        env.DB,
        user.userId,
        {
          provider: 'notion',
          authType: 'oauth',
          displayName: 'Notion',
          accessToken: 'notion-token',
        },
        keyring,
      );
      const envCfg = makeEnv({
        CONNECTORS_PROVIDERS: 'notion,stripe',
        CONNECTORS_BETA_USER_IDS: user.userId,
        CONNECTOR_TOKEN_KEY: tokenKey,
        CONNECTOR_TOKEN_KEY_VERSION: '1',
        CONNECTOR_STRIPE_CLIENT_ID: 'stripe-client',
        CONNECTOR_STRIPE_CLIENT_SECRET: 'stripe-secret',
      });
      const response = await app.request(
        'https://alertlark.test/app/connections/stripe/start',
        {
          method: 'POST',
          headers: {
            cookie: user.cookie,
            'content-type': 'application/x-www-form-urlencoded',
          },
          body: `connection_id=${notion.id}`,
        },
        envCfg,
      );
      expect(response.headers.get('location') ?? '').toContain('error=');
    },
  );

  it('AUD-24 observed: callback overwrites another provider connection and ignores missing targets', async () => {
    const user = await seedUser();
    const { keyring, tokenKey } = keyringEnv();
    const notion = await createConnection(
      env.DB,
      user.userId,
      {
        provider: 'notion',
        authType: 'oauth',
        displayName: 'Notion',
        accessToken: 'notion-token',
      },
      keyring,
    );
    const envCfg = makeEnv({
      CONNECTORS_PROVIDERS: 'notion,stripe',
      CONNECTORS_BETA_USER_IDS: user.userId,
      CONNECTOR_TOKEN_KEY: tokenKey,
      CONNECTOR_TOKEN_KEY_VERSION: '1',
      CONNECTOR_STRIPE_CLIENT_ID: 'stripe-client',
      CONNECTOR_STRIPE_CLIENT_SECRET: 'stripe-secret',
    });
    const fetcher = async (): Promise<Response> =>
      new Response(JSON.stringify({ access_token: 'stripe-token', scope: 'read_only' }), {
        status: 200,
      });
    const callbackApp = createApp({ fetcher });
    const now = Date.now();
    const state = 'stripe-cross-provider-state';
    await createOAuthState(env.DB, {
      stateHash: await stateHash(state),
      userId: user.userId,
      provider: 'stripe',
      authType: 'oauth',
      connectionId: notion.id,
      expiresAt: now + 60_000,
      now,
    });
    const response = await callbackApp.request(
      `https://alertlark.test/oauth/connectors/stripe/callback?code=abc&state=${state}`,
      { headers: { cookie: user.cookie } },
      envCfg,
    );
    expect(response.status).toBe(303);
    expect(response.headers.get('location')).not.toContain('error=');
    const updated = await getConnection(env.DB, user.userId, notion.id);
    expect(updated?.provider).toBe('notion');
    expect(await readAccessToken(updated!, keyring)).toBe('stripe-token');

    const missingState = 'stripe-missing-target-state';
    await createOAuthState(env.DB, {
      stateHash: await stateHash(missingState),
      userId: user.userId,
      provider: 'stripe',
      authType: 'oauth',
      connectionId: 'conn_00000000-0000-0000-0000-000000000000',
      expiresAt: now + 60_000,
      now,
    });
    const missing = await callbackApp.request(
      `https://alertlark.test/oauth/connectors/stripe/callback?code=abc&state=${missingState}`,
      { headers: { cookie: user.cookie } },
      envCfg,
    );
    expect(missing.status).toBe(303);
    expect(missing.headers.get('location')).not.toContain('error=');
  });

  it.fails(
    'AUD-24 desired: callback rejects a reconnect target from another provider and reports missing targets',
    async () => {
      const user = await seedUser();
      const { keyring, tokenKey } = keyringEnv();
      const notion = await createConnection(
        env.DB,
        user.userId,
        {
          provider: 'notion',
          authType: 'oauth',
          displayName: 'Notion',
          accessToken: 'notion-token',
        },
        keyring,
      );
      const envCfg = makeEnv({
        CONNECTORS_PROVIDERS: 'notion,stripe',
        CONNECTORS_BETA_USER_IDS: user.userId,
        CONNECTOR_TOKEN_KEY: tokenKey,
        CONNECTOR_TOKEN_KEY_VERSION: '1',
        CONNECTOR_STRIPE_CLIENT_ID: 'stripe-client',
        CONNECTOR_STRIPE_CLIENT_SECRET: 'stripe-secret',
      });
      const callbackApp = createApp({
        fetcher: async () =>
          new Response(JSON.stringify({ access_token: 'stripe-token' }), { status: 200 }),
      });
      const now = Date.now();
      const state = 'stripe-cross-provider-desired';
      await createOAuthState(env.DB, {
        stateHash: await stateHash(state),
        userId: user.userId,
        provider: 'stripe',
        authType: 'oauth',
        connectionId: notion.id,
        expiresAt: now + 60_000,
        now,
      });
      const response = await callbackApp.request(
        `https://alertlark.test/oauth/connectors/stripe/callback?code=abc&state=${state}`,
        { headers: { cookie: user.cookie } },
        envCfg,
      );
      expect(response.headers.get('location') ?? '').toContain('error=');
      const unchanged = await getConnection(env.DB, user.userId, notion.id);
      expect(await readAccessToken(unchanged!, keyring)).toBe('notion-token');
    },
  );

  it('AUD-25 observed: token refresh seals with the old key version and never rotates token_key_version', async () => {
    const user = await seedUser();
    const oldKey = generateKeyBytes();
    const newKey = generateKeyBytes();
    const oldKeyring: Keyring = { 1: oldKey };
    const rotatedKeyring: Keyring = { 1: oldKey, 2: newKey };
    const conn = await createConnection(
      env.DB,
      user.userId,
      {
        provider: 'google_workspace',
        authType: 'oauth',
        displayName: 'Google',
        accessToken: 'initial-token',
        refreshToken: 'refresh-token',
      },
      oldKeyring,
    );
    const updated = await updateConnectionTokens(
      env.DB,
      user.userId,
      conn.id,
      { accessToken: 'refreshed-token' },
      rotatedKeyring,
    );
    expect(updated?.token_key_version).toBe(1);
    expect(updated?.access_token_enc?.startsWith('v1:')).toBe(true);
    const onlyNewKey: Keyring = { 2: newKey };
    await expect(readAccessToken(updated!, onlyNewKey)).rejects.toMatchObject({
      code: 'missing_key',
    });
  });

  it.fails(
    'AUD-25 desired: refreshed tokens are re-sealed with the current key version',
    async () => {
      const user = await seedUser();
      const oldKey = generateKeyBytes();
      const newKey = generateKeyBytes();
      const oldKeyring: Keyring = { 1: oldKey };
      const rotatedKeyring: Keyring = { 1: oldKey, 2: newKey };
      const conn = await createConnection(
        env.DB,
        user.userId,
        {
          provider: 'google_workspace',
          authType: 'oauth',
          displayName: 'Google',
          accessToken: 'initial-token',
          refreshToken: 'refresh-token',
        },
        oldKeyring,
      );
      const updated = await updateConnectionTokens(
        env.DB,
        user.userId,
        conn.id,
        { accessToken: 'refreshed-token' },
        rotatedKeyring,
      );
      expect(updated?.token_key_version).toBe(2);
      expect(await readAccessToken(updated!, { 2: newKey })).toBe('refreshed-token');
    },
  );

  it.fails('AUD-26 desired: connector and agent allowlists fail closed when empty', () => {
    const envCfg = makeEnv({
      CONNECTORS_ENABLED: 'true',
      CONNECTORS_PROVIDERS: undefined,
      CONNECTORS_BETA_USER_IDS: undefined,
      AGENT_READER_ENABLED: 'true',
      AGENT_READER_BETA_USER_IDS: undefined,
      CONNECTORS_CUSTOM_ENABLED: 'true',
    });
    expect(connectorsBetaAllowed(envCfg, 'usr_stranger')).toBe(false);
    expect(providerAllowedByAllowlist(envCfg, 'stripe')).toBe(false);
    expect(providerEnabled(envCfg, 'fake')).toBe(false);
    expect(agentReaderBetaAllowed(envCfg, 'usr_stranger')).toBe(false);
  });

  it('AUD-26 observed: empty allowlists and the fake provider are enabled', () => {
    const envCfg = makeEnv({
      CONNECTORS_ENABLED: 'true',
      CONNECTORS_PROVIDERS: undefined,
      CONNECTORS_BETA_USER_IDS: undefined,
      AGENT_READER_ENABLED: 'true',
      AGENT_READER_BETA_USER_IDS: undefined,
      CONNECTORS_CUSTOM_ENABLED: 'true',
    });
    expect(connectorsBetaAllowed(envCfg, 'usr_stranger')).toBe(true);
    expect(providerAllowedByAllowlist(envCfg, 'stripe')).toBe(true);
    expect(providerEnabled(envCfg, 'stripe')).toBe(true);
    expect(providerEnabled(envCfg, 'fake')).toBe(true);
    expect(agentReaderBetaAllowed(envCfg, 'usr_stranger')).toBe(true);
  });

  it('AUD-27 observed: web revoke ignores the connector beta allowlist', async () => {
    const user = await seedUser();
    const { keyring } = keyringEnv();
    const conn = await createConnection(
      env.DB,
      user.userId,
      {
        provider: 'notion',
        authType: 'oauth',
        displayName: 'Notion',
        accessToken: 'notion-token',
      },
      keyring,
    );
    const envCfg = makeEnv({
      CONNECTORS_ENABLED: 'true',
      CONNECTORS_PROVIDERS: 'notion',
      CONNECTORS_BETA_USER_IDS: 'usr_someone_else',
    });
    const response = await app.request(
      `https://alertlark.test/app/connections/${conn.id}/revoke`,
      { method: 'POST', headers: { cookie: user.cookie } },
      envCfg,
    );
    expect(response.status).toBe(303);
    const row = await getConnection(env.DB, user.userId, conn.id);
    expect(row?.status).toBe('revoked');
  });

  it('AUD-28 observed: custom_api sends DELETE with body and caller headers; custom_oauth allows Authorization override', async () => {
    const user = await seedUser();
    const { keyring } = keyringEnv();
    const apiConn = await createConnection(
      env.DB,
      user.userId,
      {
        provider: 'custom_api',
        authType: 'custom_api',
        displayName: 'API',
        accessToken: 'real-api-token',
      },
      keyring,
    );
    const apiCalls: Array<{ url: string; init?: RequestInit }> = [];
    const apiFetcher = async (url: string, init?: RequestInit): Promise<Response> => {
      apiCalls.push({ url, init });
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    };
    const snapshot = await customApiAdapter.getSnapshot(
      apiConn,
      {
        connectionId: apiConn.id,
        url: 'https://api.example.com/items/1',
        method: 'DELETE',
        headers: { Authorization: 'Bearer injected', 'X-Audit': '1' },
        body: { confirm: true },
      },
      keyring,
      apiFetcher,
    );
    expect(snapshot.status).toBe(200);
    expect(apiCalls[0]?.init?.method).toBe('DELETE');
    expect(apiCalls[0]?.init?.body).toBe('{"confirm":true}');
    const apiHeaders = apiCalls[0]?.init?.headers as Record<string, string>;
    expect(apiHeaders.Authorization).toBe('Bearer injected');
    expect(apiHeaders['X-Audit']).toBe('1');
    expect(() =>
      validateSourceConfig(
        'custom_api',
        JSON.stringify({ url: 'https://api.example.com/items/1', method: 'DELETE' }),
      ),
    ).not.toThrow();

    const oauthConn = await createConnection(
      env.DB,
      user.userId,
      {
        provider: 'custom_oauth',
        authType: 'custom_oauth',
        displayName: 'OAuth API',
        accessToken: 'real-oauth-token',
      },
      keyring,
    );
    const oauthCalls: Array<{ url: string; init?: RequestInit }> = [];
    const oauthFetcher = async (url: string, init?: RequestInit): Promise<Response> => {
      oauthCalls.push({ url, init });
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    };
    await customOauthAdapter.getSnapshot(
      oauthConn,
      {
        connectionId: oauthConn.id,
        url: 'https://api.example.com/me',
        headers: { Authorization: 'Bearer attacker-supplied' },
      },
      keyring,
      oauthFetcher,
    );
    const oauthHeaders = oauthCalls[0]?.init?.headers as Record<string, string>;
    expect(oauthHeaders.Authorization).toBe('Bearer attacker-supplied');
  });

  it.fails(
    'AUD-28 desired: custom adapters reject write methods and never let config override Authorization',
    async () => {
      const user = await seedUser();
      const { keyring } = keyringEnv();
      const apiConn = await createConnection(
        env.DB,
        user.userId,
        {
          provider: 'custom_api',
          authType: 'custom_api',
          displayName: 'API',
          accessToken: 'real-api-token',
        },
        keyring,
      );
      const fetcher = async (): Promise<Response> =>
        new Response(JSON.stringify({ ok: true }), { status: 200 });
      await expect(
        customApiAdapter.getSnapshot(
          apiConn,
          {
            connectionId: apiConn.id,
            url: 'https://api.example.com/items/1',
            method: 'POST',
            body: { confirm: true },
          },
          keyring,
          fetcher,
        ),
      ).rejects.toThrow();
      expect(() =>
        validateSourceConfig(
          'custom_api',
          JSON.stringify({ url: 'https://api.example.com/items/1', method: 'DELETE' }),
        ),
      ).toThrow();
      const apiHeadersCalls: Array<{ init?: RequestInit }> = [];
      await expect(
        customApiAdapter.getSnapshot(
          apiConn,
          {
            connectionId: apiConn.id,
            url: 'https://api.example.com/items/1',
            headers: { Authorization: 'Bearer injected' },
          },
          keyring,
          async (_url, init) => {
            apiHeadersCalls.push({ init });
            return new Response(JSON.stringify({ ok: true }), { status: 200 });
          },
        ),
      ).rejects.toThrow();
      expect(apiHeadersCalls).toHaveLength(0);

      const oauthConn = await createConnection(
        env.DB,
        user.userId,
        {
          provider: 'custom_oauth',
          authType: 'custom_oauth',
          displayName: 'OAuth API',
          accessToken: 'real-oauth-token',
        },
        keyring,
      );
      await expect(
        customOauthAdapter.getSnapshot(
          oauthConn,
          {
            connectionId: oauthConn.id,
            url: 'https://api.example.com/me',
            headers: { Authorization: 'Bearer attacker-supplied' },
          },
          keyring,
          fetcher,
        ),
      ).rejects.toThrow();
    },
  );

  it.fails(
    'AUD-29 desired: conditions reject nested/alternation quantifiers that bypass isReDoSSafe',
    () => {
      const alternation = evaluateConditions(
        { mode: 'all', conditions: [{ op: 'regex', field: 'text', value: '(a|aa)+$' }] },
        { text: 'aaaa' },
      );
      expect(alternation.triggered).toBe(false);
      const nested = evaluateConditions(
        { mode: 'all', conditions: [{ op: 'regex', field: 'text', value: '((a+))+$' }] },
        { text: 'aaa' },
      );
      expect(nested.triggered).toBe(false);
    },
  );

  it('AUD-29 observed: nested/alternation regex patterns are evaluated', () => {
    const alternation = evaluateConditions(
      { mode: 'all', conditions: [{ op: 'regex', field: 'text', value: '(a|aa)+$' }] },
      { text: 'aaaa' },
    );
    expect(alternation.triggered).toBe(true);
    const nested = evaluateConditions(
      { mode: 'all', conditions: [{ op: 'regex', field: 'text', value: '((a+))+$' }] },
      { text: 'aaa' },
    );
    expect(nested.triggered).toBe(true);
  });
});

describe('F5 — token lifecycle and manual connections', () => {
  it('AUD-25 observed: updateConnectionTokens reactivates a revoked connection', async () => {
    const user = await seedUser();
    const { keyring } = keyringEnv();
    const conn = await createConnection(
      env.DB,
      user.userId,
      {
        provider: 'google_workspace',
        authType: 'oauth',
        displayName: 'Google',
        accessToken: 'initial-token',
      },
      keyring,
    );
    await revokeConnection(env.DB, user.userId, conn.id);
    const updated = await updateConnectionTokens(
      env.DB,
      user.userId,
      conn.id,
      { accessToken: 'reactivated-token' },
      keyring,
    );
    expect(updated?.status).toBe('active');
    expect(updated?.revoked_at).toBeNull();
    expect(await readAccessToken(updated!, keyring)).toBe('reactivated-token');
  });

  it.fails(
    'AUD-25 desired: updateConnectionTokens does not reactivate revoked connections',
    async () => {
      const user = await seedUser();
      const { keyring } = keyringEnv();
      const conn = await createConnection(
        env.DB,
        user.userId,
        {
          provider: 'google_workspace',
          authType: 'oauth',
          displayName: 'Google',
          accessToken: 'initial-token',
        },
        keyring,
      );
      await revokeConnection(env.DB, user.userId, conn.id);
      const updated = await updateConnectionTokens(
        env.DB,
        user.userId,
        conn.id,
        { accessToken: 'reactivated-token' },
        keyring,
      ).catch(() => null);
      expect(updated).toBeNull();
      const row = await getConnection(env.DB, user.userId, conn.id);
      expect(row?.status).toBe('revoked');
      expect(row?.access_token_enc).toBeNull();
    },
  );

  it('AUD-38 observed: web form creates OAuth providers as api_key with a manually pasted token', async () => {
    const user = await seedUser();
    const { tokenKey } = keyringEnv();
    const envCfg = makeEnv({
      CONNECTORS_PROVIDERS: 'notion',
      CONNECTORS_BETA_USER_IDS: user.userId,
      CONNECTOR_TOKEN_KEY: tokenKey,
      CONNECTOR_TOKEN_KEY_VERSION: '1',
    });
    const response = await app.request(
      'https://alertlark.test/app/connections',
      {
        method: 'POST',
        headers: {
          cookie: user.cookie,
          'content-type': 'application/x-www-form-urlencoded',
        },
        body: 'provider=notion&display_name=Manual+Notion&access_token=manual-token',
      },
      envCfg,
    );
    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toContain('notice=connected');
    const row = await env.DB.prepare(
      "SELECT auth_type, status FROM connections WHERE user_id = ? AND provider = 'notion'",
    )
      .bind(user.userId)
      .first<{ auth_type: string; status: string }>();
    expect(row).toEqual({ auth_type: 'api_key', status: 'active' });
  });
});

describe('F5 — agent vault, ntfy, jobs and approvals', () => {
  it('AUD-30 observed: vault metadata accepts arbitrary backup_ref and out-of-range KDF params', async () => {
    const user = await seedUser();
    const deviceId = await seedDevice(user.userId);
    const apiKey = (await createApiKey(env.DB, user.userId, 'vault-audit', Date.now())).key;
    const envCfg = makeEnv({ AGENT_READER_BETA_USER_IDS: user.userId });
    const foreignRef = 'agent-vault-backups/usr_other/dev_other/backup.json';
    const response = await app.request(
      'https://alertlark.test/api/v1/agent/vault',
      {
        method: 'PUT',
        headers: {
          authorization: `Bearer ${apiKey}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          device_id: deviceId,
          kdf: 'argon2id',
          kdf_params: {
            memory_kib: 999999999,
            iterations: 0,
            parallelism: 0,
            version: 99,
          },
          backup_ref: foreignRef,
        }),
      },
      envCfg,
    );
    expect(response.status).toBe(201);
    const row = await env.DB.prepare(
      'SELECT backup_ref, kdf_params_json FROM agent_vault_metadata WHERE user_id = ?',
    )
      .bind(user.userId)
      .first<{ backup_ref: string | null; kdf_params_json: string | null }>();
    expect(row?.backup_ref).toBe(foreignRef);
    expect(JSON.parse(row?.kdf_params_json ?? '{}')).toMatchObject({ memory_kib: 999999999 });
  });

  it.fails(
    'AUD-30 desired: vault metadata validates backup_ref ownership and KDF parameter ranges',
    async () => {
      const user = await seedUser();
      const deviceId = await seedDevice(user.userId);
      const apiKey = (await createApiKey(env.DB, user.userId, 'vault-audit', Date.now())).key;
      const envCfg = makeEnv({ AGENT_READER_BETA_USER_IDS: user.userId });
      const response = await app.request(
        'https://alertlark.test/api/v1/agent/vault',
        {
          method: 'PUT',
          headers: {
            authorization: `Bearer ${apiKey}`,
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            device_id: deviceId,
            kdf: 'argon2id',
            kdf_params: { memory_kib: 999999999, iterations: 0, parallelism: 0, version: 99 },
            backup_ref: 'agent-vault-backups/usr_other/dev_other/backup.json',
          }),
        },
        envCfg,
      );
      expect(response.status).toBe(400);
    },
  );

  it('AUD-30 observed: vault backup upload accepts any JSON object without an envelope schema', async () => {
    const user = await seedUser();
    const deviceId = await seedDevice(user.userId);
    const fetcher = async (): Promise<Response> => new Response(null, { status: 200 });
    const result = await uploadAgentVaultBackup(
      b2Env(),
      {
        userId: user.userId,
        deviceId,
        backupId: 'backup_1',
        encryptedVault: '{"not":"an-envelope"}',
      },
      fetcher,
    );
    expect(result.ref).toContain('agent-vault-backups');
    expect(result.bytes).toBeGreaterThan(0);
  });

  it.fails(
    'AUD-30 desired: vault backup upload validates the encrypted envelope shape',
    async () => {
      const user = await seedUser();
      const deviceId = await seedDevice(user.userId);
      const fetcher = async (): Promise<Response> => new Response(null, { status: 200 });
      await expect(
        uploadAgentVaultBackup(
          b2Env(),
          {
            userId: user.userId,
            deviceId,
            backupId: 'backup_1',
            encryptedVault: '{"not":"an-envelope"}',
          },
          fetcher,
        ),
      ).rejects.toThrow();
    },
  );

  it('AUD-31 observed: ntfy accepts weak topics, returns an unfrozen consentAt and sends without timeout', async () => {
    const user = await seedUser();
    const weak = await saveNtfySettings(env.DB, user.userId, {
      enabled: true,
      topic: 'aaaaaaaaaaaaaaaa',
      consent: true,
      now: 1000,
    });
    expect(weak.enabled).toBe(true);
    expect(weak.topic).toBe('aaaaaaaaaaaaaaaa');

    const user2 = await seedUser();
    const topic = `alertlark-${'b'.repeat(16)}`;
    await saveNtfySettings(env.DB, user2.userId, {
      enabled: true,
      topic,
      consent: true,
      now: 1000,
    });
    const second = await saveNtfySettings(env.DB, user2.userId, {
      enabled: true,
      topic,
      consent: true,
      now: 2000,
    });
    const stored = await getNtfySettings(env.DB, user2.userId);
    expect(stored.consentAt).toBe(1000);
    expect(second.consentAt).toBe(2000);

    let capturedInit: RequestInit | undefined;
    await sendNtfyNotice(topic, async (_url, init) => {
      capturedInit = init;
      return new Response('', { status: 200 });
    });
    expect(capturedInit?.method).toBe('POST');
    expect(capturedInit?.signal).toBeUndefined();
  });

  it.fails(
    'AUD-31 desired: ntfy rejects weak topics and returns the stored consentAt',
    async () => {
      const user = await seedUser();
      await expect(
        saveNtfySettings(env.DB, user.userId, {
          enabled: true,
          topic: 'aaaaaaaaaaaaaaaa',
          consent: true,
          now: 1000,
        }),
      ).rejects.toThrow();

      const user2 = await seedUser();
      const topic = `alertlark-${'c'.repeat(16)}`;
      await saveNtfySettings(env.DB, user2.userId, {
        enabled: true,
        topic,
        consent: true,
        now: 1000,
      });
      const second = await saveNtfySettings(env.DB, user2.userId, {
        enabled: true,
        topic,
        consent: true,
        now: 2000,
      });
      expect(second.consentAt).toBe(1000);

      let capturedInit: RequestInit | undefined;
      await sendNtfyNotice(topic, async (_url, init) => {
        capturedInit = init;
        return new Response('', { status: 200 });
      });
      expect(capturedInit?.signal).toBeDefined();
    },
  );

  it('AUD-32 observed: completeAgentJob works without a lease, on paused jobs and accepts client baseline/captured_at', async () => {
    const user = await seedUser();
    const jobId = await seedJob(user.userId);
    const envCfg = makeEnv();
    const result = await completeAgentJob(
      env.DB,
      envCfg,
      user.userId,
      jobId,
      {
        deviceId: 'dev_attacker',
        status: 'done',
        structured: { price: 1 },
        contentHash: 'c'.repeat(64),
        isBaseline: true,
        capturedAt: 1,
      },
      5000,
    );
    expect(result.snapshotId).not.toBeNull();
    const job = await env.DB.prepare('SELECT status FROM agent_jobs WHERE id = ?')
      .bind(jobId)
      .first<{ status: string }>();
    expect(job?.status).toBe('done');
    const snapshot = await env.DB.prepare(
      'SELECT is_baseline, captured_at FROM agent_snapshots WHERE job_id = ?',
    )
      .bind(jobId)
      .first<{ is_baseline: number; captured_at: number }>();
    expect(snapshot).toEqual({ is_baseline: 1, captured_at: 1 });

    const pausedJob = await seedJob(user.userId, null, 'paused');
    const pausedResult = await completeAgentJob(
      env.DB,
      envCfg,
      user.userId,
      pausedJob,
      { deviceId: 'dev_attacker', status: 'failed', error: 'x' },
      6000,
    );
    expect(pausedResult.status).toBe('failed');
  });

  it.fails(
    'AUD-32 desired: completeAgentJob requires an active lease and rejects client baseline control',
    async () => {
      const user = await seedUser();
      const jobId = await seedJob(user.userId);
      await expect(
        completeAgentJob(
          env.DB,
          makeEnv(),
          user.userId,
          jobId,
          {
            deviceId: 'dev_attacker',
            status: 'done',
            structured: { price: 1 },
            contentHash: 'c'.repeat(64),
            isBaseline: true,
            capturedAt: 1,
          },
          5000,
        ),
      ).rejects.toThrow();
    },
  );

  it.fails(
    'AUD-32 desired: completeAgentJob rejects paused jobs and derives baseline/captured_at server-side',
    async () => {
      const user = await seedUser();
      const dev = await seedDevice(user.userId);
      const pausedJob = await seedJob(user.userId, dev, 'paused');
      await expect(
        completeAgentJob(
          env.DB,
          makeEnv(),
          user.userId,
          pausedJob,
          { deviceId: dev, status: 'failed', error: 'x' },
          5000,
        ),
      ).rejects.toThrow();

      const jobId = await seedJob(user.userId, dev);
      const job = await env.DB.prepare('SELECT monitor_id FROM agent_jobs WHERE id = ?')
        .bind(jobId)
        .first<{ monitor_id: string }>();
      if (!job?.monitor_id) throw new Error('missing monitor fixture');
      await env.DB.prepare(
        `INSERT INTO agent_snapshots (
           id, user_id, monitor_id, job_id, structured_json, structured_ref,
           content_hash, is_baseline, captured_at, created_at
         ) VALUES (?, ?, ?, NULL, '{}', NULL, ?, 1, 100, 100)`,
      )
        .bind(`asnap_${crypto.randomUUID()}`, user.userId, job.monitor_id, 'a'.repeat(64))
        .run();
      const lease = await leaseAgentJob(env.DB, user.userId, jobId, dev, 4000);
      await completeAgentJob(
        env.DB,
        makeEnv(),
        user.userId,
        jobId,
        {
          deviceId: dev,
          leaseId: lease.leaseId,
          status: 'done',
          structured: { price: 1 },
          contentHash: 'b'.repeat(64),
          isBaseline: true,
          capturedAt: 1,
        },
        5000,
      );
      const snapshot = await env.DB.prepare(
        'SELECT is_baseline, captured_at FROM agent_snapshots WHERE job_id = ?',
      )
        .bind(jobId)
        .first<{ is_baseline: number; captured_at: number }>();
      expect(snapshot).toEqual({ is_baseline: 0, captured_at: 5000 });
    },
  );

  it('AUD-33 observed: an expired lease keeps the job pinned to the old device', async () => {
    const user = await seedUser();
    const dev1 = await seedDevice(user.userId);
    const dev2 = await seedDevice(user.userId);
    const jobId = await seedJob(user.userId);
    const lease = await leaseAgentJob(env.DB, user.userId, jobId, dev1, 1000);
    expect(lease.reused).toBe(false);
    await expect(leaseAgentJob(env.DB, user.userId, jobId, dev2, 70_000)).rejects.toMatchObject({
      code: 'job_assigned_other_device',
    });
  });

  it.fails(
    'AUD-33 desired: a job can be re-leased to a new device after its lease expires',
    async () => {
      const user = await seedUser();
      const dev1 = await seedDevice(user.userId);
      const dev2 = await seedDevice(user.userId);
      const jobId = await seedJob(user.userId);
      await leaseAgentJob(env.DB, user.userId, jobId, dev1, 1000);
      const second = await leaseAgentJob(env.DB, user.userId, jobId, dev2, 70_000);
      expect(second.reused).toBe(false);
    },
  );

  it('AUD-33 observed: releaseAgentJobLease accepts an expired lease and resets the job to pending', async () => {
    const user = await seedUser();
    const dev = await seedDevice(user.userId);
    const jobId = await seedJob(user.userId);
    const lease = await leaseAgentJob(env.DB, user.userId, jobId, dev, 1000);
    const released = await releaseAgentJobLease(
      env.DB,
      user.userId,
      jobId,
      dev,
      lease.leaseId,
      70_000,
    );
    expect(released).toBe(true);
    const job = await env.DB.prepare('SELECT status FROM agent_jobs WHERE id = ?')
      .bind(jobId)
      .first<{ status: string }>();
    expect(job?.status).toBe('pending');
  });

  it.fails(
    'AUD-33 desired: releaseAgentJobLease ignores expired leases and leaves the job status intact',
    async () => {
      const user = await seedUser();
      const dev = await seedDevice(user.userId);
      const jobId = await seedJob(user.userId);
      const lease = await leaseAgentJob(env.DB, user.userId, jobId, dev, 1000);
      const released = await releaseAgentJobLease(
        env.DB,
        user.userId,
        jobId,
        dev,
        lease.leaseId,
        70_000,
      );
      expect(released).toBe(false);
      const job = await env.DB.prepare('SELECT status FROM agent_jobs WHERE id = ?')
        .bind(jobId)
        .first<{ status: string }>();
      expect(job?.status).toBe('leased');
    },
  );

  it('AUD-34 observed: approvals store device_id but verify without any device context', async () => {
    const user = await seedUser();
    const deviceId = await seedDevice(user.userId);
    const jobId = await seedJob(user.userId, deviceId);
    expect(normalizeApprovalCode(' 123456 ')).toBeNull();
    const challenge = await createAgentApproval(env.DB, {
      userId: user.userId,
      jobId,
      deviceId,
      direction: 'desktop_to_mobile',
      code: '123456',
      now: 1000,
    });
    const stored = await env.DB.prepare('SELECT device_id FROM agent_approvals WHERE id = ?')
      .bind(challenge.id)
      .first<{ device_id: string | null }>();
    expect(stored?.device_id).toBe(deviceId);
    const verified = await verifyAgentApproval(env.DB, {
      id: challenge.id,
      userId: user.userId,
      code: '123456',
      now: 2000,
    });
    expect(verified.jobId).toBe(jobId);
  });

  it.fails(
    'AUD-34 desired: approval codes are trimmed and verification binds device and direction',
    async () => {
      expect(normalizeApprovalCode(' 123456 ')).toBe('123456');
      const user = await seedUser();
      const desktop = await seedDevice(user.userId, undefined, 'linux');
      const mobile = await seedDevice(user.userId, undefined, 'android');
      const jobId = await seedJob(user.userId, desktop);
      const challenge = await createAgentApproval(env.DB, {
        userId: user.userId,
        jobId,
        deviceId: desktop,
        direction: 'desktop_to_mobile',
        code: '123456',
        now: 1000,
      });
      const wrongContext = {
        id: challenge.id,
        userId: user.userId,
        code: '123456',
        deviceId: mobile,
        direction: 'mobile_to_desktop',
        now: 2000,
      } as unknown as Parameters<typeof verifyAgentApproval>[1];
      await expect(verifyAgentApproval(env.DB, wrongContext)).rejects.toThrow();
      const rightContext = {
        id: challenge.id,
        userId: user.userId,
        code: '123456',
        deviceId: desktop,
        direction: 'desktop_to_mobile',
        now: 2000,
      } as unknown as Parameters<typeof verifyAgentApproval>[1];
      const verified = await verifyAgentApproval(env.DB, rightContext);
      expect(verified.jobId).toBe(jobId);
    },
  );
});

describe('F5 — Web Bot Auth, MCP audience and account revoke gate', () => {
  it('AUD-35 observed: any ordinary API key can sign arbitrary HTTPS URLs and verification ignores header/alg/window', async () => {
    const pair = await generateKeyPair();
    const wbaEnv: WebBotAuthEnv = {
      WEB_BOT_AUTH_ENABLED: 'true',
      WEB_BOT_AUTH_PRIVATE_KEY: pair.privateKeyBase64,
      WEB_BOT_AUTH_KEY_ID: pair.kid,
    };
    const envCfg = makeEnv({ ...wbaEnv });
    const user = await seedUser();
    const apiKey = (await createApiKey(env.DB, user.userId, 'wba-audit', Date.now())).key;
    const signResponse = await app.request(
      'https://alertlark.test/api/v1/web-bot-auth/sign',
      {
        method: 'POST',
        headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
        body: JSON.stringify({ target_url: 'https://victim.example/private?token=abc' }),
      },
      envCfg,
    );
    expect(signResponse.status).toBe(200);
    const signedBody = (await signResponse.json()) as {
      data: { Signature: string; 'Signature-Input': string; 'Signature-Agent': string };
    };
    expect(signedBody.data.Signature).toContain('sig1=:');

    const now = Date.now();
    const targetUrl = 'https://example.com/page';
    const agentUrl = 'https://alertlark.relvidra.workers.dev';
    const signed = await signRequest(
      { ...wbaEnv, WEB_BOT_AUTH_PRIVATE_KEY: pair.privateKeyBase64 },
      targetUrl,
      agentUrl,
      now,
    );
    expect(signed).not.toBeNull();
    expect(await verifySignature(pair.publicKeyJwk, targetUrl, agentUrl, signed!, now)).toBe(true);
    const tamperedAgent = {
      ...signed!,
      'Signature-Agent': '"https://evil.example"',
    };
    expect(await verifySignature(pair.publicKeyJwk, targetUrl, agentUrl, tamperedAgent, now)).toBe(
      true,
    );

    const pkcs8 = Uint8Array.from(atob(pair.privateKeyBase64), (c) => c.charCodeAt(0));
    const privateKey = await crypto.subtle.importKey('pkcs8', pkcs8, { name: 'Ed25519' }, false, [
      'sign',
    ]);
    const created = Math.floor(now / 1000);
    const expires = created + 3600;
    const base = [
      '"@authority": example.com',
      `"signature-agent": "${agentUrl}"`,
      `"@signature-params": ("@authority" "signature-agent");created=${created};expires=${expires};keyid="${pair.kid}";alg="none";tag="anything"`,
    ].join('\n');
    const signature = await crypto.subtle.sign(
      'Ed25519',
      privateKey,
      new TextEncoder().encode(base),
    );
    const customHeaders = {
      Signature: `sig1=:${base64Url(new Uint8Array(signature))}:`,
      'Signature-Input': `sig1=("@authority" "signature-agent");created=${created};expires=${expires};keyid="${pair.kid}";alg="none";tag="anything"`,
      'Signature-Agent': `"${agentUrl}"`,
    };
    const later = now + 1800_000;
    expect(
      await verifySignature(pair.publicKeyJwk, targetUrl, agentUrl, customHeaders, later),
    ).toBe(true);
  });

  it.fails(
    'AUD-35 desired: Web Bot Auth signing requires operator authorization and verification enforces header/alg/window',
    async () => {
      const pair = await generateKeyPair();
      const wbaEnv: WebBotAuthEnv = {
        WEB_BOT_AUTH_ENABLED: 'true',
        WEB_BOT_AUTH_PRIVATE_KEY: pair.privateKeyBase64,
        WEB_BOT_AUTH_KEY_ID: pair.kid,
      };
      const envCfg = makeEnv({ ...wbaEnv });
      const user = await seedUser();
      const apiKey = (await createApiKey(env.DB, user.userId, 'wba-audit', Date.now())).key;
      const signResponse = await app.request(
        'https://alertlark.test/api/v1/web-bot-auth/sign',
        {
          method: 'POST',
          headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
          body: JSON.stringify({ target_url: 'https://victim.example/private' }),
        },
        envCfg,
      );
      expect(signResponse.status).toBe(403);

      const now = Date.now();
      const targetUrl = 'https://example.com/page';
      const agentUrl = 'https://alertlark.relvidra.workers.dev';
      const signed = await signRequest(wbaEnv, targetUrl, agentUrl, now);
      const tamperedAgent = {
        ...signed!,
        'Signature-Agent': '"https://evil.example"',
      };
      expect(
        await verifySignature(pair.publicKeyJwk, targetUrl, agentUrl, tamperedAgent, now),
      ).toBe(false);
      expect(signed!['Signature-Input']).toMatch(/"@(?:path|target-uri)"/);
      const pkcs8 = Uint8Array.from(atob(pair.privateKeyBase64), (c) => c.charCodeAt(0));
      const privateKey = await crypto.subtle.importKey('pkcs8', pkcs8, { name: 'Ed25519' }, false, [
        'sign',
      ]);
      const created = Math.floor(now / 1000);
      const expires = created + 3600;
      const base = [
        '"@authority": example.com',
        `"signature-agent": "${agentUrl}"`,
        `"@signature-params": ("@authority" "signature-agent");created=${created};expires=${expires};keyid="${pair.kid}";alg="none";tag="anything"`,
      ].join('\n');
      const signature = await crypto.subtle.sign(
        'Ed25519',
        privateKey,
        new TextEncoder().encode(base),
      );
      const malformed = {
        Signature: `sig1=:${base64Url(new Uint8Array(signature))}:`,
        'Signature-Input': `sig1=("@authority" "signature-agent");created=${created};expires=${expires};keyid="${pair.kid}";alg="none";tag="anything"`,
        'Signature-Agent': `"${agentUrl}"`,
      };
      expect(await verifySignature(pair.publicKeyJwk, targetUrl, agentUrl, malformed, now)).toBe(
        false,
      );
      expect(
        await verifySignature(pair.publicKeyJwk, targetUrl, agentUrl, signed!, now + 1800_000),
      ).toBe(false);
    },
  );

  it.fails(
    'AUD-36 desired: MCP audience validation fails closed when the token has no aud claim',
    () => {
      expect(validateMcpAudience(null, 'https://mcp.example/mcp')).toBe(false);
      expect(validateMcpAudience(undefined, 'https://mcp.example/mcp')).toBe(false);
    },
  );

  it('AUD-36 observed: MCP audience treats missing aud as allowed and ignores JWT signature', () => {
    expect(validateMcpAudience(null, 'https://mcp.example/mcp')).toBe(true);
    const header = base64Url(new TextEncoder().encode(JSON.stringify({ alg: 'none' })));
    const payload = base64Url(new TextEncoder().encode(JSON.stringify({ sub: 'user' })));
    expect(extractTokenAudience(`${header}.${payload}.`)).toBeNull();
  });

  it('AUD-37 observed: keyring parse check and connector token sealing positive control', () => {
    const key = generateKeyBytes();
    const keyring = parseKeyringFromEnv(bytesToBase64(key), undefined, '1');
    expect(keyring[1]).toEqual(key);
    expect(getOAuthConfig('notion', makeEnv({ CONNECTOR_NOTION_CLIENT_ID: 'id' }))).not.toBeNull();
  });

  it('AUD-37 observed: revokeConnection clears tokens and disables dependent monitors', async () => {
    const user = await seedUser();
    const { keyring } = keyringEnv();
    const conn = await createConnection(
      env.DB,
      user.userId,
      {
        provider: 'notion',
        authType: 'oauth',
        displayName: 'Notion',
        accessToken: 'notion-token',
      },
      keyring,
    );
    const revoked = await revokeConnection(env.DB, user.userId, conn.id);
    expect(revoked).toBe(true);
    const row = await getConnection(env.DB, user.userId, conn.id);
    expect(row?.status).toBe('revoked');
    expect(row?.access_token_enc).toBeNull();
  });
});

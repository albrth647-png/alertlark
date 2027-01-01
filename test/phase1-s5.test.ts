import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { SESSION_COOKIE } from '../src/modules/auth/session';
import { sha256Hex } from '../src/modules/auth/tokens';
import { runScheduledTick } from '../src/modules/checker';
import { fetchConnectedSnapshot, parseSourceConfig } from '../src/modules/checker/sources';
import { generateKeyBytes, type Keyring } from '../src/modules/connectors/crypto';
import { monitorSourceTypeEnabled, providerEnabled } from '../src/modules/connectors/registry';
import { createConnection } from '../src/modules/connectors/service';
import type { MonitorCreateInput } from '../src/modules/monitors/input';
import { createMonitor, updateMonitor } from '../src/modules/monitors/service';
import type { Env } from '../src/modules/shared/env';

function makeEnv(overrides: Record<string, string | undefined> = {}): Env {
  return {
    DB: env.DB,
    GITHUB_CLIENT_ID: 'test-client-id',
    GITHUB_CLIENT_SECRET: 'test-client-secret',
    APP_URL: 'https://alertlark.test',
    BETA_MODE: 'false',
    ...overrides,
  } as Env;
}

function makeKeyring(): Keyring {
  return { 1: generateKeyBytes() };
}

function makeFlags(): Record<string, string> {
  return {
    CONNECTORS_ENABLED: 'true',
    CONNECTORS_PROVIDERS: 'mcp,webmcp,custom_api,custom_oauth',
    CONNECTORS_CUSTOM_ENABLED: 'true',
    CONNECTORS_MCP_ENABLED: 'true',
  };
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
    .bind(
      `ses_${crypto.randomUUID()}`,
      userId,
      await sha256Hex(token),
      now + 24 * 60 * 60 * 1000,
      now,
    )
    .run();
  return { userId, cookie: `${SESSION_COOKIE}=${token}` };
}

async function createApiKey(cookie: string): Promise<string> {
  const response = await app.request(
    'https://alertlark.test/api/v1/api-keys',
    {
      method: 'POST',
      headers: { cookie, 'content-type': 'application/json' },
      body: JSON.stringify({ label: 's5' }),
    },
    makeEnv(),
  );
  expect(response.status).toBe(201);
  const body = (await response.json()) as { data: { key: string } };
  return body.data.key;
}

function apiPayload(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    name: 'S5 API monitor',
    url: 'https://example.com/pricing',
    webhook_url: 'https://hooks.example/alertlark',
    interval_minutes: 60,
    ...overrides,
  };
}

function formPayload(overrides: Record<string, string> = {}): Record<string, string> {
  return {
    name: 'S5 web monitor',
    url: 'https://example.com/pricing',
    webhook_url: 'https://hooks.example/alertlark',
    interval_minutes: '60',
    verify_enabled: '1',
    verify_delay_seconds: '60',
    ...overrides,
  };
}

function connectedInput(overrides: Partial<MonitorCreateInput> = {}): MonitorCreateInput {
  return {
    name: 'S5 connected monitor',
    url: 'https://example.com/placeholder',
    webhook_url: 'https://hooks.example/alertlark',
    interval_minutes: 60,
    verify_enabled: 1,
    verify_delay_seconds: 60,
    ...overrides,
  };
}

async function monitorCount(): Promise<number> {
  const row = await env.DB.prepare('SELECT COUNT(*) AS total FROM monitors').first<{
    total: number;
  }>();
  return row?.total ?? 0;
}

const app = createApp();

beforeEach(async () => {
  await env.DB.prepare('DELETE FROM change_candidates').run();
  await env.DB.prepare('DELETE FROM snapshots').run();
  await env.DB.prepare('DELETE FROM events').run();
  await env.DB.prepare('DELETE FROM monitors').run();
  await env.DB.prepare('DELETE FROM connections').run();
  await env.DB.prepare('DELETE FROM api_keys').run();
  await env.DB.prepare('DELETE FROM sessions').run();
  await env.DB.prepare('DELETE FROM users').run();
  await env.DB.prepare('DELETE FROM oauth_connection_states').run();
});

describe('S5 connector source gating', () => {
  it('S5-01 API rejects mcp when connectors are disabled and webmcp without real support', async () => {
    const user = await seedUser();
    const key = await createApiKey(user.cookie);

    const mcpDisabled = await app.request(
      'https://alertlark.test/api/v1/monitors',
      {
        method: 'POST',
        headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
        body: JSON.stringify(
          apiPayload({
            source_type: 'mcp',
            connection_id: 'conn_missing',
            source_config: JSON.stringify({ resourceUri: 'file:///pricing' }),
          }),
        ),
      },
      makeEnv(),
    );
    expect(mcpDisabled.status).toBe(403);
    expect(((await mcpDisabled.json()) as { error: { code: string } }).error.code).toBe(
      'source_type_disabled',
    );

    const webmcp = await app.request(
      'https://alertlark.test/api/v1/monitors',
      {
        method: 'POST',
        headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
        body: JSON.stringify(
          apiPayload({
            source_type: 'webmcp',
            connection_id: 'conn_missing',
            source_config: JSON.stringify({ resourceUri: 'file:///pricing' }),
          }),
        ),
      },
      makeEnv({
        CONNECTORS_ENABLED: 'true',
        CONNECTORS_CUSTOM_ENABLED: 'true',
        CONNECTORS_WEBMCP_ENABLED: 'true',
      }),
    );
    expect(webmcp.status).toBe(403);
    expect(((await webmcp.json()) as { error: { code: string } }).error.code).toBe(
      'source_type_disabled',
    );
    expect(await monitorCount()).toBe(0);
  });

  it('S5-02 API accepts mcp only with flags, valid connection and hashed config', async () => {
    const user = await seedUser();
    const key = await createApiKey(user.cookie);
    const keyring = makeKeyring();
    const conn = await createConnection(
      env.DB,
      user.userId,
      {
        provider: 'mcp',
        authType: 'mcp',
        displayName: 'MCP',
        configJson: JSON.stringify({ url: 'https://mcp.example/mcp' }),
      },
      keyring,
      'starter',
    );
    const config = JSON.stringify({ resourceUri: 'file:///pricing' });

    const response = await app.request(
      'https://alertlark.test/api/v1/monitors',
      {
        method: 'POST',
        headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
        body: JSON.stringify(
          apiPayload({
            source_type: 'mcp',
            connection_id: conn.id,
            source_config: config,
          }),
        ),
      },
      makeEnv({ ...makeFlags(), CONNECTORS_BETA_USER_IDS: user.userId }),
    );
    expect(response.status).toBe(201);
    const body = (await response.json()) as {
      data: {
        source_type: string;
        connection_id: string;
        source_config_hash: string;
      };
    };
    expect(body.data.source_type).toBe('mcp');
    expect(body.data.connection_id).toBe(conn.id);
    expect(body.data.source_config_hash).toBe(await sha256Hex(config));
  });

  it('S5-03 web form hides mcp/webmcp by default and only exposes supported mcp', async () => {
    const user = await seedUser();

    const disabled = await app.request(
      'https://alertlark.test/app/monitors/new',
      { headers: { cookie: user.cookie } },
      makeEnv(),
    );
    expect(disabled.status).toBe(200);
    const disabledHtml = await disabled.text();
    expect(disabledHtml).not.toContain('value="mcp"');
    expect(disabledHtml).not.toContain('value="webmcp"');

    const enabled = await app.request(
      'https://alertlark.test/app/monitors/new',
      { headers: { cookie: user.cookie } },
      makeEnv({ ...makeFlags(), CONNECTORS_BETA_USER_IDS: user.userId }),
    );
    expect(enabled.status).toBe(200);
    const enabledHtml = await enabled.text();
    expect(enabledHtml).toContain('value="mcp"');
    expect(enabledHtml).not.toContain('value="webmcp"');
  });

  it('S5-04 web form rejects mcp while connectors are disabled', async () => {
    const user = await seedUser();
    const response = await app.request(
      'https://alertlark.test/app/monitors',
      {
        method: 'POST',
        headers: { cookie: user.cookie, 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams(
          formPayload({
            source_type: 'mcp',
            connection_id: 'conn_missing',
            source_config: JSON.stringify({ resourceUri: 'file:///pricing' }),
          }),
        ).toString(),
      },
      makeEnv(),
    );
    expect(response.status).toBe(403);
    expect(await monitorCount()).toBe(0);
  });

  it('S5-05 rejects connected monitors without owned active connection and valid config', async () => {
    const user = await seedUser();
    const other = await seedUser();
    const keyring = makeKeyring();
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
      'starter',
    );
    const foreignConn = await createConnection(
      env.DB,
      other.userId,
      {
        provider: 'notion',
        authType: 'oauth',
        displayName: 'Other Notion',
        accessToken: 'notion-other-token',
      },
      keyring,
      'starter',
    );

    await expect(
      createMonitor(
        env.DB,
        user.userId,
        'starter',
        connectedInput({ source_type: 'connected_app', source_config: '{}' }),
        Date.now(),
      ),
    ).rejects.toMatchObject({ status: 400, code: 'invalid_monitor' });

    await expect(
      createMonitor(
        env.DB,
        user.userId,
        'starter',
        connectedInput({ source_type: 'connected_app', connection_id: conn.id }),
        Date.now(),
      ),
    ).rejects.toMatchObject({ status: 400, code: 'invalid_monitor' });

    await expect(
      createMonitor(
        env.DB,
        user.userId,
        'starter',
        connectedInput({
          source_type: 'connected_app',
          connection_id: conn.id,
          source_config: '{',
        }),
        Date.now(),
      ),
    ).rejects.toMatchObject({ status: 400, code: 'invalid_monitor' });

    await expect(
      createMonitor(
        env.DB,
        user.userId,
        'starter',
        connectedInput({
          source_type: 'connected_app',
          connection_id: conn.id,
          source_config: JSON.stringify({ resource: 'database' }),
        }),
        Date.now(),
      ),
    ).rejects.toMatchObject({ status: 400, code: 'invalid_monitor' });

    await expect(
      createMonitor(
        env.DB,
        user.userId,
        'starter',
        connectedInput({
          source_type: 'connected_app',
          connection_id: foreignConn.id,
          source_config: JSON.stringify({ resource: 'database', id: 'db1' }),
        }),
        Date.now(),
      ),
    ).rejects.toMatchObject({ status: 403, code: 'forbidden' });
    expect(await monitorCount()).toBe(0);

    const validConfig = JSON.stringify({ resource: 'database', id: 'db1' });
    const created = await createMonitor(
      env.DB,
      user.userId,
      'starter',
      connectedInput({
        source_type: 'connected_app',
        connection_id: conn.id,
        source_config: validConfig,
      }),
      Date.now(),
    );
    expect(created.source_config_hash).toBe(await sha256Hex(validConfig));

    const envWithFlags = makeEnv(makeFlags());
    await expect(
      updateMonitor(
        env.DB,
        user.userId,
        created.id,
        'starter',
        { source_config: JSON.stringify({ resource: 'database' }) },
        Date.now(),
        envWithFlags,
      ),
    ).rejects.toMatchObject({ status: 400, code: 'invalid_monitor' });
    const unchanged = await env.DB.prepare('SELECT source_config_hash FROM monitors WHERE id = ?')
      .bind(created.id)
      .first<{ source_config_hash: string }>();
    expect(unchanged?.source_config_hash).toBe(await sha256Hex(validConfig));
  });

  it('S5-06 webmcp requires CONNECTORS_CUSTOM_ENABLED and unsupported source types stay disabled', async () => {
    const customDisabled = makeEnv({
      CONNECTORS_ENABLED: 'true',
      CONNECTORS_WEBMCP_ENABLED: 'true',
    });
    expect(providerEnabled(customDisabled, 'webmcp')).toBe(false);

    const customEnabled = makeEnv({
      CONNECTORS_ENABLED: 'true',
      CONNECTORS_PROVIDERS: 'webmcp',
      CONNECTORS_CUSTOM_ENABLED: 'true',
      CONNECTORS_WEBMCP_ENABLED: 'true',
    });
    expect(providerEnabled(customEnabled, 'webmcp')).toBe(true);
    expect(monitorSourceTypeEnabled(customEnabled, 'webmcp', 'usr_1')).toBe(false);

    const mcpEnabled = makeEnv({ ...makeFlags(), CONNECTORS_BETA_USER_IDS: 'usr_1' });
    expect(monitorSourceTypeEnabled(mcpEnabled, 'mcp', 'usr_1')).toBe(true);
    expect(monitorSourceTypeEnabled(makeEnv(), 'mcp', 'usr_1')).toBe(false);
    expect(monitorSourceTypeEnabled(undefined, 'mcp', 'usr_1')).toBe(false);
  });

  it('S5-07 validates and hashes config on mcp create and update', async () => {
    const user = await seedUser();
    const keyring = makeKeyring();
    const envWithFlags = makeEnv({ ...makeFlags(), CONNECTORS_BETA_USER_IDS: user.userId });
    const conn = await createConnection(
      env.DB,
      user.userId,
      {
        provider: 'mcp',
        authType: 'mcp',
        displayName: 'MCP',
        configJson: JSON.stringify({ url: 'https://mcp.example/mcp' }),
      },
      keyring,
      'starter',
    );
    const initialConfig = JSON.stringify({ resourceUri: 'file:///a' });
    const created = await createMonitor(
      env.DB,
      user.userId,
      'starter',
      connectedInput({
        source_type: 'mcp',
        connection_id: conn.id,
        source_config: initialConfig,
      }),
      Date.now(),
      envWithFlags,
    );
    expect(created.source_config_hash).toBe(await sha256Hex(initialConfig));

    const nextConfig = JSON.stringify({ toolName: 'search', toolArgs: { q: 'x' } });
    const updated = await updateMonitor(
      env.DB,
      user.userId,
      created.id,
      'starter',
      { source_config: nextConfig },
      Date.now(),
      envWithFlags,
    );
    expect(updated?.source_config_hash).toBe(await sha256Hex(nextConfig));

    await expect(
      updateMonitor(
        env.DB,
        user.userId,
        created.id,
        'starter',
        { source_config: JSON.stringify({ toolArgs: ['invalid'] }) },
        Date.now(),
        envWithFlags,
      ),
    ).rejects.toMatchObject({ status: 400, code: 'invalid_monitor' });

    await expect(
      updateMonitor(
        env.DB,
        user.userId,
        created.id,
        'starter',
        { source_type: 'webmcp' },
        Date.now(),
        envWithFlags,
      ),
    ).rejects.toMatchObject({ status: 400, code: 'monitor_source_immutable' });
  });

  it('S5-08 runtime parses config without connectionId and uses monitor.connection_id', async () => {
    const user = await seedUser();
    const keyring = makeKeyring();
    const conn = await createConnection(
      env.DB,
      user.userId,
      { provider: 'fake', authType: 'api_key', displayName: 'Fake' },
      keyring,
      'starter',
    );
    const config = JSON.stringify({ content: 'runtime-value' });
    const monitor = await createMonitor(
      env.DB,
      user.userId,
      'starter',
      connectedInput({
        source_type: 'connected_app',
        connection_id: conn.id,
        source_config: config,
      }),
      Date.now(),
    );
    expect(monitor.source_config_hash).toBe(await sha256Hex(config));

    const now = Date.now() + 1000;
    await runScheduledTick(
      env.DB,
      now,
      async () => new Response('', { status: 200 }),
      'https://alertlark.test',
      true,
      null,
      keyring,
    );
    const row = await env.DB.prepare(
      'SELECT last_hash, baseline_snapshot_id, health_status FROM monitors WHERE id = ?',
    )
      .bind(monitor.id)
      .first<{ last_hash: string; baseline_snapshot_id: string; health_status: string }>();
    expect(row?.health_status).toBe('healthy');
    expect(row?.baseline_snapshot_id).toBeTruthy();
    expect(row?.last_hash).toBe(await sha256Hex('runtime-value'));

    expect(parseSourceConfig(config)).toEqual({ content: 'runtime-value' });
    expect(parseSourceConfig(JSON.stringify({ connectionId: 'conn_wrong', content: 'x' }))).toEqual(
      { connectionId: 'conn_wrong', content: 'x' },
    );
    expect(parseSourceConfig('{')).toBeNull();
    expect(parseSourceConfig(null)).toBeNull();
  });

  it('S5-09 runtime ignores a conflicting source_config.connectionId', async () => {
    const user = await seedUser();
    const keyring = makeKeyring();
    const conn = await createConnection(
      env.DB,
      user.userId,
      { provider: 'fake', authType: 'api_key', displayName: 'Fake' },
      keyring,
      'starter',
    );
    const config = JSON.stringify({
      connectionId: 'conn_does_not_belong',
      content: 'from-monitor-connection',
    });
    const monitor = await createMonitor(
      env.DB,
      user.userId,
      'starter',
      connectedInput({
        source_type: 'connected_app',
        connection_id: conn.id,
        source_config: config,
      }),
      Date.now(),
    );

    const outcome = await fetchConnectedSnapshot(
      env.DB,
      user.userId,
      {
        id: monitor.id,
        connection_id: monitor.connection_id,
        source_config: monitor.source_config,
      },
      0,
      keyring,
    );
    expect(outcome.ok).toBe(true);
    if (outcome.ok) {
      expect(outcome.page.content).toBe('from-monitor-connection');
    }
  });
});

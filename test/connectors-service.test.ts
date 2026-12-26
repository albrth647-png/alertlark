import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { generateKeyBytes } from '../src/modules/connectors/crypto';
import {
  createConnection,
  listConnections,
  getConnection,
  deleteConnection,
  revokeConnection,
} from '../src/modules/connectors/service';

function makeKeyring() {
  const key = generateKeyBytes();
  return { 1: key };
}

async function createUser(id: string) {
  const now = Date.now();
  await env.DB.prepare(
    'INSERT INTO users (id, github_id, github_login, email, plan, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
  )
    .bind(id, `gh_${id}`, id, `${id}@example.com`, 'free', now, now)
    .run();
}

beforeEach(async () => {
  await env.DB.prepare('DELETE FROM connections').run();
  await env.DB.prepare('DELETE FROM users').run();
  await env.DB.prepare('DELETE FROM oauth_connection_states').run();
});

describe('connectors service (CONN-SVC)', () => {
  it('CONN-SVC-01 creates and lists a connection for its owner', async () => {
    await createUser('u1');
    const keyring = makeKeyring();
    const conn = await createConnection(
      env.DB,
      'u1',
      {
        provider: 'notion',
        authType: 'oauth',
        displayName: 'My Notion',
        accessToken: 'secret-token',
      },
      keyring,
    );
    expect(conn.id).toMatch(/^conn_/);
    expect(conn.access_token_enc).toBeTruthy();
    expect(conn.access_token_enc).not.toBe('secret-token');

    const list = await listConnections(env.DB, 'u1');
    expect(list).toHaveLength(1);
    expect(list[0]!.id).toBe(conn.id);
  });

  it('CONN-SVC-02 getConnection returns null for another user (IDOR)', async () => {
    await createUser('u1');
    await createUser('u2');
    const keyring = makeKeyring();
    const conn = await createConnection(
      env.DB,
      'u1',
      { provider: 'notion', authType: 'oauth', displayName: 'N', accessToken: 't' },
      keyring,
    );
    const found = await getConnection(env.DB, 'u2', conn.id);
    expect(found).toBeNull();
  });

  it('CONN-SVC-03 deleteConnection returns false for another user', async () => {
    await createUser('u1');
    await createUser('u2');
    const keyring = makeKeyring();
    const conn = await createConnection(
      env.DB,
      'u1',
      { provider: 'notion', authType: 'oauth', displayName: 'N', accessToken: 't' },
      keyring,
    );
    const deleted = await deleteConnection(env.DB, 'u2', conn.id);
    expect(deleted).toBe(false);
    const still = await getConnection(env.DB, 'u1', conn.id);
    expect(still).not.toBeNull();
  });

  it('CONN-SVC-04 revokeConnection clears tokens and sets revoked', async () => {
    await createUser('u1');
    const keyring = makeKeyring();
    const conn = await createConnection(
      env.DB,
      'u1',
      {
        provider: 'notion',
        authType: 'oauth',
        displayName: 'N',
        accessToken: 't',
        refreshToken: 'r',
      },
      keyring,
    );
    const ok = await revokeConnection(env.DB, 'u1', conn.id);
    expect(ok).toBe(true);
    const after = await getConnection(env.DB, 'u1', conn.id);
    expect(after!.status).toBe('revoked');
    expect(after!.access_token_enc).toBeNull();
    expect(after!.refresh_token_enc).toBeNull();
  });

  it('CONN-SVC-05 stores client secret encrypted for custom oauth', async () => {
    await createUser('u1');
    const keyring = makeKeyring();
    const conn = await createConnection(
      env.DB,
      'u1',
      {
        provider: 'custom_oauth',
        authType: 'custom_oauth',
        displayName: 'Custom',
        clientId: 'client-123',
        clientSecret: 'client-secret-value',
      },
      keyring,
    );
    expect(conn.client_id).toBe('client-123');
    expect(conn.client_secret_enc).toBeTruthy();
    expect(conn.client_secret_enc).not.toBe('client-secret-value');
  });

  it('CONN-SVC-06 rejects unknown provider', async () => {
    await createUser('u1');
    const keyring = makeKeyring();
    await expect(
      createConnection(
        env.DB,
        'u1',
        { provider: 'nope', authType: 'oauth', displayName: 'X' },
        keyring,
      ),
    ).rejects.toThrow();
  });
});

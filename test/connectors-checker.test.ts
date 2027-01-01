import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { generateKeyBytes } from '../src/modules/connectors/crypto';
import { createConnection } from '../src/modules/connectors/service';
import { createMonitor } from '../src/modules/monitors/service';
import { runScheduledTick } from '../src/modules/checker';
import { sha256Hex } from '../src/modules/shared/tokens';

function makeKeyring() {
  const key = generateKeyBytes();
  return { 1: key };
}

async function seedUser(id: string) {
  const now = Date.now();
  await env.DB.prepare(
    'INSERT INTO users (id, github_id, github_login, email, plan, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
  )
    .bind(id, `gh_${id}`, id, `${id}@example.com`, 'starter', now, now)
    .run();
  return id;
}

beforeEach(async () => {
  await env.DB.prepare('DELETE FROM change_candidates').run();
  await env.DB.prepare('DELETE FROM snapshots').run();
  await env.DB.prepare('DELETE FROM events').run();
  await env.DB.prepare('DELETE FROM monitors').run();
  await env.DB.prepare('DELETE FROM connections').run();
  await env.DB.prepare('DELETE FROM users').run();
});

const mockFetch = async () => new Response('', { status: 200 });

describe('connectors checker (CONN-CHK)', () => {
  it('CONN-CHK-01 connected monitor creates a baseline on first check', async () => {
    const userId = await seedUser('u1');
    const keyring = makeKeyring();
    const conn = await createConnection(
      env.DB,
      userId,
      {
        provider: 'fake',
        authType: 'api_key',
        displayName: 'Fake',
      },
      keyring,
    );

    const monitor = await createMonitor(
      env.DB,
      userId,
      'starter',
      {
        name: 'Connected monitor',
        url: 'https://example.com/placeholder',
        webhook_url: 'https://hooks.example/x',
        interval_minutes: 60,
        verify_enabled: 1,
        verify_delay_seconds: 30,
        source_type: 'connected_app',
        connection_id: conn.id,
        source_config: JSON.stringify({ connectionId: conn.id, content: 'first value' }),
      },
      Date.now(),
    );

    const baseNow = Date.now();
    await runScheduledTick(
      env.DB,
      baseNow,
      mockFetch,
      'https://alertlark.test',
      true,
      null,
      keyring,
    );

    const updated = await env.DB.prepare(
      'SELECT last_hash, baseline_snapshot_id, health_status FROM monitors WHERE id = ?',
    )
      .bind(monitor.id)
      .first<{ last_hash: string; baseline_snapshot_id: string; health_status: string }>();
    expect(updated!.health_status).toBe('healthy');
    expect(updated!.baseline_snapshot_id).toBeTruthy();
    expect(updated!.last_hash).toBe(await sha256Hex('first value'));
  });

  it('CONN-CHK-02 connected monitor detects and verifies a change', async () => {
    const userId = await seedUser('u2');
    const keyring = makeKeyring();
    const conn = await createConnection(
      env.DB,
      userId,
      {
        provider: 'fake',
        authType: 'api_key',
        displayName: 'Fake',
      },
      keyring,
    );

    const monitor = await createMonitor(
      env.DB,
      userId,
      'starter',
      {
        name: 'Connected monitor 2',
        url: 'https://example.com/placeholder',
        webhook_url: 'https://hooks.example/x',
        interval_minutes: 60,
        verify_enabled: 1,
        verify_delay_seconds: 30,
        source_type: 'connected_app',
        connection_id: conn.id,
        source_config: JSON.stringify({ connectionId: conn.id, content: 'v1' }),
      },
      Date.now(),
    );

    const t0 = Date.now();
    await runScheduledTick(env.DB, t0, mockFetch, 'https://alertlark.test', true, null, keyring);

    // Change the source content.
    const updatedConfig = JSON.stringify({ connectionId: conn.id, content: 'v2' });
    const updatedHash = await sha256Hex(updatedConfig);
    await env.DB.prepare(
      'UPDATE monitors SET source_config = ?, source_config_hash = ? WHERE id = ?',
    )
      .bind(updatedConfig, updatedHash, monitor.id)
      .run();
    const t1 = t0 + 66 * 60 * 1000;
    await runScheduledTick(env.DB, t1, mockFetch, 'https://alertlark.test', true, null, keyring);

    // Candidate should exist.
    const cand = await env.DB.prepare('SELECT status FROM change_candidates WHERE monitor_id = ?')
      .bind(monitor.id)
      .first<{ status: string }>();
    expect(cand?.status).toBe('pending');

    // Resolve verification after delay.
    const t2 = t1 + 35_000;
    await runScheduledTick(env.DB, t2, mockFetch, 'https://alertlark.test', true, null, keyring);

    const event = await env.DB.prepare(
      "SELECT type FROM events WHERE monitor_id = ? AND type = 'change.detected'",
    )
      .bind(monitor.id)
      .first<{ type: string }>();
    expect(event?.type).toBe('change.detected');
  });
});

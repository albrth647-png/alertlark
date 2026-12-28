import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';

async function seedMonitor(): Promise<{ userId: string; monitorId: string }> {
  const userId = `usr_${crypto.randomUUID()}`;
  const monitorId = `mon_${crypto.randomUUID()}`;
  const now = Date.now();
  const suffix = crypto.randomUUID().slice(0, 8);
  await env.DB.prepare(
    'INSERT INTO users (id, github_id, github_login, email, plan, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
  )
    .bind(userId, `gh_${suffix}`, `user_${suffix}`, `user_${suffix}@example.com`, 'free', now, now)
    .run();
  await env.DB.prepare(
    `INSERT INTO monitors (id, user_id, name, url, interval_minutes, verify_enabled, verify_delay_seconds,
       webhook_max_attempts, webhook_retry_base_seconds, review_required, webhook_url, webhook_secret,
       active, health_status, created_at, updated_at, next_check_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      monitorId,
      userId,
      'Pricing',
      'https://client.example/pricing',
      360,
      1,
      60,
      3,
      60,
      0,
      'https://hooks.example/alertlark',
      'secret',
      1,
      'healthy',
      now,
      now,
      now + 360000,
    )
    .run();
  return { userId, monitorId };
}

beforeEach(async () => {
  await env.DB.prepare('DELETE FROM maintenance_windows').run();
  await env.DB.prepare('DELETE FROM monitors').run();
  await env.DB.prepare('DELETE FROM users').run();
});

describe('C5 maintenance windows', () => {
  it('creates and lists one-off window', async () => {
    const { userId, monitorId } = await seedMonitor();
    const { createMaintenanceWindow, listMaintenanceWindows } =
      await import('../src/modules/monitors/maintenance');
    const now = Date.now();
    await createMaintenanceWindow(env.DB, userId, monitorId, {
      starts_at: now,
      ends_at: now + 60000,
    });
    const windows = await listMaintenanceWindows(env.DB, userId, monitorId);
    expect(windows.length).toBe(1);
    expect(windows[0]!.starts_at).toBe(now);
  });

  it('isInMaintenanceWindow true inside one-off range', async () => {
    const { userId, monitorId } = await seedMonitor();
    const { createMaintenanceWindow, isInMaintenanceWindow } =
      await import('../src/modules/monitors/maintenance');
    const now = Date.now();
    await createMaintenanceWindow(env.DB, userId, monitorId, {
      starts_at: now - 1000,
      ends_at: now + 1000,
    });
    expect(await isInMaintenanceWindow(env.DB, monitorId, now)).toBe(true);
    expect(await isInMaintenanceWindow(env.DB, monitorId, now + 5000)).toBe(false);
  });

  it('creates recurring weekly window and matches weekday', async () => {
    const { userId, monitorId } = await seedMonitor();
    const { createMaintenanceWindow, isInMaintenanceWindow } =
      await import('../src/modules/monitors/maintenance');
    const now = Date.now();
    const date = new Date(now);
    const weekday = date.getUTCDay();
    await createMaintenanceWindow(env.DB, userId, monitorId, {
      weekday,
      start_minute: 0,
      end_minute: 1439,
    });
    expect(await isInMaintenanceWindow(env.DB, monitorId, now)).toBe(true);
  });

  it('delete removes window', async () => {
    const { userId, monitorId } = await seedMonitor();
    const { createMaintenanceWindow, deleteMaintenanceWindow, listMaintenanceWindows } =
      await import('../src/modules/monitors/maintenance');
    const w = await createMaintenanceWindow(env.DB, userId, monitorId, {
      starts_at: Date.now(),
      ends_at: Date.now() + 60000,
    });
    const ok = await deleteMaintenanceWindow(env.DB, userId, monitorId, w.id);
    expect(ok).toBe(true);
    expect((await listMaintenanceWindows(env.DB, userId, monitorId)).length).toBe(0);
  });

  it('isolates windows by user', async () => {
    const { userId, monitorId } = await seedMonitor();
    const { createMaintenanceWindow, listMaintenanceWindows } =
      await import('../src/modules/monitors/maintenance');
    await createMaintenanceWindow(env.DB, userId, monitorId, {
      starts_at: Date.now(),
      ends_at: Date.now() + 60000,
    });
    const other = `usr_${crypto.randomUUID()}`;
    expect((await listMaintenanceWindows(env.DB, other, monitorId)).length).toBe(0);
  });
});

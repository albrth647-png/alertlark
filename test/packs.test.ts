import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { sha256Hex } from '../src/modules/auth/tokens';

async function seedMonitor(plan: string = 'free'): Promise<{ userId: string; monitorId: string }> {
  const userId = `usr_${crypto.randomUUID()}`;
  const monitorId = `mon_${crypto.randomUUID()}`;
  const now = Date.now();
  const suffix = crypto.randomUUID().slice(0, 8);
  await env.DB.prepare(
    'INSERT INTO users (id, github_id, github_login, email, plan, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
  )
    .bind(userId, `gh_${suffix}`, `user_${suffix}`, `user_${suffix}@example.com`, plan, now, now)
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
  await env.DB.prepare('DELETE FROM monitor_rules').run();
  await env.DB.prepare('DELETE FROM monitors').run();
  await env.DB.prepare('DELETE FROM users').run();
});

describe('C4 noise packs', () => {
  it('preview lists rules to add and skips existing', async () => {
    const { monitorId } = await seedMonitor();
    // pre-add one rule that overlaps with the wordpress pack
    await env.DB.prepare(
      "INSERT INTO monitor_rules (id, monitor_id, type, pattern, active, created_by_user_id, created_at, updated_at) VALUES (?, ?, 'ignore_line_contains', 'Skip to content', 1, ?, ?, ?)",
    )
      .bind(
        `r_${crypto.randomUUID()}`,
        monitorId,
        (await env.DB.prepare('SELECT user_id FROM monitors WHERE id = ?')
          .bind(monitorId)
          .first<{ user_id: string }>())!.user_id,
        Date.now(),
        Date.now(),
      )
      .run();
    const { previewPack } = await import('../src/modules/monitors/packs');
    const preview = await previewPack(env.DB, monitorId, 'wordpress');
    expect(preview).not.toBeNull();
    expect(preview!.alreadyPresent).toBe(1);
    expect(preview!.toAdd.length).toBe(3);
  });

  it('apply adds rules and stamps platform_pack', async () => {
    const { userId, monitorId } = await seedMonitor();
    const { applyPack } = await import('../src/modules/monitors/packs');
    const result = await applyPack(env.DB, userId, monitorId, 'webflow', 'free');
    expect(result.added).toBe(2);
    const rows = await env.DB.prepare(
      'SELECT platform_pack, platform_pack_version FROM monitor_rules WHERE monitor_id = ?',
    )
      .bind(monitorId)
      .all<{ platform_pack: string; platform_pack_version: number }>();
    expect(rows.results.every((r) => r.platform_pack === 'webflow')).toBe(true);
    expect(rows.results.every((r) => r.platform_pack_version === 1)).toBe(true);
  });

  it('apply enforces 20-rule limit on free plan', async () => {
    const { userId, monitorId } = await seedMonitor();
    // fill 19 rules
    const uid = (await env.DB.prepare('SELECT user_id FROM monitors WHERE id = ?')
      .bind(monitorId)
      .first<{ user_id: string }>())!.user_id;
    for (let i = 0; i < 19; i++) {
      await env.DB.prepare(
        "INSERT INTO monitor_rules (id, monitor_id, type, pattern, active, created_by_user_id, created_at, updated_at) VALUES (?, ?, 'ignore_line_contains', ?, 1, ?, ?, ?)",
      )
        .bind(`r_${i}`, monitorId, `line ${i}`, uid, Date.now(), Date.now())
        .run();
    }
    const { applyPack } = await import('../src/modules/monitors/packs');
    const { DomainError } = await import('../src/modules/shared/errors');
    await expect(applyPack(env.DB, userId, monitorId, 'generic', 'free')).rejects.toBeInstanceOf(
      DomainError,
    );
  });

  it('apply on pro can exceed 20 rules', async () => {
    const { userId, monitorId } = await seedMonitor('pro');
    const uid = (await env.DB.prepare('SELECT user_id FROM monitors WHERE id = ?')
      .bind(monitorId)
      .first<{ user_id: string }>())!.user_id;
    for (let i = 0; i < 19; i++) {
      await env.DB.prepare(
        "INSERT INTO monitor_rules (id, monitor_id, type, pattern, active, created_by_user_id, created_at, updated_at) VALUES (?, ?, 'ignore_line_contains', ?, 1, ?, ?, ?)",
      )
        .bind(`r_${i}`, monitorId, `line ${i}`, uid, Date.now(), Date.now())
        .run();
    }
    const { applyPack } = await import('../src/modules/monitors/packs');
    const result = await applyPack(env.DB, userId, monitorId, 'generic', 'pro');
    expect(result.added).toBe(3);
  });

  it('apply with no new rules returns added 0', async () => {
    const { userId, monitorId } = await seedMonitor();
    const { applyPack } = await import('../src/modules/monitors/packs');
    await applyPack(env.DB, userId, monitorId, 'wix', 'free');
    const result = await applyPack(env.DB, userId, monitorId, 'wix', 'free');
    expect(result.added).toBe(0);
    expect(result.skipped).toBe(2);
  });
});

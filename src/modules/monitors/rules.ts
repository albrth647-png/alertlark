import { DomainError } from '../shared/errors';
import { writeAuditLog } from '../shared/audit';
import { validateRulePattern, type RuleType } from '../shared/validation';
import { getMonitor, type MonitorRow } from './service';

export interface RuleRow {
  id: string;
  monitor_id: string;
  type: RuleType;
  pattern: string;
  active: number;
  created_from_event_id: string | null;
  created_by_user_id: string;
  created_at: number;
  updated_at: number;
  platform_pack: string | null;
  platform_pack_version: number | null;
}

export interface RuleCreateInput {
  type: RuleType;
  pattern: string;
  active?: number;
  created_from_event_id?: string | null;
  platform_pack?: string | null;
  platform_pack_version?: number | null;
}

export interface RuleUpdateInput {
  type?: RuleType;
  pattern?: string;
  active?: number;
}

const RULE_COLUMNS = `id, monitor_id, type, pattern, active, created_from_event_id, created_by_user_id, created_at, updated_at, platform_pack, platform_pack_version`;

async function ensureOwnedMonitor(
  db: D1Database,
  userId: string,
  monitorId: string,
): Promise<MonitorRow> {
  const monitor = await getMonitor(db, userId, monitorId);
  if (!monitor) {
    throw new DomainError(404, 'not_found', 'Monitor not found.');
  }
  return monitor;
}

export async function listRules(
  db: D1Database,
  userId: string,
  monitorId: string,
): Promise<RuleRow[]> {
  await ensureOwnedMonitor(db, userId, monitorId);
  const result = await db
    .prepare(
      `SELECT ${RULE_COLUMNS} FROM monitor_rules WHERE monitor_id = ? ORDER BY created_at ASC`,
    )
    .bind(monitorId)
    .all<RuleRow>();
  return result.results;
}

export interface RuleCreateOptions {
  /** Recalculate from the pending candidate raw content when present. */
  recalculateFromPendingCandidate?: boolean;
  /** Skip the 20 active-rules limit (used by Pro noise packs). */
  skipRuleLimit?: boolean;
}

/**
 * Shared validation for rule creation so web preview and confirm follow the
 * same anti-ReDoS, length, 20-active-rule and duplicate checks as createRule.
 */
export async function assertRuleCanBeCreated(
  db: D1Database,
  monitorId: string,
  type: RuleType,
  pattern: string,
  active = 1,
  skipLimit = false,
): Promise<void> {
  const validation = validateRulePattern(type, pattern);
  if (!validation.ok) {
    throw new DomainError(400, validation.code, validation.message);
  }

  if (active !== 1) return;
  if (skipLimit) return;

  const count = await db
    .prepare('SELECT COUNT(*) AS total FROM monitor_rules WHERE monitor_id = ? AND active = 1')
    .bind(monitorId)
    .first<{ total: number }>();
  if ((count?.total ?? 0) >= 20) {
    throw new DomainError(400, 'rule_limit', 'This monitor already has 20 active rules.');
  }

  const duplicate = await db
    .prepare(
      'SELECT id FROM monitor_rules WHERE monitor_id = ? AND type = ? AND pattern = ? AND active = 1',
    )
    .bind(monitorId, type, pattern)
    .first<{ id: string }>();
  if (duplicate) {
    throw new DomainError(400, 'invalid_rule', 'This rule already exists.');
  }
}

export async function createRule(
  db: D1Database,
  userId: string,
  monitorId: string,
  input: RuleCreateInput,
  now = Date.now(),
  options: RuleCreateOptions = {},
): Promise<RuleRow> {
  await ensureOwnedMonitor(db, userId, monitorId);

  const type = input.type;
  const pattern = input.pattern;
  const active = input.active === 0 ? 0 : 1;
  const platformPack = input.platform_pack ?? null;
  const platformPackVersion = input.platform_pack_version ?? null;

  await assertRuleCanBeCreated(
    db,
    monitorId,
    type,
    pattern,
    active,
    options.skipRuleLimit === true,
  );

  const id = `rule_${crypto.randomUUID()}`;
  await db
    .prepare(
      `INSERT INTO monitor_rules (
         id, monitor_id, type, pattern, active, created_from_event_id, created_by_user_id, created_at, updated_at,
         platform_pack, platform_pack_version
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      id,
      monitorId,
      type,
      pattern,
      active,
      input.created_from_event_id ?? null,
      userId,
      now,
      now,
      platformPack,
      platformPackVersion,
    )
    .run();

  if (active === 1) {
    const { recalculateBaseline } = await import('../checker');
    await recalculateBaseline(db, userId, monitorId, now, {
      fromPendingCandidate: options.recalculateFromPendingCandidate === true,
    });
  }

  const created = await db
    .prepare(`SELECT ${RULE_COLUMNS} FROM monitor_rules WHERE id = ?`)
    .bind(id)
    .first<RuleRow>();
  if (!created) throw new Error('Rule was not stored');
  await writeAuditLog(db, {
    actorUserId: userId,
    actorType: 'user',
    action: 'rule.create',
    targetType: 'monitor_rule',
    targetId: id,
    metadata: {
      monitor_id: monitorId,
      rule_type: type,
      active,
      from_event_id: input.created_from_event_id ?? null,
    },
    now,
  });
  return created;
}

export async function updateRule(
  db: D1Database,
  userId: string,
  monitorId: string,
  ruleId: string,
  patch: RuleUpdateInput,
  now = Date.now(),
): Promise<RuleRow | null> {
  await ensureOwnedMonitor(db, userId, monitorId);

  const existing = await db
    .prepare(`SELECT ${RULE_COLUMNS} FROM monitor_rules WHERE id = ? AND monitor_id = ?`)
    .bind(ruleId, monitorId)
    .first<RuleRow>();
  if (!existing) return null;

  const nextType = patch.type ?? existing.type;
  const nextPattern = patch.pattern ?? existing.pattern;
  const nextActive = patch.active === undefined ? existing.active : patch.active === 0 ? 0 : 1;

  const typeOrPatternChanged = nextType !== existing.type || nextPattern !== existing.pattern;
  if (typeOrPatternChanged) {
    const validation = validateRulePattern(nextType, nextPattern);
    if (!validation.ok) {
      throw new DomainError(400, validation.code, validation.message);
    }
  }

  const activeSetChanged = nextActive !== existing.active;

  if (nextActive === 1 && (typeOrPatternChanged || activeSetChanged)) {
    // Max active rules applies only when activating or changing an active rule.
    if (existing.active === 0) {
      const count = await db
        .prepare('SELECT COUNT(*) AS total FROM monitor_rules WHERE monitor_id = ? AND active = 1')
        .bind(monitorId)
        .first<{ total: number }>();
      if ((count?.total ?? 0) >= 20) {
        throw new DomainError(400, 'rule_limit', 'This monitor already has 20 active rules.');
      }
    }

    const duplicate = await db
      .prepare(
        'SELECT id FROM monitor_rules WHERE monitor_id = ? AND type = ? AND pattern = ? AND active = 1 AND id <> ?',
      )
      .bind(monitorId, nextType, nextPattern, ruleId)
      .first<{ id: string }>();
    if (duplicate) {
      throw new DomainError(400, 'invalid_rule', 'This rule already exists.');
    }
  }

  await db
    .prepare(
      `UPDATE monitor_rules
          SET type = ?, pattern = ?, active = ?, updated_at = ?
        WHERE id = ? AND monitor_id = ?`,
    )
    .bind(nextType, nextPattern, nextActive, now, ruleId, monitorId)
    .run();

  const activeSetOrPatternChanged = activeSetChanged || (nextActive === 1 && typeOrPatternChanged);
  if (activeSetOrPatternChanged) {
    const { recalculateBaseline } = await import('../checker');
    await recalculateBaseline(db, userId, monitorId, now);
  }

  const updated = await db
    .prepare(`SELECT ${RULE_COLUMNS} FROM monitor_rules WHERE id = ?`)
    .bind(ruleId)
    .first<RuleRow>();
  if (!updated) return null;
  await writeAuditLog(db, {
    actorUserId: userId,
    actorType: 'user',
    action: 'rule.update',
    targetType: 'monitor_rule',
    targetId: ruleId,
    metadata: {
      monitor_id: monitorId,
      rule_type: nextType,
      active: nextActive,
      changed_fields: Object.keys(patch),
    },
    now,
  });
  return updated;
}

export async function deleteRule(
  db: D1Database,
  userId: string,
  monitorId: string,
  ruleId: string,
  now = Date.now(),
): Promise<boolean> {
  await ensureOwnedMonitor(db, userId, monitorId);

  const existing = await db
    .prepare('SELECT active FROM monitor_rules WHERE id = ? AND monitor_id = ?')
    .bind(ruleId, monitorId)
    .first<{ active: number }>();
  if (!existing) return false;

  const result = await db
    .prepare('DELETE FROM monitor_rules WHERE id = ? AND monitor_id = ?')
    .bind(ruleId, monitorId)
    .run();
  if ((result.meta?.changes ?? 0) === 0) return false;

  if (existing.active === 1) {
    const { recalculateBaseline } = await import('../checker');
    await recalculateBaseline(db, userId, monitorId, now);
  }

  await writeAuditLog(db, {
    actorUserId: userId,
    actorType: 'user',
    action: 'rule.delete',
    targetType: 'monitor_rule',
    targetId: ruleId,
    metadata: { monitor_id: monitorId, was_active: existing.active },
    now,
  });

  return true;
}

export async function previewRules(
  text: string,
  rules: Array<{ type: RuleType; pattern: string; active?: number }>,
): Promise<{ filtered: string; removedLines: number }> {
  const { previewNoiseRules } = await import('../checker');
  const activeRules = rules
    .filter((rule) => rule.active !== 0)
    .map((rule) => ({ type: rule.type, pattern: rule.pattern, active: 1 }));
  return previewNoiseRules(text, activeRules);
}

export async function ignoreChange(
  db: D1Database,
  userId: string,
  monitorId: string,
  text: string,
  eventId: string | null = null,
  now = Date.now(),
): Promise<RuleRow> {
  if (text.trim().length === 0) {
    throw new DomainError(400, 'invalid_rule', 'Ignored text is required.');
  }
  if (text.length > 500) {
    throw new DomainError(400, 'invalid_rule', 'Ignored text must be at most 500 characters.');
  }

  return createRule(
    db,
    userId,
    monitorId,
    {
      type: 'ignore_line_contains',
      pattern: text,
      active: 1,
      created_from_event_id: eventId,
    },
    now,
    { recalculateFromPendingCandidate: true },
  );
}

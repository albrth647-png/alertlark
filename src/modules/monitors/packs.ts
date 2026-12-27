import type { RuleType } from '../shared/validation';
import type { D1Database } from '@cloudflare/workers-types';
import { DomainError } from '../shared/errors';
import { assertRuleCanBeCreated, createRule } from './rules';

export interface NoisePackRule {
  type: RuleType;
  pattern: string;
}

export interface NoisePack {
  id: string;
  platform: string;
  name: string;
  version: number;
  rules: NoisePackRule[];
}

export const NOISE_PACKS: NoisePack[] = [
  {
    id: 'wordpress',
    platform: 'wordpress',
    name: 'WordPress',
    version: 1,
    rules: [
      { type: 'ignore_line_contains', pattern: 'Skip to content' },
      { type: 'ignore_line_contains', pattern: 'Proudly powered by WordPress' },
      { type: 'ignore_line_contains', pattern: 'Search for:' },
      { type: 'ignore_regex', pattern: '^\\s*\\d{4}\\s*$' },
    ],
  },
  {
    id: 'shopify',
    platform: 'shopify',
    name: 'Shopify',
    version: 1,
    rules: [
      { type: 'ignore_line_contains', pattern: 'Powered by Shopify' },
      { type: 'ignore_line_contains', pattern: 'Search' },
      { type: 'ignore_line_contains', pattern: 'Cart' },
    ],
  },
  {
    id: 'webflow',
    platform: 'webflow',
    name: 'Webflow',
    version: 1,
    rules: [
      { type: 'ignore_line_contains', pattern: 'Powered by Webflow' },
      { type: 'ignore_line_contains', pattern: 'Skip to main content' },
    ],
  },
  {
    id: 'squarespace',
    platform: 'squarespace',
    name: 'Squarespace',
    version: 1,
    rules: [
      { type: 'ignore_line_contains', pattern: 'Powered by Squarespace' },
      { type: 'ignore_line_contains', pattern: 'Search' },
    ],
  },
  {
    id: 'wix',
    platform: 'wix',
    name: 'Wix',
    version: 1,
    rules: [
      { type: 'ignore_line_contains', pattern: 'wix.com' },
      { type: 'ignore_line_contains', pattern: 'Skip to main content' },
    ],
  },
  {
    id: 'hubspot',
    platform: 'hubspot',
    name: 'HubSpot',
    version: 1,
    rules: [
      { type: 'ignore_line_contains', pattern: 'HubSpot' },
      { type: 'ignore_line_contains', pattern: 'Skip to content' },
    ],
  },
  {
    id: 'generic',
    platform: 'generic',
    name: 'Generic',
    version: 1,
    rules: [
      { type: 'ignore_line_contains', pattern: 'Cookie' },
      { type: 'ignore_line_contains', pattern: 'Accept all' },
      { type: 'ignore_line_contains', pattern: 'Privacy policy' },
    ],
  },
];

export function getPack(id: string): NoisePack | undefined {
  return NOISE_PACKS.find((pack) => pack.id === id);
}

export function listPacks(): NoisePack[] {
  return NOISE_PACKS;
}

export interface AppliedPackSummary {
  platform: string;
  version: number;
}

export async function appliedPacks(
  db: D1Database,
  monitorId: string,
): Promise<AppliedPackSummary[]> {
  const result = await db
    .prepare(
      `SELECT platform_pack, MAX(platform_pack_version) AS version
         FROM monitor_rules
        WHERE monitor_id = ? AND platform_pack IS NOT NULL
        GROUP BY platform_pack`,
    )
    .bind(monitorId)
    .all<{ platform_pack: string; version: number }>();
  return result.results.map((row) => ({
    platform: row.platform_pack,
    version: row.version ?? 1,
  }));
}

export interface PackPreview {
  pack: NoisePack;
  toAdd: NoisePackRule[];
  alreadyPresent: number;
}

export async function previewPack(
  db: D1Database,
  monitorId: string,
  packId: string,
): Promise<PackPreview | null> {
  const pack = getPack(packId);
  if (!pack) return null;

  const existing = await db
    .prepare('SELECT type, pattern FROM monitor_rules WHERE monitor_id = ? AND active = 1')
    .bind(monitorId)
    .all<{ type: string; pattern: string }>();
  const existingSet = new Set(existing.results.map((row) => `${row.type}::${row.pattern}`));

  const toAdd: NoisePackRule[] = [];
  let alreadyPresent = 0;
  for (const rule of pack.rules) {
    if (existingSet.has(`${rule.type}::${rule.pattern}`)) {
      alreadyPresent += 1;
    } else {
      toAdd.push(rule);
    }
  }

  return { pack, toAdd, alreadyPresent };
}

export async function applyPack(
  db: D1Database,
  userId: string,
  monitorId: string,
  packId: string,
  plan: string,
  now = Date.now(),
): Promise<{ added: number; skipped: number }> {
  const preview = await previewPack(db, monitorId, packId);
  if (!preview) {
    throw new Error('Unknown pack.');
  }
  const { pack, toAdd } = preview;
  if (toAdd.length === 0) {
    return { added: 0, skipped: preview.alreadyPresent };
  }

  const skipLimit = plan === 'pro';

  if (!skipLimit) {
    // Count active rules; ensure pack fits within 20.
    const countRow = await db
      .prepare('SELECT COUNT(*) AS total FROM monitor_rules WHERE monitor_id = ? AND active = 1')
      .bind(monitorId)
      .first<{ total: number }>();
    const current = countRow?.total ?? 0;
    if (current + toAdd.length > 20) {
      throw new DomainError(
        400,
        'rule_limit',
        `This monitor already has ${current} active rules; the pack would add ${toAdd.length} and exceed 20.`,
      );
    }
  }

  // Validate each rule before creating (anti-ReDoS etc.).
  for (const rule of toAdd) {
    await assertRuleCanBeCreated(db, monitorId, rule.type, rule.pattern, 1, skipLimit);
  }

  let added = 0;
  for (const rule of toAdd) {
    await createRule(
      db,
      userId,
      monitorId,
      {
        type: rule.type,
        pattern: rule.pattern,
        active: 1,
        platform_pack: pack.platform,
        platform_pack_version: pack.version,
      },
      now,
      { skipRuleLimit: skipLimit },
    );
    added += 1;
  }

  return { added, skipped: preview.alreadyPresent };
}

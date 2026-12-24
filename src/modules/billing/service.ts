import { DomainError } from '../shared/errors';
import { writeAuditLog } from '../shared/audit';
import { getPlanLimits, type PlanId } from '../shared/plans';
import { getUserPlan } from '../auth/api-keys';

export interface OrderRow {
  id: string;
  user_id: string;
  plan: string;
  amount_usd_cents: number;
  provider: string;
  provider_order_id: string | null;
  checkout_url: string | null;
  status: string;
  tx_hash: string | null;
  created_at: number;
  paid_at: number | null;
  expires_at: number | null;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const PLAN_DURATION_MS = 30 * DAY_MS;
const TX_HASH_PATTERN = /^0x[a-fA-F0-9]{64}$/;

export function newOrderId(): string {
  return `ord_${crypto.randomUUID()}`;
}

export function isValidTxHash(value: string): boolean {
  return TX_HASH_PATTERN.test(value);
}

export function paymentsEnabled(envValue: string | undefined): boolean {
  return envValue === 'true';
}

export async function listOrders(db: D1Database, userId: string): Promise<OrderRow[]> {
  const result = await db
    .prepare(
      'SELECT id, user_id, plan, amount_usd_cents, provider, provider_order_id, checkout_url, status, tx_hash, created_at, paid_at, expires_at FROM orders WHERE user_id = ? ORDER BY created_at DESC',
    )
    .bind(userId)
    .all<OrderRow>();
  return result.results;
}

export async function getOrder(
  db: D1Database,
  userId: string,
  orderId: string,
): Promise<OrderRow | null> {
  const row = await db
    .prepare(
      'SELECT id, user_id, plan, amount_usd_cents, provider, provider_order_id, checkout_url, status, tx_hash, created_at, paid_at, expires_at FROM orders WHERE id = ? AND user_id = ?',
    )
    .bind(orderId, userId)
    .first<OrderRow>();
  return row ?? null;
}

export async function createOrder(
  db: D1Database,
  userId: string,
  plan: string,
  checkoutUrl: string | null,
  now = Date.now(),
  options: { id?: string; providerOrderId?: string | null } = {},
): Promise<OrderRow> {
  if (plan !== 'starter' && plan !== 'pro') {
    throw new DomainError(400, 'invalid_plan', 'Only Starter or Pro can be purchased.');
  }
  const limits = getPlanLimits(plan as PlanId);
  const id = options.id ?? newOrderId();
  await db
    .prepare(
      `INSERT INTO orders (
         id, user_id, plan, amount_usd_cents, provider, provider_order_id, checkout_url, status, created_at
       ) VALUES (?, ?, ?, ?, 'paygate.to', ?, ?, 'pending', ?)`,
    )
    .bind(
      id,
      userId,
      plan,
      limits.priceUsd * 100,
      options.providerOrderId ?? null,
      checkoutUrl,
      now,
    )
    .run();

  const created = await db
    .prepare(
      'SELECT id, user_id, plan, amount_usd_cents, provider, provider_order_id, checkout_url, status, tx_hash, created_at, paid_at, expires_at FROM orders WHERE id = ?',
    )
    .bind(id)
    .first<OrderRow>();
  if (!created) throw new Error('Order was not stored');
  await writeAuditLog(db, {
    actorType: 'user',
    actorUserId: userId,
    action: 'order.create',
    targetType: 'order',
    targetId: id,
    metadata: {
      plan,
      amount_usd_cents: limits.priceUsd * 100,
      provider_order_id: options.providerOrderId ?? null,
    },
    now,
  });
  return created;
}

export interface PayGateCallbackSummary {
  valueCoin: string | null;
  coin: string | null;
  txidIn: string | null;
  txidOut: string | null;
  addressIn: string | null;
}

function compactCallbackField(value: string | null | undefined, max = 200): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (trimmed.length === 0) return null;
  return trimmed.slice(0, max);
}

export async function markOrderCallbackReceived(
  db: D1Database,
  orderId: string,
  callback: PayGateCallbackSummary,
  now = Date.now(),
): Promise<{ order: OrderRow | null; transitioned: boolean }> {
  const order = await db
    .prepare(
      'SELECT id, user_id, plan, amount_usd_cents, provider, provider_order_id, checkout_url, status, tx_hash, created_at, paid_at, expires_at FROM orders WHERE id = ?',
    )
    .bind(orderId)
    .first<OrderRow>();
  if (!order) return { order: null, transitioned: false };

  const callbackAddress = compactCallbackField(callback.addressIn, 100);
  if (
    order.provider_order_id &&
    callbackAddress &&
    order.provider_order_id.toLowerCase() !== callbackAddress.toLowerCase()
  ) {
    throw new DomainError(
      400,
      'address_mismatch',
      'The callback address does not match this order.',
    );
  }

  if (order.status !== 'pending') {
    return { order, transitioned: false };
  }

  const result = await db
    .prepare("UPDATE orders SET status = 'callback_received' WHERE id = ? AND status = 'pending'")
    .bind(orderId)
    .run();
  if ((result.meta?.changes ?? 0) === 0) {
    const current = await db
      .prepare(
        'SELECT id, user_id, plan, amount_usd_cents, provider, provider_order_id, checkout_url, status, tx_hash, created_at, paid_at, expires_at FROM orders WHERE id = ?',
      )
      .bind(orderId)
      .first<OrderRow>();
    return { order: current, transitioned: false };
  }

  await writeAuditLog(db, {
    actorType: 'system',
    actorUserId: null,
    action: 'order.callback_received',
    targetType: 'order',
    targetId: order.id,
    metadata: {
      user_id: order.user_id,
      plan: order.plan,
      amount_usd_cents: order.amount_usd_cents,
      value_coin: compactCallbackField(callback.valueCoin, 40),
      coin: compactCallbackField(callback.coin, 40),
      txid_in: compactCallbackField(callback.txidIn, 100),
      txid_out: compactCallbackField(callback.txidOut, 100),
      address_in: compactCallbackField(callback.addressIn, 100),
      provider_order_id: order.provider_order_id,
    },
    now,
  });

  const updated = await db
    .prepare(
      'SELECT id, user_id, plan, amount_usd_cents, provider, provider_order_id, checkout_url, status, tx_hash, created_at, paid_at, expires_at FROM orders WHERE id = ?',
    )
    .bind(orderId)
    .first<OrderRow>();
  return { order: updated ?? { ...order, status: 'callback_received' }, transitioned: true };
}

export async function activateOrder(
  db: D1Database,
  orderId: string,
  txHash: string,
  now = Date.now(),
): Promise<OrderRow> {
  const trimmed = (txHash ?? '').trim().toLowerCase();
  if (trimmed.length === 0) {
    throw new DomainError(400, 'invalid_tx_hash', 'A transaction hash is required.');
  }
  if (!TX_HASH_PATTERN.test(trimmed)) {
    throw new DomainError(
      400,
      'invalid_tx_hash',
      'A Polygon transaction hash must be 0x followed by 64 hexadecimal characters.',
    );
  }

  const order = await db
    .prepare(
      'SELECT id, user_id, plan, amount_usd_cents, provider, provider_order_id, checkout_url, status, tx_hash, created_at, paid_at, expires_at FROM orders WHERE id = ?',
    )
    .bind(orderId)
    .first<OrderRow>();
  if (!order) {
    throw new DomainError(404, 'not_found', 'Order not found.');
  }
  if (order.status === 'paid') {
    throw new DomainError(409, 'already_paid', 'Order is already paid.');
  }
  if (order.status !== 'pending' && order.status !== 'callback_received') {
    throw new DomainError(409, 'invalid_status', 'Order cannot be activated.');
  }

  const user = await db
    .prepare('SELECT plan FROM users WHERE id = ? AND deleted_at IS NULL')
    .bind(order.user_id)
    .first<{ plan: string }>();
  if (!user) {
    throw new DomainError(409, 'account_deleted', 'The account for this order is not active.');
  }

  const expiresAt = now + PLAN_DURATION_MS;
  const results = await db.batch([
    db
      .prepare(
        "UPDATE orders SET status = 'paid', tx_hash = ?, paid_at = ?, expires_at = ? WHERE id = ? AND status IN ('pending','callback_received')",
      )
      .bind(trimmed, now, expiresAt, orderId),
    db
      .prepare(
        `UPDATE users
            SET plan = ?, plan_expires_at = ?, updated_at = ?
          WHERE id = ? AND deleted_at IS NULL
            AND EXISTS (
              SELECT 1 FROM orders WHERE id = ? AND status = 'paid' AND paid_at = ? AND tx_hash = ?
            )`,
      )
      .bind(order.plan, expiresAt, now, order.user_id, orderId, now, trimmed),
  ]);
  if ((results[0]?.meta?.changes ?? 0) === 0) {
    const current = await db
      .prepare('SELECT status FROM orders WHERE id = ?')
      .bind(orderId)
      .first<{ status: string }>();
    if (current?.status === 'paid') {
      throw new DomainError(409, 'already_paid', 'Order is already paid.');
    }
    throw new DomainError(409, 'invalid_status', 'Order cannot be activated.');
  }

  await writeAuditLog(db, {
    actorType: 'admin',
    actorUserId: null,
    action: 'order.activate',
    targetType: 'order',
    targetId: orderId,
    metadata: {
      user_id: order.user_id,
      plan: order.plan,
      amount_usd_cents: order.amount_usd_cents,
      tx_hash: trimmed,
    },
    now,
  });
  await writeAuditLog(db, {
    actorType: 'admin',
    actorUserId: null,
    action: 'plan.change',
    targetType: 'user',
    targetId: order.user_id,
    metadata: {
      previous_plan: user.plan,
      plan: order.plan,
      expires_at: expiresAt,
      order_id: orderId,
    },
    now,
  });

  const updated = await db
    .prepare(
      'SELECT id, user_id, plan, amount_usd_cents, provider, provider_order_id, checkout_url, status, tx_hash, created_at, paid_at, expires_at FROM orders WHERE id = ?',
    )
    .bind(orderId)
    .first<OrderRow>();
  if (!updated) throw new Error('Order was not updated');
  return updated;
}

export async function expirePlans(
  db: D1Database,
  now = Date.now(),
): Promise<{ expiredUsers: number; pausedMonitors: number; revokedReports: number }> {
  const rows = await db
    .prepare(
      "SELECT id, plan FROM users WHERE deleted_at IS NULL AND plan IN ('starter','pro') AND plan_expires_at IS NOT NULL AND plan_expires_at < ?",
    )
    .bind(now)
    .all<{ id: string; plan: string }>();

  let pausedMonitors = 0;
  let revokedReports = 0;
  for (const user of rows.results) {
    await db
      .prepare('UPDATE users SET plan = ?, plan_expires_at = NULL, updated_at = ? WHERE id = ?')
      .bind('free', now, user.id)
      .run();

    const freeLimits = getPlanLimits('free');
    const monitors = await db
      .prepare('SELECT id FROM monitors WHERE user_id = ? AND active = 1 ORDER BY created_at ASC')
      .bind(user.id)
      .all<{ id: string }>();
    const toPause = monitors.results.slice(freeLimits.maxMonitors);
    for (const monitor of toPause) {
      await db
        .prepare('UPDATE monitors SET active = 0, updated_at = ? WHERE id = ? AND user_id = ?')
        .bind(now, monitor.id, user.id)
        .run();
      pausedMonitors += 1;
    }

    const revoked = await db
      .prepare(
        'UPDATE evidence_reports SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL AND expires_at > ?',
      )
      .bind(now, user.id, now)
      .run();
    revokedReports += revoked.meta?.changes ?? 0;

    await writeAuditLog(db, {
      actorType: 'system',
      actorUserId: null,
      action: 'plan.expire',
      targetType: 'user',
      targetId: user.id,
      metadata: {
        previous_plan: user.plan,
        plan: 'free',
        paused_monitors: toPause.length,
        revoked_reports: revoked.meta?.changes ?? 0,
      },
      now,
    });
  }

  return { expiredUsers: rows.results.length, pausedMonitors, revokedReports };
}

export async function purgeExpiredData(
  db: D1Database,
  now = Date.now(),
): Promise<{ deletedEvents: number }> {
  const plans: PlanId[] = ['free', 'starter', 'pro'];
  let deletedEvents = 0;
  let deletedStats = 0;
  let deletedCandidates = 0;
  let deletedDeliveries = 0;
  let deletedSnapshots = 0;

  for (const plan of plans) {
    const limits = getPlanLimits(plan);
    const cutoff = now - limits.retentionDays * DAY_MS;
    const userRows = await db
      .prepare('SELECT id FROM users WHERE deleted_at IS NULL AND plan = ?')
      .bind(plan)
      .all<{ id: string }>();
    const userIds = userRows.results.map((row) => row.id);
    if (userIds.length === 0) continue;

    // Delete events for monitors owned by these users.
    for (const userId of userIds) {
      const monitors = await db
        .prepare('SELECT id FROM monitors WHERE user_id = ?')
        .bind(userId)
        .all<{ id: string }>();
      const monitorIds = monitors.results.map((row) => row.id);
      if (monitorIds.length === 0) continue;
      const placeholders = monitorIds.map(() => '?').join(', ');
      const ev = await db
        .prepare(`DELETE FROM events WHERE monitor_id IN (${placeholders}) AND created_at < ?`)
        .bind(...monitorIds, cutoff)
        .run();
      deletedEvents += ev.meta?.changes ?? 0;

      const stats = await db
        .prepare(
          `DELETE FROM monitor_daily_stats WHERE monitor_id IN (${placeholders}) AND day_start_at < ?`,
        )
        .bind(...monitorIds, cutoff)
        .run();
      deletedStats += stats.meta?.changes ?? 0;

      // Candidate retention: resolved candidates are purged 7 days after resolved_at.
      const resolvedCutoff = now - 7 * DAY_MS;
      const candidates = await db
        .prepare(
          `DELETE FROM change_candidates WHERE monitor_id IN (${placeholders}) AND status IN ('confirmed','transient','superseded','expired') AND resolved_at IS NOT NULL AND resolved_at < ?`,
        )
        .bind(...monitorIds, resolvedCutoff)
        .run();
      deletedCandidates += candidates.meta?.changes ?? 0;

      const deliveries = await db
        .prepare(
          `DELETE FROM webhook_deliveries WHERE monitor_id IN (${placeholders}) AND attempted_at < ?`,
        )
        .bind(...monitorIds, cutoff)
        .run();
      deletedDeliveries += deliveries.meta?.changes ?? 0;

      // Delete snapshots older than retention, except the active baseline.
      const baselineRows = await db
        .prepare(
          `SELECT baseline_snapshot_id FROM monitors WHERE user_id = ? AND baseline_snapshot_id IS NOT NULL`,
        )
        .bind(userId)
        .all<{ baseline_snapshot_id: string }>();
      const baselines = new Set(baselineRows.results.map((row) => row.baseline_snapshot_id));
      const oldSnapshots = await db
        .prepare(
          `SELECT s.id FROM snapshots s JOIN monitors m ON m.id = s.monitor_id WHERE m.user_id = ? AND s.captured_at < ?`,
        )
        .bind(userId, cutoff)
        .all<{ id: string }>();
      for (const snapshot of oldSnapshots.results) {
        if (baselines.has(snapshot.id)) continue;
        const deleted = await db
          .prepare('DELETE FROM snapshots WHERE id = ?')
          .bind(snapshot.id)
          .run();
        deletedSnapshots += deleted.meta?.changes ?? 0;
      }
    }
  }

  // Evidence reports: revoke+90 or expired+90.
  const reportCutoff = now - 90 * DAY_MS;
  const reports = await db
    .prepare(
      'DELETE FROM evidence_reports WHERE (revoked_at IS NOT NULL AND revoked_at < ?) OR (expires_at < ?)',
    )
    .bind(reportCutoff, reportCutoff)
    .run();
  const deletedReports = reports.meta?.changes ?? 0;

  // Sessions: 7 days after expiry or revocation.
  const sessionCutoff = now - 7 * DAY_MS;
  const sessions = await db
    .prepare(
      'DELETE FROM sessions WHERE (revoked_at IS NOT NULL AND revoked_at < ?) OR (expires_at < ?)',
    )
    .bind(sessionCutoff, sessionCutoff)
    .run();
  const deletedSessions = sessions.meta?.changes ?? 0;

  // API keys: 30 days after revocation.
  const apiKeyCutoff = now - 30 * DAY_MS;
  const apiKeys = await db
    .prepare('DELETE FROM api_keys WHERE revoked_at IS NOT NULL AND revoked_at < ?')
    .bind(apiKeyCutoff)
    .run();
  const deletedApiKeys = apiKeys.meta?.changes ?? 0;

  // Waitlist: 90 days after capture unless the user asked for earlier deletion.
  const waitlistCutoff = now - 90 * DAY_MS;
  const waitlist = await db
    .prepare('DELETE FROM waitlist WHERE created_at < ?')
    .bind(waitlistCutoff)
    .run();
  const deletedWaitlist = waitlist.meta?.changes ?? 0;

  // Soft-deleted accounts: remove the anonymized user row after 30 days when no
  // order must be preserved for accounting/legal obligations.
  const deletedUserRows = await db
    .prepare(
      `DELETE FROM users
        WHERE deleted_at IS NOT NULL
          AND deleted_at < ?
          AND NOT EXISTS (SELECT 1 FROM orders WHERE orders.user_id = users.id)`,
    )
    .bind(now - 30 * DAY_MS)
    .run();
  const deletedUsers = deletedUserRows.meta?.changes ?? 0;

  // Audit logs 180 days.
  const auditCutoff = now - 180 * DAY_MS;
  await db.prepare('DELETE FROM audit_logs WHERE created_at < ?').bind(auditCutoff).run();

  const purgedTotal =
    deletedEvents +
    deletedStats +
    deletedCandidates +
    deletedDeliveries +
    deletedSnapshots +
    deletedReports +
    deletedSessions +
    deletedApiKeys +
    deletedWaitlist +
    deletedUsers;
  if (purgedTotal > 0) {
    await writeAuditLog(db, {
      actorUserId: null,
      actorType: 'system',
      action: 'maintenance.purge',
      targetType: 'system',
      targetId: 'purge',
      metadata: {
        events: deletedEvents,
        stats: deletedStats,
        candidates: deletedCandidates,
        deliveries: deletedDeliveries,
        snapshots: deletedSnapshots,
        reports: deletedReports,
        sessions: deletedSessions,
        api_keys: deletedApiKeys,
        waitlist: deletedWaitlist,
        deleted_users: deletedUsers,
      },
      now,
    });
  }

  return { deletedEvents };
}

export { getUserPlan };

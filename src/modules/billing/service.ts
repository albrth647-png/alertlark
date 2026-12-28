import { DomainError } from '../shared/errors';
import { writeAuditLog } from '../shared/audit';
import { getPlanLimits, type PlanId } from '../shared/plans';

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

export interface SubscriptionStatus {
  plan: PlanId;
  planExpiresAt: number | null;
}

export interface PayGateCallbackSummary {
  valueCoin: string | null;
  coin: string | null;
  txidIn: string | null;
  txidOut: string | null;
  addressIn: string | null;
  valueForwardedCoin: string | null;
  addressOut: string | null;
}

export interface PayGateStatusPayment {
  valueCoin: string | null;
  coin: string | null;
  txidOut: string | null;
}

interface PaymentProof {
  source: 'callback' | 'payment_status';
  txHash: string;
  valueCoin: string | null;
  coin: string | null;
  txidIn: string | null;
  txidOut: string | null;
  addressIn: string | null;
  valueForwardedCoin: string | null;
  addressOut: string | null;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const PLAN_DURATION_MS = 30 * DAY_MS;
const TX_HASH_PATTERN = /^0x[a-fA-F0-9]{64}$/;
const USD_AMOUNT_PATTERN = /^\d{1,12}(?:\.\d{1,6})?$/;
const ACCEPTED_COINS = new Set(['polygon_usdc', 'polygon_usdt', 'usdc', 'usdt']);

const ORDER_COLUMNS =
  'id, user_id, plan, amount_usd_cents, provider, provider_order_id, checkout_url, status, tx_hash, created_at, paid_at, expires_at';

export function newOrderId(): string {
  return `ord_${crypto.randomUUID()}`;
}

export function isValidTxHash(value: string): boolean {
  return TX_HASH_PATTERN.test(value);
}

export function paymentsEnabled(envValue: string | undefined): boolean {
  return envValue === 'true';
}

function compactCallbackField(value: string | null | undefined, max = 200): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (trimmed.length === 0) return null;
  return trimmed.slice(0, max);
}

function parseUsdMicros(value: string | null | undefined): bigint | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!USD_AMOUNT_PATTERN.test(trimmed)) return null;
  const divider = trimmed.indexOf('.');
  const whole = divider >= 0 ? trimmed.slice(0, divider) : trimmed;
  const fraction = divider >= 0 ? trimmed.slice(divider + 1) : '';
  return BigInt(whole) * 1_000_000n + BigInt(fraction.padEnd(6, '0'));
}

function expectedMicros(amountCents: number): bigint {
  return BigInt(amountCents) * 10_000n;
}

// PayGate documents that card payments arrive in USDC after the card provider's
// fee; its official Node SDK/plugins treat a payment as complete from 60% of the
// USD order total upward. We keep that tolerance and still reject deep shortfalls.
const MIN_CARD_SETTLEMENT_PERCENT = 60n;

function isSufficientPayment(amountCents: number, valueCoin: string | null | undefined): boolean {
  const paidMicros = parseUsdMicros(valueCoin);
  if (paidMicros === null) return false;
  return paidMicros * 100n >= expectedMicros(amountCents) * MIN_CARD_SETTLEMENT_PERCENT;
}

function isAcceptedCoin(value: string | null): boolean {
  return Boolean(value && ACCEPTED_COINS.has(value.toLowerCase()));
}

async function loadOrderById(db: D1Database, orderId: string): Promise<OrderRow | null> {
  const row = await db
    .prepare(`SELECT ${ORDER_COLUMNS} FROM orders WHERE id = ?`)
    .bind(orderId)
    .first<OrderRow>();
  return row ?? null;
}

export async function listOrders(db: D1Database, userId: string): Promise<OrderRow[]> {
  const result = await db
    .prepare(`SELECT ${ORDER_COLUMNS} FROM orders WHERE user_id = ? ORDER BY created_at DESC`)
    .bind(userId)
    .all<OrderRow>();
  return result.results;
}

export async function getSubscriptionStatus(
  db: D1Database,
  userId: string,
): Promise<SubscriptionStatus> {
  const row = await db
    .prepare('SELECT plan, plan_expires_at FROM users WHERE id = ? AND deleted_at IS NULL')
    .bind(userId)
    .first<{ plan: string; plan_expires_at: number | null }>();
  const plan = row?.plan === 'starter' || row?.plan === 'pro' ? row.plan : 'free';
  return { plan, planExpiresAt: row?.plan_expires_at ?? null };
}

export async function createOrder(
  db: D1Database,
  userId: string,
  plan: string,
  checkoutUrl: string | null,
  now = Date.now(),
  options: {
    id?: string;
    providerOrderId?: string | null;
    ipnToken?: string | null;
  } = {},
): Promise<OrderRow> {
  if (plan !== 'starter' && plan !== 'pro') {
    throw new DomainError(400, 'invalid_plan', 'Only Starter or Pro can be purchased.');
  }
  const limits = getPlanLimits(plan as PlanId);
  const id = options.id ?? newOrderId();
  await db
    .prepare(
      `INSERT INTO orders (
         id, user_id, plan, amount_usd_cents, provider, provider_order_id, checkout_url, status,
         created_at, ipn_token
       ) VALUES (?, ?, ?, ?, 'paygate.to', ?, ?, 'pending', ?, ?)`,
    )
    .bind(
      id,
      userId,
      plan,
      limits.priceUsd * 100,
      options.providerOrderId ?? null,
      checkoutUrl,
      now,
      options.ipnToken ?? null,
    )
    .run();

  const created = await loadOrderById(db, id);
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

function proofMetadata(order: OrderRow, proof: Partial<PaymentProof>): Record<string, unknown> {
  return {
    user_id: order.user_id,
    plan: order.plan,
    amount_usd_cents: order.amount_usd_cents,
    source: proof.source ?? null,
    value_coin: compactCallbackField(proof.valueCoin, 40),
    coin: compactCallbackField(proof.coin, 40),
    txid_in: compactCallbackField(proof.txidIn, 100),
    txid_out: compactCallbackField(proof.txidOut, 100),
    address_in: compactCallbackField(proof.addressIn, 100),
    value_forwarded_coin: compactCallbackField(proof.valueForwardedCoin, 40),
    address_out: compactCallbackField(proof.addressOut, 2000),
    provider_order_id: order.provider_order_id,
  };
}

async function rejectPayment(
  db: D1Database,
  order: OrderRow,
  proof: Partial<PaymentProof>,
  reason: string,
  status: 400 | 409 | 422,
  message: string,
  now: number,
): Promise<never> {
  await writeAuditLog(db, {
    actorType: 'system',
    actorUserId: null,
    action: proof.source === 'payment_status' ? 'order.status_rejected' : 'order.callback_rejected',
    targetType: 'order',
    targetId: order.id,
    metadata: { ...proofMetadata(order, proof), reason },
    now,
  });
  throw new DomainError(status, reason, message);
}

async function activateVerifiedPayment(
  db: D1Database,
  order: OrderRow,
  proof: PaymentProof,
  now: number,
): Promise<{ order: OrderRow; transitioned: boolean }> {
  const current = await loadOrderById(db, order.id);
  if (!current) {
    return { order, transitioned: false };
  }
  if (current.status === 'paid') {
    return { order: current, transitioned: false };
  }
  if (current.status !== 'pending' && current.status !== 'callback_received') {
    return rejectPayment(
      db,
      current,
      proof,
      'invalid_status',
      409,
      'Order cannot be activated.',
      now,
    );
  }

  const user = await db
    .prepare('SELECT plan, plan_expires_at FROM users WHERE id = ? AND deleted_at IS NULL')
    .bind(current.user_id)
    .first<{ plan: string; plan_expires_at: number | null }>();
  if (!user) {
    return rejectPayment(
      db,
      current,
      proof,
      'account_deleted',
      409,
      'The account for this order is not active.',
      now,
    );
  }

  const reused = await db
    .prepare('SELECT id FROM orders WHERE tx_hash = ? AND id <> ? LIMIT 1')
    .bind(proof.txHash, current.id)
    .first<{ id: string }>();
  if (reused) {
    return rejectPayment(
      db,
      current,
      proof,
      'duplicate_tx',
      409,
      'This transaction hash has already been used for another order.',
      now,
    );
  }

  const results = await db
    .batch([
      db
        .prepare(
          `UPDATE orders
            SET status = 'paid', tx_hash = ?, paid_at = ?, expires_at = NULL
          WHERE id = ? AND status IN ('pending','callback_received')
            AND EXISTS (
              SELECT 1 FROM users WHERE id = orders.user_id AND deleted_at IS NULL
            )`,
        )
        .bind(proof.txHash, now, current.id),
      db
        .prepare(
          `UPDATE users
            SET plan = CASE
                  WHEN plan IN ('starter','pro') AND plan_expires_at IS NOT NULL AND plan_expires_at > ?
                    THEN CASE WHEN plan = 'pro' THEN 'pro' ELSE ? END
                  ELSE ?
                END,
                plan_expires_at = (
                  CASE
                    WHEN plan IN ('starter','pro') AND plan_expires_at IS NOT NULL AND plan_expires_at > ?
                      THEN plan_expires_at
                    ELSE ?
                  END
                ) + ?,
                updated_at = ?
          WHERE id = ? AND deleted_at IS NULL
            AND EXISTS (
              SELECT 1 FROM orders
               WHERE id = ? AND status = 'paid' AND tx_hash = ? AND paid_at = ?
                 AND expires_at IS NULL
            )`,
        )
        .bind(
          now,
          current.plan,
          current.plan,
          now,
          now,
          PLAN_DURATION_MS,
          now,
          current.user_id,
          current.id,
          proof.txHash,
          now,
        ),
      db
        .prepare(
          `UPDATE orders
            SET expires_at = (SELECT plan_expires_at FROM users WHERE id = ?)
          WHERE id = ? AND status = 'paid' AND tx_hash = ? AND paid_at = ?
            AND expires_at IS NULL`,
        )
        .bind(current.user_id, current.id, proof.txHash, now),
    ])
    .catch(async (error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      if (message.includes('UNIQUE constraint failed: orders.tx_hash')) {
        return rejectPayment(
          db,
          current,
          proof,
          'duplicate_tx',
          409,
          'This transaction hash has already been used for another order.',
          now,
        );
      }
      throw error;
    });

  if ((results[0]?.meta?.changes ?? 0) === 0) {
    const latest = await loadOrderById(db, current.id);
    if (latest?.status === 'paid') {
      return { order: latest, transitioned: false };
    }
    return rejectPayment(
      db,
      current,
      proof,
      'invalid_status',
      409,
      'Order cannot be activated.',
      now,
    );
  }

  if ((results[1]?.meta?.changes ?? 0) === 0) {
    await db
      .prepare(
        `UPDATE orders
            SET status = 'pending', tx_hash = NULL, paid_at = NULL, expires_at = NULL
          WHERE id = ? AND paid_at = ? AND status = 'paid'`,
      )
      .bind(current.id, now)
      .run();
    return rejectPayment(
      db,
      current,
      proof,
      'account_deleted',
      409,
      'The account for this order is not active.',
      now,
    );
  }

  const updated = await loadOrderById(db, current.id);
  if (!updated) throw new Error('Order was not updated');
  const updatedUser = await db
    .prepare('SELECT plan, plan_expires_at FROM users WHERE id = ?')
    .bind(current.user_id)
    .first<{ plan: string; plan_expires_at: number | null }>();
  const newPlan = updatedUser?.plan ?? current.plan;
  const newExpiry = updatedUser?.plan_expires_at ?? updated.expires_at;

  const wasActivePaid =
    (user.plan === 'starter' || user.plan === 'pro') &&
    user.plan_expires_at !== null &&
    user.plan_expires_at > now;
  const extensionKind = !wasActivePaid
    ? 'new'
    : current.plan === user.plan
      ? 'renewal'
      : current.plan === 'pro'
        ? 'upgrade'
        : 'downgrade_kept_higher';

  await writeAuditLog(db, {
    actorType: 'system',
    actorUserId: null,
    action: proof.source === 'payment_status' ? 'order.status_verified' : 'order.callback_received',
    targetType: 'order',
    targetId: current.id,
    metadata: proofMetadata(current, proof),
    now,
  });
  await writeAuditLog(db, {
    actorType: 'system',
    actorUserId: null,
    action: 'order.activate',
    targetType: 'order',
    targetId: current.id,
    metadata: {
      user_id: current.user_id,
      plan: current.plan,
      amount_usd_cents: current.amount_usd_cents,
      tx_hash: proof.txHash,
      automatic: true,
      source: proof.source,
    },
    now,
  });
  await writeAuditLog(db, {
    actorType: 'system',
    actorUserId: null,
    action: 'plan.change',
    targetType: 'user',
    targetId: current.user_id,
    metadata: {
      previous_plan: user.plan,
      previous_expires_at: user.plan_expires_at,
      plan: newPlan,
      expires_at: newExpiry,
      order_id: current.id,
      purchased_plan: current.plan,
      extension_kind: extensionKind,
    },
    now,
  });

  return { order: updated, transitioned: true };
}

export async function applyPayGateCallback(
  db: D1Database,
  orderId: string,
  callback: PayGateCallbackSummary,
  now = Date.now(),
): Promise<{ order: OrderRow | null; transitioned: boolean }> {
  const order = await loadOrderById(db, orderId);
  if (!order) return { order: null, transitioned: false };

  const callbackAddress = compactCallbackField(callback.addressIn, 100);
  const txHash = (callback.txidIn ?? '').trim().toLowerCase();
  const coin = compactCallbackField(callback.coin, 40);
  const proof: Partial<PaymentProof> = {
    source: 'callback',
    valueCoin: callback.valueCoin,
    coin,
    txidIn: txHash || null,
    txidOut: compactCallbackField(callback.txidOut, 100),
    addressIn: callbackAddress,
    valueForwardedCoin: callback.valueForwardedCoin,
    addressOut: callback.addressOut,
  };

  if (
    !order.provider_order_id ||
    !callbackAddress ||
    order.provider_order_id.toLowerCase() !== callbackAddress.toLowerCase()
  ) {
    return rejectPayment(
      db,
      order,
      proof,
      'address_mismatch',
      400,
      'The callback address does not match this order.',
      now,
    );
  }

  if (order.status === 'paid') {
    return { order, transitioned: false };
  }
  if (order.status !== 'pending' && order.status !== 'callback_received') {
    return rejectPayment(
      db,
      order,
      proof,
      'invalid_status',
      409,
      'Order cannot be activated.',
      now,
    );
  }

  if (!isValidTxHash(txHash)) {
    return rejectPayment(
      db,
      order,
      proof,
      'invalid_tx_hash',
      400,
      'A valid Polygon transaction hash is required.',
      now,
    );
  }
  if (!isAcceptedCoin(coin)) {
    return rejectPayment(
      db,
      order,
      proof,
      'unsupported_coin',
      422,
      'The payment coin is not supported for automatic activation.',
      now,
    );
  }
  if (!isSufficientPayment(order.amount_usd_cents, callback.valueCoin)) {
    return rejectPayment(
      db,
      order,
      proof,
      'amount_mismatch',
      422,
      'The confirmed payment amount is below the accepted threshold for the order.',
      now,
    );
  }

  return activateVerifiedPayment(
    db,
    order,
    {
      source: 'callback',
      txHash,
      valueCoin: callback.valueCoin,
      coin,
      txidIn: txHash,
      txidOut: compactCallbackField(callback.txidOut, 100),
      addressIn: callbackAddress,
      valueForwardedCoin: compactCallbackField(callback.valueForwardedCoin, 40),
      addressOut: compactCallbackField(callback.addressOut, 2000),
    },
    now,
  );
}

export async function applyPayGateStatusPayment(
  db: D1Database,
  orderId: string,
  payment: PayGateStatusPayment,
  now = Date.now(),
): Promise<{ order: OrderRow | null; transitioned: boolean }> {
  const order = await loadOrderById(db, orderId);
  if (!order) return { order: null, transitioned: false };
  const txHash = (payment.txidOut ?? '').trim().toLowerCase();
  const coin = compactCallbackField(payment.coin, 40);
  const proof: Partial<PaymentProof> = {
    source: 'payment_status',
    valueCoin: payment.valueCoin,
    coin,
    txidIn: txHash || null,
    txidOut: txHash || null,
    addressIn: null,
    valueForwardedCoin: null,
    addressOut: null,
  };

  if (order.status === 'paid') {
    return { order, transitioned: false };
  }
  if (order.status !== 'pending' && order.status !== 'callback_received') {
    return rejectPayment(
      db,
      order,
      proof,
      'invalid_status',
      409,
      'Order cannot be activated.',
      now,
    );
  }
  if (!isValidTxHash(txHash)) {
    return rejectPayment(
      db,
      order,
      proof,
      'invalid_tx_hash',
      400,
      'A valid Polygon payout transaction hash is required.',
      now,
    );
  }
  if (!isAcceptedCoin(coin)) {
    return rejectPayment(
      db,
      order,
      proof,
      'unsupported_coin',
      422,
      'The payment coin is not supported for automatic activation.',
      now,
    );
  }
  if (!isSufficientPayment(order.amount_usd_cents, payment.valueCoin)) {
    return rejectPayment(
      db,
      order,
      proof,
      'amount_mismatch',
      422,
      'The confirmed payment amount is below the accepted threshold for the order.',
      now,
    );
  }

  return activateVerifiedPayment(
    db,
    order,
    {
      source: 'payment_status',
      txHash,
      valueCoin: payment.valueCoin,
      coin,
      txidIn: null,
      txidOut: txHash,
      addressIn: null,
      valueForwardedCoin: null,
      addressOut: null,
    },
    now,
  );
}

export async function expirePlans(
  db: D1Database,
  now = Date.now(),
): Promise<{
  expiredUsers: number;
  pausedMonitors: number;
  revokedReports: number;
  revokedFeedTokens: number;
}> {
  const rows = await db
    .prepare(
      "SELECT id, plan FROM users WHERE deleted_at IS NULL AND plan IN ('starter','pro') AND plan_expires_at IS NOT NULL AND plan_expires_at < ?",
    )
    .bind(now)
    .all<{ id: string; plan: string }>();

  let pausedMonitors = 0;
  let revokedReports = 0;
  let revokedFeedTokens = 0;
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

    const revokedFeeds = await db
      .prepare(
        'UPDATE change_feed_tokens SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at > ?)',
      )
      .bind(now, user.id, now)
      .run();
    revokedFeedTokens += revokedFeeds.meta?.changes ?? 0;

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
        revoked_feed_tokens: revokedFeeds.meta?.changes ?? 0,
      },
      now,
    });
  }

  return { expiredUsers: rows.results.length, pausedMonitors, revokedReports, revokedFeedTokens };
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
  let deletedConnectorUsage = 0;
  let deletedExportTokens = 0;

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

  // Export tokens: expired or revoked tokens are no longer usable.
  const exportTokens = await db
    .prepare(
      'DELETE FROM export_tokens WHERE revoked_at IS NOT NULL OR (expires_at IS NOT NULL AND expires_at <= ?)',
    )
    .bind(now)
    .run();
  deletedExportTokens = exportTokens.meta?.changes ?? 0;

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

  // Connector usage: 90 days of daily aggregates.
  const connectorUsageCutoff = now - 90 * DAY_MS;
  const connectorUsage = await db
    .prepare('DELETE FROM connector_usage_daily WHERE day_start_at < ?')
    .bind(connectorUsageCutoff)
    .run();
  deletedConnectorUsage += connectorUsage.meta?.changes ?? 0;

  // Waitlist: 90 days from signup or earlier deletion request.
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
    deletedUsers +
    deletedConnectorUsage +
    deletedExportTokens;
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
        connector_usage: deletedConnectorUsage,
        export_tokens: deletedExportTokens,
      },
      now,
    });
  }

  return { deletedEvents };
}

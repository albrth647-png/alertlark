import type { Fetcher } from '../checker/fetch';
import { DomainError } from '../shared/errors';
import { applyPayGateStatusPayment } from './service';
import { checkPayGatePaymentStatus, type PayGateConfig } from './paygate';

const RECONCILE_MIN_AGE_MS = 2 * 60 * 1000;
const RECONCILE_SPACING_MS = 10 * 60 * 1000;
const MAX_RECONCILE_ATTEMPTS = 8;

export interface ReconcileResult {
  checked: number;
  activated: number;
}

/**
 * Fallback for callbacks lost in transit. PayGate's docs recommend treating the
 * payment-status endpoint as a casual check rather than the primary state signal,
 * so this runs rarely, caps attempts and leaves signed callbacks as the main path.
 */
export async function reconcilePendingOrders(
  db: D1Database,
  config: PayGateConfig,
  now = Date.now(),
  fetcher: Fetcher = fetch,
  limit = 2,
): Promise<ReconcileResult> {
  const rows = await db
    .prepare(
      `SELECT id, ipn_token FROM orders
        WHERE status IN ('pending','callback_received')
          AND ipn_token IS NOT NULL AND ipn_token <> ''
          AND created_at <= ?
          AND reconcile_attempts < ?
          AND (last_reconciled_at IS NULL OR last_reconciled_at <= ?)
        ORDER BY created_at ASC
        LIMIT ?`,
    )
    .bind(now - RECONCILE_MIN_AGE_MS, MAX_RECONCILE_ATTEMPTS, now - RECONCILE_SPACING_MS, limit)
    .all<{ id: string; ipn_token: string }>();

  let checked = 0;
  let activated = 0;
  for (const row of rows.results) {
    const claimed = await db
      .prepare(
        `UPDATE orders
            SET reconcile_attempts = reconcile_attempts + 1, last_reconciled_at = ?
          WHERE id = ? AND status IN ('pending','callback_received')`,
      )
      .bind(now, row.id)
      .run();
    if ((claimed.meta?.changes ?? 0) === 0) continue;

    checked += 1;
    const status = await checkPayGatePaymentStatus(config, row.ipn_token, fetcher);
    if (!status?.paid) continue;
    try {
      const result = await applyPayGateStatusPayment(
        db,
        row.id,
        {
          valueCoin: status.valueCoin,
          coin: status.coin,
          txidOut: status.txidOut,
        },
        now,
      );
      if (result.transitioned) activated += 1;
    } catch (error) {
      if (!(error instanceof DomainError)) throw error;
    }
  }
  return { checked, activated };
}

-- Automatic PayGate billing and subscription lifecycle.
-- Adds provider reconciliation metadata and guarantees a transaction hash can only pay one order.

ALTER TABLE orders ADD COLUMN ipn_token TEXT;
ALTER TABLE orders ADD COLUMN reconcile_attempts INTEGER NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN last_reconciled_at INTEGER;

CREATE UNIQUE INDEX idx_orders_tx_hash_unique ON orders (tx_hash) WHERE tx_hash IS NOT NULL;

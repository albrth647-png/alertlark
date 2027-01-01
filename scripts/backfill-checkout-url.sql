-- Backfill: limpiar checkout_url e ipn_token en órdenes de cuentas borradas (AUD-17).
-- Requiere backup D1 previo y aprobación del fundador. No ejecutar sobre producción sin ensayo.
-- Uso: wrangler d1 execute DB --remote --file=scripts/backfill-checkout-url.sql (solo tras backup).

UPDATE orders
SET checkout_url = NULL,
    ipn_token = NULL
WHERE user_id IN (SELECT id FROM users WHERE deleted_at IS NOT NULL)
  AND (checkout_url IS NOT NULL OR ipn_token IS NOT NULL);

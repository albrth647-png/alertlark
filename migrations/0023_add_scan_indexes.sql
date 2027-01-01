-- 0023: índices para scans por minuto (AUD-2026-12-31).
-- Aplicar manualmente tras backup D1. Aditiva.

CREATE INDEX IF NOT EXISTS idx_users_plan_expires ON users(plan, plan_expires_at);
CREATE INDEX IF NOT EXISTS idx_monitors_webhook_prev_expires ON monitors(webhook_secret_prev_expires_at);

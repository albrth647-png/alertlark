-- Per-monitor webhook retry configuration (bounded to the existing 3-attempt event cap).
-- Defaults match the previous behavior: 3 attempts and a 60 second base backoff.

ALTER TABLE monitors ADD COLUMN webhook_max_attempts INTEGER NOT NULL DEFAULT 3 CHECK (webhook_max_attempts BETWEEN 1 AND 3);
ALTER TABLE monitors ADD COLUMN webhook_retry_base_seconds INTEGER NOT NULL DEFAULT 60 CHECK (webhook_retry_base_seconds BETWEEN 10 AND 3600);

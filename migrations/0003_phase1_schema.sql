-- Complete Phase 1 schema for monitors, verification and webhooks.

ALTER TABLE monitors ADD COLUMN client_label TEXT;
ALTER TABLE monitors ADD COLUMN verify_enabled INTEGER NOT NULL DEFAULT 1 CHECK (verify_enabled IN (0, 1));
ALTER TABLE monitors ADD COLUMN verify_delay_seconds INTEGER NOT NULL DEFAULT 60 CHECK (verify_delay_seconds BETWEEN 30 AND 3600);
ALTER TABLE monitors ADD COLUMN webhook_secret_previous TEXT;
ALTER TABLE monitors ADD COLUMN webhook_secret_prev_expires_at INTEGER;
ALTER TABLE monitors ADD COLUMN health_status TEXT NOT NULL DEFAULT 'healthy' CHECK (health_status IN ('healthy', 'degraded'));
ALTER TABLE monitors ADD COLUMN health_reason TEXT;
ALTER TABLE monitors ADD COLUMN degraded_at INTEGER;
ALTER TABLE monitors ADD COLUMN last_success_at INTEGER;
ALTER TABLE monitors ADD COLUMN last_raw_hash TEXT;
ALTER TABLE monitors ADD COLUMN baseline_snapshot_id TEXT;
ALTER TABLE monitors ADD COLUMN consecutive_failures INTEGER NOT NULL DEFAULT 0;

CREATE TABLE snapshots_new (
  id TEXT PRIMARY KEY,
  monitor_id TEXT NOT NULL REFERENCES monitors (id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('baseline', 'verified_change')),
  reason TEXT NOT NULL CHECK (reason IN ('initial', 'selector_reset', 'manual_rebaseline', 'noise_rule', 'verified_change')),
  content TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  raw_content TEXT NOT NULL,
  raw_content_hash TEXT NOT NULL,
  previous_snapshot_id TEXT REFERENCES snapshots_new (id),
  source_event_id TEXT,
  http_status INTEGER,
  captured_at INTEGER NOT NULL
);

INSERT INTO snapshots_new (
  id, monitor_id, kind, reason, content, content_hash, raw_content, raw_content_hash,
  previous_snapshot_id, source_event_id, http_status, captured_at
)
SELECT id, monitor_id, 'baseline', 'initial', content, content_hash, content, content_hash,
       NULL, NULL, http_status, captured_at
  FROM snapshots;

DROP TABLE snapshots;
ALTER TABLE snapshots_new RENAME TO snapshots;
CREATE INDEX idx_snapshots_monitor_time ON snapshots (monitor_id, captured_at);

CREATE TABLE events_new (
  id TEXT PRIMARY KEY,
  monitor_id TEXT NOT NULL REFERENCES monitors (id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('change.detected', 'monitor.degraded', 'monitor.recovered')),
  diff TEXT,
  details TEXT,
  previous_hash TEXT,
  current_hash TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'delivered', 'failed')),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 3),
  next_attempt_at INTEGER,
  last_error TEXT,
  replay_count INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  delivered_at INTEGER
);

INSERT INTO events_new (
  id, monitor_id, type, diff, details, previous_hash, current_hash, status, attempts,
  next_attempt_at, last_error, replay_count, created_at, delivered_at
)
SELECT id, monitor_id, type, diff, NULL, previous_hash, current_hash, status, attempts,
       next_attempt_at, last_error, 0, created_at, delivered_at
  FROM events;

DROP TABLE events;
ALTER TABLE events_new RENAME TO events;
CREATE INDEX idx_events_monitor_time ON events (monitor_id, created_at);
CREATE INDEX idx_events_delivery ON events (status, next_attempt_at);

CREATE TABLE change_candidates (
  id TEXT PRIMARY KEY,
  monitor_id TEXT NOT NULL REFERENCES monitors (id) ON DELETE CASCADE,
  previous_snapshot_id TEXT REFERENCES snapshots (id),
  candidate_content TEXT NOT NULL,
  candidate_hash TEXT NOT NULL,
  candidate_raw_content TEXT NOT NULL,
  candidate_raw_hash TEXT NOT NULL,
  diff TEXT NOT NULL,
  detected_at INTEGER NOT NULL,
  verify_after INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'transient', 'superseded', 'expired')),
  verify_attempts INTEGER NOT NULL DEFAULT 0 CHECK (verify_attempts BETWEEN 0 AND 3),
  last_verify_error TEXT,
  resolved_at INTEGER,
  created_event_id TEXT,
  created_at INTEGER NOT NULL
);

CREATE INDEX idx_change_candidates_monitor ON change_candidates (monitor_id, status);
CREATE UNIQUE INDEX idx_change_candidates_one_pending ON change_candidates (monitor_id) WHERE status = 'pending';

CREATE TABLE monitor_rules (
  id TEXT PRIMARY KEY,
  monitor_id TEXT NOT NULL REFERENCES monitors (id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('ignore_line_contains', 'ignore_regex')),
  pattern TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_from_event_id TEXT,
  created_by_user_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE UNIQUE INDEX idx_monitor_rules_active_unique ON monitor_rules (monitor_id, type, pattern) WHERE active = 1;
CREATE INDEX idx_monitor_rules_monitor ON monitor_rules (monitor_id);

CREATE TABLE event_feedback (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events (id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  verdict TEXT NOT NULL CHECK (verdict IN ('useful', 'noise')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (event_id, user_id)
);

CREATE TABLE monitor_daily_stats (
  monitor_id TEXT NOT NULL REFERENCES monitors (id) ON DELETE CASCADE,
  day_start_at INTEGER NOT NULL,
  checks_total INTEGER NOT NULL DEFAULT 0 CHECK (checks_total >= 0),
  checks_success INTEGER NOT NULL DEFAULT 0 CHECK (checks_success >= 0),
  checks_failed INTEGER NOT NULL DEFAULT 0 CHECK (checks_failed >= 0),
  verification_checks INTEGER NOT NULL DEFAULT 0 CHECK (verification_checks >= 0),
  checks_noise_filtered INTEGER NOT NULL DEFAULT 0 CHECK (checks_noise_filtered >= 0),
  candidates_created INTEGER NOT NULL DEFAULT 0 CHECK (candidates_created >= 0),
  changes_confirmed INTEGER NOT NULL DEFAULT 0 CHECK (changes_confirmed >= 0),
  changes_transient INTEGER NOT NULL DEFAULT 0 CHECK (changes_transient >= 0),
  degraded_events INTEGER NOT NULL DEFAULT 0 CHECK (degraded_events >= 0),
  recovered_events INTEGER NOT NULL DEFAULT 0 CHECK (recovered_events >= 0),
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (monitor_id, day_start_at)
);

CREATE TABLE evidence_reports (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  client_label TEXT,
  period_start INTEGER NOT NULL,
  period_end INTEGER NOT NULL,
  monitor_ids TEXT NOT NULL,
  payload TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at INTEGER NOT NULL,
  revoked_at INTEGER,
  created_at INTEGER NOT NULL,
  last_viewed_at INTEGER,
  view_count INTEGER NOT NULL DEFAULT 0 CHECK (view_count >= 0)
);

CREATE INDEX idx_evidence_reports_user ON evidence_reports (user_id);
CREATE INDEX idx_evidence_reports_token ON evidence_reports (token_hash);

CREATE TABLE webhook_deliveries (
  id TEXT PRIMARY KEY,
  event_id TEXT REFERENCES events (id) ON DELETE CASCADE,
  monitor_id TEXT NOT NULL REFERENCES monitors (id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('event', 'replay', 'test')),
  attempt INTEGER NOT NULL,
  outcome TEXT NOT NULL CHECK (outcome IN ('delivered', 'failed')),
  response_status INTEGER,
  error TEXT,
  duration_ms INTEGER,
  attempted_at INTEGER NOT NULL
);

CREATE INDEX idx_webhook_deliveries_monitor_time ON webhook_deliveries (monitor_id, attempted_at);

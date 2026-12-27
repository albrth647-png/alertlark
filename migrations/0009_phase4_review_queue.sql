-- C1: human review queue (acknowledge/dismiss) for verified changes.
CREATE TABLE IF NOT EXISTS review_queue (
  id TEXT PRIMARY KEY,
  monitor_id TEXT NOT NULL REFERENCES monitors(id) ON DELETE CASCADE,
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at INTEGER NOT NULL,
  resolved_at INTEGER,
  resolved_by_user_id TEXT
);
CREATE INDEX IF NOT EXISTS idx_review_queue_user_status ON review_queue(user_id, status);
CREATE INDEX IF NOT EXISTS idx_review_queue_monitor ON review_queue(monitor_id);

ALTER TABLE monitors ADD COLUMN review_required INTEGER NOT NULL DEFAULT 0;

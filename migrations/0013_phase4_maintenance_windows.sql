-- C5: Maintenance windows (mark changes as "expected").
CREATE TABLE IF NOT EXISTS maintenance_windows (
  id TEXT PRIMARY KEY,
  monitor_id TEXT NOT NULL REFERENCES monitors(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  starts_at INTEGER,
  ends_at INTEGER,
  weekday INTEGER,
  start_minute INTEGER,
  end_minute INTEGER,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_maintenance_windows_monitor ON maintenance_windows (monitor_id);

ALTER TABLE events ADD COLUMN expected INTEGER NOT NULL DEFAULT 0;
ALTER TABLE change_candidates ADD COLUMN expected INTEGER NOT NULL DEFAULT 0;
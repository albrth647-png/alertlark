-- C12: Sitemap/Feed Radar as a dedicated monitor kind (additive).
-- Existing monitors default to monitor_kind = 'page'. Radar monitors store
-- their parser mode in radar_mode and count as one monitor under the plan limit.

ALTER TABLE monitors
  ADD COLUMN monitor_kind TEXT NOT NULL DEFAULT 'page'
  CHECK (monitor_kind IN ('page', 'radar'));

ALTER TABLE monitors
  ADD COLUMN radar_mode TEXT
  CHECK (radar_mode IS NULL OR radar_mode IN ('auto', 'sitemap', 'feed'));

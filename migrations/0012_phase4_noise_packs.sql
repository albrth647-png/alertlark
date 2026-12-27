-- C4: Noise Packs per platform (WordPress, Shopify, Webflow, Squarespace, Wix, HubSpot, generic).
-- Tracks which pack/version a rule originated from so packs can be versioned and updated.
ALTER TABLE monitor_rules ADD COLUMN platform_pack TEXT;
ALTER TABLE monitor_rules ADD COLUMN platform_pack_version INTEGER;
CREATE INDEX IF NOT EXISTS idx_monitor_rules_platform_pack ON monitor_rules (monitor_id, platform_pack);
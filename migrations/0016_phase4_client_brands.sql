-- C10 Client View: brand per client (display name + color).
-- Aditiva. No datos personales. Aislada por user_id.

CREATE TABLE IF NOT EXISTS client_brands (
  user_id TEXT NOT NULL,
  client_label TEXT NOT NULL,
  display_name TEXT,
  color TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, client_label),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_client_brands_user ON client_brands(user_id);

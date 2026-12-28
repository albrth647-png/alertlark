-- C9: verifiable change receipts (JCS + ECDSA P-256).
ALTER TABLE events ADD COLUMN receipt_hash TEXT;
ALTER TABLE events ADD COLUMN receipt_signature TEXT;
ALTER TABLE events ADD COLUMN receipt_key_id TEXT;
ALTER TABLE events ADD COLUMN receipt_payload TEXT;

CREATE TABLE IF NOT EXISTS merkle_log_entries (
  id TEXT PRIMARY KEY,
  leaf_hash TEXT NOT NULL,
  entry_index INTEGER NOT NULL,
  root_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS receipt_anchors (
  id TEXT PRIMARY KEY,
  root_hash TEXT NOT NULL,
  tsa_url TEXT,
  status TEXT NOT NULL,
  tsa_token TEXT,
  attempted_at INTEGER NOT NULL,
  error TEXT
);

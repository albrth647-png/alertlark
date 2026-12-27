-- C3: Clustering between monitors of the same tenant.
ALTER TABLE change_candidates ADD COLUMN minhash_signature TEXT;
ALTER TABLE change_candidates ADD COLUMN cluster_id TEXT;
ALTER TABLE events ADD COLUMN suppressed INTEGER NOT NULL DEFAULT 0;

CREATE TABLE cluster_suppressions (
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  cluster_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, cluster_id)
);

CREATE INDEX idx_change_candidates_cluster ON change_candidates (cluster_id);
CREATE INDEX idx_cluster_suppressions_user ON cluster_suppressions (user_id);

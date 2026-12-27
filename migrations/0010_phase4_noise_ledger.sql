-- C2: Noise Ledger (deterministic resolution reasons for change candidates).
ALTER TABLE change_candidates ADD COLUMN resolution_reason TEXT;
ALTER TABLE change_candidates ADD COLUMN resolution_detail TEXT;
ALTER TABLE change_candidates ADD COLUMN noise_lines_removed INTEGER NOT NULL DEFAULT 0;

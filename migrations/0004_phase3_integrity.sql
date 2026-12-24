-- Phase 3 integrity guards: keep snapshot and evidence content immutable at the database layer.

CREATE TRIGGER snapshots_immutable_update
BEFORE UPDATE ON snapshots
BEGIN
  SELECT RAISE(ABORT, 'snapshots are immutable');
END;

CREATE TRIGGER events_immutable_core_update
BEFORE UPDATE OF id, monitor_id, type, diff, details, previous_hash, current_hash, created_at ON events
BEGIN
  SELECT RAISE(ABORT, 'event core fields are immutable');
END;

CREATE TRIGGER evidence_reports_immutable_content
BEFORE UPDATE OF id, user_id, title, client_label, period_start, period_end, monitor_ids, payload, token_hash, expires_at, created_at ON evidence_reports
BEGIN
  SELECT RAISE(ABORT, 'evidence report content is immutable');
END;

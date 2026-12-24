# Phase 2 Billing Design

**Spec**: `.specs/features/phase2-billing/spec.md`
**Status**: Draft
**Reviewed**: not run - single-agent environment; self-reviewed against existing code before tasks

---

## Must never

| # | Mechanism |
| --- | --- |
| N1 | Activation checks `status = 'pending'` before update. |
| N2 | Expiry sets plan to free and pauses extra monitors. |
| N3 | Purge excludes `monitors.baseline_snapshot_id`. |
| N4 | Handlers check `PAYMENTS_ENABLED === 'true'`. |
EOF
echo done
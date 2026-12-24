# Phase 1 Monitors Specification

**Approved**: 2026-12-24 - user: "adelante y cargar las skills y hacer buen trabajo"

## Problem Statement

After sign-in, an agency user needs to create and manage the pages AlertLark watches. Monitors must be private to each user, respect plan limits, reject public-URL violations, and stay clean when a URL or selector changes.

## Goals

- [ ] A signed-in user creates, lists, edits, pauses, resumes and deletes monitors from `/app`.
- [ ] Invalid or non-public URLs, invalid fields and plan limits are rejected without writing a monitor.
- [ ] Cross-user access returns 404 and leaves data unchanged.
- [ ] Every criterion below is proven by a test named after its requirement ID.

## Out of Scope

| Feature | Reason |
| --- | --- |
| REST API v1 and API keys | Next Phase 1 feature (`phase1-api`). |
| Checker, verification candidates, health transitions, scheduler | `phase1-verification`. |
| Webhook test, replay, secret rotation and delivery log | `phase1-verification` (M5). |
| Noise Guard rules and feedback | Phase 2. |
| Manual rebaseline | Needs snapshots from `phase1-verification`. |
| Evidence Reports and billing | Phase 2. |

---

## Must never

| # | Must never | Criterion |
| --- | --- | --- |
| N1 | A user reads, edits, pauses, resumes or deletes another user's monitor. | MON-08 |
| N2 | A non-public URL or webhook (localhost, private IP, metadata, non-http scheme) is saved. | MON-02 |
| N3 | A user creates or resumes an active monitor beyond the plan maximum. | MON-04 |
| N4 | Editing URL or selector creates an event or snapshot. | MON-06 |
| N5 | `webhook_secret` appears in dashboard HTML or logs. | MON-11 |

## External behavior

None - this feature uses no third-party service; it reads and writes D1 only.

## Assumptions & Open Questions

| Assumption / decision | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Active-monitor limit counts only monitors with `active=1` | Paused monitors do not consume the plan limit | Matches the invariant in `blueprint/SCHEMA.md`: active monitors never exceed the plan maximum | y - Q1 delegated |

**Open questions:** none - the active limit follows `blueprint/SCHEMA.md`; the user delegated the implementation details.

## Answers

- Q1 Limits and field details: "adelante y cargar las skills y hacer buen trabajo" - criteria MON-04, MON-05 / Assumptions

## User Stories

### P1: Manage monitors from the private dashboard ⭐ MVP

**User Story**: As a signed-in beta user, I want to create and manage monitors in `/app` so that AlertLark watches the pages I choose for my clients.

**Why P1**: Monitors are the core object of the product. Without them, the checker has nothing to watch.

**Acceptance Criteria**:

1. **MON-01** WHEN an authenticated user submits a valid monitor form to `/app/monitors` THEN the system SHALL insert a monitor for that user with `active=1`, `verify_enabled=1`, `verify_delay_seconds=60`, `health_status='healthy'`, `consecutive_failures=0`, a random 256-bit `webhook_secret`, a non-null `next_check_at` and timestamps, and SHALL redirect with status 303 to `/app`.
2. **MON-02** IF the monitor URL or webhook URL is not a public `http` or `https` URL, including `localhost`, private or reserved IPs, link-local metadata addresses, credentials in the URL, single-label hosts or other schemes THEN the system SHALL return status 400 and SHALL NOT create a monitor.
3. **MON-03** IF `interval_minutes` is below the plan minimum, `verify_delay_seconds` is outside 30 to 3600, or `name`, `client_label`, `selector`, `url` or `webhook_url` exceeds its length limit THEN the system SHALL return status 400 and SHALL NOT create a monitor.
4. **MON-04** IF the user already has `active=1` monitors equal to the plan maximum THEN the system SHALL return status 403 and SHALL NOT create a monitor.
5. **MON-05** WHEN an authenticated user pauses a monitor THEN the system SHALL set `active=0`; WHEN the user resumes a paused monitor THEN the system SHALL set `active=1`, unless active monitors are already at the plan maximum, in which case the system SHALL return status 403 and leave it paused.
6. **MON-06** WHEN an authenticated user edits a monitor with valid fields THEN the system SHALL save the changes; WHEN the URL or selector changes THEN the system SHALL clear `last_hash`, `last_raw_hash` and `baseline_snapshot_id`, set `health_status='healthy'`, `health_reason=NULL`, `consecutive_failures=0` and `next_check_at` to now, and SHALL NOT create an event or snapshot.
7. **MON-07** WHEN an authenticated user deletes a monitor THEN the system SHALL delete the monitor and all rows that reference it in `snapshots`, `change_candidates`, `monitor_rules`, `events`, `event_feedback`, `monitor_daily_stats` and `webhook_deliveries`.
8. **MON-08** WHEN an authenticated user requests `GET /app` THEN the system SHALL list only that user's monitors with name, client label, health status, active or paused state, last success time and plan usage; IF the user requests the detail, edit, pause, resume or delete of another user's monitor THEN the system SHALL return status 404 and leave that monitor unchanged.
9. **MON-09** WHEN an authenticated user requests `GET /app/monitors/new` THEN the system SHALL render a form with fields `name`, `client_label`, `url`, `selector`, `interval_minutes`, `webhook_url`, `verify_enabled` and `verify_delay_seconds`, with verification enabled, a 60-second delay and the plan's minimum interval shown.
10. **MON-10** IF an authenticated user edits a monitor with an invalid URL, an interval below the plan minimum or a `verify_delay_seconds` outside 30 to 3600 THEN the system SHALL return status 400 and leave the monitor unchanged.
11. **MON-11** The system SHALL NOT render `webhook_secret` in dashboard HTML or write it to logs.

**Independent Test**: Sign in with the test session, open `/app`, create a monitor from `/app/monitors/new`, see it in `/app` with its plan usage, edit its selector and confirm the baseline fields clear, pause and resume it, then delete it and confirm it disappears.

---

**Run monitors**: `npx vitest run test/monitors.test.ts --reporter=verbose 2>&1`
**Build**: `npm run typecheck; npm run lint; npm run format:check; npm test`

**Run monitors**: `npx vitest run test/monitors.test.ts --reporter=verbose 2>&1`
**Build**: `npm run typecheck; npm run lint; npm run format:check; npm test`

## Differences from the source

No binding source; no differences.

## Sources

- `blueprint/PRD.md` FR-2 (monitor CRUD, fields, reset on URL/selector change) and FR-6 (dashboard and user isolation).
- `blueprint/SCHEMA.md` `monitors`, `snapshots`, `events`, `change_candidates` and new Phase 1 tables.
- `blueprint/SECURITY.md` input limits and SSRF rules.
- `blueprint/ARCHITECTURE.md` flows for monitor creation and edit.
- `blueprint/DESIGN.md` screens `/app`, `/app/monitors/new` and `/app/monitors/:id`.

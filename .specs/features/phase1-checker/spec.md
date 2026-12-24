# Phase 1 Checker Specification

**Approved**: 2026-12-24 - user: "continua"

## Problem Statement

Monitors exist, but nothing checks them. AlertLark needs a scheduled checker that fetches pages, normalizes and hashes their content, verifies changes before alerting, tracks monitor health and delivers signed webhooks for confirmed changes.

## Goals

- [ ] A scheduled tick checks due monitors and stores a baseline on the first success.
- [ ] A verified change creates a `verified_change` snapshot, updates the baseline and delivers one signed `change.detected` webhook.
- [ ] A transient change does not create an event or webhook.
- [ ] Structural failures degrade the monitor without advancing the baseline.
- [ ] Every criterion below is proven by a test named after its requirement ID.

## Out of Scope

| Feature | Reason |
| --- | --- |
| Webhook test, replay and rotation endpoints | Later Phase 1 feature. |
| Retry queue for failed webhooks beyond the initial attempt | Later Phase 1 feature. |
| Evidence Reports and Noise Guard | Phase 2. |
| Admin endpoints | Later feature. |

---

## Must never

| # | Must never | Criterion |
| --- | --- | --- |
| N1 | A transient or unverified change creates an event or webhook. | CHECK-07 |
| N2 | A structural failure advances the baseline or creates a candidate. | CHECK-10 |
| N3 | A failed monitor stops the rest of the scheduled batch. | CHECK-01 |
| N4 | A monitor receives `monitor.degraded` more than once for the same degraded period. | CHECK-13 |

## External behavior

None - no third party is touched; all behavior is fixed by the blueprint sources below.

## Assumptions & Open Questions

No independent assumptions. Every behavior is fixed by a criterion or by the Sources below.

**Open questions:** none - all resolved from the blueprint sources.

## Answers

- none - no question was asked

## User Stories

### P1: Scheduled checks create a baseline ⭐ MVP

**User Story**: As a monitor owner, I want the first successful check to store a baseline so that later changes can be detected.

**Why P1**: Without a baseline, no change can be detected.

**Acceptance Criteria**:

1. **CHECK-01** WHEN `runScheduled` runs THEN it SHALL select active monitors with `next_check_at <= now`, process each one independently and SHALL NOT stop the batch when one monitor throws.
2. **CHECK-02** WHEN a due monitor has no baseline and the fetch succeeds THEN the system SHALL store one snapshot with `kind='baseline'` and `reason='initial'`, set `last_hash`, `last_success_at`, `health_status='healthy'`, update `next_check_at` and SHALL NOT create an event or webhook.
3. **CHECK-03** WHEN a due monitor has a baseline and the fetched normalized hash equals `last_hash` THEN the system SHALL update `last_checked_at`, `last_success_at`, `next_check_at` and daily stats and SHALL NOT create a snapshot, candidate or event.
4. **CHECK-15** WHEN a check completes THEN the system SHALL upsert `monitor_daily_stats` for the current UTC day with `checks_total` incremented and success or failure counters updated.

### P1: Verified changes alert only after confirmation ⭐ MVP

**User Story**: As a monitor owner, I want a change to be verified before I receive a webhook.

**Why P1**: This is the core trust feature of AlertLark.

**Acceptance Criteria**:

5. **CHECK-04** WHEN `verify_enabled=0` and a valid fetch differs from the baseline THEN the system SHALL create a `change_candidate` with status `confirmed`, store a `verified_change` snapshot, update the baseline, create one `change.detected` event and deliver one signed webhook.
6. **CHECK-05** WHEN `verify_enabled=1` and a valid fetch differs from the baseline THEN the system SHALL create one `change_candidate` with status `pending`, `verify_after = detected + verify_delay_seconds`, and SHALL NOT create an event, webhook or snapshot and SHALL NOT update the baseline.
7. **CHECK-06** WHEN a pending candidate is due and the re-check hash equals the candidate hash THEN the system SHALL mark it `confirmed`, store a `verified_change` snapshot, update the baseline, create one `change.detected` event and deliver one signed webhook.
8. **CHECK-07** WHEN a pending candidate is due and the re-check hash equals the baseline hash THEN the system SHALL mark it `transient`, SHALL NOT create an event, webhook or snapshot and SHALL NOT update the baseline.
9. **CHECK-08** WHEN a pending candidate is due and the re-check hash differs from both baseline and candidate THEN the system SHALL mark the old candidate `superseded`, create a new pending candidate against the current baseline and SHALL NOT create an event or webhook.
10. **CHECK-09** WHEN verification fails 3 times THEN the system SHALL mark the candidate `expired` and SHALL NOT create an event or webhook.

### P1: Monitor health is tracked ⭐ MVP

**User Story**: As a monitor owner, I want to know when a monitor stops working.

**Why P1**: Health monitoring is a core differentiator.

**Acceptance Criteria**:

11. **CHECK-10** WHEN a fetch fails structurally (`selector_not_found`, `content_empty` or `content_shrunk`) THEN the system SHALL set `health_status='degraded'`, store `health_reason`, set `consecutive_failures=0`, emit `monitor.degraded` once, and SHALL NOT advance the baseline or create a candidate.
12. **CHECK-11** WHEN a fetch fails with a network, HTTP or timeout error THEN the system SHALL increment `consecutive_failures` and SHALL set `health_status='degraded'` only after 2 consecutive failures, emitting `monitor.degraded` on that transition.
13. **CHECK-12** WHEN a degraded monitor has a successful check THEN the system SHALL set `health_status='healthy'`, clear `health_reason` and `consecutive_failures`, and emit `monitor.recovered`.
14. **CHECK-13** WHEN a monitor is already degraded and another failure occurs THEN the system SHALL NOT emit a second `monitor.degraded` event.
15. **CHECK-16** WHEN a `change.detected` webhook is delivered THEN the request SHALL include `X-AlertLark-Signature: sha256=<hex>` computed over `${timestamp}.${rawBody}`, `X-AlertLark-Timestamp`, `X-AlertLark-Event-Id` and `X-AlertLark-Delivery-Kind`, and the body SHALL be the event JSON.

**Independent Test**: Run one scheduled tick against a controlled local HTTP server or injected fetcher, then inspect D1 for the baseline, candidate, event, delivery and health rows.

---

**Run checker**: `npx vitest run test/checker.test.ts --reporter=verbose 2>&1`
**Build**: `npm run typecheck; npm run lint; npm run format:check; npm test`

## Differences from the source

No binding source; no differences.

## Sources

- `blueprint/PRD.md` FR-3, FR-5, FR-15, FR-16.
- `blueprint/SCHEMA.md` snapshots, change_candidates, events, webhook_deliveries, monitor_daily_stats.
- `blueprint/MODULES.md` modules `checker`, `scheduler`, `notifier`.
- `blueprint/RULES.md` checker and health tests.
EOF
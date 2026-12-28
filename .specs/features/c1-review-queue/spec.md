# C1 Review Queue Specification

**Approved**: 2026-12-27 - user: "1-A,2+A,3-A,4-B,5-B" (verified changes enter queue; acknowledge sends alert; dismiss advances baseline; global page; no API)

## Problem Statement

Verified changes currently trigger webhooks automatically. Some agencies want a human to approve a change before the client receives an alert. C1 adds a review queue where verified changes wait for acknowledge (send alert) or dismiss (advance baseline, no alert).

## Goals

- [ ] Verified changes on monitors with review_required=1 enter a global review queue instead of auto-delivering the webhook.
- [ ] Acknowledge delivers the webhook and resolves the item.
- [ ] Dismiss advances the baseline already (no alert) and resolves the item.
- [ ] Global page /app/review lists pending items with acknowledge/dismiss actions.

## Out of Scope

| Feature | Reason |
| --- | --- |
| API REST for review queue | User chose no API in this slice (5-B) |
| Per-monitor review page | User chose global page only (4-B) |
| Candidate-level review | User chose verified changes only (1-A) |

---

## Must never

| # | Must never | Criterion |
| --- | --- | --- |
| N1 | A user sees or resolves another user's review items | C1-04 |
| N2 | Acknowledge does not send the webhook | C1-02 |
| N3 | Dismiss sends a webhook | C1-03 |

## External behavior

None - no third party is touched (D1 + internal checker only).

## Assumptions & Open Questions

| Assumption / decision | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Review queue opt-in per monitor | review_required default 0 | Preserves existing auto-alert behavior and tests | y - user delegated |
| Baseline advances on verify regardless of review | baseline advances at verify time | Consistent with 3-A (dismiss advances baseline already done) | y - user delegated |

**Open questions:** none - all resolved or logged above.

## Answers

- Q1 content of queue: "1-A" - verified changes enter queue - criteria C1-01
- Q2 acknowledge effect: "2+A" - acknowledge sends alert - criteria C1-02
- Q3 dismiss effect: "3-A" - dismiss advances baseline, no alert - criteria C1-03
- Q4 UI location: "4-B" - global page /app/review - criteria C1-04, C1-05
- Q5 API: "5-B" - no REST API in this slice - criteria (none)

## User Stories

### P1: Review queue for verified changes ⭐ MVP

**User Story**: As an agency owner, I want verified changes to wait for my approval before alerting my client, so that I control what gets sent.

**Why P1**: Core of C1.

**Acceptance Criteria**:

1. **C1-01** WHEN a monitor has review_required=1 and a change is verified THEN the system SHALL create a review_queue item with status pending and SHALL NOT deliver the webhook immediately.
2. **C1-02** WHEN a user acknowledges a pending review item THEN the system SHALL deliver the webhook for the associated event.
3. **C1-03** WHEN a user dismisses a pending review item THEN the system SHALL NOT deliver a webhook and SHALL mark the item dismissed.
4. **C1-04** WHEN a user opens /app/review THEN the system SHALL list only their pending review items.
5. **C1-05** WHEN a user acknowledges or dismisses an item THEN the system SHALL redirect to /app/review.

**Independent Test**: Enable review_required on a monitor, trigger a verified change, confirm item appears in /app/review, acknowledge delivers webhook.

---

## Differences from the source

None.

## Sources

- docs/plans/alertlark-implementation-plan-2026-12-27.md (slice C1)

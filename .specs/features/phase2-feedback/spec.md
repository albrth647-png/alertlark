# Phase 2 Event Feedback Specification

**Approved**: 2026-12-24 - user: "aprobado y continua y carga las skills"

## Problem Statement

Users can receive change events but cannot tell whether each event was useful or noise. Without feedback, AlertLark cannot measure signal quality or improve Noise Guard. This slice adds a useful/noise verdict per event for the monitor owner.

## Goals

- [ ] A monitor owner can mark each event as useful or noise.
- [ ] The verdict is stored once per event and user and can be changed.
- [ ] Invalid verdicts and cross-user access are rejected.
- [ ] The monitor detail page shows the current verdict and buttons to change it.

## Out of Scope

| Feature | Reason |
| --- | --- |
| Evidence Report feedback metrics | Evidence Reports are a later slice. |
| Account-wide feedback dashboards | Only per-monitor counts in this slice. |
| Feedback on non-event alerts | Only `events` rows are supported. |
| Aggregated feedback export | Not required for MVP. |

---

## Must never

| # | Must never | Criterion |
| --- | --- | --- |
| N1 | A user votes on an event owned by another user. | FB-03 |
| N2 | A verdict other than `useful` or `noise` is stored. | FB-02 |
| N3 | Duplicate feedback rows are created for the same event and user. | FB-01 |
| N4 | Feedback is lost when a webhook is rotated or replayed. | FB-04 |

## External behavior

None - feedback is stored only in D1 and does not call a third party.

## Assumptions & Open Questions

| Assumption / decision | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| API shape | Event-level endpoint `POST /api/v1/events/:id/feedback` | Simpler and matches event ownership. | y - user selected |
| Verdict changes | Upsert latest verdict | User asked to allow changing the vote. | y - user selected |
| Metrics scope | Per-monitor counts shown on the dashboard | User selected dashboard only. | y - user selected |
| Verdict values | `useful` or `noise` only | Schema constraint. | y - schema |

**Open questions:** none - all resolved or logged above.

## Answers

- Q1 API shape: "A nivel de evento" - criteria FB-01, FB-03
- Q2 Change vote: "Sí" - criteria FB-01
- Q3 Metrics scope: "Solo dashboard" - criteria FB-06
- Q4 Must never: "Otro usuario vota un evento ajeno", "Un voto inválido se guarda", "El feedback se pierde al revocar un webhook" - criteria FB-02, FB-03, FB-04

## User Stories

### P1: Mark an event useful or noise ⭐ MVP

**User Story**: As a monitor owner, I want to mark an event as useful or noise so that I can record signal quality.

**Why P1**: Feedback is the core user action for this slice.

**Acceptance Criteria** (each line is one EARS pattern, and starts with its requirement ID):

1. **FB-01** WHEN an authenticated owner posts a valid verdict for their event THEN the system SHALL upsert one `event_feedback` row with that verdict and return it.
2. **FB-02** IF the verdict is not `useful` or `noise` THEN the system SHALL return 400 `invalid_verdict` and store nothing.
3. **FB-03** IF the event does not belong to the requesting user THEN the system SHALL return 404 `not_found`.
4. **FB-04** WHEN a webhook is rotated or replayed THEN the system SHALL keep the existing feedback row unchanged.

**Independent Test**: Create an event, post useful, post noise, and verify one row with noise.

### P2: Show feedback in the dashboard

**User Story**: As a monitor owner, I want to see feedback counts so that I can judge monitor quality.

**Why P2**: Metrics are useful but secondary.

**Acceptance Criteria**:

1. **FB-05** WHEN the monitor detail page renders an event with feedback THEN the system SHALL show the current verdict.
2. **FB-06** WHEN the monitor detail page renders events THEN the system SHALL show useful and noise counts for that monitor.

**Independent Test**: Create feedback rows and verify counts render.

---

**Edge cases are criteria.** An error, an empty or huge input, a boundary: write it under the story it belongs to, as an IF/THEN or WHEN criterion with its own ID, so a test proves it.

**ID format:** `FB-[NUMBER]`.

---

## Sources

- blueprint/PRD.md FR-17
- blueprint/SCHEMA.md event_feedback
EOF
echo done
# C2 Noise Ledger Specification

**Approved**: 2026-12-27 - user: "1-B,2-A,3-B" (detallado; detalle del monitor; sin API)

## Problem Statement

Change candidates resolve to states (confirmed/transient/superseded/expired) but the reason is not stored. Agencies cannot see why a change did not alert. C2 records a deterministic resolution reason per candidate and surfaces it in the monitor detail.

## Goals

- [ ] Each change candidate stores a resolution_reason and optional detail.
- [ ] noise_lines_removed is stored per candidate.
- [ ] Monitor detail shows a Noise Ledger table of recent candidates with reason, noise lines, detail, detected/resolved times.

## Out of Scope

| Feature | Reason |
| --- | --- |
| Global noise page | User chose monitor detail only (2-A) |
| API REST | User chose no API (3-B) |
| Clustering | Separate slice C3 |

---

## Must never

| # | Must never | Criterion |
| --- | --- | --- |
| N1 | A candidate resolves without a reason when resolved | C2-01 |
| N2 | Noise Ledger shows another user's candidates | C2-03 |

## External behavior

None - no third party touched.

## Assumptions & Open Questions

| Assumption / decision | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Granularity | Detallado | User chose 1-B | y |
| noise_lines_removed for superseded new candidate | 0 | Not computed at that point | y - user delegated |

**Open questions:** none.

## Answers

- Q1 granularity: "1-B" - detallado - criteria C2-01, C2-02
- Q2 UI: "2-A" - detalle del monitor - criteria C2-03
- Q3 API: "3-B" - sin API - criteria (none)

## User Stories

### P1: Noise Ledger ⭐ MVP

**User Story**: As an agency owner, I want to see why each detected change was or was not alerted, so I can trust the system.

**Why P1**: Core of C2.

**Acceptance Criteria**:

1. **C2-01** WHEN a candidate is confirmed THEN the system SHALL set resolution_reason to confirmed.
2. **C2-02** WHEN a candidate is resolved as transient, superseded or expired THEN the system SHALL set resolution_reason to that value and resolution_detail to the cause.
3. **C2-03** WHEN a user opens a monitor detail THEN the system SHALL show only that monitor's candidates with their reasons.
4. **C2-04** WHEN a candidate is created THEN the system SHALL store noise_lines_removed for that candidate.

**Independent Test**: Trigger changes, open monitor detail, verify Noise Ledger rows show reasons.

---

## Differences from the source

None.

## Sources

- docs/plans/alertlark-implementation-plan-2026-12-27.md (slice C2)

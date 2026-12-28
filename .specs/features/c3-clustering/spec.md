# C3 Clustering Specification

**Approved**: 2026-12-27 - user: "1-B,2-B,3-A" (MinHash+LSH; agrupar+ahorro; supresión manual)

## Problem Statement

When many monitors of one tenant change for the same reason, the system sends many identical alerts. C3 groups near-identical changes across monitors, shows savings, and lets the user suppress alerts for a whole cluster manually.

## Goals

- [ ] Each change candidate stores a MinHash signature and a cluster_id.
- [ ] Similar changes across monitors of the same user share a cluster_id.
- [ ] Monitor detail shows clusters with members, monitors, savings and suppress/unsuppress action.
- [ ] Suppressed clusters do not deliver webhooks.

## Out of Scope

| Feature | Reason |
| --- | --- |
| Automatic suppression | User chose manual (3-A) |
| Global clustering page | Not requested |
| API REST | Not requested |

---

## Must never

| # | Must never | Criterion |
| --- | --- | --- |
| N1 | A user sees or suppresses another user's clusters | C3-04 |
| N2 | A suppressed cluster still delivers a webhook | C3-05 |

## External behavior

None - no third party touched.

## Assumptions & Open Questions

| Assumption / decision | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Algorithm | MinHash + LSH | User chose 1-B | y |
| Similarity threshold | 0.75 | Reasonable for near-duplicate text | y - user delegated |
| Cluster window | 30 days | Keeps clustering relevant | y - user delegated |

**Open questions:** none.

## Answers

- Q1 algorithm: "1-B" - MinHash+LSH - criteria C3-01
- Q2 UI: "2-B" - agrupar+ahorro - criteria C3-02, C3-03
- Q3 suppression: "3-A" - manual - criteria C3-04, C3-05

## User Stories

### P1: Clustering ⭐ MVP

**User Story**: As an agency owner, I want similar changes across my monitors grouped so I can avoid duplicate alerts.

**Why P1**: Core of C3.

**Acceptance Criteria**:

1. **C3-01** WHEN a change candidate is created THEN the system SHALL store a MinHash signature and assign a cluster_id shared with similar recent candidates of the same user.
2. **C3-02** WHEN a user opens a monitor detail THEN the system SHALL show clusters with member count, monitor names and avoidable alerts.
3. **C3-03** WHEN a cluster has more than one member THEN the system SHALL show members-1 avoidable alerts.
4. **C3-04** WHEN a user suppresses a cluster THEN the system SHALL record the suppression for that user only.
5. **C3-05** WHEN a change belongs to a suppressed cluster THEN the system SHALL NOT deliver the webhook.

**Independent Test**: Create two similar changes, verify same cluster, suppress, verify no webhook.

---

## Differences from the source

None.

## Sources

- docs/plans/alertlark-implementation-plan-2026-12-27.md (slice C3)

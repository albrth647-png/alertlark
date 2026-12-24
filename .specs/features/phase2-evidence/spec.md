# Phase 2 Evidence Report Specification

**Approved**: 2026-12-24 - user: "pues claro aprobado y carga las skills"

## Problem Statement

Agencies need proof of monitoring work for their clients. AlertLark already verifies changes and tracks health. This slice adds a frozen, read-only Evidence Report with a shareable link, so an agency can send a client proof even when there are zero changes.

## Goals

- [ ] A Starter/Pro user can create a report for an exact date range and selected monitors or `client_label`.
- [ ] The report payload is frozen at creation and served from a hashed token without login.
- [ ] Invalid, expired or revoked tokens return a generic response.
- [ ] The report shows coverage, verified changes, health incidents, suppressed noise and webhook latency.
- [ ] The owner can list, revoke and regenerate report links within quota.

## Out of Scope

| Feature | Reason |
| --- | --- |
| PDF generation | Browser print is enough for MVP. |
| Email delivery | Email is Phase 5. |
| White-label or custom branding | Phase 5. |
| Evidence Reports for Free plan | Free has no shareable links. |

---

## Must never

| # | Must never | Criterion |
| --- | --- | --- |
| N1 | An invalid, expired or revoked token shows report data. | ER-05 |
| N2 | A user exceeds the monthly report quota. | ER-02 |
| N3 | A Free user creates a shareable report link. | ER-02 |
| N4 | A report payload changes after creation. | ER-01 |

## External behavior

None - tokens and reports are stored only in D1 and no third party is called.

## Assumptions & Open Questions

| Assumption / decision | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Period selection | Exact start and end dates | User selected exact dates. | y - user selected |
| Monitor selection | By `client_label` or explicit monitor IDs | User selected client_label. | y - user selected |
| Token visibility | Shown once at creation; dashboard shows status and revoke/regenerate | User accepted one-time visibility for security. | y - user selected |
| Default expiry | 30 days, maximum 90 | Blueprint decision. | y - blueprint |
| Quota | Starter 10, Pro 50 per month | Blueprint decision. | y - blueprint |

**Open questions:** none - all resolved or logged above.

## Answers

- Q1 Period: "Fechas exactas" - criteria ER-01, ER-03
- Q2 Monitors: "Por client_label" - criteria ER-01, ER-03
- Q3 Token visibility: "si una sola vez es decir cuando el usuario lo lea despues que lo lea ya desapatece" - criteria ER-01, ER-07
- Q4 Must never: "todas" - criteria ER-02, ER-05

## User Stories

### P1: Create and view an Evidence Report ⭐ MVP

**User Story**: As an agency owner, I want to create a frozen report and share its link so that my client can see proof of monitoring work.

**Why P1**: This is the core value of the feature.

**Acceptance Criteria** (each line is one EARS pattern, and starts with its requirement ID):

1. **ER-01** WHEN a Starter/Pro user creates a report with a valid date range and at least one monitor THEN the system SHALL store a frozen payload and a hashed token and return the raw token once.
2. **ER-02** IF the user plan is Free or the monthly quota is exceeded THEN the system SHALL return 402/403 and store nothing.
3. **ER-03** IF the date range is invalid or no monitor matches THEN the system SHALL return 400 `invalid_report`.
4. **ER-04** WHEN a public request uses a valid token THEN the system SHALL render the frozen payload without login and with `noindex`, `no-store` and `no-referrer`.
5. **ER-05** IF the token is invalid, expired or revoked THEN the system SHALL return a generic 404 response.
6. **ER-06** WHEN an owner revokes a report THEN the system SHALL mark it revoked and invalidate its token.

**Independent Test**: Create a report, open its token, revoke it, and verify 404.

### P2: Manage reports in the dashboard

**User Story**: As an agency owner, I want to list and manage reports so that I can control shared links.

**Why P2**: Management is useful but secondary.

**Acceptance Criteria**:

1. **ER-07** WHEN the owner lists reports THEN the system SHALL show status, period, quota used and revoke/regenerate actions.
2. **ER-08** WHEN a report is created THEN the system SHALL increment the monthly quota counter.

**Independent Test**: Create two reports and verify quota used is 2.

### P3: Report content

**User Story**: As an agency owner, I want the report to include proof details so that the client understands the work.

**Why P3**: Content completeness.

**Acceptance Criteria**:

1. **ER-09** WHEN a report is created THEN the payload SHALL include coverage, verified changes, health incidents, suppressed noise and webhook latency.
2. **ER-10** WHEN a report has zero verified changes THEN the payload SHALL include a value message.

**Independent Test**: Create a report from a monitor with no events and verify the value message.

---

**Edge cases are criteria.** An error, an empty or huge input, a boundary: write it under the story it belongs to, as an IF/THEN or WHEN criterion with its own ID, so a test proves it.

**ID format:** `ER-[NUMBER]`.

---

## Sources

- blueprint/PRD.md FR-18
- blueprint/SCHEMA.md evidence_reports
EOF
echo done
# C10 Client View Specification

**Approved**: 2026-12-28 - user: "si adelabye haverlo y bien y cargar las skills" (default técnico para los detalles abiertos)

## Problem Statement

Agencies monitor pages grouped by client but have no single view per client and no simple branding. C10 adds a lightweight Client View: monitors grouped by `client_label`, with an editable display name and color per client, without seats or custom domains.

## Goals

- [ ] An authenticated user can open `GET /app/clients` and see monitors grouped by `client_label`.
- [ ] A Pro user can save a display name and color for a client label.
- [ ] The view links to reports and feeds filtered by client.

## Out of Scope

| Feature | Reason |
| --- | --- |
| Seats or team members | Fase 5 |
| Custom domains | Fase 5 |
| Logo upload / file storage | No R2 in MVP; use color only |
| Editable brand for Starter | Brand editing is Pro only |

## Must never

| # | Must never | Criterion |
| --- | --- | --- |
| N1 | An unauthenticated user opens the client view | C10-01 |
| N2 | A Free user saves a client brand | C10-05 |
| N3 | An invalid color is stored | C10-04 |
| N4 | A user reads or changes another user's brands | C10-04, C10-05 |

## External behavior

None - the view is rendered from D1 and served as HTML.

## Assumptions & Open Questions

| Assumption / decision | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Route | `GET /app/clients` and `POST /app/clients` | Matches `/app/reports` | y - default técnico |
| Grouping | By `client_label`; null becomes "Unassigned" | Reuses existing field | y - default técnico |
| Brand storage | New `client_brands` table keyed by (user_id, client_label) | Additive, isolated | y - default técnico |
| Brand fields | display_name (max 100) and color (#rrggbb or empty) | No file storage | y - default técnico |
| Plan gating | View for Starter and Pro; editing only Pro | DIF-5 assigned to Pro | y - default técnico |
| Free access | Free can view groups but cannot save brand | Consistent with C8 | y - default técnico |

**Open questions:** none - all resolved above.

## Answers

- Q1 ruta: "GET/POST /app/clients" - criteria C10-01, C10-02
- Q2 agrupación: "Por client_label, null = Unassigned" - criteria C10-03
- Q3 marca: "display_name + color, sin logo" - criteria C10-04
- Q4 gating: "Vista Starter/Pro, edición solo Pro" - criteria C10-04, C10-05

## User Stories

### P1: Client view ⭐ MVP

**User Story**: As an agency owner, I want a per-client view of monitors and reports with simple branding, so that I can review and present work grouped by client.

**Why P1**: C10 gives agencies a lightweight client-facing grouping without seats or domains.

**Acceptance Criteria**:

1. **C10-01** WHEN an unauthenticated user requests `GET /app/clients` THEN the system SHALL redirect to `/` (302).
2. **C10-02** WHEN an authenticated user requests `GET /app/clients` THEN the system SHALL return 200 HTML with a heading "Client view".
3. **C10-03** WHEN a user has monitors with different `client_label` values THEN the page SHALL show each label and its monitors.
4. **C10-04** WHEN a Pro user submits a valid brand (display_name and color) THEN the system SHALL store it in `client_brands` and redirect back.
5. **C10-05** IF a Free user submits the brand form THEN the system SHALL return 403 and SHALL NOT store a brand.
6. **C10-06** WHEN the page renders THEN it SHALL NOT contain the user's email or GitHub login.
7. **C10-07** WHEN the page renders THEN it SHALL contain links back to the dashboard and monitors.

**Independent Test**: Sign in, create monitors with two client labels, open `/app/clients`, confirm grouping, then as Pro save a brand color and confirm it persists.

**Run C10**: `./node_modules/.bin/vitest run test/clients.test.ts --reporter=verbose`
**Build**: `npm run typecheck && npm run lint && npm run format:check && npm test`

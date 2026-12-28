# C8 Coverage Certificate Specification

**Approved**: 2026-12-28 - user: "Todo el workspace (recomendado); Starter y Pro (recomendado); Bajo demanda para un periodo (recomendado); HTML imprimible + hash (recomendado); Misma cuota que Evidence Reports (recomendado)"

## Problem Statement

Agencies need a monthly, shareable proof of monitoring work. C8 adds a coverage certificate generated on demand from real D1 data, stored as a frozen Evidence Report, with an integrity hash and print support.

## Goals

- [ ] A Starter or Pro user can open `GET /app/certificates` and generate a coverage certificate for a chosen month.
- [ ] The certificate is stored as a frozen Evidence Report with a shareable `/r/:token` link.
- [ ] The public report includes an integrity hash and print support.

## Out of Scope

| Feature | Reason |
| --- | --- |
| Automatic monthly generation | User chose on-demand generation |
| PDF generation on the server | Browser print CSS is enough |
| Ed25519 signature | That is C9 |
| Native email delivery | MVP stays webhook-first |

## Must never

| # | Must never | Criterion |
| --- | --- | --- |
| N1 | An unauthenticated user opens or creates a certificate | C8-01, C8-06 |
| N2 | A Free user creates a certificate | C8-06 |
| N3 | An invalid month creates a certificate | C8-05 |
| N4 | A certificate payload is mutable after creation | C8-03, C8-04 |

## External behavior

None - the certificate is generated from D1 and served as HTML.

## Assumptions & Open Questions

| Assumption / decision | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Route | `GET /app/certificates` and `POST /app/certificates` | Matches `/app/reports` | y - default técnico |
| Scope | Whole workspace | User chose workspace scope | y - Q1 |
| Plans | Starter and Pro | Same as Evidence Reports | y - Q2 |
| Generation | On demand for a selected month | User chose on demand | y - Q3 |
| Output | HTML with print support and SHA-256 integrity hash | User chose HTML + hash | y - Q4 |
| Quota | Same as Evidence Reports (10 Starter, 50 Pro) | User chose same quota | y - Q5 |
| Period | UTC month boundaries | Deterministic monthly reporting | y - default técnico |
| Storage | Reuses `evidence_reports` | Avoids a new table and duplicate logic | y - default técnico |

**Open questions:** none - all resolved above.

## Answers

- Q1 alcance: "Todo el workspace (recomendado)" - criteria C8-01, C8-03
- Q2 planes: "Starter y Pro (recomendado)" - criteria C8-02, C8-06
- Q3 generación: "Bajo demanda para un periodo (recomendado)" - criteria C8-02, C8-03
- Q4 salida: "HTML imprimible + hash (recomendado)" - criteria C8-04
- Q5 cuota: "Misma cuota que Evidence Reports (recomendado)" - criteria C8-06

## User Stories

### P1: Monthly coverage certificate ⭐ MVP

**User Story**: As an agency owner, I want to generate a monthly coverage certificate from real monitoring data, so that I can share proof of monitoring work with a client.

**Why P1**: C8 turns the existing Evidence Report data into a client-facing proof of coverage.

**Acceptance Criteria**:

1. **C8-01** WHEN an unauthenticated user requests `GET /app/certificates` THEN the system SHALL redirect to `/` (302).
2. **C8-02** WHEN an authenticated Starter or Pro user requests `GET /app/certificates` THEN the system SHALL return 200 HTML with a month selector.
3. **C8-03** WHEN a valid month is submitted THEN the system SHALL create a frozen Evidence Report titled `Coverage Certificate - YYYY-MM` for that UTC month and SHALL redirect to `/app/reports?token=...`.
4. **C8-04** WHEN the certificate is viewed through `/r/:token` THEN the system SHALL display an integrity hash of the frozen payload.
5. **C8-05** IF the submitted month is invalid THEN the system SHALL return 400 and SHALL NOT create a certificate.
6. **C8-06** IF a Free user submits the certificate form THEN the system SHALL return 403 and SHALL NOT create a certificate.

**Independent Test**: Sign in as Starter, create a certificate for 2026-11, open its `/r/:token` link and confirm the integrity hash appears.

**Run C8**: `./node_modules/.bin/vitest run test/certificates.test.ts --reporter=verbose`
**Build**: `npm run typecheck && npm run lint && npm run format:check && npm test`

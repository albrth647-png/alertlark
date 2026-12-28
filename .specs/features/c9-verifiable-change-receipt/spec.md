# C9 Verifiable Change Receipt Specification

**Approved**: 2026-12-28 - user: "Cada cambio verificado; ECDSA P-256; /keys/receipts.json; Sí, ambos"

## Problem Statement

Agencies need proof that a verified change really happened. C9 adds a signed receipt for each `change.detected` event using canonical JSON (JCS), SHA-256 and ECDSA P-256, with a public key endpoint, Merkle log and optional RFC 3161 anchoring.

## Goals

- [ ] Each verified change event stores a JCS-canonical receipt signed with ECDSA P-256.
- [ ] The public key is available at `/keys/receipts.json`.
- [ ] A receipt can be verified through `POST /api/verify-receipt`.
- [ ] Each receipt hash is appended to an append-only Merkle log.
- [ ] RFC 3161 anchoring is attempted when `TSA_URL` is configured.

## Out of Scope

| Feature | Reason |
| --- | --- |
| eIDAS or legal certification | Not claimed |
| Bitcoin or public blockchain anchoring | Out of scope |
| Automatic key generation in production | Operator provides the key |

## Must never

| # | Must never | Criterion |
| --- | --- | --- |
| N1 | A receipt without a configured signing key blocks change detection | C9-01 |
| N2 | An invalid or tampered receipt verifies as valid | C9-04 |
| N3 | A receipt leaks monitor content or PII to the public verifier | C9-03, C9-04 |
| N4 | Merkle log entries are mutable | C9-05 |

## External behavior

None - the receipt is generated from D1 and served as JSON; TSA is optional and only used if configured.

## Assumptions & Open Questions

| Assumption / decision | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Receipt scope | One receipt per `change.detected` event | User chose per verified change | y - Q1 |
| Algorithm | ECDSA P-256 (ES256) | User chose P-256 | y - Q2 |
| Public key path | `/keys/receipts.json` | User chose dedicated path | y - Q3 |
| Optional features | Merkle log + RFC 3161 anchoring | User chose both | y - Q4 |
| Key custody | Operator provides PKCS#8 base64 in `RECEIPT_PRIVATE_KEY` | Secure and rotation-friendly | y - default técnico |
| Canonicalization | RFC 8785 JCS implemented locally | No dependency | y - default técnico |
| TSA | Only if `TSA_URL` is set; never blocks report generation | Optional anchoring | y - default técnico |

**Open questions:** none - all resolved above.

## Answers

- Q1 alcance: "Cada cambio verificado" - criteria C9-01, C9-02
- Q2 algoritmo: "ECDSA P-256" - criteria C9-01, C9-04
- Q3 clave pública: "/keys/receipts.json" - criteria C9-03
- Q4 opcionales: "Sí, ambos" - criteria C9-05, C9-06

## User Stories

### P1: Verifiable change receipt ⭐ MVP

**User Story**: As an agency owner, I want every verified change to carry a signed receipt, so that clients can verify it independently.

**Why P1**: C9 provides cryptographic proof of verified changes.

**Acceptance Criteria**:

1. **C9-01** WHEN a verified change is detected and `RECEIPT_PRIVATE_KEY` is configured THEN the system SHALL store a receipt with canonical payload, SHA-256 hash, ECDSA P-256 signature and key id on the event.
2. **C9-02** WHEN a verified change is detected and no signing key is configured THEN the system SHALL still create the event and SHALL leave receipt fields null.
3. **C9-03** WHEN an unauthenticated user requests `GET /keys/receipts.json` THEN the system SHALL return 200 JSON with at least one public key when a key is configured.
4. **C9-04** WHEN a valid receipt is posted to `POST /api/verify-receipt` THEN the system SHALL return `{ "valid": true }`; IF the payload or signature is tampered THEN it SHALL return `{ "valid": false }`.
5. **C9-05** WHEN a receipt is created THEN the system SHALL append its hash to `merkle_log_entries` and SHALL return the resulting root.
6. **C9-06** WHEN `TSA_URL` is not configured THEN receipt creation SHALL succeed with `anchor_status` equal to `skipped`.

**Independent Test**: Configure a test P-256 key, trigger a verified change, fetch `/keys/receipts.json`, and verify the stored receipt through `/api/verify-receipt`.

**Run C9**: `./node_modules/.bin/vitest run test/receipts.test.ts --reporter=verbose`
**Build**: `npm run typecheck && npm run lint && npm run format:check && npm test`

# Phase 2 Billing, Purge and Playbooks Specification

**Approved**: 2026-12-24 - user: "adelante hacerlo todo pendiente de fase 2 y cargar las skills"

## Problem Statement

The MVP needs manual USD card payments, plan expiry, retention purge and starter playbooks before launch.

## Goals

- [ ] A user can create a pending order and open the hosted PayGate.to checkout.
- [ ] An admin can activate a paid order once with a transaction hash.
- [ ] Expired plans return to Free and pause extra monitors and revoke active Evidence Report links.
- [ ] Daily purge removes expired data while preserving the active baseline.
- [ ] Playbooks are available in the app.

## Out of Scope

| Feature | Reason |
| --- | --- |
| Automatic payment webhooks | FlatCryptoPay is Phase 5. |
| White-label or teams | Phase 5. |


## Must never

| # | Must never | Criterion |
| --- | --- | --- |
| N1 | An order is activated twice. | BILL-04 |
| N2 | A Free user exceeds Free limits after expiry. | BILL-06 |
| N3 | Purge deletes the active baseline snapshot. | BILL-08 |
| N4 | Billing is enabled when `PAYMENTS_ENABLED` is false. | BILL-01 |

## External behavior

None - no live PayGate API is called in MVP code; checkout URL is configured and opened by the user.

## Assumptions & Open Questions

| Assumption / decision | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Payment activation | Manual admin with `tx_hash` | Blueprint Phase 2. | y - blueprint |
| Plan duration | 30 days | Blueprint Phase 2. | y - blueprint |
| Checkout URL | Hosted link from env or order id | No live PayGate API in tests. | y - agent |
| Purge schedule | Daily during scheduled tick | Cron already runs every minute. | y - agent |

**Open questions:** none.

## Answers

- Q1 Payments: "manual PayGate.to" - criteria BILL-01, BILL-04
- Q2 Purge: "daily" - criteria BILL-07, BILL-08


## User Stories

### P1: Create and activate an order ⭐ MVP

**User Story**: As an agency owner, I want to pay by card and get my plan activated.

**Why P1**: Revenue.

**Acceptance Criteria**:

1. **BILL-01** WHEN `PAYMENTS_ENABLED` is false THEN the billing page SHALL show payments disabled and not create orders.
2. **BILL-02** WHEN `PAYMENTS_ENABLED` is true and the user selects Starter or Pro THEN the system SHALL create a pending order with the plan price.
3. **BILL-03** WHEN an order is pending THEN the system SHALL show a hosted checkout link.
4. **BILL-04** WHEN an admin activates an order with a non-empty `tx_hash` and matching amount THEN the system SHALL mark it paid and grant the plan for 30 days.
5. **BILL-05** IF an order is already paid THEN activation SHALL be rejected.

**Independent Test**: Create an order, activate it, activate again and verify rejection.

### P2: Plan expiry

**User Story**: As the system, I want expired plans to return to Free safely.

**Why P2**: Limits.

**Acceptance Criteria**:

1. **BILL-06** WHEN a plan expires THEN the system SHALL set the user to Free, pause monitors above the Free limit and revoke active Evidence Report links.

**Independent Test**: Seed an expired Starter user and run expiry.

### P3: Retention purge

**User Story**: As the system, I want old data purged by plan.

**Why P3**: Cost and compliance.

**Acceptance Criteria**:

1. **BILL-07** WHEN purge runs THEN data older than the plan retention SHALL be deleted.
2. **BILL-08** WHEN purge runs THEN the active baseline snapshot SHALL remain.

**Independent Test**: Seed old events and baseline, run purge, verify baseline remains.

### P4: Playbooks

**User Story**: As a user, I want starter playbooks.

**Why P4**: Onboarding.

**Acceptance Criteria**:

1. **BILL-09** WHEN the user opens playbooks THEN the system SHALL list starter templates.

**Independent Test**: Open `/app/playbooks` and verify templates.

---

## Sources

- blueprint/PRD.md FR-9, FR-10
- blueprint/PHASES.md Fase 2
EOF
echo done
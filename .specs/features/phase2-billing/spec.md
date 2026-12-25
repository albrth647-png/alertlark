# Phase 2 Billing, Purge and Playbooks Specification

**Approved**: 2026-12-24 - user: "adelante hacerlo todo pendiente de fase 2 y cargar las skills"

## Problem Statement

The MVP needs automatic USD card payments (activation and renewal without founder intervention), plan expiry, retention purge and starter playbooks before launch.

## Goals

- [ ] A user can create a pending order and open the hosted PayGate.to checkout.
- [ ] A valid signed PayGate callback activates an order automatically once; duplicate callbacks are idempotent and a reused tx is rejected.
- [ ] Expired plans return to Free and pause extra monitors and revoke active Evidence Report links.
- [ ] Daily purge removes expired data while preserving the active baseline.
- [ ] Playbooks are available in the app.

## Out of Scope

| Feature | Reason |
| --- | --- |
| Stored-card recurring charges | PayGate.to does not offer card-on-file recurring billing; each 30-day period is a new payment. |
| FlatCryptoPay webhooks | FlatCryptoPay is Phase 5. |
| White-label or teams | Phase 5. |


## Must never

| # | Must never | Criterion |
| --- | --- | --- |
| N1 | An order is activated twice or a tx hash pays two orders. | BILL-14, BILL-20 |
| N2 | A Free user exceeds Free limits after expiry. | BILL-06 |
| N3 | Purge deletes the active baseline snapshot. | BILL-08 |
| N4 | Billing is enabled when `PAYMENTS_ENABLED` is false. | BILL-01 |

## External behavior

PayGate checkout and callback are exercised with mocked fetchers in tests; no live payment API is called in the automated suite.

## Assumptions & Open Questions

| Assumption / decision | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Payment activation | Automatic from signed PayGate callback; admin read-only | Founder requirement 2026-12-25 + official PayGate docs/SDK. | y - founder |
| Plan duration | 30 days | Blueprint Phase 2. | y - blueprint |
| Checkout URL | Hosted `pay.php` on checkout domain via dedicated API endpoint/proxy | Official PayGate docs. | y - docs |
| Purge schedule | Daily during scheduled tick | Cron already runs every minute. | y - agent |

**Open questions:** none.

## Answers

- Q1 Payments: "automatic PayGate.to without manual founder work" - criteria BILL-01..21
- Q2 Purge: "daily" - criteria BILL-07, BILL-08


## User Stories

### P1: Create and automatically activate or extend an order ⭐ MVP

**User Story**: As an agency owner, I want to pay by card and get my plan activated.

**Why P1**: Revenue.

**Acceptance Criteria**:

1. **BILL-01** WHEN `PAYMENTS_ENABLED` is false THEN the billing page SHALL show payments disabled and not create orders.
2. **BILL-02** WHEN `PAYMENTS_ENABLED` is true and the user selects Starter or Pro THEN the system SHALL create a pending order with the plan price, provider `address_in`/`polygon_address_in`, `ipn_token`, and hosted checkout URL via the dedicated endpoint.
3. **BILL-03** WHEN an order is pending THEN the system SHALL show a hosted checkout link.
4. **BILL-04** WHEN a valid signed PayGate callback arrives with matching order, address, coin, unique `txid_in` and sufficient amount THEN the system SHALL mark it paid and activate/extend the plan for 30 days automatically.
5. **BILL-05** IF an order is already paid THEN a duplicate callback SHALL be idempotent and SHALL NOT extend twice.
6. **BILL-11..21** Callback signatures/fields must be validated fail-closed; card settlement tolerance is 60%; active periods extend from current expiry; Pro stays Pro if Starter is bought while active; expired periods start from now; concurrent duplicates activate once; `payment-status.php` fallback is throttled and idempotent.

**Independent Test**: Create an order, deliver a signed callback, repeat it, verify a single activation and 30-day grant, and verify rejections for bad signature/address/coin/tx/amount.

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
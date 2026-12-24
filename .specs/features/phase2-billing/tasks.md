# Phase 2 Billing Tasks

**Approved**: 2026-12-24 - user: "adelante hacerlo todo pendiente de fase 2 y cargar las skills"

**Slice gate**: `npm run typecheck; npm run lint; npm run format:check`
**Run all**: `npx vitest run test/billing.test.ts --reporter=verbose`
**Build**: `npm run typecheck; npm run lint; npm run format:check; npm test`

## Slices

- [ ] **S1** Billing service: orders, activation, expiry, purge - BILL-02, BILL-03, BILL-04, BILL-05, BILL-06, BILL-07, BILL-08
  Where: `src/modules/billing/service.ts`
- [ ] **S2** Billing web/API and admin activation - BILL-01, BILL-02, BILL-03, BILL-04, BILL-05, BILL-09
  Where: `src/modules/web/billing.ts`, `src/modules/api/billing.ts`, `src/app.ts`
- [ ] **S3** Playbooks and scheduler integration - BILL-06, BILL-07, BILL-08, BILL-09
  Where: `src/modules/web/playbooks.ts`, `src/modules/checker/index.ts` or scheduler

## Handoff

**Settled mid-build:** none yet
**Dispatched:** none
**Walked:** not yet
EOF
echo done
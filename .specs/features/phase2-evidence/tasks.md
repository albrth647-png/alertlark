# Phase 2 Evidence Report Tasks

**Approved**: 2026-12-24 - user: "pues claro aprobado y carga las skills"

**Slice gate**: `npm run typecheck; npm run lint; npm run format:check`
**Run all**: `npx vitest run test/evidence.test.ts --reporter=verbose`
**Build**: `npm run typecheck; npm run lint; npm run format:check; npm test`

## Slices

- [x] **S1** Evidence service: create/list/revoke/regenerate/public read with quota and frozen payload - ER-01, ER-02, ER-03, ER-05, ER-06, ER-08, ER-09, ER-10
  Where: `src/modules/evidence/service.ts`
- [x] **S2** API endpoints for reports - ER-01, ER-02, ER-03, ER-05, ER-06, ER-07, ER-08
  Where: `src/modules/api/reports.ts`, `src/app.ts`
- [x] **S3** Public report page and dashboard management - ER-04, ER-06, ER-07
  Where: `src/modules/web/reports.ts`, `src/app.ts`, `src/modules/web/dashboard.ts`

## Handoff

**Settled mid-build:** none yet
**Dispatched:** none
**Walked:** not yet
EOF
echo done
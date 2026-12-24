# Phase 2 Noise Guard Tasks

**Approved**: 2026-12-24 - user: "dale empezar la fase 2 ... divide el trabajo okey"
**Slice gate**: `npx vitest run test/noise-guard.test.ts --reporter=verbose 2>&1`
**Run all**: `npx vitest run test/noise-guard.test.ts --reporter=verbose 2>&1`
**Build**: `npm run typecheck; npm run lint; npm run format:check; npm test`

## Slices

- [x] **S1** Rule validation and application in the checker - NG-04, NG-05, NG-10, NG-11
  Where: `src/modules/shared/validation.ts`, `src/modules/checker/noise.ts`, `src/modules/checker/index.ts`
- [x] **S2** Rule service CRUD, ownership and limits - NG-01, NG-02, NG-03, NG-06, NG-07, NG-08
  Where: `src/modules/monitors/rules.ts`, `src/modules/monitors/service.ts`
- [x] **S3** Baseline recalculation, ignore this change and daily stats - NG-09, NG-13, NG-14
  Where: `src/modules/checker/index.ts`, `src/modules/monitors/rules.ts`
- [x] **S4** API, web dashboard and preview - NG-12, NG-15, NG-16
  Where: `src/modules/api/monitors.ts`, `src/modules/web/monitors.ts`, `src/app.ts`

## Handoff

**Settled mid-build:** none yet
**Dispatched:** none
**Walked:** not yet

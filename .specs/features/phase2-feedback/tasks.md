# Phase 2 Event Feedback Tasks

**Approved**: 2026-12-24 - user: "aprobado y continua y carga las skills"
**Slice gate**: `npm run typecheck; npm run lint; npm run format:check`
**Run all**: `npx vitest run test/feedback.test.ts --reporter=verbose`
**Build**: `npm run typecheck; npm run lint; npm run format:check; npm test`

## Slices

- [x] **S1** Feedback service with ownership and upsert - FB-01, FB-02, FB-03, FB-04
  Where: `src/modules/notifier/feedback.ts`
- [x] **S2** API endpoints for event feedback - FB-01, FB-02, FB-03
  Where: `src/modules/api/monitors.ts`, `src/app.ts`
- [x] **S3** Web UI and per-monitor counts - FB-05, FB-06
  Where: `src/modules/web/monitors.ts`

## Handoff

**Settled mid-build:** none yet
**Dispatched:** none
**Walked:** not yet

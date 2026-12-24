# Phase 1 Webhook DX and Completion Specification

**Approved**: 2026-12-24 - user: "vien ahora vamos a completar la fase 1 y cargar las skills y trabajar bien y sin ningu error ... Lo que falta para cerrar Fase 1 1..7"

## Problem Statement

Phase 1 had auth, monitors, API keys and a checker, but the remaining Phase 1 deliverables were missing: complete Webhook DX, manual rebaseline, readable diffs, clean extraction, a full dashboard and CI deploy.

## Goals

- [x] Webhook DX complete: test, replay with the same `event_id`, rotation with 24 h grace, visible delivery log, and the `WebhookEvent` payload contract.
- [x] Manual rebaseline with `manual_rebaseline` snapshot and no `change.detected` event.
- [x] Readable diffs between the current baseline and new content.
- [x] Extraction excludes `script`, `style`, `noscript` and `template`.
- [x] Dashboard shows pending candidates, last diff, degraded/overdue warnings, events, deliveries and retry/rebaseline actions.
- [x] API endpoints for webhook test, replay, rotation, deliveries and rebaseline.
- [x] CI workflow deploys to Cloudflare on `main` with secrets.

## Out of Scope

| Feature | Reason |
| --- | --- |
| Noise Guard and Evidence Reports | Phase 2. |
| `/app/settings` API key management screen | Not in the requested closing list; session endpoints exist. |
| Remote migration and production deploy | Requires explicit user approval. |

## Must never

| # | Must never | Criterion |
| --- | --- | --- |
| N1 | A test, replay or rotation action touches another user's monitor. | FR-5 ownership tests |
| N2 | Replay creates a new domain event or changes `event_id`. | FR-5 replay test |
| N3 | Rebaseline emits `change.detected` or advances on a failed fetch. | FR-16 tests |
| N4 | Non-content tags pollute extracted text. | FR-4 extraction test |

## Acceptance Criteria

1. **FR-4 extraction** WHEN a page contains `script`, `style`, `noscript` or `template` THEN their text SHALL NOT be stored in the snapshot.
2. **FR-4 diff** WHEN content changes THEN the candidate and event SHALL store a readable `-`/`+` diff compared to the current baseline, not a fixed placeholder.
3. **FR-5 envelope** WHEN any webhook is sent THEN the body SHALL match `{ id, type, created_at, monitor: { id, name, url, client_label }, data, dashboard_url }` and be signed per the contract.
4. **FR-5 test** WHEN the user sends a test webhook THEN a `webhook.test` event SHALL be sent and a `kind='test'` delivery SHALL be logged.
5. **FR-5 replay** WHEN the user replays an event THEN the same `event_id` SHALL be sent, `replay_count` SHALL increment, and a `kind='replay'` delivery SHALL be logged.
6. **FR-5 rotation** WHEN the secret is rotated THEN new deliveries SHALL sign with the new secret and include `X-AlertLark-Signature-Previous` for 24 h, then stop including it.
7. **FR-5 deliveries** WHEN the owner lists deliveries THEN the API/dashboard SHALL return the monitor's delivery log and foreign users SHALL get 404.
8. **FR-16 rebaseline** WHEN the owner rebaselines THEN a `baseline` snapshot with `reason='manual_rebaseline'` SHALL be stored, pending candidates SHALL be superseded, the monitor SHALL be healthy and no event SHALL be sent.
9. **FR-6 dashboard** WHEN the owner opens `/app` or the monitor detail THEN pending candidates, diffs, overdue/degraded warnings, events, deliveries and test/replay/rebaseline/rotation actions SHALL be visible.
10. **FR-6 web actions** WHEN the owner triggers test/replay/rebaseline/rotation through the dashboard THEN the action SHALL execute and foreign users SHALL get 404.

## Requirement Traceability

| Requirement | Proof |
| --- | --- |
| FR-4 | `test/webhook-dx.test.ts` extraction and readable diff |
| FR-5 | `test/webhook-dx.test.ts` envelope, test, replay, rotation and deliveries |
| FR-6 | `test/webhook-dx.test.ts` dashboard and web actions |
| FR-16 | `test/webhook-dx.test.ts` manual rebaseline |

## Verification

**Run webhook DX**: `npx vitest run test/webhook-dx.test.ts --reporter=verbose 2>&1`
**Build**: `npm run typecheck; npm run lint; npm run format:check; npm test`

## Sources

- `blueprint/PRD.md` FR-4, FR-5, FR-6, FR-16.
- `blueprint/SCHEMA.md` `WebhookEvent`, webhook signatures, `change_candidates`, `snapshots`, `webhook_deliveries`.
- `blueprint/PHASES.md` Fase 1 deliverables and exit criteria.

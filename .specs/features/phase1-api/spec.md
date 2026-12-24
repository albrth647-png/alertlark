# Phase 1 API Specification

**Approved**: 2026-12-24 - user: "continua"

## Problem Statement

Phase 1 already supports browser sessions and monitor management, but automation, scripts and agency tooling need a stable machine interface. AlertLark needs API keys and a versioned REST API for monitors and events with the same authorization and validation rules as the dashboard.

## Goals

- [ ] A user creates an API key, sees its plaintext value once, and can revoke it.
- [ ] A valid API key authenticates REST requests; a revoked or unknown key returns 401.
- [ ] Monitors can be listed, created, read, updated, paused, resumed and deleted through `/api/v1`.
- [ ] Events can be listed and read through `/api/v1`.
- [ ] Every criterion below is proven by a test named after its requirement ID.

## Out of Scope

| Feature | Reason |
| --- | --- |
| Webhook test, replay and rotation | Phase 1 verification feature. |
| Noise Guard rules management | Phase 2 (Noise Guard). |
| Evidence Reports endpoints | Phase 2 (Evidence Reports). |
| Admin endpoints | Later Phase 1/2 feature. |
| Magic link or email auth | Phase 5. |

---

## Must never

| # | Must never | Criterion |
| --- | --- | --- |
| N1 | A revoked or unknown API key authenticates a REST request. | API-02 |
| N2 | An API key accesses monitors or events owned by another user. | API-03 |
| N3 | A plaintext API key is stored in D1 or returned after creation. | API-01 |
| N4 | A REST error response omits the `{ error: { code, message } }` envelope. | API-04 |

## External behavior

None - no third party is touched; all behavior is fixed by the blueprint sources below.

## Assumptions & Open Questions

No independent assumptions. Every behavior is fixed by a criterion or by the Sources below.

**Open questions:** none - all resolved from the blueprint sources.

## Answers

- none - no question was asked

## User Stories

### P1: API keys authenticate automation ⭐ MVP

**User Story**: As a developer or agency operator, I want to create and revoke an API key so that scripts can manage my monitors without using my browser session.

**Why P1**: REST access is unusable without a revocable machine credential.

**Acceptance Criteria**:

1. **API-01** WHEN an authenticated user submits `POST /api/v1/api-keys` with a JSON body containing `label` THEN the system SHALL create an API key with prefix `al_live_`, return status 201, return the plaintext key exactly once in `{ data: { id, prefix, label, key, created_at } }`, and store only the SHA-256 hash of the key in D1.
2. **API-02** IF a request to `/api/v1/*` carries a missing, unknown or revoked API key in `Authorization: Bearer` THEN the system SHALL return status 401 with `{ error: { code: "unauthorized", message } }` and SHALL NOT update `last_used_at`.
3. **API-03** WHEN a valid API key authenticates a request THEN the system SHALL resolve the owning user and update `last_used_at` for that key.
4. **API-04** WHEN a REST request fails validation or authorization THEN the system SHALL return a JSON body shaped as `{ error: { code, message } }` and SHALL use status 400, 401, 403, 404 or 422 as applicable.
5. **API-05** WHEN an authenticated user submits `GET /api/v1/api-keys` THEN the system SHALL return status 200 with `{ data: [ { id, prefix, label, created_at, last_used_at, revoked_at } ] }` and SHALL NOT include any plaintext key.
6. **API-06** WHEN an authenticated user submits `DELETE /api/v1/api-keys/:id` for a key they own THEN the system SHALL set `revoked_at`, return status 204 and make that key unusable immediately.
7. **API-07** IF a user submits `DELETE /api/v1/api-keys/:id` for a key they do not own THEN the system SHALL return status 404.

### P1: Monitors through REST ⭐ MVP

**User Story**: As an API client, I want to manage monitors so that I can automate monitoring from my own tools.

**Why P1**: Monitor CRUD is the core product operation exposed by the API.

**Acceptance Criteria**:

8. **API-08** WHEN an authenticated client submits `GET /api/v1/monitors` THEN the system SHALL return status 200 with `{ data: [ monitor ] }`, where each monitor uses the Monitor API shape from `blueprint/SCHEMA.md` and never includes `webhook_secret`.
9. **API-09** WHEN an authenticated client submits `POST /api/v1/monitors` with a valid JSON body THEN the system SHALL apply the same validation, plan limits and SSRF rules as the dashboard and return status 201 with `{ data: monitor }`.
10. **API-10** WHEN an authenticated client submits `GET /api/v1/monitors/:id`, `PATCH /api/v1/monitors/:id`, `POST /api/v1/monitors/:id/pause`, `POST /api/v1/monitors/:id/resume` or `DELETE /api/v1/monitors/:id` for a monitor they own THEN the system SHALL return the expected result and use 200, 200, 200, 200 or 204 respectively.
11. **API-11** IF an authenticated client accesses a monitor they do not own or that does not exist THEN the system SHALL return status 404 with `{ error: { code: "not_found", message } }`.
12. **API-12** WHEN an authenticated client submits `GET /api/v1/events` with optional `monitor_id` THEN the system SHALL return status 200 with `{ data: [ event ] }` in the Event API shape and SHALL scope results to the authenticated user.

**Independent Test**: Create an API key through the session API, use it to create and read a monitor, revoke it, and confirm the next request returns 401.

---

**Run api**: `npx vitest run test/api.test.ts --reporter=verbose 2>&1`
**Build**: `npm run typecheck; npm run lint; npm run format:check; npm test`

## Differences from the source

No binding source; no differences.

## Sources

- `blueprint/PRD.md` FR-7 (API keys and REST v1).
- `blueprint/SECURITY.md` API keys and authorization.
- `blueprint/SCHEMA.md` Monitor and Event API shapes.
- `blueprint/MODULES.md` module `api`.
- `blueprint/DESIGN.md` settings screen.


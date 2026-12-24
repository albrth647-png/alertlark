# Phase 2 Evidence Report Design

**Spec**: `.specs/features/phase2-evidence/spec.md`
**Status**: Draft
**Reviewed**: not run - single-agent environment; self-reviewed against existing code before tasks

---

## Architecture

Add an `evidence` module with a D1-backed service and two delivery surfaces:

- API handlers under `src/modules/api/reports.ts` for authenticated JSON operations.
- Web handlers under `src/modules/web/reports.ts` for dashboard forms and the public `/r/:token` page.

The payload is built once at creation from existing monitors, events, stats, candidates, feedback and webhook deliveries. It is stored as JSON in `evidence_reports.payload`. The raw token is returned once and only its SHA-256 hash is stored.

## Components

| Component | Responsibility |
| --- | --- |
| `src/modules/evidence/service.ts` | Create, list, revoke, regenerate and read reports; quota; payload builder. |
| `src/modules/api/reports.ts` | JSON endpoints for create/list/revoke/regenerate. |
| `src/modules/web/reports.ts` | Dashboard forms and public report rendering. |
| `src/app.ts` | Route registration, including unauthenticated `/r/:token`. |

## Data Flow

1. User submits period and monitor selection.
2. Service validates plan, period and ownership.
3. Service checks monthly quota.
4. Service selects monitors and builds the frozen payload.
5. Service generates a 256-bit token, stores its hash and returns the raw token once.
6. Public requests hash the supplied token and look up a non-expired, non-revoked row.

## Must never

| # | Mechanism |
| --- | --- |
| N1 | `getReportByToken` filters `revoked_at IS NULL AND expires_at > now`; any miss returns null and route returns generic 404. |
| N2 | `countReportsThisMonth` is checked before insert; over-limit requests throw `report_limit`. |
| N3 | `createReport` rejects plans without `evidenceReportsPerMonth > 0`. |
| N4 | Payload is inserted once and read-only routes never update it. |

## API Surface

- `POST /api/v1/reports`
- `GET /api/v1/reports`
- `POST /api/v1/reports/:id/revoke`
- `POST /api/v1/reports/:id/regenerate`
- `GET /r/:token` public
EOF
echo done
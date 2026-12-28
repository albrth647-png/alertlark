# C7 Webhook Recipes Specification

**Approved**: 2026-12-28 - user: "Página privada /app/recipes (recomendado); Guía + payload + firma (recomendado); Todos los autenticados (recomendado)"

## Problem Statement

AlertLark is webhook-first and has no native email or chat integrations. Users need tested, copyable instructions to route a signed AlertLark webhook into Slack, Discord, Google Sheets, n8n, Zapier, Make and Notion without writing custom code or losing the HMAC verification.

## Goals

- [ ] An authenticated user can open `GET /app/recipes` and see tested webhook recipes for Slack, Discord, Google Sheets, n8n, Zapier, Make and Notion.
- [ ] Each recipe shows the AlertLark webhook URL to paste, the signed payload envelope, the headers to verify, and step-by-step setup instructions.
- [ ] Recipes do not create monitors, rules, resources or deliveries, and do not send webhooks.

## Out of Scope

| Feature | Reason |
| --- | --- |
| Native Slack, Discord, Sheets, n8n, Zapier, Make or Notion integrations | MVP stays webhook-first; recipes are documentation |
| Editing or sending a webhook from the recipes page | Webhook test/replay already exists on the monitor page |
| Free-plan restrictions on reading recipes | Webhooks are included in all plans |
| Internationalization of recipe text | The app UI is English |

## Must never

| # | Must never | Criterion |
| --- | --- | --- |
| N1 | An unauthenticated user opens the recipes page | C7-01 |
| N2 | A recipe page leaks another user's webhook secret, monitor data or session data | C7-03 |
| N3 | A recipe creates, changes or sends a monitor, rule, event or delivery | C7-04 |
| N4 | A recipe claims a native integration, email alerting or a stored chat connection | C7-05, C7-06 |

## External behavior

None - the page only renders static documentation from server-side data.

## Assumptions & Open Questions

| Assumption / decision | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Route | `GET /app/recipes` | Matches `/app/playbooks`, `/app/feeds` and `/app/reports` | y - default técnico |
| Access | Any authenticated user | Webhooks are included in every plan | y - Q3 |
| Content | Static recipe list with setup steps, example URL, signed payload envelope, HMAC headers and verification notes | User chose guide + payload + signature | y - Q2 |
| Destinations | Slack, Discord, Google Sheets, n8n, Zapier, Make, Notion | Matches DIF-4 and the implementation plan | y - default técnico |
| No mutation | The page only renders HTML; no forms post to a recipe action | Keeps recipes documentation-only | y - default técnico |

**Open questions:** none - all resolved above.

## Answers

- Q1 ubicación: "Página privada /app/recipes (recomendado)" - criteria C7-01, C7-02
- Q2 contenido: "Guía + payload + firma (recomendado)" - criteria C7-05, C7-06
- Q3 planes: "Todos los autenticados (recomendado)" - criteria C7-01, C7-02

## User Stories

### P1: Webhook recipes for common destinations ⭐ MVP

**User Story**: As a user, I want tested webhook recipes for Slack, Discord, Google Sheets, n8n, Zapier, Make and Notion, so that I can receive AlertLark alerts in my own tools without native integrations.

**Why P1**: C7 closes the webhook distribution story from DIF-4 with documentation only and no infrastructure cost.

**Acceptance Criteria**:

1. **C7-01** WHEN an unauthenticated user requests `GET /app/recipes` THEN the system SHALL redirect to `/` (302) and SHALL NOT render recipe content.
2. **C7-02** WHEN an authenticated user requests `GET /app/recipes` THEN the system SHALL return 200 HTML listing recipes for Slack, Discord, Google Sheets, n8n, Zapier, Make and Notion.
3. **C7-03** WHEN the recipes page renders THEN it SHALL NOT include any user-specific webhook secret, monitor name, monitor URL, client label, cookie or session value.
4. **C7-04** WHEN the recipes page renders THEN it SHALL contain no form or POST action that creates, changes or sends a monitor, rule, event or delivery.
5. **C7-05** WHEN a recipe renders THEN it SHALL state that AlertLark sends a signed JSON webhook and SHALL list the headers `X-AlertLark-Signature`, `X-AlertLark-Timestamp`, `X-AlertLark-Event-Id` and `X-AlertLark-Delivery-Kind`.
6. **C7-06** WHEN a recipe renders THEN it SHALL include the `change.detected` payload fields `id`, `type`, `created_at`, `monitor.id`, `monitor.name`, `monitor.url`, `monitor.client_label`, `data.previous_hash`, `data.current_hash`, `data.diff`, `data.detected_at`, `data.verified_at`, `data.snapshot_id`, `data.expected` and `dashboard_url`, and SHALL state that there are no native chat or email integrations.
7. **C7-07** WHEN the recipes page renders THEN it SHALL link back to the dashboard and to monitor and webhook documentation.

**Independent Test**: Sign in, open `/app/recipes`, and confirm all seven destinations appear with the signed payload and HMAC headers; sign out and confirm a 302.

**Run C7**: `./node_modules/.bin/vitest run test/recipes.test.ts --reporter=verbose`
**Build**: `npm run typecheck && npm run lint && npm run format:check && npm test`

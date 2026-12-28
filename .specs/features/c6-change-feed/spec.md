# C6 Change Feed Specification

**Approved**: 2026-12-28 - user: "Workspace y cliente (recomendado); Starter y Pro (recomendado); Cambios verificados (recomendado); recomendado"

## Problem Statement

Agencies and developers need a no-email way to push verified changes to RSS readers, Slack RSS, scripts and agents. C6 adds tokenized Atom 1.0, RSS 2.0 and JSON Feed 1.1 feeds per workspace or client label, with revocable and expirable tokens and no native chat or email integration.

## Goals

- [ ] Starter and Pro users create feed tokens for the whole workspace or one client label, with 30-day, 90-day or no expiry.
- [ ] Public tokenized endpoints `/feeds/:token.atom`, `/feeds/:token.rss` and `/feeds/:token.json` serve recent verified changes with sanitized plain-text content.
- [ ] Revoked, expired, invalid or non-plan tokens return a generic 404; requests are rate limited.

## Out of Scope

| Feature | Reason |
| --- | --- |
| Health events (`monitor.degraded` / `monitor.recovered`) in feeds | User chose verified changes only (Q3) |
| Free plan feeds | User chose Starter and Pro only (Q2) |
| Editing a token after creation | Only list and revoke are needed; tokens are credentials |
| API REST v1 token management | User chose the `/app/feeds` page (Q4) |
| WebSub / push feeds | RSS readers poll; no third-party hub |
| Native Slack, Discord, Sheets or Notion integrations | C7 webhook recipes cover that later; no native integrations in MVP |

---

## Must never

| # | Must never | Criterion |
| --- | --- | --- |
| N1 | A user sees or revokes another user's tokens or another user's feed events | C6-01, C6-07, C6-09 |
| N2 | The raw feed token is stored in D1 or logged | C6-03 |
| N3 | Page content or monitor names break the XML or inject markup into a feed reader | C6-11 |
| N4 | A revoked, expired, invalid or non-plan token serves feed data | C6-05, C6-07, C6-13 |
| N5 | A Free user creates or consumes a feed token | C6-02, C6-05, C6-13, C6-15 |
| N6 | A change suppressed by clustering appears in a feed | C6-09 |

## External behavior

None - no third party is touched; feeds are passive HTTP responses served from D1.

## Assumptions & Open Questions

| Assumption / decision | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Feed formats and content type | Atom 1.0 (`application/atom+xml; charset=utf-8`), RSS 2.0 (`application/rss+xml; charset=utf-8`) and JSON Feed 1.1 (`application/feed+json; charset=utf-8`); plain text in escapes/content_text | User chose the recommended Atom/RSS/JSON option (Q4) | y - Q4 |
| Maximum items per feed | 50 most recent verified changes | Bounded response size and D1 work | y - default técnico |
| Expiry choices | 30 days, 90 days (default) or never | UI choice; 90 matches the Evidence Report maximum, never supports permanent readers | y - default técnico |
| Active token cap | 20 active tokens per user | Anti-abuse and bounded table growth | y - default técnico |
| Token display | Full URL shown once at creation; D1 stores only the SHA-256 hash; the list shows metadata only | Same pattern as API keys and Evidence Report tokens | y - default técnico |
| Client label filter | Optional exact match on `monitors.client_label` (trimmed); empty means all workspace monitors | User chose workspace and client scope (Q1) | y - Q1 |
| Retention | Only events still stored in D1 are served; plan retention applies | The daily purge already removes old events | y - default técnico |
| Expected changes | Included and marked with an `expected` marker and a ` (expected)` title suffix | User chose verified changes (Q3); C5 records maintenance changes without hiding them | y - Q3 |
| Rate limit | 60 requests per minute per client IP using the existing D1 limiter; 429 with `Retry-After` | Same limit as API v1; protects the public endpoint | y - default técnico |
| Plan downgrade | Expiring or downgrading to Free revokes active feed tokens, like Evidence Reports; feed requests also require the owner to be Starter or Pro | Consistent with existing plan enforcement | y - default técnico |
| Feed item link | The monitored page URL | Useful in RSS readers; no account PII | y - default técnico |
| Unknown extension or format | Generic 404 | Does not reveal token or format details | y - default técnico |

**Open questions:** none - all resolved or logged above.

## Answers

- Q1 alcance del feed: "Workspace y cliente (recomendado)" - criteria C6-03, C6-09 / Assumptions
- Q2 planes: "Starter y Pro (recomendado)" - criteria C6-02, C6-05, C6-08, C6-13, C6-15
- Q3 eventos: "Cambios verificados (recomendado)" - criteria C6-09, C6-10
- Q4 gestión y formatos: "recomendado" - criteria C6-01, C6-03, C6-08, C6-11, C6-14

## User Stories

### P1: Tokenized change feeds for workspaces and clients ⭐ MVP

**User Story**: As an agency owner or developer, I want a tokenized Atom/RSS/JSON feed of verified changes for my workspace or a client, so that my RSS reader, scripts or Slack RSS can follow changes without email.

**Why P1**: Core of C6 and the no-email distribution channel approved in DIF-4.

**Acceptance Criteria**:

1. **C6-01** WHEN an authenticated user opens `GET /app/feeds` THEN the system SHALL list only that user's feed tokens with label, client label scope, status (active, expired or revoked), created date, expiration date and last access date.
2. **C6-02** WHILE the authenticated user is on the Free plan, when the user opens `GET /app/feeds` the system SHALL show no create form and SHALL state that Change Feed requires Starter or Pro.
3. **C6-03** WHEN an authenticated Starter or Pro user submits the create-feed form with an optional label, optional client label and expiry choice (30 days, 90 days or never) THEN the system SHALL create a feed token with a random 256-bit bearer value, store only its SHA-256 hash, and show the full `/feeds/<token>.atom`, `/feeds/<token>.rss` and `/feeds/<token>.json` URLs once in the response.
4. **C6-04** IF a label or client label is longer than 100 characters, or the expiry is not 30 days, 90 days or never, THEN the system SHALL return 400 and SHALL NOT create a token.
5. **C6-05** IF a Free user posts the create-feed form or a Starter/Pro user already has 20 active tokens THEN the system SHALL return 403 for Free or 400 for the cap and SHALL NOT create a token.
6. **C6-06** IF an unauthenticated user calls `GET /app/feeds` or posts to it THEN the system SHALL redirect to `/` (302) and SHALL NOT create a token.
7. **C6-07** WHEN a user revokes one of their own active feed tokens via `POST /app/feeds/:id/revoke` THEN the system SHALL set `revoked_at`, SHALL redirect to `/app/feeds`, and subsequent feed requests with that token SHALL return 404.
8. **C6-08** WHEN anyone requests `GET /feeds/:token.atom`, `GET /feeds/:token.rss` or `GET /feeds/:token.json` with an active, unexpired token whose owner is Starter or Pro THEN the system SHALL return 200 with Atom 1.0 XML, RSS 2.0 XML or JSON Feed 1.1 and the matching content type.
9. **C6-09** The feed SHALL contain up to 50 most recent `change.detected` events for the token owner's monitors, newest first, excluding `suppressed = 1` events, and filtered to `monitors.client_label = token.client_label` when the token has a client label.
10. **C6-10** WHEN a feed event has `expected = 1` THEN the feed item SHALL include an `expected` marker (`<category term="expected"/>` in Atom, `<category>expected</category>` in RSS, `_alertlark.expected = true` in JSON Feed) and the item title SHALL end with ` (expected)`.
11. **C6-11** WHEN monitor names, client labels, URLs or diffs contain XML/HTML special characters or invalid XML control characters THEN XML feeds SHALL escape them or omit invalid control characters, and JSON Feed SHALL emit them only as plain-text fields (`title`, `content_text`), never raw HTML.
12. **C6-12** The feed response SHALL include `Cache-Control: no-store`, `X-Robots-Tag: noindex, nofollow` and `Referrer-Policy: no-referrer`.
13. **C6-13** IF the token is missing, malformed, expired, revoked or unknown, or its owner is not Starter/Pro, or the format extension is unsupported THEN the system SHALL return a generic 404 with no feed data.
14. **C6-14** WHEN requests to `/feeds/*` from one IP exceed 60 per minute THEN the system SHALL return 429 with a positive `Retry-After` header and SHALL NOT return feed data.
15. **C6-15** WHEN a Starter or Pro user's plan expires or downgrades to Free THEN the system SHALL revoke that user's active feed tokens.

**Independent Test**: Create a feed token as a Starter user, fetch `/feeds/<token>.rss` and see a verified change, revoke the token and confirm 404; confirm a Free user cannot create one.

---

## Differences from the source

None.

## Sources

- docs/plans/alertlark-implementation-plan-2026-12-27.md (slice C6, DIF-4)
- docs/research/alertlark-differentiation-deep-research-2026-12-27.md (DIF-4 Change Feed)
- blueprint/PRD.md (FR-5, plans and retention)
- blueprint/SCHEMA.md (events, monitors, evidence token pattern)

**Run C6**: `./node_modules/.bin/vitest run test/change-feed.test.ts --reporter=verbose`
**Build**: `npm run typecheck && npm run lint && npm run format:check && npm test`

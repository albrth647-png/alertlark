# Phase 1 Auth Specification

**Approved**: 2026-12-24 - user: "lo apruebo"

## Problem Statement

Phase 1 needs identity before any user can create monitors, receive webhooks or open the dashboard. AlertLark logs users in only with GitHub OAuth. The product must turn a GitHub identity into an AlertLark session, protect `/app`, and keep the beta closed to invited emails.

## Goals

- [ ] A GitHub user completes OAuth and reaches `/app` with a 14-day session.
- [ ] Invalid state, failed GitHub calls and non-allowlisted emails leave no user row and no session.
- [ ] Every criterion below is proven by a test named after its requirement ID.

## Out of Scope

| Feature | Reason |
| --- | --- |
| API keys and REST API v1 | Next Phase 1 feature (`phase1-monitors` / API). |
| Monitors, checker, scheduler and webhooks | Later Phase 1 features. |
| Magic link, email/password and email sending | Phase 5 per `blueprint/PRD.md`. |
| Admin login and `/admin` | Later Phase 1 feature. |
| Account deletion and settings | Later feature; not in FR-1. |
| OAuth providers other than GitHub | Rejected in `blueprint/MEMORY.md`. |

---

## Must never

| # | Must never | Criterion |
| --- | --- | --- |
| N1 | The callback creates a user or session when the OAuth state is missing, reused or mismatched. | AUTH-04 |
| N2 | A non-allowlisted email enters the beta or gets a session while `BETA_MODE=true`. | AUTH-07 |
| N3 | Session tokens, OAuth codes, access tokens, cookies or full emails appear in logs. | AUTH-13 |
| N4 | A logged-out or unknown session token still opens `/app`. | AUTH-11 |

## External behavior

| Behavior relied on | Verified by | Evidence |
| --- | --- | --- |
| GitHub authorize endpoint accepts `client_id`, `redirect_uri`, `scope` and `state` query parameters and redirects to the callback with `code` and `state`. | doc | https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps (2026-12-24) |
| Token exchange at `https://github.com/login/oauth/access_token` with `Accept: application/json` returns a JSON body with `access_token`. | doc | https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps#web-application-flow (2026-12-24) |
| `GET https://api.github.com/user` with a Bearer token returns `id`, `login` and `email` (email may be null). | doc | https://docs.github.com/en/rest/users/users#get-the-authenticated-user (2026-12-24) |
| `GET https://api.github.com/user/emails` with `user:email` scope returns emails with `email`, `primary` and `verified` flags. | doc | https://docs.github.com/en/rest/users/emails#list-email-addresses-for-the-authenticated-user (2026-12-24) |
| Scopes `read:user` and `user:email` grant profile and email reads only. | doc | https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/scopes-for-oauth-apps (2026-12-24) |

## Assumptions & Open Questions

No independent assumptions. Every behavior is fixed by a criterion or by the Sources below.

**Open questions:** none - all resolved from the blueprint sources.

## Answers

- none - no question was asked

## User Stories

### P1: GitHub sign-in reaches the private dashboard ⭐ MVP

**User Story**: As an invited beta user, I want to sign in with GitHub and reach my dashboard so that I can start creating monitors.

**Why P1**: Without an identity, no other Phase 1 feature can authorize or isolate data.

**Acceptance Criteria**:

1. **AUTH-01** WHEN an unauthenticated visitor requests `GET /app` THEN the system SHALL redirect to `/` with status 302 and SHALL NOT create a session.
2. **AUTH-02** WHEN a visitor requests `GET /auth/github` THEN the system SHALL redirect to GitHub's authorize URL with the configured client id, the callback URL, scopes `read:user user:email` and a single-use random `state`, and SHALL set a temporary `HttpOnly`, `Secure`, `SameSite=Lax` state cookie that expires in 10 minutes.
3. **AUTH-03** WHEN GitHub redirects to `/auth/github/callback` with a valid `state` and an authorization `code` THEN the system SHALL exchange the code for a GitHub token, read the GitHub user id, login and primary verified email, upsert the user in D1, create a random 256-bit session token, store only its SHA-256 hash in `sessions` with a 14-day expiry, set the session cookie with `HttpOnly`, `Secure` and `SameSite=Lax`, and redirect to `/app`.
4. **AUTH-04** IF the callback has a missing, reused or mismatched `state`, or GitHub returns an error THEN the system SHALL return status 400 and SHALL NOT create a user, session or session cookie.
5. **AUTH-05** IF the GitHub token exchange or profile request fails THEN the system SHALL return status 502 with a generic error page and SHALL NOT create a user, session or session cookie.
6. **AUTH-06** IF the GitHub profile has no verified primary email THEN the system SHALL return status 403 with a message that a verified GitHub email is required and SHALL NOT create a user or session.
7. **AUTH-07** WHILE `BETA_MODE=true`, WHEN GitHub sign-in succeeds for an email not present in `BETA_ALLOWLIST` THEN the system SHALL return status 403 with a private-beta message and SHALL NOT create a user row or session.
8. **AUTH-08** IF `BETA_MODE=true` and `BETA_ALLOWLIST` is empty or unset THEN the system SHALL reject every GitHub sign-in with status 403 and SHALL NOT create a user row or session.
9. **AUTH-09** WHEN an authenticated user requests `GET /app` THEN the system SHALL return status 200 with a dashboard shell that shows the user's GitHub login and a `Sign out` control.
10. **AUTH-10** WHEN an authenticated user submits `POST /auth/logout` THEN the system SHALL revoke the current session in D1, clear the session cookie and redirect to `/`.
11. **AUTH-11** IF a request to `GET /app` carries a missing, unknown, expired or revoked session cookie THEN the system SHALL redirect to `/` with status 302.
12. **AUTH-12** WHEN a user with an existing `github_id` signs in again THEN the system SHALL update that user's `github_login`, `email` and `updated_at` and SHALL NOT create a duplicate user row.
13. **AUTH-13** The system SHALL store session tokens only as SHA-256 hashes and SHALL NOT log OAuth codes, access tokens, session tokens, cookies or full email addresses.
14. **AUTH-14** WHEN a visitor views `/` THEN the page SHALL link `Start with GitHub` to `/auth/github` and SHALL NOT render the disabled "beta soon" control.

**Independent Test**: Start the Worker with test bindings, complete the mocked GitHub callback, see `/app` with the GitHub login and `Sign out`, submit `Sign out`, and confirm `/app` redirects to `/`.

---

**Run auth**: `npx vitest run test/auth.test.ts --reporter=verbose 2>&1`
**Build**: `npm run typecheck; npm run lint; npm run format:check; npm test`

## Differences from the source

No binding source; no differences.

## Sources

- `blueprint/PRD.md` FR-1 (login, state, session cookie, logout) and FR-10 (GitHub OAuth entry on the landing).
- `blueprint/ARCHITECTURE.md` "Secuencia de ejecución: login OAuth".
- `blueprint/SECURITY.md` "Autenticación y autorización" (state anti-CSRF, 256-bit token, 14-day session, hashed storage).
- `blueprint/TRD.md` "Rollout" (`BETA_MODE=true` with `BETA_ALLOWLIST`).
- `blueprint/MODULES.md` module `auth` (public interface).
- `blueprint/DESIGN.md` screens and states (dashboard shell).

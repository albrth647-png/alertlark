# STATE

## Decisions

### AD-001
- **Decision**: Auth uses GitHub OAuth with server-side sessions hashed in D1, HttpOnly cookies, and no password or external auth provider.
- **Reason**: The target users already use GitHub. This avoids email sending and password hashing in the free Workers CPU budget.
- **Trade-off**: Users without GitHub cannot sign in during the MVP.
- **Scope**: All Phase 1 auth, dashboard, API and tests.
- **Date**: 2026-12-24
- **Status**: active

## Testing

> From `AGENTS.md`, `blueprint/RULES.md`, `package.json`, `vitest.config.ts` and `test/landing.test.ts` (2026-12-24).

| Code layer | Test type | Depth | Location | Command |
| --- | --- | --- | --- | --- |
| Routes + D1 (Workers) | integration | happy, edge and error paths for each requirement ID | `test/*.test.ts` | `npx vitest run test/<file>.test.ts --reporter=verbose` |
| Domain helpers | unit | all branches; one test per requirement ID | `test/*.test.ts` | same |
| SQL migrations | via integration | applied by the Vitest Workers setup before tests | `migrations/*.sql` | same |
| Config / CI | build gate only | typecheck, lint, format, full suite | - | `npm run typecheck; npm run lint; npm run format:check; npm test` |

## Handoff

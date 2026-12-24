# STATE

## Decisions

### AD-001
- **Decision**: Auth uses GitHub OAuth with server-side sessions hashed in D1, HttpOnly cookies, and no password or external auth provider.
- **Reason**: The target users already use GitHub. This avoids email sending and password hashing in the free Workers CPU budget.
- **Trade-off**: Users without GitHub cannot sign in during the MVP.
- **Scope**: All Phase 1 auth, dashboard, API and tests.
- **Date**: 2026-12-24
- **Status**: active

### AD-002
- **Decision**: Webhooks use the `WebhookEvent` envelope from `blueprint/SCHEMA.md` with HMAC-SHA256 over `${timestamp}.${rawBody}`, per-attempt deliveries in `webhook_deliveries` with `dlv_` IDs, retries with 1 min / 5 min backoff up to 3 attempts, replay preserving `event_id`, test deliveries with `kind='test'`, and secret rotation with a 24 h dual-signature grace window.
- **Reason**: FR-5 and M5 require an auditable, secure webhook experience.
- **Trade-off**: Events store delivery detail separately from immutable payload fields (`details` JSON).
- **Scope**: `src/modules/notifier/webhooks.ts`, checker events, API and dashboard actions.
- **Date**: 2026-12-24
- **Status**: active

### AD-003
- **Decision**: Extraction uses HTMLRewriter depth tracking over `script`, `style`, `noscript` and `template` to exclude non-content text, and diffs are sentence-segment diffs (`computeDiff`) bounded to 4000 characters.
- **Reason**: FR-4 requires legible diffs and clean extraction without a headless browser.
- **Trade-off**: Content is normalized to a single line, so diffs operate on sentence-like segments rather than raw lines.
- **Scope**: `src/modules/checker/fetch.ts`, `src/modules/checker/diff.ts`.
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

- **2026-12-24:** Fase 1 completa en local y desplegada en remoto: `phase1-auth` (18), `phase1-monitors` (17), `phase1-api` (12), `phase1-checker` (19) y `phase1-webhook-dx` (16) + landing (12) = **94 tests en verde**. Migraciones `0002`/`0003` aplicadas en D1 remota y Worker https://alertlark.relvidra.workers.dev con health OK.
- **2026-12-24:** Fase 2 avanzada en local: `phase2-noise-guard` (16), `phase2-feedback` (6) y `phase2-evidence` (11) + Fase 1 (82) + landing (12) = **127 tests en verde**. Evidence Report añade rutas `/app/reports`, `/r/:token` y API `/api/v1/reports`. Gates verdes: typecheck, lint, format, 127 tests y `wrangler deploy --dry-run`. `PAYMENTS_ENABLED` sigue en `false`. Pendiente: billing PayGate.to, playbooks, landing/accesibilidad y onboarding de 5 beta. Sin push ni deploy de esta pasada.
- **2026-12-24:** Fase 2 avanzada en local: `phase2-billing` (9) añadido. Total **136 tests en verde**. Billing manual PayGate.to, purga diaria y playbooks incluidos. `PAYMENTS_ENABLED` sigue en `false`. Gates verdes: typecheck, lint, format, 136 tests y `wrangler deploy --dry-run`. Pendiente: landing/accesibilidad y onboarding de 5 beta. Sin push ni deploy de esta pasada.
- **2026-12-24:** Fase 2 completada en local: páginas legales, `/app/settings`, eliminación de cuenta, auditoría, callback RSA de PayGate y admin con diagnóstico, landing/sample actualizados y playbooks. Total **181 tests en verde en 15 archivos** (incluye Fase 3 en local: SSRF, ReDoS, logs con request-id, migración `0004` de inmutabilidad, webhook revalidado, latencia/load). Gates verdes: typecheck, lint, format, tests y `wrangler deploy --dry-run`. Pendiente aplicar `0004` en remoto, subir secretos, deploy, activar flows legales/pago real, onboarding beta y prueba de rollback. `PAYMENTS_ENABLED` sigue en `false`.

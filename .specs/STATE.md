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

### AD-004
- **Decision**: PayGate billing activates and extends plans automatically from a signed GET callback; no manual admin activation exists. Checkout uses the dedicated PayGate API endpoint through a separate Worker proxy (`alertlark-paygate`); card settlement tolerance is 60% of the USD order total; `tx_hash` is globally unique; `payment-status.php` is only a throttled fallback; renewals are prepaid 30-day periods because PayGate has no stored-card recurring charge.
- **Reason**: The founder required payments and subscriptions to be fully automatic with zero manual founder intervention, aligned with official PayGate docs/SDK.
- **Trade-off**: Customers must initiate a new payment each 30-day period; no automatic card-on-file renewal. A 60% settlement threshold accepts card-fee netting as documented, reducing margin but avoiding false rejections.
- **Scope**: `src/modules/billing/*`, `src/modules/web/billing.ts`, `src/modules/web/admin.ts`, `src/app.ts`, `paygate-worker/*`, `migrations/0005_automatic_billing.sql`, tests `BILL-01..21`, `ADMIN-05`, proxy tests.
- **Date**: 2026-12-25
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
- **2026-12-25:** Billing automático PayGate.to completado en local y desplegado: Worker proxy `alertlark-paygate`, callback GET firmado RSA fail-closed, activación/extensión automática de 30 días, regla de tolerancia 60% para tarjeta, `tx_hash` único (`0005`), reconciliación limitada con `payment-status.php`, admin de solo lectura y copy legal/landing actualizado. Total **189 tests en verde en 16 archivos**; typecheck, lint, format y dry-runs de ambos Workers en verde. Backup D1 y migración `0005` aplicados en remoto; secreto `PAYGATE_API_ENDPOINT` subido a `alertlark-paygate`; ambos Workers desplegados y verificados (`/health` 200, legal 200, callback sin firma 403, auth redirect correcta). `PAYMENTS_ENABLED` sigue en `false`. Secretos de GitHub Actions, Worker y OAuth env verificados el 2026-12-25; callback URL de OAuth App pendiente de confirmación en GitHub, pago real de prueba y axe en navegador pendientes.
- **2026-12-25:** Remediación P1/P2 desplegada (commit `6bdf114`, Worker version `31fa9c52-3f2b-4cb7-9277-2cd8dbf1f651`; 194 tests en ese momento) y P3 implementada en local sin commit ni deploy: preview SSR del texto filtrado y flujo “Ignore this change” en el detalle del monitor (`POST /app/monitors/:id/ignore/preview`, `POST /app/monitors/:id/ignore`, `POST /app/monitors/:id/rules/preview`), validación compartida `assertRuleCanBeCreated`, CSRF y aislamiento por `user_id`, confirmación con recálculo P2 y aviso “Rule saved. Baseline adjusted without an alert.”, tests `P3-01..07` en `test/noise-guard.test.ts`, total **201 tests en ese momento en 16 archivos**; typecheck, lint, format check y dry-runs de ambos Workers en verde. Pendiente aprobación para commit/push/deploy.
- **2026-12-25:** Remediación P4/P5 implementada en local (el fundador rectificó que el alcance era P4 y P5 en lugar de P4 y P6): P4 limita el título de Evidence Reports a 120 caracteres y valida `period_start` contra `limits.retentionDays` (Starter 90/Pro 365 días) con `period_out_of_retention` (API y web 422), formulario `maxlength="120"` y regresión de periodo invertido `invalid_report` (`P4-01..04`); P5 deja `al_live_` como único prefijo emitido y aceptado y rechaza `al_test_` con 401 sin actualizar `last_used_at` (`P5-01`), con PRD FR-7, SCHEMA, SECURITY y MODULES alineados. Total **206 tests en ese momento en 16 archivos**; typecheck, lint, format check y dry-runs de ambos Workers en verde.
- **2026-12-25:** Remediación P6/P7 implementada en local: P6 corrige la firma de webhooks para usar `X-AlertLark-Signature-Previous` solo dentro de la gracia y añade `cleanupExpiredWebhookSecrets` ejecutada en cada tick de `runScheduledTick` para poner ambas columnas del secreto anterior en `NULL` al vencer, sin tocar secretos vigentes ni monitores sin rotación (`P6-01..02`); P7 elige la opción A y alinea `blueprint/SCHEMA.md` y `/privacy` a “90 días desde el alta o solicitud de borrado”, mantiene la purga de waitlist de 90 días comentada con la política y conserva la eliminación por cuenta (`P7-01` y `BILL-10`). Total **209 tests en verde en 16 archivos**; typecheck, lint, format check y dry-runs de ambos Workers en verde. P3–P7 quedan aprobados para commit y push en `master`; deploy pendiente.

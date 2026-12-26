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
- **Decision**: Webhooks use the `WebhookEvent` envelope from `blueprint/SCHEMA.md` with HMAC-SHA256 over `${timestamp}.${rawBody}`, per-attempt deliveries in `webhook_deliveries` with `dlv_` IDs, retries with configurable exponential backoff and deterministic jitter (per-monitor `webhook_max_attempts` 1–3 default 3 and `webhook_retry_base_seconds` 10–3600 s default 60, backoff `base × 2^(attempt-1) × factor` with factor in [0.5, 1], cap 6 h; amended by AD-005), replay preserving `event_id`, test deliveries with `kind='test'`, and secret rotation with a 24 h dual-signature grace window.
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

### AD-005
- **Decision**: Phase-2 code hardening uses a D1 fixed-window rate limiter (`rate_limits`, key hashed with SHA-256, cleanup in cron tick), a PayGate RSA keyring with an optional previous key (fail-closed on incomplete config or unknown `kid`), and per-monitor configurable webhook retries (hard cap 3 attempts, exponential backoff with deterministic jitter, cap 6 h).
- **Reason**: Close abuse/rotation/retry gaps found in code without adding paid infrastructure or breaking existing event rows (CHECK `attempts BETWEEN 0 AND 3`).
- **Trade-off**: Admin login rate limit remains in-memory; webhook attempt cap cannot exceed 3 without rebuilding `events`; fixed windows can allow a burst across a window boundary.
- **Scope**: `src/modules/shared/rate-limit.ts`, `src/modules/billing/paygate.ts`, `src/modules/notifier/webhooks.ts`, waitlist/auth/billing/API/checker hooks, `migrations/0006_rate_limits.sql`, `migrations/0007_webhook_retry_settings.sql`, tests `RL-01..06`, `PGKEY-01..03`, `RT-01..05`.
- **Date**: 2026-12-25
- **Status**: active

### AD-006
- **Decision**: Phase-3 code quality is enforced by a route contract test (`ROUTE-01`) that compares `createApp().routes` with the “Contrato de rutas HTTP” table in `blueprint/MODULES.md`; a local-only D1 restore drill (`scripts/d1-restore-drill.sh`) and worker inspection/rollback helper (`scripts/worker-rollback.sh`); CI gates `npm audit --omit=dev --audit-level=high` and script syntax; frontend navigation is verified with the installed Lightpanda 1.0.8 via `scripts/lightpanda-nav-check.sh` and `scripts/lightpanda-click-nav.mjs`.
- **Reason**: Prevent route/documentation drift, make restore and rollback repeatable without touching production, and verify the full frontend (public, authenticated, admin and public report) in a real DOM/JS engine without adding Chromium or paid infrastructure.
- **Trade-off**: Lightpanda checks are local/manual (not in CI because the binary is not on the standard runner); real rollback and production restore require explicit founder action; `color-contrast` in jsdom remains disabled and visual contrast is still part of P12 human QA.
- **Scope**: `test/route-contract.test.ts`, `blueprint/MODULES.md`, `scripts/{d1-restore-drill.sh,worker-rollback.sh,lightpanda-nav-check.sh,lightpanda-click-nav.mjs}`, `.github/workflows/ci.yml`, `test/e2e-flows.test.ts` (`E2E-03..08`), `test/rate-limit.test.ts` (`RL-07`).
- **Date**: 2026-12-25
- **Status**: active

### AD-007
- **Decision**: `PAYMENTS_ENABLED` is set to `true` in `wrangler.toml` and deployed to production by explicit instruction of the founder on 2026-12-25, overriding the earlier gate that kept it `false` until P10/P11 evidence.
- **Reason**: The founder asked to activate real payments now and to get a dashboard test guide.
- **Trade-off**: Any authenticated beta user can now create orders and pay real money with PayGate.to. P10 (legal/fiscal review) and P11 (real test payment) remain pending and are not marked complete. `PAYMENTS_ENABLED=false` + redeploy is the kill switch; if PayGate config is invalid, checkout returns 503 and unsigned callbacks still return 403.
- **Scope**: `wrangler.toml`, docs/status updates in README/AGENTS/blueprint/phase READMEs/plans/STATE/MEMORY.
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
- **2026-12-25:** Remediación P1/P2 desplegada (commit `6bdf114`, Worker version `31fa9c52-3f2b-4cb7-9277-2cd8dbf1f651`; 194 tests en ese momento): correo `sopothlark@gmail.com` verificado en producción y FR-17 recalcula el baseline desde `candidate_raw_content` al ignorar un candidato pendiente sin emitir `change.detected`.
- **2026-12-25:** Remediación P3–P7 implementada, commiteada y desplegada (commit `fa0d6ee` en `master`; desplegado y verificado en producción el 2026-12-25): P3 Noise Guard web con preview SSR y “Ignore this change” (`POST /app/monitors/:id/ignore/preview`, `POST /app/monitors/:id/ignore`, `POST /app/monitors/:id/rules/preview`) con validación compartida `assertRuleCanBeCreated`, CSRF y aislamiento por `user_id`, y aviso “Rule saved. Baseline adjusted without an alert.” (`P3-01..07`); P4 límite de 120 caracteres y `period_out_of_retention` contra `limits.retentionDays` (Starter 90/Pro 365 días, API/web 422) con regresión de periodo invertido `invalid_report` (`P4-01..04`); P5 solo `al_live_` emitido y aceptado, `al_test_` rechazado con 401 sin actualizar `last_used_at` (`P5-01`), con PRD FR-7, SCHEMA, SECURITY y MODULES alineados; P6 firma doble solo dentro de la gracia de 24 h y `cleanupExpiredWebhookSecrets` en cada tick de `runScheduledTick` poniendo ambas columnas del secreto anterior en `NULL` al vencer sin tocar secretos vigentes ni monitores sin rotación (`P6-01..02`); P7 alinea `blueprint/SCHEMA.md` y `/privacy` a “90 días desde el alta o solicitud de borrado” y mantiene la purga y eliminación por cuenta (`P7-01`, `BILL-10`). Total **16 archivos, 209 tests en verde**; typecheck, lint, format check y dry-runs de ambos Workers en verde. `PAYMENTS_ENABLED=false`; sin migraciones nuevas.
- **2026-12-26:** Conectores C3–C4 WIP en rama `feat/connectors`: OAuth real, feature gates, límites, lifecycle, validación de monitores conectados y SSRF en custom adapters. `CONNECTORS_ENABLED=false`; migración `0008` no aplicada en D1 remota. Checks verdes (29 archivos de test, 291 tests: 281 + 10 a11y).
- **2026-12-25:** Remediación P8 completada: barrido documental de `phase0/README.md`, `phase1/README.md`, `phase2/README.md`, `phase3/README.md`, `.specs/features/phase2-billing/tasks.md`, `blueprint/{TRD,ARCHITECTURE,MODULES,RULES,SCHEMA,SECURITY,PHASES,MEMORY}.md`, `docs/plans/{alertlark-completeness-plan,alertlark-priority-roadmap,alertlark-remediation-plan}.md`, `AGENTS.md`, `README.md` y este `STATE.md`; flags reales (`PAYMENTS_ENABLED=false`, `EVIDENCE_REPORTS_ENABLED=true`), CI/CD real (`master`, checks + backups + deploy de ambos Workers, migraciones manuales), módulos/funciones reales (sin `scheduler` separado, `validatePublicUrl`, `runScheduledTick`) y conteos reales (16 archivos, 209 tests). `npm run format:check`, typecheck, lint, tests y dry-runs en verde; commit, push y deploy en `master` el 2026-12-25.
- **2026-12-25:** Fase 1 del plan de corrección de código (solo código) completada: `test/a11y/pages.test.ts` con `axe-core` + `jsdom` en Node (9 tests, NFR-4; `color-contrast` desactivado por falta de layout y pendiente de navegador real) y `test/e2e-flows.test.ts` (`E2E-01`/`E2E-02`, smoke HTTP de páginas públicas y recorrido monitor → alerta → Evidence Report → revocación); renderers puros exportados en `legal.ts` (`renderLegalPage`, `renderTermsPage`, `renderPrivacyPage`, `renderRefundPolicyPage`) y `reports.ts` (`renderPublicReport`); `npm test` ejecuta Workers (`test:workers`) y axe en Node (`test:a11y`); timeouts explícitos de 30 s en `test/performance.test.ts` para evitar falsos fallos bajo carga paralela. Suite: **18 archivos, 220 tests en verde** (17/211 Workers + 1/9 axe); typecheck, lint, format check y dry-runs en verde. Sin migraciones ni cambios de comportamiento.
- **2026-12-25:** Fase 2 del plan de corrección de código (solo código) completada: rate limiting distribuido en D1 (`migrations/0006_rate_limits.sql`, `shared/rate-limit.ts`, clave SHA-256 sin IP ni user id en claro, 429 + `Retry-After` + `RateLimit-*`, límites waitlist 10/10 min, login 20/10 min, órdenes 8/10 min, API 60/min, limpieza en tick, tests `RL-01..06`); keyring PayGate con clave anterior opcional fail-closed (`PAYGATE_PUBLIC_KEY_PREVIOUS`/`PAYGATE_PUBLIC_KEY_ID_PREVIOUS`, `verifyPayGateSignatureWithKeyring`, tests `PGKEY-01..03`); reintentos de webhook configurables por monitor (`migrations/0007_webhook_retry_settings.sql`, `webhook_max_attempts` 1–3 default 3, `webhook_retry_base_seconds` 10–3600 default 60, backoff exponencial + jitter determinista, tope 6 h, `webhookRetryDelayMs`, tests `RT-01..05`). Suite: **20 archivos, 234 tests en verde** (19/225 Workers + 1/9 axe); typecheck, lint, format check y dry-runs en verde. Migraciones `0006`/`0007` aplicadas en D1 remota tras backup `backups/alertlark-pre-0006-20261225T133331Z.sql`; commits `9d3a60a`, `8d697a4`, `5206616` y commit de docs; push y deploy en `master` el 2026-12-25. Fase 3 del plan de corrección de código pendiente. El limitador del login admin sigue en memoria y el tope de 3 intentos de webhook no se amplió por el CHECK de `events`.
- **2026-12-25:** Fase 3 del plan de corrección de código completada y verificación con Lightpanda: `test/route-contract.test.ts` (`ROUTE-01`) valida 77 rutas registradas en `src/app.ts` contra la tabla de `blueprint/MODULES.md`; `scripts/d1-restore-drill.sh` restauró en D1 local el export `backups/alertlark-pre-0006-20261225T133331Z.sql` y comparó 17 tablas + 6 hashes SHA-256 críticos (OK, restore ~10,5 s, sin producción); `scripts/worker-rollback.sh` listó deployments y `/health` 200 en modo lectura; `scripts/lightpanda-nav-check.sh` con Lightpanda 1.0.8 verificó 10/10 rutas públicas en producción y 9/9 autenticadas locales (dashboard, nuevo monitor, detalle de monitor, reportes, billing, playbooks, settings, admin y reporte público); `scripts/lightpanda-click-nav.mjs` verificó con clics reales 8 pasos públicos y 13 pasos autenticados (lands → sample → legales → admin login; dashboard → nuevo monitor → detalle → reportes → billing → playbooks → settings → admin → logout → landing) sin fallos. Suite: **21 archivos, 242 tests en verde** (19/232 Workers + 2/10 Node); typecheck, lint, format check, `npm audit --omit=dev --audit-level=high` (0 vulnerabilidades) y dry-runs en verde. `RL-07` y `E2E-03..08` cubren huecos de fases 1–2. Commit, push, CI y deploy el 2026-12-25.
- **2026-12-25:** `PAYMENTS_ENABLED=true` activado en `wrangler.toml` por instrucción explícita del fundador, documentación de estado actualizada, commit, push y deploy de ambos Workers el 2026-12-25. El pago real de prueba y la revisión legal/fiscal (P10/P11) siguen pendientes sin evidencia y no se marcan como completados. Guía de prueba del dashboard entregada en la respuesta.
- **2026-12-25:** P9 (validación humana de Fase 0) **bloqueado / no ejecutado**: `phase0/outreach-tracker.csv` tiene 50 filas sin registrar, `phase0/interviews.md` no tiene entrevistas, no hay samples entregados, compromisos de piloto/pre-venta, pago real de prueba ni decisión escrita de avanzar/ajustar/abandonar. No se inventan datos; P9–P13 siguen pendientes y `PAYMENTS_ENABLED=true` desde la decisión del fundador del 2026-12-25 sin que P9–P11 se marquen como completados.

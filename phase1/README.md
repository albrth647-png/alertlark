# Fase 1 — Estado, verificación y pendientes

> **Actualizado el 2026-12-25** (nota de estado 2026-12-28: C1–C5 desplegados en producción el 2026-12-28 con migraciones `0008`–`0013` aplicadas, 12 decisiones de diseño aprobadas y P9 diferida con trigger; ver `blueprint/MEMORY.md`). Fase 1 está implementada, probada, commiteada y desplegada en `master`. La rama de trabajo y de CI es `master`; las migraciones `0001`–`0013` están aplicadas en D1 remota y los Workers `alertlark` y `alertlark-paygate` están desplegados (Fase 2 del plan de corrección de código completada y desplegada el 2026-12-25). La Fase 0 sigue activa en paralelo; la validación humana (P9) está **diferida** por decisión del fundador (2026-12-27), con trigger aprobado el 2026-12-28 (se reanuda cuando el prototipo de agente/conectores y C6–C18 estén mínimamente listos, y siempre antes del registro público o de escalar planes; coordinada con P11); no bloquea la implementación hasta ese trigger.

## Resumen

Fase 1 tiene cinco features implementadas, probadas, commiteadas y desplegadas:

| Feature             | Tests actuales                                                         | Qué cubre                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ------------------- | ---------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `phase1-auth`       | 18 verdes (`test/auth.test.ts`)                                        | GitHub OAuth, estado OAuth de un solo uso hasheado, sesión de 14 días con token hasheado y cookie `HttpOnly`/`Secure`/`SameSite=Lax`, logout con revocación, puerta beta `BETA_MODE=true` con `BETA_ALLOWLIST`, enlace de la landing a `/auth/github`.                                                                                                                                                                                                                                                         |
| `phase1-monitors`   | 17 verdes (`test/monitors.test.ts`)                                    | CRUD de monitores (`client_label`, intervalo, webhook, `verify_enabled`, `verify_delay_seconds`), validación SSRF de URL y webhook, límites de plan, pausa/reanudación, edición con reset de baseline al cambiar URL o selector, borrado en cascada, aislamiento por usuario y dashboard `/app`.                                                                                                                                                                                                               |
| `phase1-api`        | 13 verdes (`test/api.test.ts`)                                         | API keys `al_live_` hasheadas y mostradas una sola vez (único prefijo emitido y aceptado; `al_test_` se rechaza con 401), Bearer auth, CRUD REST v1 de monitores, pausa/reanudación, listado de eventos con alcance por usuario y envelope de error `{ error: { code, message } }`.                                                                                                                                                                                                                            |
| `phase1-checker`    | 19 verdes (`test/checker.test.ts`, CHECK-01..CHECK-16 + regresiones)   | Cron `runScheduled`, baseline inicial, chequeo sin cambios, candidatos con verificación (confirmado, transitorio, superseded, expirado), salud `healthy`/`degraded`, eventos `monitor.degraded`/`monitor.recovered`, stats diarias, snapshot `verified_change`, webhook HMAC-SHA256, reintentos con backoff hasta 3 intentos y log `webhook_deliveries`.                                                                                                                                                       |
| `phase1-webhook-dx` | 18 verdes (`test/webhook-dx.test.ts`, FR-4/FR-5/FR-6/FR-16 + P6-01/02) | Webhook DX completo (`webhook.test`, replay con mismo `event_id`, rotación con gracia 24 h y doble firma solo mientras la gracia sigue vigente, limpieza del secreto anterior vencido en cada tick, log visible en dashboard y API, payload `WebhookEvent` del contrato), rebaseline manual, diff legible, extracción sin `script`/`style`/`noscript`/`template`, dashboard con candidatos/overdue/eventos/entregas y botones, y endpoints API nuevos. Commiteado; la última corrección P6 quedó en `fa0d6ee`. |

Total de Fase 1: **85 tests**. Suite completa al cierre de Fase 2/3 (2026-12-25): **21 archivos, 242 tests en verde** (19 archivos/232 en Workers, incluidos smoke E2E HTTP E2E-01..08, rate limit y reintentos configurables, más 2 archivos/10 en Node: 9 de accesibilidad axe y 1 de contrato ruta↔docs; incluye landing de Fase 0, Fase 1, Fase 2, endurecimiento de Fase 3 y proxy de checkout). Suite actual (2026-12-28): **31 archivos, 301 tests** (29/291 Workers + 2/10 Node). Cada feature tiene `spec.md`, `proofs.md` y `verification.md` en `.specs/features/`; `phase1-webhook-dx` está documentada en `.specs/features/phase1-webhook-dx/spec.md`.

## Migraciones

Estas migraciones están aplicadas en D1 remota `alertlark-db` (estado al 2026-12-28: `0001`–`0013` aplicadas, incluida `0008` corregida y `0009`–`0013` de C1–C5 tras backup; la siguiente libre es `0014+`; ver [blueprint/SCHEMA.md](../blueprint/SCHEMA.md)):

- `migrations/0001_init.sql`: esquema base y tabla `waitlist` calificada.
- `migrations/0002_oauth_states.sql`: tabla `oauth_states`.
- `migrations/0003_phase1_schema.sql`: columnas de Fase 1 en `monitors`, `snapshots` y `events` reconstruidos, `change_candidates`, `monitor_rules`, `event_feedback`, `monitor_daily_stats`, `evidence_reports`, `webhook_deliveries` y tablas de Fase 2.
- `migrations/0004_phase3_integrity.sql`: triggers de inmutabilidad de snapshots y campos núcleo de eventos.
- `migrations/0005_automatic_billing.sql`: `orders.ipn_token`, `reconcile_attempts`, `last_reconciled_at` e índice único parcial de `tx_hash`.
- `migrations/0006_rate_limits.sql`: tabla `rate_limits` para ventanas fijas por IP/usuario (clave hasheada SHA-256) con limpieza en el tick.
- `migrations/0007_webhook_retry_settings.sql`: `monitors.webhook_max_attempts` (1–3, default 3) y `monitors.webhook_retry_base_seconds` (10–3600, default 60).
- `0006` y `0007` se aplicaron en D1 remota el 2026-12-25 tras backup (`backups/alertlark-pre-0006-20261225T133331Z.sql`).

Las migraciones son manuales y requieren backup D1 previo; el workflow de CI no las aplica automáticamente.

## Rutas disponibles

- Públicas: `GET /`, `GET /sample-report`, `GET /terms`, `GET /privacy`, `GET /refund-policy`, `GET /health`, `POST /waitlist`, `GET /assets/app.css`, `GET /assets/app.js`, `GET /favicon.svg`.
- Auth: `GET /auth/github`, `GET /auth/github/callback`, `POST /auth/logout`.
- Dashboard: `GET /app`, `GET /app/monitors/new`, `POST /app/monitors`, `GET /app/monitors/:id`, `POST /app/monitors/:id`, `POST /app/monitors/:id/pause`, `POST /app/monitors/:id/resume`, `POST /app/monitors/:id/rebaseline`, `POST /app/monitors/:id/webhook/test`, `POST /app/monitors/:id/webhook/rotate`, `POST /app/monitors/:id/events/:eventId/replay`, `POST /app/monitors/:id/delete`, rutas de reglas/preview/ignore añadidas en Fase 2, y `GET /app/settings` con creación/revocación de API keys y eliminación de cuenta (añadido en Fase 2).
- API keys (con sesión): `GET/POST /api/v1/api-keys`, `DELETE /api/v1/api-keys/:id`.
- API REST v1 (con `Authorization: Bearer`): `GET/POST /api/v1/monitors`, `GET/PATCH/DELETE /api/v1/monitors/:id`, `POST /api/v1/monitors/:id/pause`, `POST /api/v1/monitors/:id/resume`, `POST /api/v1/monitors/:id/rebaseline`, `POST /api/v1/monitors/:id/webhook/test`, `POST /api/v1/monitors/:id/webhook/replay`, `POST /api/v1/monitors/:id/webhook/rotate`, `GET /api/v1/monitors/:id/webhook/deliveries`, `POST /api/v1/events/:id/replay`, `GET /api/v1/events`; además, rutas de reglas, ignore, feedback, reports y orders de Fase 2 (ver [phase2/README.md](../phase2/README.md)).
- Cron: `* * * * *` en `wrangler.toml`, invoca `runScheduled` en `src/index.ts`.

## Verificación ejecutada (2026-12-25)

| Comando                                              | Resultado                                                                                          |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `npm run typecheck`                                  | Pasa (exit 0)                                                                                      |
| `npm run lint`                                       | Pasa (exit 0)                                                                                      |
| `npm run format:check`                               | Pasa (exit 0)                                                                                      |
| `npm test`                                           | Pasa: 21 archivos, 242 tests al cierre de Fase 1/2/3; suite actual 31 archivos/301 tests, 0 fallos |
| `npx wrangler deploy --dry-run`                      | Pasa (exit 0)                                                                                      |
| `cd paygate-worker && npx wrangler deploy --dry-run` | Pasa (exit 0)                                                                                      |

Revisión de código contra `blueprint/PRD.md`, `blueprint/SCHEMA.md`, `blueprint/MODULES.md`, `blueprint/SECURITY.md` y `blueprint/PHASES.md`: lo implementado cumple los criterios `AUTH-01..14`, `MON-01..11`, `API-01..12` y `CHECK-01..16`.

## CI/CD y despliegue

- Workflow `.github/workflows/ci.yml` en rama `master`: job `checks` en PR/push con `npm ci`, lint, format:check, typecheck, tests, `npm run audit:prod` y dry-runs de ambos Workers (`alertlark` y `alertlark-paygate`).
- Backup D1 semanal programado (domingos 03:00 UTC) y backup D1 pre-deploy en cada push a `master`, subidos como artefactos de GitHub Actions con retención de 30 días.
- Job `deploy` en push a `master`: backup D1, deploy del Worker principal, deploy del proxy de checkout y smoke test de `/health`. No aplica migraciones.
- Secretos de GitHub Actions (`CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`) verificados en el repositorio `albrth647-png/alertlark` el 2026-12-25; secretos de Worker, variables de OAuth/PayGate y `BETA_ALLOWLIST` verificados.
- Estado desplegado: https://alertlark.relvidra.workers.dev (principal) y https://alertlark-paygate.relvidra.workers.dev (proxy), con `PAYMENTS_ENABLED=true` desde el 2026-12-25 por decisión explícita del fundador (antes `false`), migraciones `0001`–`0007` aplicadas y health OK. P3–P7 de la remediación quedaron en el commit `fa0d6ee` y se desplegaron el 2026-12-25; las Fases 2–3 del plan de corrección de código (rate limiting D1, keyring PayGate, reintentos configurables, contrato ruta↔docs, drill de restore/rollback y navegación con Lightpanda) quedaron en `master` y desplegadas el 2026-12-25.

## Cerrado el 2026-12-24 (segunda pasada de Fase 1)

1. **Webhook DX completo (M5 / FR-5):** `webhook.test`, replay con el mismo `event_id` y sin duplicar el evento, rotación de secreto con gracia de 24 h, log `webhook_deliveries` visible en dashboard/API, payload `WebhookEvent` del contrato y limpieza del secreto anterior al vencer (P6, 2026-12-25).
2. **Rebaseline manual (FR-16 / M2):** `rebaselineMonitor` crea un snapshot `baseline` con razón `manual_rebaseline`, supera candidatos pendientes, deja el monitor `healthy`, no emite `change.detected` y registra `audit_logs`; rutas web y API.
3. **Diff legible real (FR-4):** `computeDiff` compara el contenido del baseline vigente con el nuevo contenido por frases y guarda líneas `-`/`+` acotadas.
4. **Extracción (FR-4):** `fetchPage` excluye explícitamente `script`, `style`, `noscript` y `template` con seguimiento de profundidad en HTMLRewriter.
5. **Dashboard (FR-6):** muestra candidatos pendientes con diff, último cambio verificado, avisos `degraded` y `overdue` (>2× intervalo + 5 min), eventos con replay, entregas de webhook y botones de test/rebaseline/rotación.
6. **API REST v1 (FR-5/FR-7):** endpoints de test, replay (por monitor y por evento), rotación, entregas y rebaseline.
7. **CI/CD:** workflow con checks, backups D1 y job `deploy` a Cloudflare en push a `master` con smoke test de `/health` y deploy del proxy de checkout.

## Correcciones aplicadas el 2026-12-24

- Webhook: un fallo deja el evento `pending` con reintento a 1 min (primer fallo) y 5 min (segundo fallo); al tercer fallo pasa a `failed`. El planificador (`runScheduledTick`) procesa los reintentos en cada tick. Pruebas: `webhook retry status`.
- `content_shrunk`: compara contra el snapshot apuntado por `monitors.baseline_snapshot_id`, que incluye el `verified_change` vigente. Prueba: `baseline length after verified change`.
- `monitors.last_error`: guarda el motivo del fallo y se limpia en el siguiente chequeo exitoso. Prueba: `last_error tracking`.
- Recuperación: un monitor `degraded` emite `monitor.recovered` en el primer chequeo válido aunque tenga un candidato `pending` con `verify_after` futuro. Prueba: `recovery with pending candidate`.
- IDs de `webhook_deliveries`: usan el prefijo `dlv_`. Cubierto en `webhook retry status`.

## No verificado en navegador real

- Login real con GitHub OAuth (el flujo se probó con cliente fake; falta confirmar la callback URL en la OAuth App y hacer el walk en navegador).
- Walk de navegador del dashboard, `/app/settings`, `/app/reports`, `/r/:token`, `/admin` y flujo de pago real con tarjeta.
- Accesibilidad axe automática en jsdom: cubierta por `test/a11y/pages.test.ts` (sin contraste por falta de layout). Revisión axe/teclado en navegador real pendiente de P12.

## Próximo paso

Fase 1 y Fase 2 están cerradas y desplegadas. Pendientes operativos fuera de Fase 1: validación humana de Fase 0 (P9, **diferida** por decisión del fundador 2026-12-27 con trigger aprobado el 2026-12-28: agente/conectores + C6–C18 mínimamente listos y siempre antes del registro público/escalado), checklist legal/fiscal (P10), runbook y pago real de prueba (P11/`#1`), QA en navegador/beta (P12) y prueba de rollback/restore (P13). Detalle en [docs/plans/alertlark-remediation-plan.md](../docs/plans/alertlark-remediation-plan.md).

## Comandos

```bash
npm run typecheck
npm run lint
npm run format:check
npm test
npx wrangler deploy --dry-run
npx wrangler deploy --dry-run --config paygate-worker/wrangler.toml
```

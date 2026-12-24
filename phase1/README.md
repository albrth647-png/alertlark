# Fase 1 — Estado, verificación y pendientes

> Documentado el 2026-12-24. Fase 1 se implementó en local por pedido del fundador. **No se hizo push, deploy ni migraciones en D1 remota.** La Fase 0 sigue activa en paralelo.

## Resumen

Fase 1 tiene cuatro features implementadas, probadas y commiteadas en local:

| Feature             | Commit de código                 | Tests                                                                | Qué cubre                                                                                                                                                                                                                                                                                                                                                                 |
| ------------------- | -------------------------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `phase1-auth`       | `369da11`, `8623102`             | 18 verdes (`test/auth.test.ts`)                                      | GitHub OAuth, estado OAuth de un solo uso hasheado, sesión de 14 días con token hasheado y cookie `HttpOnly`/`Secure`/`SameSite=Lax`, logout con revocación, puerta beta `BETA_MODE=true` con `BETA_ALLOWLIST`, enlace de la landing a `/auth/github`.                                                                                                                    |
| `phase1-monitors`   | `fa6927d`, `58c29fa`             | 17 verdes (`test/monitors.test.ts`)                                  | CRUD de monitores (`client_label`, intervalo, webhook, `verify_enabled`, `verify_delay_seconds`), validación SSRF de URL y webhook, límites de plan, pausa/reanudación, edición con reset de baseline al cambiar URL o selector, borrado en cascada, aislamiento por usuario y dashboard `/app`.                                                                          |
| `phase1-api`        | `c3bb8df`                        | 12 verdes (`test/api.test.ts`)                                       | API keys `al_live_` hasheadas y mostradas una sola vez, Bearer auth, CRUD REST v1 de monitores, pausa/reanudación, listado de eventos con alcance por usuario y envelope de error `{ error: { code, message } }`.                                                                                                                                                         |
| `phase1-checker`    | `eb15eff`                        | 19 verdes (`test/checker.test.ts`, CHECK-01..CHECK-16 + regresiones) | Cron `runScheduled`, baseline inicial, chequeo sin cambios, candidatos con verificación (confirmado, transitorio, superseded, expirado), salud `healthy`/`degraded`, eventos `monitor.degraded`/`monitor.recovered`, stats diarias, snapshot `verified_change`, webhook HMAC-SHA256, reintentos con backoff hasta 3 intentos y log `webhook_deliveries`.                  |
| `phase1-webhook-dx` | pendiente de commit (2026-12-24) | 16 verdes (`test/webhook-dx.test.ts`, FR-4/FR-5/FR-6/FR-16)          | Webhook DX completo (`webhook.test`, replay con mismo `event_id`, rotación con gracia 24 h y doble firma, log visible en dashboard y API, payload `WebhookEvent` del contrato), rebaseline manual, diff legible, extracción sin `script`/`style`/`noscript`/`template`, dashboard con candidatos/overdue/eventos/entregas y botones, endpoints API nuevos y deploy en CI. |

Total actual: **94 tests en verde** (12 de landing de Fase 0 + 82 de Fase 1). Cada feature previa tiene `spec.md`, `proofs.md` y `verification.md` en `.specs/features/`; la última está documentada en `.specs/features/phase1-webhook-dx/spec.md`.

## Migraciones

- `migrations/0001_init.sql`: esquema base (aplicado en remoto en Fase 0; solo `waitlist` estaba completa).
- `migrations/0002_oauth_states.sql`: tabla `oauth_states` (solo local).
- `migrations/0003_phase1_schema.sql`: columnas de Fase 1 en `monitors`, `snapshots` y `events` reconstruidos, `change_candidates`, `monitor_rules`, `event_feedback`, `monitor_daily_stats`, `evidence_reports`, `webhook_deliveries` (solo local).

Antes de desplegar hay que aplicar `0002` y `0003` en D1 remota con `npm run db:migrate:remote` (requiere visto bueno explícito).

## Rutas disponibles

- Públicas: `GET /`, `GET /sample-report`, `GET /health`, `POST /waitlist`, `GET /assets/app.css`, `GET /assets/app.js`, `GET /favicon.svg`.
- Auth: `GET /auth/github`, `GET /auth/github/callback`, `POST /auth/logout`.
- Dashboard: `GET /app`, `GET /app/monitors/new`, `POST /app/monitors`, `GET /app/monitors/:id`, `POST /app/monitors/:id`, `POST /app/monitors/:id/pause`, `POST /app/monitors/:id/resume`, `POST /app/monitors/:id/rebaseline`, `POST /app/monitors/:id/webhook/test`, `POST /app/monitors/:id/webhook/rotate`, `POST /app/monitors/:id/events/:eventId/replay`, `POST /app/monitors/:id/delete`.
- API keys (con sesión): `GET/POST /api/v1/api-keys`, `DELETE /api/v1/api-keys/:id`.
- API REST v1 (con `Authorization: Bearer`): `GET/POST /api/v1/monitors`, `GET/PATCH/DELETE /api/v1/monitors/:id`, `POST /api/v1/monitors/:id/pause`, `POST /api/v1/monitors/:id/resume`, `POST /api/v1/monitors/:id/rebaseline`, `POST /api/v1/monitors/:id/webhook/test`, `POST /api/v1/monitors/:id/webhook/replay`, `POST /api/v1/monitors/:id/webhook/rotate`, `GET /api/v1/monitors/:id/webhook/deliveries`, `POST /api/v1/events/:id/replay`, `GET /api/v1/events`.
- Cron: `* * * * *` en `wrangler.toml`, invoca `runScheduled` en `src/index.ts`.

## Verificación ejecutada (2026-12-24)

| Comando                         | Resultado                            |
| ------------------------------- | ------------------------------------ |
| `npm run typecheck`             | Pasa (exit 0)                        |
| `npm run lint`                  | Pasa (exit 0)                        |
| `npm run format:check`          | Pasa (exit 0)                        |
| `npm test`                      | Pasa: 6 archivos, 94 tests, 0 fallos |
| `npx wrangler deploy --dry-run` | Pasa (exit 0)                        |

Revisión de código contra `blueprint/PRD.md`, `blueprint/SCHEMA.md`, `blueprint/MODULES.md`, `blueprint/SECURITY.md` y `blueprint/PHASES.md`: lo implementado cumple sus criterios `AUTH-01..14`, `MON-01..11`, `API-01..12` y `CHECK-01..16`. Las brechas abajo son lo que falta para cerrar la fase, no fallos de esos criterios.

## Cerrado el 2026-12-24 (segunda pasada)

1. **Webhook DX completo (M5 / FR-5):**
   - `webhook.test` (`sendTestWebhook`), `replay` con el mismo `event_id` y sin duplicar el evento (`replayEvent`), rotación de secreto con gracia de 24 h (`rotateWebhookSecret`), con doble firma `X-AlertLark-Signature-Previous` mientras dura la gracia.
   - `webhook_deliveries` visible en dashboard, en el detalle del monitor y en la API (`GET /api/v1/monitors/:id/webhook/deliveries`). Botones de test, replay, rebaseline y rotación.
   - Cuerpo del webhook ajustado al contrato `WebhookEvent` de `blueprint/SCHEMA.md` para `change.detected`, salud y `webhook.test`, con `dashboard_url` y `data` por tipo.
2. **Rebaseline manual (FR-16 / M2):** `rebaselineMonitor` crea un snapshot `baseline` con razón `manual_rebaseline`, supera candidatos pendientes, deja el monitor `healthy`, no emite `change.detected` y registra `audit_logs`; rutas web y API.
3. **Diff legible real (FR-4):** `computeDiff` compara el contenido del baseline vigente con el nuevo contenido por frases y guarda líneas `-`/`+` acotadas.
4. **Extracción (FR-4):** `fetchPage` excluye explícitamente `script`, `style`, `noscript` y `template` con seguimiento de profundidad en HTMLRewriter.
5. **Dashboard (FR-6):** muestra candidatos pendientes con diff, último cambio verificado, avisos `degraded` y `overdue` (>2× intervalo + 5 min), eventos con replay, entregas de webhook y botones de test/rebaseline/rotación.
6. **API REST v1 (FR-5/FR-7):** endpoints de test, replay (por monitor y por evento), rotación, entregas y rebaseline.
7. **CI/CD:** `.github/workflows/ci.yml` añade job `deploy` a Cloudflare en push a `main` (requiere secrets `CLOUDFLARE_API_TOKEN` y `CLOUDFLARE_ACCOUNT_ID`) con smoke test de `/health`.

Operativo completado el 2026-12-24: `0002` y `0003` aplicadas en D1 remota y Worker desplegado en https://alertlark.relvidra.workers.dev (health OK). Pendiente solo los secrets de GitHub Actions (`CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`) si se usa el job `deploy` del CI. No hay pantalla `/app/settings` para gestionar API keys; los endpoints con sesión sí existen.

## Correcciones aplicadas el 2026-12-24

- Webhook: un fallo deja el evento `pending` con reintento a 1 min (primer fallo) y 5 min (segundo fallo); al tercer fallo pasa a `failed`. El scheduler procesa los reintentos en cada tick. Pruebas: `webhook retry status` (2 tests).
- `content_shrunk`: ahora compara contra el snapshot apuntado por `monitors.baseline_snapshot_id`, que incluye el `verified_change` vigente. Prueba: `baseline length after verified change`.
- `monitors.last_error`: guarda el motivo del fallo y se limpia en el siguiente chequeo exitoso. Prueba: `last_error tracking`.
- Recuperación: un monitor `degraded` emite `monitor.recovered` en el primer chequeo válido aunque tenga un candidato `pending` con `verify_after` futuro. Prueba: `recovery with pending candidate`.
- IDs de `webhook_deliveries`: usan el prefijo `dlv_` (antes `wd_`). Cubierto en `webhook retry status`.

## No verificado

- No se probó un login real con GitHub OAuth (no hay app OAuth ni credenciales reales); el flujo se probó con cliente fake.
- No se hizo browser walk del dashboard ni de `/app/monitors/new`.
- Se desplegó y se aplicaron migraciones `0002`/`0003` en D1 remota el 2026-12-24 (health OK).
- El cliente HTTP real de GitHub en `src/modules/auth/github.ts` no se llamó contra GitHub.

## Próximo paso

Commitear la segunda pasada de Fase 1, aplicar migraciones locales/remotas con visto bueno y desplegar con secrets de Cloudflare. Con Fase 1 cerrada, iniciar Fase 2 (Noise Guard, Evidence Reports, planes/cobro).

## Comandos

```bash
npm run typecheck
npm run lint
npm run format:check
npm test
npx wrangler deploy --dry-run
```

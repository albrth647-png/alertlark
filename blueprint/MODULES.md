# Modules — AlertLark

## Límites de módulos

| Módulo | Responsabilidad | Depende de | Interfaz pública | Dueño |
| --- | --- | --- | --- | --- |
| `web` | Landing, waitlist calificada, dashboard SSR con plantillas HTML y `escapeHtml`, formularios de monitores/reglas (incluye preview e “Ignore this change”), billing, ajustes con export de datos (JSON y CSV), playbooks (plantillas editables; el parser Radar se activa automáticamente para URLs XML), vistas de Evidence Report (privada y pública `/r/:token`), Change Feed (gestión privada `/app/feeds` y feeds públicos `/feeds/:token`) y recetas de webhook (`/app/recipes`); sirve HTML/CSS/JS. | `auth`, `monitors`, `checker`, `billing`, `evidence`, `feed`, `notifier`, `account`, `shared` | Rutas HTTP `GET /`, `POST /waitlist`, `GET /app/*`, `GET /r/:token`, `GET /feeds/:token`, formularios y acciones del dashboard (incluye `POST /app/monitors/:id/rules/preview`, `POST /app/monitors/:id/ignore/preview`, `POST /app/monitors/:id/ignore`, `GET /app/feeds`, `GET /app/settings`, `GET /app/settings/export`, `GET /app/settings/export/monitors.csv`, `GET /app/settings/export/events.csv` y `GET /billing/paygate/callback`). | Founder |
| `api` | API REST v1, autenticación Bearer, validación JSON, respuestas de error consistentes; incluye export autenticado de datos (JSON y CSV). | `auth`, `monitors`, `notifier`, `evidence`, `billing`, `account`, `shared` | Middlewares `requireSession`, `requireApiKey`; handlers `/api/v1/monitors`, `/api/v1/monitors/:id`, `/api/v1/monitors/:id/rules`, `/api/v1/monitors/:id/ignore`, `/api/v1/monitors/:id/webhook/*`, `/api/v1/events`, `/api/v1/reports`, `/api/v1/orders`, `/api/v1/api-keys`, `/api/v1/export`, `/api/v1/export/monitors.csv`, `/api/v1/export/events.csv`; envelope `{ data }` o `{ error: { code, message } }`. | Founder |
| `auth` | GitHub OAuth, sesiones web, API keys y helpers de autenticación. | `shared` (D1), GitHub OAuth | `beginGithubAuth`, `handleGithubCallback`, `handleLogout`, `createSession`, `revokeSession`, `getSessionUser`, `getRequestUser`, `createApiKey`, `listApiKeys`, `revokeApiKey`, `authenticateApiKey`, `getUserPlan`; API keys solo `al_live_` (único prefijo emitido y aceptado). | Founder |
| `monitors` | Validación y CRUD de monitores, límites de plan, `client_label`, configuración de verificación, pausa/borrado, CRUD de reglas de Noise Guard, “Ignore this change” y rebaseline manual. | `shared` (D1, planes), `checker` (`recalculateBaseline`) | `listMonitors`, `getMonitor`, `createMonitor`, `updateMonitor`, `pauseMonitor`, `resumeMonitor`, `deleteMonitor`, `getMonitorWebhookSecrets`, `resolvePlanId`, `planLimitsForPlan`; reglas: `listRules`, `assertRuleCanBeCreated`, `createRule`, `updateRule`, `deleteRule`, `previewRules`, `ignoreChange`; parsers `parseMonitorCreate`, `parseMonitorUpdate`. | Founder |
| `checker` | Fetch de URL objetivo, extracción con HTMLRewriter, normalización, validación de integridad, aplicación de Noise Guard, hashes SHA-256, diff, creación/verificación de candidatos, evaluación de salud y ejecución programada (`scheduled()`): selección de monitores vencidos con lote acotado y jitter determinista, candidatos y reintentos, expiración, reconciliación de pagos, purga diaria y limpieza de secretos. No existe un módulo `scheduler` separado. | Sitios objetivo, HTMLRewriter, `shared` (SSRF, D1, planes), `notifier`, `billing` | Exportadas: `runScheduled`, `runScheduledTick`, `rebaselineMonitor`, `recalculateBaseline`, `fetchPage`, `computeDiff`, `applyNoiseRules`, `previewNoiseRules`, `splitNoiseSegments`, `isNoiseLine`, `checkBatchLimit`, `nextCheckAt`, `DEFAULT_CHECK_BATCH_LIMIT`. Internas del módulo: `processMonitor`, `confirmChange`, `resolveCandidate`, `createEvent`, `updateMonitorHealth`, `emitHealthEvent`, `upsertDailyStats`. | Founder |
| `notifier` | Firma HMAC-SHA256 con timestamp, entrega a webhook, reintentos con backoff exponencial y jitter configurables por monitor (`webhook_max_attempts` 1–3, `webhook_retry_base_seconds` 10–3600), log de entregas, test, replay, rotación de secreto con gracia de 24 h, limpieza del secreto vencido y feedback `useful`/`noise`. | `shared` (D1, SSRF), monitores, webhooks de clientes | `hmacSha256Hex`, `buildWebhookEvent`, `eventWebhookData`, `webhookRetryDelayMs`, `deliverEventWebhook`, `deliverDueEventRetries`, `sendTestWebhook`, `replayEvent`, `cleanupExpiredWebhookSecrets`, `rotateWebhookSecret`, `listWebhookDeliveries`; feedback: `setEventFeedback`, `getEventFeedback`, `eventBelongsToUser`, `feedbackCountsForMonitor`. | Founder |
| `evidence` | Generación de Evidence Report congelado (título máx. 120 caracteres y periodo dentro de la retención del plan o `period_out_of_retention`), cuota por plan, gestión de tokens hasheados, expiración/revocación y lectura pública por token. | `shared` (D1, planes) | `countReportsThisMonth`, `createReport`, `listReports`, `getReportByToken`, `revokeReport`, `regenerateReport`. | Founder |
| `feed` | Change Feed por workspace o `client_label` (C6): tokens hasheados revocables y caducables (máx. 20 activos, solo Starter/Pro), selección de cambios verificados (`change.detected`, no suprimidos, excluye salud), render Atom 1.0 / RSS 2.0 / JSON Feed 1.1 con escape XML y lectura pública por token. | `shared` (D1, planes, tokens) | `createFeedToken`, `listFeedTokens`, `revokeFeedToken`, `resolveFeedToken`, `touchFeedToken`, `listFeedItems`, `feedTokenStatus`, `isPaidFeedPlan`, `renderFeed`, `escapeXml`. | Founder |
| `billing` | Planes y precios, creación de órdenes, checkout PayGate.to, verificación de firma RSA del callback, activación/extensión automática de plan, reconciliación de respaldo limitada, expiración, purga por retención y revocación de reportes y tokens de Change Feed al bajar a Free. | `shared` (D1, planes), `evidence` (revocación), PayGate.to, `audit_logs` | `paymentsEnabled`, `createOrder`, `applyPayGateCallback`, `applyPayGateStatusPayment`, `reconcilePendingOrders`, `expirePlans`, `purgeExpiredData`, `listOrders`, `getOrder`, `getSubscriptionStatus`; PayGate: `parsePayGatePublicKey`, `getPayGateConfig`, `verifyPayGateSignature`, `verifyPayGateSignatureWithKeyring`, `createPayGateCheckout`, `checkPayGatePaymentStatus`. | Founder |
| `admin` | Autenticación con `ADMIN_TOKEN`, diagnóstico de monitores degradados/vencidos, candidatos atascados, eventos fallidos, reportes activos y órdenes con prueba de callback (solo lectura, sin activación manual). | `auth`, `billing`, `shared` | Rutas `/admin`, `/admin/login`, `/admin/logout`; helpers `verifyAdminToken`, `adminSessionValue`, `isAdminAuthenticated`, `checkAdminLoginAllowed`, `recordAdminLoginFailure`, `clearAdminLoginFailures`, `setAdminCookie`, `clearAdminCookie`. | Founder |
| `account` | Eliminación de cuenta (soft delete, revocación de sesiones/API keys/reportes, purga de datos asociados y borrado de waitlist por email) y export de datos de portabilidad (JSON y CSV, aislado por `user_id`, sin secretos ni tokens crudos). | `shared` (D1, auditoría, planes) | `deleteAccount(db, userId, now?)`; export: `buildDataExport`, `parseDataExportPagination`, `serializeDataExport`, `buildMonitorsCsv`, `buildEventsCsv`, `renderCsv`, `csvCell`, `DATA_EXPORT_SCHEMA`, límites `MAX_DATA_EXPORT_LIMIT`, `MAX_DATA_EXPORT_JSON_BYTES`, `MAX_DATA_EXPORT_CSV_BYTES`. | Founder |
| `shared` | Tipos y entorno, schemas de validación, configuración de planes, validador de URL pública, validación de patrones de ruido, rate limiting distribuido en D1, tokens/hashes, HTML escape, logging estructurado, auditoría, headers de seguridad y CSRF. | D1 | Tipos `Env`, `AppEnv`; `getPlanLimits`, `flagEnabled`; `validatePublicUrl`; `validateRulePattern`, `isDangerousRegex`; `purgeExpiredData` vive en `billing`; rate limit: `RATE_LIMITS`, `clientIp`, `consumeRateLimit`, `checkRateLimit`, `rateLimitedJson`, `rateLimitedHtml`, `cleanupRateLimits`; `writeAuditLog`, `log`, `redactFields`, `redactValue`, `escapeHtml`, `generateToken`, `sha256Hex`, `securityHeaders`, `csrfProtection`, `jsonError`, `DomainError`. | Founder |

Los payloads y eventos están en [SCHEMA](SCHEMA.md). El orden de entrega está en [PHASES](PHASES.md).

## Contrato de rutas HTTP

> Fuente de verdad para `test/route-contract.test.ts` (`ROUTE-01`): cada ruta registrada en `src/app.ts` debe aparecer en esta tabla y cada fila de la tabla debe estar registrada. Si se añade, elimina o renombra una ruta, actualiza `src/app.ts` y esta tabla en el mismo commit. Las rutas de middleware (`app.use('*', ...)`) no forman parte del contrato.

| Método | Ruta | Módulo |
| --- | --- | --- |
| GET | `/` | web |
| GET | `/sample-report` | web |
| GET | `/terms` | web |
| GET | `/privacy` | web |
| GET | `/refund-policy` | web |
| GET | `/auth/github` | auth |
| GET | `/auth/github/callback` | auth |
| POST | `/auth/logout` | auth |
| GET | `/app` | web |
| GET | `/app/connections` | web |
| POST | `/app/connections` | web |
| POST | `/app/connections/:provider/start` | web / connectors |
| GET | `/oauth/connectors/:provider/callback` | web / connectors |
| POST | `/app/connections/:id/revoke` | web |
| GET | `/app/review` | web |
| POST | `/app/review/:id/acknowledge` | web |
| POST | `/app/review/:id/dismiss` | web |
| POST | `/app/monitors/:id/clusters/:clusterId/suppress` | web |
| POST | `/app/monitors/:id/clusters/:clusterId/unsuppress` | web |
| GET | `/app/monitors/new` | web |
| POST | `/app/monitors` | web |
| GET | `/app/monitors/:id` | web |
| POST | `/app/monitors/:id` | web |
| POST | `/app/monitors/:id/rules` | web |
| POST | `/app/monitors/:id/rules/preview` | web |
| POST | `/app/monitors/:id/rules/:ruleId/delete` | web |
| POST | `/app/monitors/:id/ignore/preview` | web |
| POST | `/app/monitors/:id/ignore` | web |
| POST | `/app/monitors/:id/packs/preview` | web |
| POST | `/app/monitors/:id/packs/apply` | web |
| POST | `/app/monitors/:id/maintenance` | web |
| POST | `/app/monitors/:id/maintenance/:windowId/delete` | web |
| POST | `/app/monitors/:id/pause` | web |
| POST | `/app/monitors/:id/resume` | web |
| POST | `/app/monitors/:id/rebaseline` | web |
| POST | `/app/monitors/:id/webhook/test` | web |
| POST | `/app/monitors/:id/webhook/rotate` | web |
| POST | `/app/monitors/:id/events/:eventId/replay` | web |
| POST | `/app/monitors/:id/events/:eventId/feedback` | web |
| POST | `/app/monitors/:id/delete` | web |
| GET | `/app/feeds` | web |
| POST | `/app/feeds` | web |
| POST | `/app/feeds/:id/revoke` | web |
| GET | `/app/reports` | web |
| POST | `/app/reports` | web |
| POST | `/app/reports/:id/revoke` | web |
| POST | `/app/reports/:id/regenerate` | web |
| GET | `/app/billing` | web |
| POST | `/app/billing` | web |
| GET | `/app/playbooks` | web |
| GET | `/app/recipes` | web |
| GET | `/app/certificates` | web |
| POST | `/app/certificates` | web |
| GET | `/app/clients` | web |
| POST | `/app/clients` | web |
| GET | `/app/exports` | web / exports |
| POST | `/app/exports` | web / exports |
| POST | `/app/exports/:id/revoke` | web / exports |
| GET | `/app/settings` | web / account |
| GET | `/app/settings/export` | web / account |
| GET | `/app/settings/export/monitors.csv` | web / account |
| GET | `/app/settings/export/events.csv` | web / account |
| POST | `/app/settings/api-keys` | web / account |
| POST | `/app/settings/api-keys/:id/revoke` | web / account |
| POST | `/app/settings/account/delete` | web / account |
| GET | `/r/:token` | web / evidence |
| GET | `/feeds/:token` | web / feed |
| GET | `/exports/:token` | web / exports |
| GET | `/keys/receipts.json` | web / receipts |
| POST | `/api/verify-receipt` | web / receipts |
| GET | `/billing/paygate/callback` | web / billing |
| GET | `/admin` | admin |
| GET | `/admin/login` | admin |
| POST | `/admin/login` | admin |
| POST | `/admin/logout` | admin |
| POST | `/waitlist` | web |
| GET | `/api/v1/api-keys` | api / auth |
| POST | `/api/v1/api-keys` | api / auth |
| DELETE | `/api/v1/api-keys/:id` | api / auth |
| GET | `/api/v1/connections` | api / connectors |
| GET | `/api/v1/connections/:id` | api / connectors |
| DELETE | `/api/v1/connections/:id` | api / connectors |
| GET | `/api/v1/connections/:id/resources` | api / connectors |
| GET | `/api/v1/connections/:id/usage` | api / connectors |
| GET | `/api/v1/monitors` | api |
| POST | `/api/v1/monitors` | api |
| GET | `/api/v1/monitors/:id` | api |
| PATCH | `/api/v1/monitors/:id` | api |
| POST | `/api/v1/monitors/:id/pause` | api |
| POST | `/api/v1/monitors/:id/resume` | api |
| POST | `/api/v1/monitors/:id/rebaseline` | api |
| POST | `/api/v1/monitors/:id/webhook/test` | api |
| POST | `/api/v1/monitors/:id/webhook/replay` | api |
| POST | `/api/v1/monitors/:id/webhook/rotate` | api |
| GET | `/api/v1/monitors/:id/webhook/deliveries` | api |
| GET | `/api/v1/monitors/:id/rules` | api |
| POST | `/api/v1/monitors/:id/rules` | api |
| PATCH | `/api/v1/monitors/:id/rules/:ruleId` | api |
| DELETE | `/api/v1/monitors/:id/rules/:ruleId` | api |
| POST | `/api/v1/monitors/:id/rules/preview` | api |
| POST | `/api/v1/monitors/:id/ignore` | api |
| POST | `/api/v1/events/:id/replay` | api |
| POST | `/api/v1/events/:id/feedback` | api |
| DELETE | `/api/v1/monitors/:id` | api |
| GET | `/api/v1/events` | api |
| GET | `/api/v1/orders` | api / billing |
| GET | `/api/v1/export` | api / account |
| GET | `/api/v1/export/monitors.csv` | api / account |
| GET | `/api/v1/export/events.csv` | api / account |
| POST | `/api/v1/agent/heartbeat` | api / agent |
| GET | `/api/v1/agent/jobs` | api / agent |
| POST | `/api/v1/agent/jobs/:id/lease` | api / agent |
| POST | `/api/v1/agent/jobs/:id/release` | api / agent |
| POST | `/api/v1/agent/jobs/:id/complete` | api / agent |
| POST | `/api/v1/agent/devices` | api / agent |
| PUT | `/api/v1/agent/vault` | api / agent |
| POST | `/api/v1/agent/vault/backup` | api / agent |
| GET | `/api/v1/agent/approvals` | api / agent |
| POST | `/api/v1/agent/approvals` | api / agent |
| POST | `/api/v1/agent/approvals/:id/verify` | api / agent |
| POST | `/api/v1/agent/push-subscriptions` | api / agent |
| PUT | `/api/v1/agent/ntfy` | api / agent |
| POST | `/api/v1/agent/jobs/:id/captcha` | api / agent |
| GET | `/agent-updater/:target/:arch/:current_version` | worker / agent |
| GET | `/api/v1/reports` | api |
| POST | `/api/v1/reports` | api |
| POST | `/api/v1/reports/:id/revoke` | api |
| POST | `/api/v1/reports/:id/regenerate` | api |
| GET | `/.well-known/http-message-signatures-directory` | worker / webbotauth |
| POST | `/api/v1/web-bot-auth/sign` | api / webbotauth |
| GET | `/health` | worker |
| GET | `/.well-known/security.txt` | worker |
| GET | `/robots.txt` | worker |
| GET | `/sitemap.xml` | worker |
| GET | `/assets/app.css` | worker |
| GET | `/assets/app.js` | worker |
| GET | `/favicon.svg` | worker |

## Flujo interno de un chequeo

1. `checker.runScheduled` (invocado por `scheduled()` en `src/index.ts`) delega en `runScheduledTick`, que selecciona hasta `CHECK_BATCH_LIMIT` (default 5) monitores: primero candidatos `pending` con `verify_after <= now` y luego monitores activos con `next_check_at <= now` ordenados por `next_check_at`/`id`, y llama a la función interna `processMonitor`. Cada `next_check_at` se calcula con `nextCheckAt` (intervalo mínimo + jitter determinista de hasta 10 % hacia adelante).
2. `processMonitor` obtiene el HTML con `fetchPage`, extrae el texto, lo normaliza, aplica `applyNoiseRules` y clasifica la extracción.
3. Si no hay baseline, crea el snapshot `baseline` y marca `healthy`.
4. Si el hash filtrado coincide con `monitors.last_hash`, actualiza timestamps/salud/daily stats sin crear snapshot.
5. Si la extracción es inválida o el fetch falla, registra el fallo y evalúa la transición de salud (`updateMonitorHealth`/`emitHealthEvent`); no crea candidatos ni avanza baseline.
6. Si el hash difiere y la extracción es válida, crea un `change_candidate` `pending` (o lo confirma en el mismo chequeo si `verify_enabled=0`) y actualiza `monitor_daily_stats`.
7. `runScheduledTick` procesa candidatos vencidos con la lógica interna `resolveCandidate`/`confirmChange`: confirma (snapshot + evento), descarta como `transient`, marca `superseded` o reintenta/expira.
8. Para eventos nuevos o vencidos, `runScheduledTick` llama a `deliverDueEventRetries`/`deliverEventWebhook`, que firma, entrega y registra cada intento; además ejecuta `cleanupExpiredWebhookSecrets`, `cleanupRateLimits`, `expirePlans`, `reconcilePendingOrders` y la purga diaria `purgeExpiredData`.

## Preocupaciones transversales

- **Logging:** logger JSON `log(level, event, fields) |> redactFields` con `request_id`, módulo y resultado; prohibido registrar tokens, cookies, emails completos, secretos, cuerpos de webhook o contenido de páginas. Se registran transiciones de salud, resultado de candidatos y conteos de purga sin PII.
- **Manejo de errores:** errores de dominio con código estable (`plan_limit`, `report_limit`, `invalid_url`, `selector_not_found`, `content_empty`, `content_shrunk`, `webhook_failed`, `invalid_rule`, `rule_limit`, `pattern_too_complex`, `report_not_found`, `report_expired`, `period_out_of_retention`, `invalid_report`, `invalid_state`); nunca devolver stack traces al cliente.
- **Validación:** schemas Zod compartidos entre web y API; límites de longitud y normalización antes de tocar D1; reglas de ruido validadas antes de guardar y en tiempo de ejecución.
- **Tiempo:** D1 guarda Unix epoch en milisegundos UTC; la API devuelve fechas ISO 8601 UTC; `day_start_at` es el inicio del día UTC.
- **IDs:** prefijo por entidad (`usr_`, `mon_`, `snap_`, `cand_`, `rule_`, `evt_`, `fb_`, `rep_`, `dlv_`, `ord_`, `key_`) + UUID/ULID aleatorio; los tokens de sesión/API/reporte no usan prefijo como parte del secreto.
- **Idempotencia:** creación de orden con `provider_order_id` único; `tx_hash` único global; activación de pago valida estado actual antes de actualizar; callbacks repetidos no duplican activación; un solo candidato `pending` por monitor; reintentos y replay de webhook conservan el mismo `event_id`; las métricas diarias usan UPSERT atómico.
- **Seguridad:** todas las rutas privadas validan sesión (`getRequestUser`/handlers de auth) o API key (`requireApiKey`); `/admin` usa `isAdminAuthenticated`; las únicas rutas públicas de datos son `GET /r/:token` (Evidence Report) y `GET /feeds/:token` (Change Feed) con token hash válido; las URLs externas pasan por `validatePublicUrl`; cabeceras de seguridad y CSRF se aplican en el router; cookies y tokens nunca en logs.
- **Límites de plan:** una sola función `getPlanLimits(plan)` es la fuente de verdad (monitores, intervalo mínimo, días de retención, reportes por mes); `web`, `api`, `monitors`, `checker`, `evidence` y `billing` la consumen. El máximo de 20 reglas activas por monitor, 20 tokens activos de Change Feed, 3 intentos de verificación y 3 intentos de webhook (tope duro) son constantes de dominio compartidas; el rate limiting usa ventanas fijas en D1 por IP/usuario (`feed`: 60/min por IP).
- **Privacidad:** el contenido monitoreado no se vende ni se usa para entrenar modelos; los reportes públicos no exponen identidad del dueño; la waitlist solo guarda datos de calificación con consentimiento y se conserva 90 días desde el alta o solicitud de borrado.

## Riesgos de dependencia

- **Acoplamiento checker–notifier–billing en el tick:** `runScheduledTick` orquesta chequeos, verificaciones, entregas, expiración y reconciliación que pueden fallar por separado. Mitigación: `processMonitor` aísla el fallo de cada monitor y el lote sigue; el lote de monitores por tick está acotado por `CHECK_BATCH_LIMIT` y se reparte con jitter determinista; los reintentos de webhook se manejan por eventos con `next_attempt_at`; los candidatos tienen estado y reintentos propios; la reconciliación de pagos está limitada y se registra sin abortar el tick.
- **Candidatos y doble ejecución del Cron:** dos invocaciones podrían intentar verificar el mismo candidato. Mitigación: actualización condicional de estado (`WHERE status='pending'`), un solo `pending` por monitor y operaciones idempotentes; si una ejecución se solapa, la otra no duplica snapshot ni evento.
- **Reglas de ruido:** un cambio de regla debe recalcular el baseline sin crear un evento falso. Mitigación: `monitors` delega el recálculo en `checker.recalculateBaseline`, que crea un nuevo snapshot `baseline` desde el `raw_content` del baseline vigente (o `candidate_raw_content` del candidato pendiente cuando nace de “Ignore this change”), actualiza `baseline_snapshot_id`/`last_hash`/`last_raw_hash` y marca pendientes como `superseded`; los snapshots previos no se tocan y no se emite evento.
- **Evidencia congelada vs. purga:** un reporte debe seguir disponible aunque se purguen eventos. Mitigación: `evidence.createReport` lee datos dentro de la retención del plan, congela `payload` en la misma fila y valida el periodo contra `limits.retentionDays`; el link público solo lee el payload congelado.
- **Estado compartido en D1:** count + insert para límite de monitores o cuota de reportes puede tener condición de carrera. Mitigación: verificación e inserción en un batch D1 y devolución de error estable (`plan_limit`/`report_limit`); el volumen inicial no justifica Durable Objects.
- **Dependencia de PayGate.to:** si el link falla o el callback no llega, la orden queda pendiente. Mitigación: creación de orden y link en pasos separados reintentables; callback firmado con validación estricta; reconciliación de respaldo limitada con `payment-status.php` usando `ipn_token`; `tx_hash` único global; sin activación manual del fundador. PayGate no ofrece cobro recurrente con tarjeta guardada, así que cada renovación es un pago nuevo de 30 días.
- **Dependencia de sitios objetivo:** `fetch` puede fallar por red, 403 o HTML dinámico. Mitigación: timeout, límite de tamaño, error visible y salud por monitor; no prometer JS ni reintento inmediato.
- **Dependencia de GitHub OAuth:** una caída de GitHub bloquea nuevos logins. Mitigación: mensaje claro; magic link en Fase 5; no hay contraseña local en el MVP.

## Notas de hand-off

- El orden real de implementación fue `shared` y migraciones, `auth` y `monitors`, `checker` (baseline/candidatos/salud y funciones de tick), `notifier` (Webhook DX), y después `evidence`, `billing`, `admin`, `account` y las vistas web/API.
- Los tests de `checker` usan fixtures HTML y un `fetch` mockeado; no dependen de internet. Cubren baseline, sin cambios, cambio→candidato, transitorio, confirmado, superseded, expirado, selector roto, vacío, encogido y reglas de ruido.
- Los tests de `notifier` verifican firma con timestamp, headers, reintentos, log de entregas, test, replay con mismo `event_id`, rotación con doble firma y limpieza del secreto anterior vencido.
- Los tests de `evidence` usan datos sembrados de stats/eventos/snapshots para verificar payload congelado, cuota, expiración, revocación, token hasheado y render público sin PII; también cubren título de 120 caracteres y `period_out_of_retention`.
- Los tests de `billing` cubren órdenes, callback RSA fail-closed, idempotencia, `tx_hash` único, tolerancia del 60%, expiración, purga y reconciliación; el proxy de checkout tiene tests propios.
- `PAYMENTS_ENABLED=false` permite usar todo el producto en beta sin rutas de pago activas; `PAYMENTS_ENABLED=true` se activó en producción el 2026-12-25 por decisión explícita del fundador. El pago real de prueba y la revisión legal/fiscal (P10/P11/`#1`) siguen pendientes de evidencia.
- El detalle de variables de entorno y comandos está en [ARCHITECTURE](ARCHITECTURE.md#operaciones) y [RULES](RULES.md).

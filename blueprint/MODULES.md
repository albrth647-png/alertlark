# Modules — AlertLark

## Límites de módulos

| Módulo | Responsabilidad | Depende de | Interfaz pública | Dueño |
| --- | --- | --- | --- | --- |
| `web` | Landing, waitlist calificada, dashboard SSR, formularios de monitores/reglas, billing, ajustes y vistas de Evidence Report (privada y pública `/r/:token`); sirve HTML/CSS/JS. | `auth`, `monitors`, `billing`, `evidence`, `notifier`, `shared` | Rutas HTTP `GET /`, `POST /waitlist`, `GET /app/*`, `GET /r/:token`, formularios y acciones del dashboard. | Founder |
| `api` | API REST v1, autenticación Bearer, validación JSON, respuestas de error consistentes. | `auth`, `monitors`, `notifier`, `evidence`, `shared` | Rutas `/api/v1/monitors`, `/api/v1/monitors/:id`, `/api/v1/monitors/:id/rules`, `/api/v1/monitors/:id/webhook/test`, `/api/v1/monitors/:id/webhook/rotate`, `/api/v1/events`, `/api/v1/events/:id/replay`, `/api/v1/reports`; envelope `{ data }` o `{ error: { code, message } }`. | Founder |
| `auth` | GitHub OAuth, sesiones web, API keys, middleware de usuario/admin. | `shared` (D1), GitHub OAuth | `beginGithubAuth`, `handleGithubCallback`, `getSessionUser`, `requireUser`, `requireAdmin`, creación/revocación de API keys con prefijo `al_live_`/`al_test_`. | Founder |
| `monitors` | Validación y CRUD de monitores, límites de plan, `client_label`, configuración de verificación, pausa/borrado, CRUD de reglas de Noise Guard, “Ignore this change” y rebaseline manual. | `shared` (D1, planes), `checker` (funciones puras de reglas/baseline) | `createMonitor`, `updateMonitor`, `pauseMonitor`, `resumeMonitor`, `deleteMonitor`, `listMonitors`, `getMonitor`, `createRule`, `updateRule`, `deleteRule`, `ignoreChange`, `listRules`, `previewRule`, `rebaselineMonitor`. | Founder |
| `scheduler` | Handler `scheduled()`, selección de monitores vencidos, candidatos `pending` con `verify_after <= now`, eventos con reintento vencido y purga diaria; lotes y presupuesto de trabajo. | `shared` (D1), `checker`, `notifier` | `runScheduled(env, ctx)`; orquesta chequeos, verificaciones, entregas y purga sin lógica de negocio propia. | Founder |
| `checker` | Fetch de URL objetivo, extracción con HTMLRewriter, normalización, validación de integridad, aplicación de Noise Guard, hashes SHA-256, diff, creación/verificación de candidatos y evaluación de salud. | Sitios objetivo, HTMLRewriter, `shared` (SSRF, D1) | `checkMonitor(monitor)`, `verifyCandidate(candidateId)`, `applyNoiseRules(text, rules)`, `previewNoiseRules(text, rules)`, `recalculateBaseline(db, userId, monitorId, now?, { fromPendingCandidate? })`, `classifyExtraction(previous, current)`, `computeDiff(previous, current)`. | Founder |
| `notifier` | Selección de eventos pendientes, firma HMAC-SHA256 con timestamp, POST al webhook, reintentos con backoff, log de entregas, test, replay y rotación de secreto con gracia de 24 h. | `shared` (D1), webhooks de clientes | `deliverDueEvents(env)`, `signWebhook(timestamp, rawBody, secret)`, `testWebhook(monitorId)`, `replayEvent(eventId)`, `rotateWebhookSecret(monitorId)`. | Founder |
| `evidence` | Generación de Evidence Report congelado, cuota por plan, gestión de tokens hasheados, expiración/revocación y lectura pública por token. | `shared` (D1, planes) | `createEvidenceReport(user, input)`, `listEvidenceReports(user)`, `revokeEvidenceReport(reportId, userId)`, `rotateEvidenceToken(reportId, userId)`, `getPublicReport(rawToken)`. | Founder |
| `billing` | Planes y precios, creación de órdenes, checkout PayGate.to, callback firmado, activación/extensión automática de plan, reconciliación de respaldo limitada, expiración y revocación de reportes al bajar a Free. | `shared` (D1, planes), `evidence` (revocación), PayGate.to, `audit_logs` | `createOrder(user, plan)`, `applyPayGateCallback(orderId, callback)`, `applyPayGateStatusPayment(orderId, payment)`, `reconcilePendingOrders()`, `expirePlans()`. | Founder |
| `admin` | Autenticación con `ADMIN_TOKEN`, diagnóstico de monitores degradados/vencidos, candidatos atascados, eventos fallidos, reportes activos y órdenes con prueba de callback (solo lectura, sin activación manual). | `auth`, `billing`, `shared` | Rutas `/admin/*` protegidas por `requireAdmin`; operaciones auditadas. | Founder |
| `shared` | D1 client, tipos, schemas de validación, configuración de planes (`getPlanLimits`), generador de IDs, logging estructurado, validador de URL pública, validación de patrones de ruido, utilidades de fecha y purga por retención. | D1 | Tipos `Env`, `User`, `Monitor`, `Candidate`, `Rule`, `Event`, `Report`, `Order`; `getPlanLimits(plan)`; `assertPublicUrl(url)`; `validateRulePattern(type, pattern)`; `purgeExpiredData(env)`; `log(event)`. | Founder |

Los payloads y eventos están en [SCHEMA](SCHEMA.md). El orden de entrega está en [PHASES](PHASES.md).

## Flujo interno de un chequeo

1. `scheduler` selecciona monitores activos con `next_check_at <= now` y llama a `checker.checkMonitor`.
2. `checker` obtiene el HTML, extrae el texto, lo normaliza, aplica las reglas activas y clasifica la extracción.
3. Si no hay baseline, `checker` crea el snapshot `baseline` y marca `healthy`.
4. Si el hash filtrado coincide con `monitors.last_hash`, actualiza timestamps/salud/daily stats sin crear snapshot.
5. Si la extracción es inválida o el fetch falla, registra el fallo y evalúa la transición de salud; no crea candidatos ni avanza baseline.
6. Si el hash difiere y la extracción es válida, crea un `change_candidate` `pending` (o lo confirma en el mismo chequeo si `verify_enabled=0`) y actualiza `monitor_daily_stats`.
7. `scheduler` procesa candidatos vencidos con `checker.verifyCandidate`: confirma (snapshot + evento), descarta como transitorio, supersede o reintenta/expira.
8. Cuando hay un evento nuevo o vencido, `scheduler` llama a `notifier.deliverDueEvents`, que firma, entrega y registra cada intento.

## Preocupaciones transversales

- **Logging:** logger JSON con `request_id`, módulo y resultado; prohibido registrar tokens, cookies, emails completos, secretos, cuerpos de webhook o contenido de páginas. Se registran transiciones de salud, resultado de candidatos y conteos de purga sin PII.
- **Manejo de errores:** errores de dominio con código estable (`plan_limit`, `report_limit`, `invalid_url`, `selector_not_found`, `content_empty`, `content_shrunk`, `webhook_failed`, `invalid_rule`, `rule_limit`, `pattern_too_complex`, `report_not_found`, `report_expired`, `period_out_of_retention`, `invalid_state`); nunca devolver stack traces al cliente.
- **Validación:** schemas Zod compartidos entre web y API; límites de longitud y normalización antes de tocar D1; reglas de ruido validadas antes de guardar y en tiempo de ejecución.
- **Tiempo:** D1 guarda Unix epoch en milisegundos UTC; la API devuelve fechas ISO 8601 UTC; `day_start_at` es el inicio del día UTC.
- **IDs:** prefijo por entidad (`usr_`, `mon_`, `snap_`, `cand_`, `rule_`, `evt_`, `fb_`, `rep_`, `dlv_`, `ord_`, `key_`) + UUID/ULID aleatorio; los tokens de sesión/API/reporte no usan prefijo como parte del secreto.
- **Idempotencia:** creación de orden con `provider_order_id` único; activación de pago valida estado actual antes de actualizar; callbacks repetidos no duplican activación; un solo candidato `pending` por monitor (índice único parcial/transacción); reintentos y replay de webhook conservan el mismo `event_id`; las métricas diarias usan UPSERT atómico.
- **Seguridad:** todas las rutas privadas pasan por `requireUser` o `requireAdmin`; la única ruta pública de datos es `GET /r/:token` con token hash válido; las URLs externas pasan por `assertPublicUrl`; cabeceras de seguridad aplicadas en el router; cookies y tokens nunca en logs.
- **Límites de plan:** una sola función `getPlanLimits(plan)` es la fuente de verdad (monitores, intervalo mínimo, días de retención, reportes por mes); web, API, scheduler, evidence y billing la consumen. El máximo de 20 reglas activas por monitor y 3 intentos de verificación son constantes de dominio compartidas.
- **Privacidad:** el contenido monitoreado no se vende ni se usa para entrenar modelos; los reportes públicos no exponen identidad del dueño; la waitlist solo guarda datos de calificación con consentimiento.

## Riesgos de dependencia

- **Acoplamiento scheduler–checker–notifier:** el scheduler orquesta chequeos, verificaciones y entregas que pueden fallar por separado. Mitigación: `checkMonitor` y `verifyCandidate` devuelven resultados explícitos; un fallo por monitor se registra y el lote sigue; los reintentos de webhook se manejan por eventos con `next_attempt_at`; los candidatos tienen estado y reintentos propios.
- **Candidatos y doble ejecución del Cron:** dos invocaciones podrían intentar verificar el mismo candidato. Mitigación: actualización condicional de estado (`WHERE status='pending'`), un solo `pending` por monitor y operaciones idempotentes; si una ejecución se solapa, la otra no duplica snapshot ni evento.
- **Reglas de ruido:** un cambio de regla debe recalcular el baseline sin crear un evento falso. Mitigación: `monitors` delega el recálculo en `checker.recalculateBaseline`, que crea un nuevo snapshot `baseline` desde el `raw_content` del baseline vigente (o `candidate_raw_content` del candidato pendiente cuando nace de “Ignore this change”), actualiza `baseline_snapshot_id`/`last_hash`/`last_raw_hash` y marca pendientes como `superseded` en un batch; los snapshots previos no se tocan y no se emite evento.
- **Evidencia congelada vs. purga:** un reporte debe seguir disponible aunque se purguen eventos. Mitigación: `evidence.createEvidenceReport` lee datos dentro de la retención del plan, congela `payload` en la misma fila y valida el periodo contra `retention_days`; el link público solo lee el payload congelado.
- **Estado compartido en D1:** count + insert para límite de monitores o cuota de reportes puede tener condición de carrera. Mitigación: ejecutar verificación e inserción en un batch D1 y, si hay conflicto, devolver `plan_limit`/`report_limit`; el volumen inicial no justifica Durable Objects.
- **Dependencia de PayGate.to:** si el link falla o el callback no llega, la orden queda pendiente. Mitigación: creación de orden y link en pasos separados reintentables; callback firmado con validación estricta; reconciliación de respaldo limitada con `payment-status.php` usando `ipn_token`; `tx_hash` único global; sin activación manual del fundador. PayGate no ofrece cobro recurrente con tarjeta guardada, así que cada renovación es un pago nuevo de 30 días.
- **Dependencia de sitios objetivo:** `fetch` puede fallar por red, 403 o HTML dinámico. Mitigación: timeout, límite de tamaño, error visible y salud por monitor; no prometer JS ni reintento inmediato.
- **Dependencia de GitHub OAuth:** una caída de GitHub bloquea nuevos logins. Mitigación: mensaje claro; magic link en Fase 5; no hay contraseña local en el MVP.

## Notas de hand-off

- Empezar por `shared` (tipos, planes, D1 client, validador SSRF, validador de reglas) y la migración inicial actualizada con todas las tablas de [SCHEMA](SCHEMA.md); luego `auth` y `monitors`, después `checker` (baseline/candidatos/salud), `scheduler`/`notifier` (Webhook DX), y por último `evidence`, `billing` y `admin`.
- Los tests de `checker` usan fixtures HTML y un `fetch` mockeado; no dependen de internet. Cubrir baseline, sin cambios, cambio→candidato, transitorio, confirmado, superseded, expirado, selector roto, vacío, encogido y reglas de ruido.
- Los tests de `notifier` usan un servidor HTTP local o mock para verificar firma con timestamp, headers, reintentos, log de entregas, test, replay con mismo `event_id` y rotación con doble firma.
- Los tests de `evidence` usan datos sembrados de stats/eventos/snapshots para verificar payload congelado, cuota, expiración, revocación, token hasheado y render público sin PII.
- `PAYMENTS_ENABLED=false` debe permitir usar todo el producto en beta sin rutas de pago activas; `PAYMENTS_ENABLED=true` solo se activa cuando M3 (Noise Guard) y M4 (Evidence Report) estén operativos.
- El detalle de variables de entorno y comandos está en [ARCHITECTURE](ARCHITECTURE.md#operaciones) y [RULES](RULES.md).

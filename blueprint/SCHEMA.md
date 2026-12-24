# Schema — AlertLark

## Entidades

| Entidad | Propósito | Campos clave | Restricciones | Dueño | Retención |
| --- | --- | --- | --- | --- | --- |
| `users` | Cuenta de usuario y plan activo. | `id` TEXT PK, `github_id` TEXT UNIQUE NOT NULL, `github_login` TEXT NOT NULL, `email` TEXT UNIQUE, `plan` TEXT NOT NULL DEFAULT `free`, `plan_expires_at` INTEGER, `created_at` INTEGER, `updated_at` INTEGER, `deleted_at` INTEGER | `github_id` único; `plan` en (`free`,`starter`,`pro`); email normalizado a minúsculas; sin contraseña. | Módulo `auth` / `billing` | Hasta eliminación de cuenta + 30 días; órdenes y auditoría se retienen aparte. |
| `sessions` | Sesiones web activas y revocadas. | `id` TEXT PK, `user_id` TEXT FK, `token_hash` TEXT UNIQUE NOT NULL, `expires_at` INTEGER NOT NULL, `created_at` INTEGER NOT NULL, `revoked_at` INTEGER | `token_hash` único; token plano nunca se guarda; `expires_at > created_at`. | Módulo `auth` | 7 días después de expirar o revocar. |
| `oauth_states` | Estados OAuth de un solo uso para el login con GitHub. | `state_hash` TEXT PK, `expires_at` INTEGER NOT NULL, `used_at` INTEGER, `created_at` INTEGER NOT NULL | `state_hash` = SHA-256 del parámetro `state`; se consume una sola vez; expira en 10 minutos. | Módulo `auth` | 10 minutos; purga de estados vencidos en cada inicio de login. |
| `api_keys` | Credenciales para API REST. | `id` TEXT PK, `user_id` TEXT FK, `prefix` TEXT NOT NULL, `key_hash` TEXT UNIQUE NOT NULL, `label` TEXT, `created_at` INTEGER NOT NULL, `last_used_at` INTEGER, `revoked_at` INTEGER | `key_hash` único; key plana se muestra una sola vez; prefijo visible `al_live_` o `al_test_`; `prefix` no permite reconstruir la key. | Módulo `auth` | 30 días después de revocar. |
| `monitors` | Configuración y estado operativo de cada página monitoreada. | `id` TEXT PK, `user_id` TEXT FK, `name` TEXT NOT NULL, `url` TEXT NOT NULL, `selector` TEXT, `client_label` TEXT, `interval_minutes` INTEGER NOT NULL, `verify_enabled` INTEGER NOT NULL DEFAULT 1, `verify_delay_seconds` INTEGER NOT NULL DEFAULT 60, `webhook_url` TEXT NOT NULL, `webhook_secret` TEXT NOT NULL, `webhook_secret_previous` TEXT, `webhook_secret_prev_expires_at` INTEGER, `active` INTEGER NOT NULL DEFAULT 1, `health_status` TEXT NOT NULL DEFAULT `healthy`, `health_reason` TEXT, `degraded_at` INTEGER, `last_checked_at` INTEGER, `last_success_at` INTEGER, `last_hash` TEXT, `last_raw_hash` TEXT, `baseline_snapshot_id` TEXT, `consecutive_failures` INTEGER NOT NULL DEFAULT 0, `last_error` TEXT, `next_check_at` INTEGER, `created_at` INTEGER, `updated_at` INTEGER | `interval_minutes > 0` y según plan; `verify_enabled` en (0,1); `verify_delay_seconds` entre 30 y 3600; `health_status` en (`healthy`,`degraded`); `client_label` máx. 100; `active` en (0,1); `last_hash` es el hash filtrado del baseline vigente; `last_raw_hash` es el hash del texto normalizado antes de reglas; límite de monitores validado contra el plan; URL y webhook validados como públicos HTTP/HTTPS. | Módulo `monitors` | Hasta eliminar monitor o cuenta; borrado en cascada de snapshots, candidatos, reglas, eventos, stats y entregas. |
| `snapshots` | Evidencia inmutable: baseline inicial/ajustado y cambios verificados. **No se guarda un snapshot por cada chequeo sin cambios.** | `id` TEXT PK, `monitor_id` TEXT FK, `kind` TEXT NOT NULL, `reason` TEXT NOT NULL, `content` TEXT NOT NULL, `content_hash` TEXT NOT NULL, `raw_content` TEXT NOT NULL, `raw_content_hash` TEXT NOT NULL, `previous_snapshot_id` TEXT FK, `source_event_id` TEXT, `http_status` INTEGER, `captured_at` INTEGER NOT NULL | `kind` en (`baseline`,`verified_change`); `reason` en (`initial`,`selector_reset`,`manual_rebaseline`,`noise_rule`,`verified_change`); `content` es el texto normalizado y filtrado por reglas activas y `content_hash` su SHA-256; `raw_content` es el texto normalizado antes de reglas y `raw_content_hash` su SHA-256; snapshot inmutable tras creación; `previous_snapshot_id` encadena la evidencia. | Módulo `checker` | Free 7 días; Starter 90 días; Pro 365 días; purga diaria. **Excepción:** el snapshot apuntado por `monitors.baseline_snapshot_id` se conserva mientras el monitor exista. |
| `change_candidates` | Cambio observado pendiente de verificación por re-chequeo. | `id` TEXT PK, `monitor_id` TEXT FK, `previous_snapshot_id` TEXT FK, `candidate_content` TEXT NOT NULL, `candidate_hash` TEXT NOT NULL, `candidate_raw_content` TEXT NOT NULL, `candidate_raw_hash` TEXT NOT NULL, `diff` TEXT NOT NULL, `detected_at` INTEGER NOT NULL, `verify_after` INTEGER NOT NULL, `status` TEXT NOT NULL DEFAULT `pending`, `verify_attempts` INTEGER NOT NULL DEFAULT 0, `last_verify_error` TEXT, `resolved_at` INTEGER, `created_event_id` TEXT, `created_at` INTEGER NOT NULL | `status` en (`pending`,`confirmed`,`transient`,`superseded`,`expired`); `candidate_content` es el texto filtrado y `candidate_raw_content` el normalizado antes de reglas; `candidate_hash <>` hash del baseline anterior; `candidate_content`/`diff`/raw son inmutables tras insertar; `pending` requiere `verify_after`; `confirmed` requiere `resolved_at` y `created_event_id`; `verify_attempts` entre 0 y 3; un solo candidato `pending` por monitor (el nuevo supersede al anterior). | Módulo `checker` | `pending` hasta resolverse; resueltos 7 días después de `resolved_at` (el contenido candidato se purga; los contadores quedan en `monitor_daily_stats`). |
| `monitor_rules` | Reglas de Noise Guard para ignorar ruido recurrente. | `id` TEXT PK, `monitor_id` TEXT FK, `type` TEXT NOT NULL, `pattern` TEXT NOT NULL, `active` INTEGER NOT NULL DEFAULT 1, `created_from_event_id` TEXT, `created_by_user_id` TEXT NOT NULL, `created_at` INTEGER NOT NULL, `updated_at` INTEGER NOT NULL | `type` en (`ignore_line_contains`,`ignore_regex`); texto literal máx. 500; regex máx. 200, válida y no peligrosa para ReDoS; máximo 20 reglas activas por monitor; única tupla activa (`monitor_id`,`type`,`pattern`). | Módulo `monitors` | Hasta eliminarla o eliminar el monitor; cambios registrados en `audit_logs`. |
| `events` | Cambios verificados e incidentes de salud, con estado de entrega del webhook. | `id` TEXT PK, `monitor_id` TEXT FK, `type` TEXT NOT NULL, `diff` TEXT, `details` TEXT, `previous_hash` TEXT, `current_hash` TEXT, `status` TEXT NOT NULL DEFAULT `pending`, `attempts` INTEGER NOT NULL DEFAULT 0, `next_attempt_at` INTEGER, `last_error` TEXT, `replay_count` INTEGER NOT NULL DEFAULT 0, `created_at` INTEGER NOT NULL, `delivered_at` INTEGER | `type` en (`change.detected`,`monitor.degraded`,`monitor.recovered`); `status` en (`pending`,`delivered`,`failed`); `attempts` entre 0 y 3; `delivered` requiere `delivered_at`; `details` es JSON válido sin secretos; `diff`/`details`/hashes son inmutables; solo cambia el estado de entrega. | Módulo `notifier` | Misma retención que snapshots y stats (Free 7d, Starter 90d, Pro 365d). |
| `event_feedback` | Feedback del usuario sobre utilidad de un evento (`useful` / `noise`). | `id` TEXT PK, `event_id` TEXT FK, `user_id` TEXT FK, `verdict` TEXT NOT NULL, `created_at` INTEGER NOT NULL, `updated_at` INTEGER NOT NULL | `verdict` en (`useful`,`noise`); `UNIQUE(event_id, user_id)`; solo el dueño del monitor puede votar; cascada al eliminar el evento. | Módulo `notifier` / `web` | Misma retención que el evento; se purga en cascada. |
| `monitor_daily_stats` | Agregados diarios para cobertura y Evidence Report sin guardar cada chequeo. | `monitor_id` TEXT FK, `day_start_at` INTEGER NOT NULL, `checks_total` INTEGER, `checks_success` INTEGER, `checks_failed` INTEGER, `verification_checks` INTEGER, `checks_noise_filtered` INTEGER, `candidates_created` INTEGER, `changes_confirmed` INTEGER, `changes_transient` INTEGER, `degraded_events` INTEGER, `recovered_events` INTEGER, `updated_at` INTEGER | PK (`monitor_id`,`day_start_at`); `day_start_at` es el inicio del día UTC en epoch ms; contadores ≥0; `checks_total` = chequeos programados (no incluye re-chequeos de verificación); upsert atómico por chequeo. | Módulo `checker` / `scheduler` | Free 7 días; Starter 90 días; Pro 365 días. |
| `evidence_reports` | Reporte de evidencia congelado y link read-only compartible. | `id` TEXT PK, `user_id` TEXT FK, `title` TEXT NOT NULL, `client_label` TEXT, `period_start` INTEGER NOT NULL, `period_end` INTEGER NOT NULL, `monitor_ids` TEXT NOT NULL, `payload` TEXT NOT NULL, `token_hash` TEXT UNIQUE NOT NULL, `expires_at` INTEGER NOT NULL, `revoked_at` INTEGER, `created_at` INTEGER NOT NULL, `last_viewed_at` INTEGER, `view_count` INTEGER NOT NULL DEFAULT 0 | `payload` es JSON congelado e inmutable; `token_hash` = SHA-256 de un token aleatorio de 256 bits; token plano se muestra una sola vez; `expires_at > created_at` y máx. 90 días desde creación; cuota mensual del plan; solo Starter/Pro; sin PII de la cuenta en el payload. | Módulo `evidence` | Link activo hasta `expires_at` o revocación; registro y payload se conservan 90 días después de expirar/revocar y luego se purgan. |
| `webhook_deliveries` | Log por intento de entrega de webhook (evento, replay o test). | `id` TEXT PK, `event_id` TEXT, `monitor_id` TEXT FK, `kind` TEXT NOT NULL, `attempt` INTEGER NOT NULL, `outcome` TEXT NOT NULL, `response_status` INTEGER, `error` TEXT, `duration_ms` INTEGER, `attempted_at` INTEGER NOT NULL | `kind` en (`event`,`replay`,`test`); `event_id` obligatorio salvo `test`; `outcome` en (`delivered`,`failed`); sin secretos ni tokens en `error`. | Módulo `notifier` | Misma retención que el evento/monitor; `test` se purga con la retención del plan. |
| `orders` | Órdenes de pago y activación de plan. | `id` TEXT PK, `user_id` TEXT FK, `plan` TEXT NOT NULL, `amount_usd_cents` INTEGER NOT NULL, `provider` TEXT NOT NULL, `provider_order_id` TEXT UNIQUE, `checkout_url` TEXT, `status` TEXT NOT NULL DEFAULT `pending`, `tx_hash` TEXT, `created_at` INTEGER NOT NULL, `paid_at` INTEGER, `expires_at` INTEGER | `plan` en (`starter`,`pro`); `amount_usd_cents > 0`; `status` en (`pending`,`callback_received`,`paid`,`expired`,`refunded`); `provider_order_id` único; `paid` requiere `tx_hash` no vacío. | Módulo `billing` | 7 años o plazo legal aplicable, nunca menos de 3 años. |
| `audit_logs` | Registro de acciones sensibles. | `id` TEXT PK, `actor_user_id` TEXT, `actor_type` TEXT NOT NULL, `action` TEXT NOT NULL, `target_type` TEXT, `target_id` TEXT, `metadata` TEXT, `created_at` INTEGER NOT NULL | `actor_type` en (`user`,`admin`,`system`); `metadata` es JSON válido sin secretos ni tokens; incluye acciones sobre reglas, reportes, secretos webhook, replay y rebaseline. | Módulo `admin` / `security` | 180 días. |
| `waitlist` | Emails y datos mínimos de calificación de interesados en la beta. | `id` TEXT PK, `email` TEXT UNIQUE NOT NULL, `role` TEXT, `client_count` INTEGER, `current_tool` TEXT, `main_pain` TEXT, `willingness_to_pay` TEXT, `source` TEXT, `consent_at` INTEGER NOT NULL, `created_at` INTEGER NOT NULL | Email único normalizado y máx. 254; `role` en (`agency`,`freelancer`,`developer`,`other`); `client_count` ≥0 o nulo; textos ≤500 caracteres; `consent_at` obligatorio; no guardar datos sensibles innecesarios. | Módulo `web` | Hasta contactar + 90 días o solicitud de borrado. |

## Relaciones

| Desde | Hacia | Relación | Cardinalidad |
| --- | --- | --- | --- |
| `users` | `sessions` | `has` | 1 a 0..N |
| `users` | `api_keys` | `has` | 1 a 0..N |
| `users` | `monitors` | `owns` | 1 a 0..N |
| `users` | `evidence_reports` | `creates` | 1 a 0..N |
| `users` | `orders` | `places` | 1 a 0..N |
| `users` | `audit_logs` | `performs` | 1 a 0..N |
| `monitors` | `snapshots` | `captures` | 1 a 0..N |
| `monitors` | `change_candidates` | `observes` | 1 a 0..N |
| `monitors` | `monitor_rules` | `has` | 1 a 0..N |
| `monitors` | `events` | `emits` | 1 a 0..N |
| `monitors` | `monitor_daily_stats` | `aggregates` | 1 a 0..N |
| `monitors` | `webhook_deliveries` | `logs` | 1 a 0..N |
| `events` | `event_feedback` | `receives` | 1 a 0..N |
| `events` | `webhook_deliveries` | `has` | 1 a 0..N |

```mermaid
erDiagram
    USERS ||--o{ SESSIONS : has
    USERS ||--o{ API_KEYS : has
    USERS ||--o{ MONITORS : owns
    USERS ||--o{ EVIDENCE_REPORTS : creates
    USERS ||--o{ ORDERS : places
    USERS ||--o{ AUDIT_LOGS : performs
    MONITORS ||--o{ SNAPSHOTS : captures
    MONITORS ||--o{ CHANGE_CANDIDATES : observes
    MONITORS ||--o{ MONITOR_RULES : has
    MONITORS ||--o{ EVENTS : emits
    MONITORS ||--o{ MONITOR_DAILY_STATS : aggregates
    MONITORS ||--o{ WEBHOOK_DELIVERIES : logs
    EVENTS ||--o{ EVENT_FEEDBACK : receives
    EVENTS ||--o{ WEBHOOK_DELIVERIES : has
    WAITLIST {
        TEXT id PK
        TEXT email UK
        TEXT role
        INTEGER client_count
        TEXT current_tool
        TEXT main_pain
        TEXT willingness_to_pay
        TEXT source
        INTEGER consent_at
        INTEGER created_at
    }
```

## Invariantes

- Toda consulta de datos de usuario filtra por `user_id` del usuario autenticado, salvo rutas internas de admin, scheduler y la lectura pública de `/r/:token` (que solo puede leer el payload congelado asociado a un `token_hash` válido, no revocado y no expirado).
- No existe contraseña almacenada; la autenticación web es por sesión emitida tras GitHub OAuth. Las API keys usan prefijo `al_live_`/`al_test_`.
- El número de monitores activos de un usuario nunca supera el límite de su plan; al bajar de plan se pausan los monitores sobrantes sin borrar datos, se revocan los links activos de Evidence Report y se conserva el baseline.
- **Snapshots:** solo se crean snapshots `baseline` (inicial, reset de selector/URL, rebaseline manual o ajuste por regla) y `verified_change` (cambio confirmado). Un chequeo sin cambios no crea snapshot. Los snapshots son inmutables y encadenan `previous_snapshot_id`; `content_hash` es SHA-256 del texto normalizado y filtrado, y `raw_content_hash` es SHA-256 del texto normalizado antes de reglas. `raw_content` se conserva para recalcular reglas sin re-fetch y para auditoría.
- **Baseline vigente:** `monitors.baseline_snapshot_id` y `monitors.last_hash` apuntan al último baseline verificado. El snapshot baseline vigente está exento de la purga por retención mientras el monitor exista; si se elimina el monitor, se borra en cascada.
- **Candidatos:** todo cambio válido crea un `change_candidate`. Con `verify_enabled=1` queda `pending` y no se emite evento ni se avanza baseline hasta el re-chequeo; si el re-chequeo coincide con el baseline queda `transient` sin evento; si coincide con el candidato se confirma; si aparece otro contenido se marca `superseded` y se crea un nuevo candidato contra el baseline vigente; si falla la verificación se reintenta hasta 3 intentos y luego `expired` sin evento. Con `verify_enabled=0`, el candidato se crea y confirma en el mismo chequeo. Todo evento `change.detected` proviene de un candidato `confirmed`.
- **Salud:** un fallo estructural (`selector_not_found`, `content_empty`, `content_shrunk`) o 2 fallos consecutivos de red/HTTP/timeout pasan el monitor a `degraded` y emiten `monitor.degraded` una sola vez en la transición. La extracción inválida **nunca** actualiza baseline ni crea candidatos. El primer chequeo válido posterior emite `monitor.recovered` y vuelve a `healthy`. `rebaseline` manual crea un snapshot `baseline` con razón `manual_rebaseline` sin `change.detected` y deja el monitor `healthy`.
- **Reglas de ruido:** se aplican después de extraer/normalizar y antes de calcular el hash filtrado y el diff. Crear, editar o borrar una regla recalcula el baseline vigente aplicando las reglas activas al `raw_content` del baseline (o al `candidate_raw_content` del candidato pendiente si la regla nace de “Ignore this change”), creando un nuevo snapshot `baseline` con razón `noise_rule` sin emitir `change.detected`; el candidato pendiente queda `superseded`. Los snapshots anteriores permanecen inmutables. Las reglas nunca modifican el contenido de snapshots ya creados y el recálculo no requiere un fetch adicional.
- **Eventos y feedback:** el payload (tipo, diff, details, hashes) de un evento es inmutable; solo cambia el estado de entrega (`status`, `attempts`, `next_attempt_at`, `last_error`, `delivered_at`, `replay_count`). Un evento `failed` tras 3 intentos puede reenviarse con `replay` conservando el mismo `event_id`. `event_feedback` es único por evento y usuario.
- **Webhooks:** la firma es HMAC-SHA256 sobre `${timestamp}.${raw_body}`; el timestamp y el `event_id` van en headers; los reintentos reutilizan el mismo `event_id`. Durante 24 h tras rotar el secreto se firma con el secreto actual y, opcionalmente, con el anterior. Los logs no guardan secretos ni cuerpos completos.
- **Evidence Reports:** el payload se congela al crear el reporte y no cambia aunque posteriormente se purguen eventos o cambie el plan; el token plano nunca se guarda, solo su hash; el link es una credencial transferible hasta expirar o revocarse; el HTML público no muestra email, github_login ni IDs internos de usuario; el reporte debe mostrar cobertura y valor incluso con 0 cambios verificados. Al bajar a Free se revocan los links activos.
- **Planes y pagos:** una orden pagada requiere `tx_hash` no vacío y monto coincidente con el precio del plan; no se guardan datos de tarjeta. El plan activo se calcula por `plan` y `plan_expires_at`; una orden vencida no activa plan.
- **Tokens:** tokens de sesión, API keys y tokens de Evidence Report se guardan solo como hash; el valor plano existe únicamente en la respuesta de creación. Los tokens de sesión/API usan 256 bits; los de reporte también.
- **Eliminación:** eliminar un monitor borra en cascada snapshots, candidatos, reglas, eventos, feedback, deliveries y stats; los Evidence Reports congelados se conservan hasta su expiración/revocación o hasta eliminar la cuenta, salvo revocación manual del usuario. Eliminar la cuenta hace soft delete, revoca sesiones/API keys/reportes y purga datos personales en 30 días, conservando órdenes por requisito legal y audit_logs sin PII innecesaria.

## Contratos de datos

| Contrato | Productor → consumidor | Payload | Regla de compatibilidad |
| --- | --- | --- | --- |
| `Monitor` API | Worker API → cliente REST/dashboard | `id`, `name`, `url`, `selector`, `client_label`, `interval_minutes`, `verify_enabled`, `verify_delay_seconds`, `webhook_url`, `active`, `health_status`, `health_reason`, `degraded_at`, `last_checked_at`, `last_success_at`, `consecutive_failures`, `last_error`, `created_at`, `updated_at` | Campos aditivos permitidos en `/api/v1`; campos existentes no se renombran ni eliminan; secretos nunca se devuelven en listados. |
| `Event` API | Worker API → cliente REST/dashboard | `id`, `monitor_id`, `type`, `diff`, `details`, `previous_hash`, `current_hash`, `status`, `attempts`, `replay_count`, `created_at`, `delivered_at`, `feedback` (resumen opcional) | Cambios de forma solo con nueva versión de API; `details` es JSON libre versionado por `type`. |
| `WebhookEvent` | Worker → webhook del cliente | `{ id, type, created_at, monitor: { id, name, url, client_label }, data: { ... }, dashboard_url }`; para `change.detected`, `data = { previous_hash, current_hash, diff, detected_at, verified_at, snapshot_id }`; para salud, `data = { reason, error_code, since, last_success_at }`; para `webhook.test`, `data = { message }` | Versión 1 del envelope con `data`; cambios incompatibles requieren nuevo `type` versionado (`change.detected.v2`) o `/api/v2`. |
| Firma de webhook | Worker → webhook del cliente | Headers `X-AlertLark-Signature: sha256=<hex>` (HMAC-SHA256 sobre `${timestamp}.${raw_body}`), `X-AlertLark-Timestamp`, `X-AlertLark-Event-Id`, `X-AlertLark-Delivery-Kind` (`event`,`replay`,`test`) y opcional `X-AlertLark-Signature-Previous` durante 24 h de rotación | Algoritmo fijo HMAC-SHA256; el receptor debe validar timestamp dentro de ±5 min y deduplicar por `X-AlertLark-Event-Id`. |
| `EvidenceReport` | Worker → navegador del cliente final en `/r/:token` | Payload congelado: `title`, `client_label`, `period_start/end`, `generated_at`, `monitors[]`, `coverage` (checks programados, éxito, fallo, %), `verified_changes[]` (fecha, monitor, hashes, diff), `health_incidents[]` (degraded/recovered, motivo, duración), `noise` (transitorios, checks filtrados, feedback útil/ruido, reglas activas), `webhooks` (entregados/fallidos, latencia mediana/máxima) | Contrato de lectura estable; el payload no se edita tras crear el reporte; cambios de esquema interno se renderizan con tolerancia a campos opcionales. |
| Callback PayGate.to | PayGate.to → Worker | Query params con `order_id` y parámetros del proveedor (`value_coin`, referencia); tratados como no confiables hasta verificación admin. | Se aceptan parámetros extra; solo `order_id` es obligatorio para asociar la orden. |
| Webhook FlatCryptoPay | FlatCryptoPay → Worker (Fase 5) | JSON firmado con HMAC-SHA256 e id de evento; estado `invoice.paid` | Verificación de firma, deduplicación por id de evento e idempotencia. |

La verificación de firmas y el tratamiento de callbacks se detallan en [SECURITY](SECURITY.md).

## Retención y eliminación

- **Retención por plan:** snapshots históricos, eventos, feedback, entregas de webhook y `monitor_daily_stats` se conservan Free 7 días, Starter 90 días y Pro 365 días. El snapshot baseline vigente de cada monitor se conserva siempre mientras el monitor exista.
- **Candidatos:** los `pending` se conservan hasta resolverse; los resueltos se purgan 7 días después de `resolved_at`. Los contadores agregados permanecen en `monitor_daily_stats` según el plan.
- **Evidence Reports:** el link expira a los 30 días por defecto (máximo 90) o al revocarse; el payload y metadatos se conservan 90 días después de expirar/revocar para historial del dueño y luego se purgan. Al bajar a Free se revocan los links activos.
- **Sesiones y API keys:** sesiones 7 días después de expirar/revocar; API keys revocadas 30 días; logs de auditoría 180 días; waitlist hasta 90 días tras contactar o solicitud de borrado.
- **Solicitudes de eliminación:** el usuario puede eliminar su cuenta desde ajustes o pedirlo por soporte; se marca `deleted_at`, se revocan sesiones/API keys/reportes y se purgan datos personales en máximo 30 días. El contenido monitoreado, candidatos, snapshots y reportes se eliminan con el monitor/cuenta.
- **Excepciones legales:** `orders` se conserva por obligación contable/fiscal (mínimo 3 años, objetivo 7 años) sin datos de tarjeta.
- **Purga:** un Cron diario elimina snapshots históricos fuera de retención (excepto baseline vigente), eventos y dependencias, feedback, deliveries, stats, candidatos resueltos, sesiones vencidas, API keys revocadas y reportes vencidos; la purga registra conteos en logs sin datos personales ni contenido.
- **Backups:** exports de D1 antes de migraciones y semanales; los backups tienen retención de 30 días y no se usan para atender solicitudes de borrado una vez expirados.

## Migración

- **Datos existentes:** no hay datos de producción; el proyecto es greenfield. El esqueleto de Fase 0 incluye una migración inicial sin aplicar a producción.
- **Estrategia:** migraciones SQL versionadas en `migrations/` aplicadas con `wrangler d1 migrations apply DB --remote`; antes de Fase 1 la migración inicial debe reflejar todas las tablas e índices de este documento (o añadir `0002_verified_evidence.sql` si `0001` ya se aplicó en local).
- **Riesgos de calidad:** no aplican datos heredados; el riesgo es que una migración futura rompa datos productivos. Mitigación: migraciones aditivas, export previo y prueba en D1 local antes de producción.

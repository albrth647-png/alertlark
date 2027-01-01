# Architecture — AlertLark

> **Estado vigente (2026-12-30):** ver [docs/ops/status-clarification-2026-12-30.md](../docs/ops/status-clarification-2026-12-30.md). Resumen: migraciones `0001`–`0022` aplicadas en D1 remota según documentación operativa del 2026-12-29 (siguiente libre `0024+`; `0023` reservada para índices de scans); **Web Bot Auth WB-1–WB-4 implementados en `src/modules/webbotauth/` con `WEB_BOT_AUTH_ENABLED=true` y well-known público verificado el 2026-12-30** (WB-5/dominio propio y la integración de firma/proxy con jobs del agente pendientes; E13/E14 diferidos); **conectores activos solo en beta cerrada del fundador** (`CONNECTORS_ENABLED=true`, allowlist de proveedores piloto, `CONNECTORS_CUSTOM_ENABLED=true`, MCP/WebMCP apagados y WebMCP sin adaptador real); `AGENT_READER_ENABLED=false` (Olas 0–4 implementadas en local). **Remediación 2026-12-30:** CI sin auto-deploy (deploy manual `workflow_dispatch` con `deploy=true` desde `master`), backups D1 en B2 privado sin artefactos GitHub, y WBA con API key/rotación corregida/logs minimizados en `master` pendiente de deploy manual; producción sigue en `db75140d`/`45f2cbdc` hasta el deploy manual. Las menciones a `CONNECTORS_ENABLED=false`, “conectores sin desplegar” o “agente documentado no implementado” en secciones fechadas 2026-12-28/29 son históricas.

## Resumen

- **Propósito del sistema:** detectar cambios en páginas web públicas, verificar que un cambio persiste antes de alertar, detectar monitores degradados, permitir corregir ruido con reglas, entregar alertas por webhook firmado y generar reportes de evidencia compartibles para clientes de agencias.
- **Estilo arquitectónico:** monolito en el edge (un Worker de Cloudflare) con módulos internos, base de datos SQLite gestionada (D1) y ejecución programada por Cron Trigger. Sin colas, sin contenedores, sin navegador headless, sin LLM y sin servicios pagos en el MVP.
- **Usuarios y plataformas:** usuarios de escritorio/móvil vía navegador; clientes de agencias que abren un Evidence Report read-only sin login; clientes de API vía HTTPS; scheduler de Cloudflare; sitios web externos; endpoints de webhook; pasarela de pago hospedada.
- **Principio de costo:** $0/mes de infraestructura hasta la primera orden pagada. El diseño evita guardar un snapshot por chequeo: solo persiste baseline, cambios verificados, candidatos temporales y agregados diarios.

## Diagrama de contexto

```mermaid
flowchart LR
    User[Usuario / agencia] --> Worker[Worker AlertLark]
    Client[Cliente de agencia / lector de evidencia] -->|GET /r/:token| Worker
    User --> GitHub[GitHub OAuth]
    GitHub --> Worker
    Worker --> GitHub
    Cron[Cloudflare Cron Trigger] --> Worker
    Worker --> D1[(Cloudflare D1)]
    Worker --> Target[Sitios web objetivo]
    Worker --> Webhook[Webhooks de clientes]
    Worker --> Pay[PayGate.to / FlatCryptoPay]
    Pay --> Worker
    Repo[Repositorio GitHub] --> GHA[GitHub Actions + Wrangler]
    GHA --> Worker
```

## Secuencia de ejecución: chequeo, verificación y entrega

```mermaid
sequenceDiagram
    participant Cron as Cloudflare Cron Trigger
    participant Worker as Worker AlertLark
    participant D1 as Cloudflare D1
    participant Target as Sitio web objetivo
    participant Hook as Webhook del cliente

    Cron->>Worker: scheduled() cada minuto
    Worker->>D1: SELECT monitores, candidatos pending y eventos vencidos
    D1-->>Worker: trabajo pendiente

    loop Monitores vencidos
        Worker->>Target: GET url con timeout de 10 s
        Target-->>Worker: HTML o JSON
        Worker->>Worker: HTMLRewriter extrae, normaliza, aplica Noise Guard, valida integridad y calcula hashes
        alt Primera ejecución exitosa sin baseline
            Worker->>D1: Guarda snapshot baseline y marca healthy
        else Hash filtrado igual al baseline
            Worker->>D1: Actualiza timestamps, salud y daily_stats (sin snapshot)
        else Error de red/HTTP o extracción inválida
            Worker->>D1: Registra error; no avanza baseline; degrada si corresponde
        else Hash distinto con extracción válida
            Worker->>D1: Crea change_candidate pending con verify_after; no avanza baseline ni notifica
        end
    end

    loop Candidatos pending con verify_after <= ahora
        Worker->>Target: Re-GET url
        Target-->>Worker: HTML o JSON
        Worker->>Worker: Extrae, aplica reglas y compara con baseline y candidato
        alt Coincide con el candidato
            Worker->>D1: Snapshot verified_change, baseline actualizado, candidato confirmed y evento change.detected
        else Coincide con el baseline
            Worker->>D1: Candidato transient; sin evento
        else Contenido válido distinto (tercer valor)
            Worker->>D1: Candidato superseded y nuevo candidato pending
        else Falla el re-chequeo
            Worker->>D1: Incrementa verify_attempts; reintenta o marca expired sin evento
        end
    end

    loop Eventos pending con next_attempt_at <= ahora
        Worker->>Hook: POST JSON firmado (timestamp + body)
        Hook-->>Worker: 2xx o error
        Worker->>D1: Registra webhook_delivery y actualiza attempts/status/backoff
    end
```

### Ciclo de vida de un candidato

```mermaid
stateDiagram-v2
    [*] --> pending: cambio válido detectado
    pending --> confirmed: re-chequeo coincide con el candidato (snapshot + change.detected)
    pending --> transient: re-chequeo coincide con el baseline (sin evento)
    pending --> superseded: aparece otro contenido válido
    pending --> pending: fallo de re-chequeo y quedan intentos
    pending --> expired: 3 intentos fallidos (sin evento)
    confirmed --> [*]
    transient --> [*]
    superseded --> [*]
    expired --> [*]
```

### Salud del monitor

```mermaid
stateDiagram-v2
    [*] --> healthy
    healthy --> healthy: chequeo válido
    healthy --> degraded: fallo estructural o 2 fallos consecutivos de red/HTTP/timeout
    degraded --> degraded: sigue fallando (sin evento nuevo)
    degraded --> healthy: chequeo válido (emite monitor.recovered)
```

Un fallo estructural es `selector_not_found`, `content_empty` (baseline no vacío y extracción vacía) o `content_shrunk` (baseline ≥200 caracteres y extracción actual <50% de su longitud). En estado `degraded` no se avanza el baseline ni se crean candidatos. El botón `rebaseline` manual crea un snapshot `baseline` con razón `manual_rebaseline` sin emitir `change.detected`.

## Secuencia de ejecución: login OAuth

```mermaid
sequenceDiagram
    participant U as Usuario
    participant W as Worker AlertLark
    participant G as GitHub OAuth
    participant D as Cloudflare D1

    U->>W: GET /auth/github
    W-->>U: Redirect a GitHub con state
    U->>G: Autoriza aplicación
    G-->>W: Callback con code y state
    W->>W: Valida state
    W->>G: Intercambia code por token y datos de usuario
    G-->>W: Perfil y email
    W->>D: Upsert usuario y crea sesión hasheada
    W-->>U: Set-Cookie HttpOnly y redirect a /app
```

## Stack técnico

| Capa | Elección | Razón |
| --- | --- | --- |
| Frontend | Plantillas HTML SSR generadas en el Worker con `escapeHtml` + JavaScript vanilla + CSS propio | Sin build de frontend ni framework pesado; SSR con escape explícito y CSP restrictiva, suficiente para landing, dashboard, formularios y vista pública imprimible del Evidence Report. |
| Backend | TypeScript estricto + Hono sobre Cloudflare Workers | Router ligero, tipado y despliegue en el edge con costo gratuito inicial. |
| Base de datos | Cloudflare D1 (SQLite) | Incluida en el plan gratuito, sin tarjeta; almacena monitores, snapshots de evidencia, candidatos, eventos, stats y reportes con retención controlada. |
| Hosting | Cloudflare Workers con subdominio `workers.dev` | $0 inicial, HTTPS incluido y sin comprar dominio hasta tener ingresos. |
| Scheduler | Cloudflare Cron Triggers | Disparador nativo cada minuto; hasta 5 triggers por cuenta en plan gratuito. Procesa chequeos, re-chequeos de candidatos y entregas pendientes. |
| Extracción | HTMLRewriter + `fetch` nativo | Extrae texto por selector CSS o `body` sin navegador headless ni GPU. |
| Verificación | Candidatos + re-chequeo programado en el mismo Cron | Confirma que el cambio persiste antes de alertar; no depende de un modelo de IA. |
| Salud | Máquina de estados en `monitors` + eventos | Detecta selector roto, extracción vacía/encogida y fallos repetidos; no avanza baseline inválido. |
| Ruido | Reglas literales/regex por línea aplicadas antes del hash | Permite ignorar banners, timestamps y ruido recurrente sin IA; el diff sigue siendo explicable. |
| Evidencia | Payload congelado en D1 + tokens hasheados | Reportes compartibles sin login, con expiración y revocación; impresión a PDF desde el navegador. |
| Auth | GitHub OAuth + sesiones propias hasheadas + API keys | Evita envío de emails y hashing de contraseñas en CPU gratuita; identidad verificada por GitHub. |
| Pagos | PayGate.to en MVP; FlatCryptoPay en Fase 5 | Checkout hospedado con tarjeta en USD y liquidación en USDC; no se almacenan datos de tarjeta. |
| Alertas | Webhooks HTTP firmados (Slack, Discord o endpoint propio) | Sin costo de email ni proveedor externo; integración estándar para agencias/devs. |
| CI/CD | GitHub Actions + Wrangler | Checks y dry-runs en CI; backups D1 semanales/pre-deploy en B2 privado; deploy manual de ambos Workers por `workflow_dispatch` con smoke test; migraciones D1 manuales con backup previo. |
| Observabilidad | Cloudflare Logs + estado en D1 | Diagnóstico básico sin costo adicional ni APM externo. |

## Componentes

| Componente | Responsabilidad | Depende de |
| --- | --- | --- |
| Usuario / navegador | Interactúa con landing, waitlist, dashboard, reportes y checkout hospedado. | Worker AlertLark, GitHub OAuth, pasarela de pago. |
| Lector de evidencia (cliente de agencia) | Abre `/r/:token` sin login para revisar o imprimir el reporte congelado. | Worker AlertLark (ruta pública). |
| Repositorio GitHub | Guarda código, migraciones y workflows. | GitHub Actions + Wrangler. |
| GitHub Actions + Wrangler | Ejecuta checks y dry-runs, exporta backups D1 a B2 privado y solo despliega manualmente (`workflow_dispatch`, `deploy=true`, `master`) el Worker principal y el proxy de checkout con smoke test; las migraciones D1 se aplican manualmente con backup previo. | Repositorio GitHub, Cloudflare Workers, Cloudflare D1, Backblaze B2. |
| Cloudflare Cron Trigger | Invoca `scheduled()` cada minuto. | Worker AlertLark. |
| Worker AlertLark | Enruta HTTP, sirve UI/API/evidencia, ejecuta chequeos y verificaciones, envía webhooks y gestiona órdenes. | Cloudflare D1, GitHub OAuth, sitios objetivo, webhooks de clientes, pasarela de pago. |
| Cloudflare D1 | Persiste usuarios, sesiones, API keys, monitores, reglas, snapshots, candidatos, eventos, feedback, deliveries, stats, reportes, órdenes, waitlist y auditoría. | Cloudflare Workers. |
| GitHub OAuth | Autentica identidad del usuario. | Usuario / navegador, Worker AlertLark. |
| PayGate.to / FlatCryptoPay | Cobra en USD con tarjeta y liquida USDC a la wallet del dueño; envía callback/webhook. | Usuario / navegador, Worker AlertLark. |
| Sitios web objetivo | Publican el contenido HTML/JSON que se monitorea. | Worker AlertLark (fetch saliente). |
| Webhooks de clientes | Reciben alertas JSON firmadas de cambios y salud. | Worker AlertLark (POST saliente). |

Los límites internos de módulos y sus interfaces están en [MODULES](MODULES.md).

## Flujos de datos

| Flujo | Disparador | Lee | Escribe |
| --- | --- | --- | --- |
| Login OAuth | Usuario visita `/auth/github` | Perfil de GitHub, estado OAuth | `users`, `sessions` |
| Alta/edición de monitor | Dashboard o API autenticada | Plan del usuario, límites, datos del formulario | `monitors`, `audit_logs` |
| Alta/edición de regla de ruido | Usuario en detalle de monitor o “Ignore this change” | Baseline vigente, reglas activas, diff del evento | `monitor_rules`, nuevo `snapshots` baseline (`noise_rule`), `monitors.last_hash`, `audit_logs` |
| Chequeo programado | Cron cada minuto | `monitors` vencidos, baseline vigente, reglas activas | `monitors.last_checked_at/next_check_at/last_success_at/health/reason/consecutive_failures`, `monitor_daily_stats`; snapshot solo si es baseline; `change_candidates` si hay cambio válido; `events` `monitor.degraded/recovered` en transiciones |
| Verificación de candidato | Cron cada minuto para `pending` con `verify_after <= now` | `change_candidates`, baseline vigente, reglas | `change_candidates.status/verify_attempts/resolved_at`, `snapshots` `verified_change`, `monitors` baseline/hash/health, `events` `change.detected` si se confirma, `monitor_daily_stats` |
| Entrega de alerta | Evento `pending` o reintento vencido | `events` pendientes, `monitors.webhook_url`, `webhook_max_attempts`, `webhook_retry_base_seconds`, secretos actual/anterior | `events.status/attempts/next_attempt_at/last_error/delivered_at`, `webhook_deliveries`, `audit_logs` si falla definitivamente; espera exponencial con jitter determinista |
| Test / replay webhook | Usuario autenticado | Monitor/evento del usuario, secreto vigente | `webhook_deliveries`; replay actualiza estado de entrega del evento sin duplicar el evento de dominio |
| Rotación de secreto | Usuario autenticado | Monitor del usuario | `monitors.webhook_secret/previous/prev_expires_at`, `audit_logs` |
| Feedback de evento | Usuario marca útil/ruido | Evento propio | `event_feedback`, métricas agregadas |
| Creación de Evidence Report | Usuario Starter/Pro elige periodo y monitores/cliente | `monitor_daily_stats`, `events`, `snapshots`, `change_candidates`, `event_feedback`, `monitor_rules`, plan | `evidence_reports` (payload congelado + hash del token), `audit_logs` |
| Lectura pública de evidencia | Cliente abre `/r/:token` | Hash del token, expiración/revocación, payload | `evidence_reports.last_viewed_at/view_count` (sin datos personales) |
| Alta de orden | Usuario elige plan | Plan, precio, datos del usuario | `orders` (`pending`), `audit_logs` |
| Callback de pago | PayGate.to llama al Worker (GET firmado) | URL registrada + query exacta (`order_id`, `address_in`, `coin`, `txid_in`, `value_coin`, `value_forwarded_coin`) | `orders` (`paid`, `tx_hash`, `paid_at`, `expires_at`), `users.plan/plan_expires_at`, `audit_logs`; idempotente por `tx_hash` único; al expirar/bajar de plan se pausan monitores sobrantes y se revocan reportes activos |
| Reconciliación de pago | Cron consulta `payment-status.php` con `ipn_token` solo para órdenes pendientes elegibles | Estado, `value_coin`, `coin`, `txid_out` | Misma activación automática; máximo 8 intentos espaciados 10 min; el callback firmado sigue siendo la vía principal |
| Purga diaria | Cron diario | Fechas de snapshots/eventos/stats/candidatos/reportes/sesiones | Elimina registros fuera de retención; conserva baseline vigente |

## Límites de costo y modelo “sin créditos”

El modelo comercial vende monitores e intervalo mínimo, no packs de checks. Para que siga siendo sostenible en Workers/D1 Free, el diseño acota el trabajo real:

| Plan | Monitores | Intervalo | Chequeos programados/día en el tope | Chequeos programados/mes (30 d) en el tope |
| --- | ---: | --- | ---: | ---: |
| Free | 1 (web o agente) | 1 h | 24 | ~720 |
| Starter | 15 | 30 min | 720 | ~21,600 |
| Pro | 60 | 15 min | 5,760 | ~172,800 |
| Agency (Fase 5, tentativo) | 250 | 5 min | 72,000 | ~2,160,000 |

- **Escrituras D1:** un chequeo normal actualiza el monitor y hace upsert de `monitor_daily_stats` (≈2–2,5 escrituras). No guarda snapshot si no cambió. Un cambio válido añade candidato y, si se confirma, snapshot + evento; los re-chequeos de verificación solo ocurren para cambios y tienen máximo 3 intentos. Un usuario Pro en el tope genera ≈14.4k escrituras/día (5,760 checks × 2,5); varios usuarios Pro en el tope acercarían el límite gratuito de 100k escrituras/día de D1, además del heartbeat y las consultas fijas del cron.
- **CPU/subrequests:** Workers Free da 10 ms de CPU por ejecución programada y 50 subrequests por invocación. El scheduler procesa como máximo `CHECK_BATCH_LIMIT` (default 5, tope 500) monitores por tick, prioriza candidatos con `verify_after <= now` y reparte `next_check_at` con jitter determinista de hasta 10 % hacia adelante para evitar picos en lockstep; los monitores vencidos restantes se drenan en los ticks siguientes. Las verificaciones añaden un fetch solo cuando hay un cambio pendiente. **Techo del lote:** 5 checks/minuto = 7.200/día globales (candidatos incluidos); un Pro maximizado a 15 min con jitter ronda 5.486/día (~3,8/min; 5.760/día nominal), así que cabe para un usuario pero consume ~76 % del cupo global del lote (~79 monitores a 15 min o ~300 a 1 h en total). Pro 10 min (~8.229/día, ~5,7/min) queda diferido porque exige subir `CHECK_BATCH_LIMIT` con margen (≥6 de media) junto con Workers Paid, que además eleva el tope de subrequests por tick. **Posible inanición:** una cola sostenida de ≥5 candidatos vencidos/minuto consume todo el cupo y retrasa monitores regulares; el riesgo está acotado (≤3 intentos por candidato y solo se generan desde checks previos) pero debe medirse en carga y, si aparece, reservar cupo para monitores vencidos.
- **Índices D1 (migración `0023_add_scan_indexes.sql`):** `expirePlans` y `cleanupExpiredWebhookSecrets` hacen scans por minuto; la migración aditiva añade `idx_users_plan_expires` y `idx_monitors_webhook_prev_expires` y requiere backup previo y aplicación manual. Su estado de aplicación está en `blueprint/SCHEMA.md`. Sin esos índices, el techo de lecturas gratuitas baja con el número de usuarios y monitores.
- **Umbral de upgrade:** la escalera vigente 1 h/30 min/15 min no tiene Workers Paid como prerrequisito para un usuario; pasar a Workers Paid ($5/mes) si se retoma Pro 10 min en producción (60 monitores a 10 min superan el techo del lote de 5/min), antes de superar ~250 monitores activos o de usar intervalos de 5 min de forma generalizada, y cuando las métricas de D1 se acerquen a los límites gratuitos. El presupuesto actual es $0; el upgrade se financia con ingresos y un solo Starter ($19) lo cubre (ver [TRD](TRD.md#requisitos-no-funcionales)).
- **Anti-abuso:** máximo 20 reglas activas por monitor, 3 intentos de verificación por candidato, cuotas de Evidence Report por plan, links con expiración y sin API pública de reportes sin cuenta.
- **Free y agente lector:** Free permite 1 monitor activo en total, ya sea web o del agente (no se suman). Los snapshots estructurados (`structured_json`/`structured_ref`) se retienen 7 días Free / 90 Starter / 365 Pro. La cuota diaria de jobs del agente se calibra operativamente antes de la beta.

## Vista de despliegue

```mermaid
flowchart TD
    Browser[Navegador del usuario] --> CF[Worker AlertLark]
    Client[Cliente lee /r/:token] --> CF
    Cron[Cloudflare Cron Trigger] --> CF
    GitHub[Repositorio GitHub] --> Actions[GitHub Actions + Wrangler]
    Actions -->|deploy| CF
    Actions -->|backup D1| D1[(Cloudflare D1)]
    CF --> D1
    CF --> OAuth[GitHub OAuth]
    CF --> Sites[Sitios web objetivo]
    CF --> Hooks[Webhooks de clientes]
    CF --> Pay[PayGate.to / FlatCryptoPay]
    Pay --> CF
```

## Operaciones

- **Entornos:** local con `wrangler dev` y D1 local; producción en Cloudflare con subdominio `workers.dev`. No hay entorno staging separado en el MVP; los PR usan `wrangler deploy --dry-run` y tests.
- **CI/CD:** GitHub Actions (`.github/workflows/ci.yml`) trabaja sobre la rama `master`: el job `checks` ejecuta `npm ci`, lint, format:check, typecheck, tests, `npm run audit:prod`, validación de scripts (incluido `scripts/b2-upload-backup.mjs`) y dry-runs de ambos Workers en PR/push; `d1-backup` semanal (domingos 03:00 UTC) o por `workflow_dispatch` sin deploy, solo en `refs/heads/master`, sube el export D1 a B2 privado (prefijo `d1-backups`) mediante `scripts/b2-upload-backup.mjs`; el job `deploy` solo se ejecuta manualmente con `workflow_dispatch` (`inputs.deploy == true`) desde `master`, sube el backup pre-deploy a B2 privado (prefijo `d1-pre-deploy`), despliega `alertlark` y `alertlark-paygate` con Wrangler y ejecuta smoke test de `/health`. No hay auto-deploy en push ni artefactos `.sql` en GitHub (AUD-01/02 remediados). Las migraciones D1 son manuales con backup previo; CI no las aplica. Secretos de Worker: `ADMIN_TOKEN`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `BETA_ALLOWLIST`, `PAYGATE_WALLET_ADDRESS`, `PAYGATE_PUBLIC_KEY`, `PAYGATE_PUBLIC_KEY_PREVIOUS` (opcional, rotación), `PAYGATE_PUBLIC_KEY_ID_PREVIOUS` (opcional), `WEB_BOT_AUTH_PRIVATE_KEY`, `WEB_BOT_AUTH_KEY_ID`, `WEB_BOT_AUTH_PRIVATE_KEY_PREVIOUS`/`WEB_BOT_AUTH_KEY_ID_PREVIOUS` (opcionales, rotación) y `PAYGATE_API_ENDPOINT` (este último en el Worker proxy de checkout). Secretos de GitHub Actions: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `B2_ENDPOINT`, `B2_REGION`, `B2_BUCKET`, `B2_APPLICATION_KEY_ID`, `B2_APPLICATION_KEY`. Variables no secretas: `APP_NAME`, `APP_URL`, `BETA_MODE`, `PAYMENTS_ENABLED`, `PAYMENT_PROVIDER`, `PAYGATE_CHECKOUT_DOMAIN`, `PAYGATE_PUBLIC_KEY_ID` (default `v1`), `VERIFICATION_ENABLED`, `EVIDENCE_REPORTS_ENABLED`. Migraciones aplicadas en D1 remota: `0001`–`0022` (`0001`–`0007` el 2026-12-25, `0008`–`0013` el 2026-12-28, `0014`–`0019` el 2026-12-28/29, `0020`–`0022` el 2026-12-29). `0008_connectors.sql` se corrigió antes de aplicar (CHECK de `source_type` y `auth_type` ampliados para `session_agent`, `webmcp` y `mcp`). La siguiente migración libre es `0024+` (`0023_add_scan_indexes.sql` ocupa `0023`; ver `blueprint/SCHEMA.md`), con backup previo; se mantienen `CONNECTORS_ENABLED=true` solo en beta cerrada del fundador y `AGENT_READER_ENABLED=false`. C1–C5 están desplegados y verificados (`/health` OK) el 2026-12-28. Producción sigue en versiones `db75140d` (principal) y `45f2cbdc` (paygate) hasta un deploy manual; la remediación WBA AUD-03/04/05 está en `master` pendiente de deploy.
- **Monitoreo y alertas:** endpoint `/health` verifica Worker y una consulta trivial a D1; logs estructurados en Cloudflare Logs; dashboard admin lista monitores `degraded`/vencidos, candidatos pendientes, eventos webhook `failed`, reportes activos y órdenes pendientes. Alertas externas de infraestructura: notificaciones de Cloudflare y fallo de workflow de GitHub Actions. El Evidence Report muestra huecos de cobertura para que el usuario detecte fallos del Cron/checker.
- **Feature flags de rollback:** `VERIFICATION_ENABLED=false` permite confirmar cambios sin re-chequeo si la verificación tuviera un problema operativo (el monitoreo por monitor sigue disponible); `EVIDENCE_REPORTS_ENABLED=false` deshabilita la creación/lectura de reportes nuevos sin borrar datos (`EVIDENCE_REPORTS_ENABLED=true` desde Fase 2 y activo en producción); `PAYMENTS_ENABLED=false` desactiva el cobro y el procesamiento de pagos; en producción está en `true` desde el 2026-12-25 por decisión explícita del fundador, con el pago real de prueba y la revisión legal/fiscal aún pendientes de evidencia.
- **Backups y recuperación:** export de D1 con `wrangler d1 export` antes de cada migración; exports semanales y pre-deploy subidos a Backblaze B2 privado con `scripts/b2-upload-backup.mjs` (prefijos `d1-backups`/`d1-pre-deploy`), nunca como artefactos de GitHub; se eliminaron los 17 artefactos antiguos el 2026-12-30 (AUD-02). Restauración: crear D1 nuevo desde export, verificar datos y cambiar binding. Rollback de código: `wrangler rollback` al deployment anterior.

## Riesgos

- **Pasarela de pago:** PayGate.to puede fallar o congelar fondos; se mitiga con callback firmado, validación de orden/monto/tx, reconciliación limitada, prueba real pequeña y migración a FlatCryptoPay/cripto-only.
- **Límites de Workers/D1 Free:** CPU de 10 ms por ejecución programada y escrituras D1; se mitiga con lotes pequeños acotados (`CHECK_BATCH_LIMIT`), jitter determinista, baseline-only snapshots, stats agregadas, índices D1 y Workers Paid si se retoma Pro 10 min en producción o se supera el techo operativo (el default 5 limita a 7.200 checks/día; un Pro a 15 min con jitter ronda 5.486/día y cabe para un usuario, pero no para varios maximizados a la vez).
- **Cron único:** si el Cron no se ejecuta, no hay chequeos ni alertas; se mitiga con `/health`, smoke checks, cobertura visible y alertas `overdue`.
- **Verificación y latencia:** un cambio persistente alerta tras el re-chequeo (60 s por defecto); se mitiga con configuración por monitor y posibilidad de desactivar verificación.
- **Reglas de ruido:** una regla amplia puede ocultar un cambio o una regex puede consumir CPU; se mitiga con preview, límites de longitud, validación anti-ReDoS y texto acotado.
- **Evidencia compartida:** fuga de un link; se mitiga con token de 256 bits, hash en D1, expiración/revocación, `noindex`, `no-store`, `no-referrer` y sin PII.
- **Sitios objetivo:** bloqueo anti-bot, HTML dinámico o respuestas grandes; se mitiga con timeout, límite de tamaño, salud visible y soporte JSON posterior.
- **Dependencia de GitHub OAuth:** caída de GitHub o cuenta sin email; se mitiga con mensaje claro y magic link en Fase 5.
- **SSRF:** URLs controladas por usuarios; se mitiga con validación estricta en [SECURITY](SECURITY.md).

## Fase 4 — slices C1–C5 (desplegados el 2026-12-28)

En la rama `audit/offline-tooling` (commits `dacc351` y `1cc77fa`) están implementados C1 (review queue), C2 (Noise Ledger), C3 (clustering entre monitores), C4 (Noise Packs) y C5 (ventanas de mantenimiento), con rutas web y migraciones `0009`–`0013`. **Desplegados en producción el 2026-12-28:** migraciones `0008`–`0013` aplicadas en D1 remota (backup `backups/d1-backup-pre-c1c5-20261228-063959.sql`), Worker principal versión `86714f67` y `/health` OK. La suite actual es de 31 archivos/301 tests (29/291 en Workers + 2/10 en Node). C6–C18 siguen pendientes.

## Conectores (beta cerrada desde el 2026-12-29)

Implementación de conectores desplegada y activa solo en beta cerrada para el fundador: `CONNECTORS_ENABLED=true`, `CONNECTORS_BETA_ALLOWLIST` (secreto de Cloudflare) con su cuenta, `CONNECTORS_PROVIDERS` con proveedores piloto (Google Workspace, Notion, Shopify, WooCommerce, Stripe, HubSpot, Atlassian, Microsoft 365, `custom_api`, `custom_oauth`), `CONNECTORS_CUSTOM_ENABLED=true` y `CONNECTOR_TOKEN_KEY_VERSION=1`; migración `0008` corregida y aplicada en D1 remota el 2026-12-28 con los `CHECK` de `monitors.source_type` y `auth_type` ampliados (`session_agent`, `webmcp`, `mcp`). Los proveedores OAuth aún requieren sus `CONNECTOR_*_CLIENT_ID`/`_SECRET`; `custom_api` es el único operativo hoy con token de usuario. **MCP/WebMCP apagados en la beta actual** (MCP gated en código; WebMCP sin adaptador real). La secuencia aplicada es `0008` → `0009`–`0013` → `0014`–`0022` con backup previo.

## Agente lector (implementado en local, `AGENT_READER_ENABLED=false`)

**Estado 2026-12-30:** Olas 0–4 implementadas en local (`src/modules/agent/`, `agent-app/`, migraciones `0021`–`0022` aplicadas en D1 remota el 2026-12-29), con `AGENT_READER_ENABLED=false`. **Web Bot Auth (E12): WB-1–WB-4 implementados y activos en `workers.dev` con `WEB_BOT_AUTH_ENABLED=true`; WB-5/dominio propio y la integración de firma/proxy con jobs del agente pendientes; E13/E14 diferidos.** El texto siguiente describe el diseño/contrato de investigación; para el estado vigente rige [docs/ops/status-clarification-2026-12-30.md](../docs/ops/status-clarification-2026-12-30.md). Feature futura (Fase 4+), no del MVP. Solo lectura en webs y, sujeto a P10, en Amazon con sesión; sin IA. El Worker nunca navega; crea órdenes (`agent_jobs`) que un agente en el dispositivo del cliente reclama, ejecuta y devuelve. Reutiliza `snapshots`, `change_candidates`, `events`, `monitor_daily_stats`, `evidence_reports` y `audit_logs`; añade tablas `agent_devices`, `agent_enrollment_codes`, `agent_jobs`, `agent_approvals`, `push_subscriptions` y `agent_keys` (Web Bot Auth con Ed25519; **desde la segunda ronda del 2026-12-28 la clave privada es del operador y vive en el Worker, no en el dispositivo; ver más abajo**), las columnas opcionales `snapshots.structured_json`/`snapshots.structured_ref` y permite `monitors.source_type = 'session_agent'` (migración aditiva **`0024+`**, coordinada con `0008`, con backup previo y aplicación manual; `0023` está reservada para índices de scans). El contrato canónico de tablas, `source_config`, snapshot estructurado, errores y límites está en `docs/research/agente-lector-validacion-tecnica-2026-12-27.md` (A2–A3) y `docs/research/agente-lector-huecos-restantes-2026-12-27.md`.

Aclaraciones para no contradecir el blueprint vigente:
- La restricción "sin navegador headless" del MVP aplica al Worker/infraestructura de AlertLark. El agente lector usa un navegador (Camoucat) en el dispositivo del cliente, no en el Worker.
- Screenshots y monitoreo de páginas con login son Fase 4+, no MVP. Sin screenshots en los primeros slices; si se habilitan en Fase 4+, solo opt-in por monitor, área de contenido, nunca pantallas de login, enmascarar campos sensibles por selector, almacenamiento local/solo hash (no D1 ni Evidence Report en el MVP), plan de retención y consentimiento explícito; implementar en D10 cuando P9/legal lo permitan.
- OTP por correo (IMAP) es email de entrada; no se envían alertas por email en el MVP.
- Amazon con sesión está en zona gris legal: sus ToS prohíben scraping con sesión. Queda fuera de la beta pública hasta el go/no-go escrito de la revisión legal P10 y el opt-in explícito por plataforma; si P10 lo rechaza, se retira de Amazon del alcance del agente. Incluir la matriz ToS por plataforma en P10 y registrarla en `MEMORY.md` antes de anunciar.
- Plan gratis y retención: Free permite 1 monitor activo total (web o agente, no ambos); los snapshots estructurados se retienen 7 días Free / 90 Starter / 365 Pro; los intervalos mínimos son Free 1 h / Starter 30 min / Pro 15 min (actualizados el 2027-01-01; Pro 10 min diferido hasta contar con Workers Paid y subir el lote). La cuota diaria de jobs del agente es calibración operativa antes de la beta, no una pregunta de producto abierta.
- Secuencia de migraciones: `0008` corregida (CHECK ampliado para `session_agent`, `webmcp` y `mcp`) y `0009`–`0013` aplicadas en D1 remota el 2026-12-28 con backup `backups/d1-backup-pre-c1c5-20261228-063959.sql`; `0014`–`0022` aplicadas el 2026-12-28/29 según documentación operativa; siguiente `0024+` con backup previo (`0023` reservada para índices de scans). Estado vigente de flags: `AGENT_READER_ENABLED=false`; `CONNECTORS_ENABLED=true` en beta cerrada solo para el fundador; MCP/WebMCP apagados.
- "Costo $0" se refiere a infraestructura; las apps (Tauri 2 en escritorio y Android experimental) son trabajo nuevo no en el stack actual. Durante prototipo/beta cerrada se mantiene distribución $0: builds PC sin firma/autofirma, APK Android sideload, checksum SHA-256 público y aviso claro de instalación; revisar tras primeros ingresos o requisito de piloto.
- **App de escritorio Tauri 2 (decisión 2026-12-28, segunda ronda):** CSP explícito y restringido (en Tauri 2 la protección CSP solo se activa si se configura), clave de firma propia del updater obligatoria y respaldada fuera del repositorio, y keychain del SO con fallback de passphrase/recovery si Linux Secret Service/D-Bus no está disponible. Desbloquea E8/E9/E16.
- Android es experimental (Chrome/WebView, más detectable); no se garantiza éxito en sitios con anti-bot. CAPTCHA no se resuelve: se pausa y pide al humano. **Riesgo aceptado explícitamente por el fundador el 2026-12-28 (segunda ronda):** se conocen el límite de 6 h/24 h de servicios en primer plano `dataSync`/`mediaProcessing` en Android 15+ y la verificación de desarrollador de Android con fricción de sideload; se mantiene la etiqueta experimental y no se promete vigilancia continua 24/7.
- P9 (validación humana de Fase 0) está **diferida** por decisión del fundador (2026-12-27); se reanuda cuando el prototipo de agente/conectores y C6–C18 estén mínimamente listos, y siempre antes del registro público o de escalar planes (coordinada con P11 para el pago real). No bloquea esta feature hasta ese trigger.
- Flag `AGENT_READER_ENABLED=false` (implementado y apagado).
- Web Bot Auth / WebMCP / MCP: **estado 2026-12-30:** Web Bot Auth WB-1–WB-4 implementados en `src/modules/webbotauth/` (JWKS Ed25519 en `/.well-known/http-message-signatures-directory`, firma RFC 9421 en `POST /api/v1/web-bot-auth/sign`), con `WEB_BOT_AUTH_ENABLED=true` en `wrangler.toml` y well-known público verificado el 2026-12-30; **WB-5/dominio propio (Cloudflare Verified Bots) diferido por presupuesto** y la integración de firma/proxy con jobs del agente y `agent_keys` en `0024+` pendientes; MCP/WebMCP apagados en la beta actual y WebMCP sin adaptador real (MCP gated en código, `monitorSourceTypeSupported()` excluye `webmcp`). **Web Bot Auth — Opción A aprobada el 2026-12-28 (segunda ronda):** la clave privada Ed25519 es del operador y vive en el Worker/servidor de AlertLark, nunca en dispositivos de clientes ni en D1; el Worker firma las peticiones o actúa de proxy para jobs autorizados, con autorización por job, revocación y auditoría. El directorio público se publica en `/.well-known/http-message-signatures-directory`; en `workers.dev` el protocolo funciona para verificación manual, pero Cloudflare Verified Bots exige dominio propio. **Remediación AUD-03/04/05 (2026-12-30, en `master` pendiente de deploy manual):** `POST /api/v1/web-bot-auth/sign` exige flag + `requireApiKey` (404 con flag apagado antes de auth; 401 sin API key), la rotación importa `WEB_BOT_AUTH_PRIVATE_KEY_PREVIOUS` y publica dos claves con caché 300 s, y los logs registran solo `target_host`. Producción mantiene el código anterior hasta el deploy manual; siguen abiertos la autorización por job, el rate limit específico y el vínculo con `agent_keys`.
- PWA push + ntfy: la aprobación usa **number matching/transferencia de secreto** con dirección adaptativa según dónde esté el usuario en ese momento (app de escritorio ↔ PWA móvil), código aleatorio de ≥6 dígitos, un solo uso, TTL 5 min, límite de tasa de envíos e intentos fallidos, y sin botón simple “Aprobar/Denegar” (NIST SP 800-63B-4). `ntfy` es opt-in y está apagado por defecto; topic aleatorio de alta entropía por usuario/dispositivo; sin PII ni secretos en el mensaje; aviso claro de que el canal no está cifrado E2E; fallback automático solo con consentimiento explícito.
- Bóveda: una DEK aleatoria de 256 bits cifra la bóveda con AES-256-GCM; `KEK_keychain` (256 bits, keychain del SO) envuelve la DEK para uso diario; `KEK_recovery` derivada con Argon2id de un recovery code de 160 bits + passphrase envuelve la misma DEK; el recovery code se muestra una sola vez; sin recovery code + passphrase no hay recuperación. Los parámetros exactos de Argon2id se calibran en hardware lento objetivo antes de E8. En Linux, si Secret Service/D-Bus no está disponible, la app debe seguir permitiendo el desbloqueo con passphrase/recovery.
- Almacenamiento: D1 sigue siendo la fuente de verdad del estado relacional y conserva las columnas `NOT NULL` (`snapshots.content`/`raw_content`, `change_candidates` pendientes, `evidence_reports.payload` para `/r/:token`). Backblaze B2 (sin tarjeta, 10 GB gratis) guarda solo `snapshots.structured_json` cuando supera 32 KB (`structured_ref`, clave `snapshots/<id>.json`) y backups cifrados de la bóveda; `payload_ref` se difiere a una migración futura si hiciera falta. No sustituye columnas de D1.
- Heartbeat y polling (aprobados el 2026-12-28): heartbeat cada 60 s ±5 s; `last_seen_at` se escribe en D1 como máximo cada 5 min (~288 escrituras/día/dispositivo); offline si `last_seen_at` >10 min (el hueco 6 original decía >3 min, incompatible con el throttle); `POST /api/v1/agent/poll` como máximo cada 60 s en reposo (≤2.880 requests/día/dispositivo; ~1.440 con poll de 60 s) y 10–15 s solo con lease activo. Medir 1/10/100 dispositivos antes de la beta y financiar Workers Paid con ingresos si hace falta.
- Estado remoto: la documentación operativa del 2026-12-29 registra `0001`–`0022` aplicadas en D1 remota y Workers desplegados; la verificación independiente del esquema y del SHA desplegado queda para la auditoría (F0). Ver “Estado vigente (2026-12-30)” en `blueprint/MEMORY.md` y [docs/ops/status-clarification-2026-12-30.md](../docs/ops/status-clarification-2026-12-30.md).

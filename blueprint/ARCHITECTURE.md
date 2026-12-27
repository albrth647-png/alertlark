# Architecture — AlertLark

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
| CI/CD | GitHub Actions + Wrangler | Checks, backups D1, deploy de ambos Workers y smoke test automatizados; migraciones D1 manuales con backup previo. |
| Observabilidad | Cloudflare Logs + estado en D1 | Diagnóstico básico sin costo adicional ni APM externo. |

## Componentes

| Componente | Responsabilidad | Depende de |
| --- | --- | --- |
| Usuario / navegador | Interactúa con landing, waitlist, dashboard, reportes y checkout hospedado. | Worker AlertLark, GitHub OAuth, pasarela de pago. |
| Lector de evidencia (cliente de agencia) | Abre `/r/:token` sin login para revisar o imprimir el reporte congelado. | Worker AlertLark (ruta pública). |
| Repositorio GitHub | Guarda código, migraciones y workflows. | GitHub Actions + Wrangler. |
| GitHub Actions + Wrangler | Ejecuta checks, exporta backups D1 y despliega el Worker principal y el proxy de checkout con smoke test; las migraciones D1 se aplican manualmente con backup previo. | Repositorio GitHub, Cloudflare Workers, Cloudflare D1. |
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
| Free | 2 | 6 h | 8 | ~240 |
| Starter | 15 | 1 h | 360 | ~10,800 |
| Pro | 60 | 15 min | 5,760 | ~172,800 |
| Agency (Fase 5, tentativo) | 250 | 5 min | 72,000 | ~2,160,000 |

- **Escrituras D1:** un chequeo normal actualiza el monitor y hace upsert de `monitor_daily_stats` (≈2 escrituras). No guarda snapshot si no cambió. Un cambio válido añade candidato y, si se confirma, snapshot + evento; los re-chequeos de verificación solo ocurren para cambios y tienen máximo 3 intentos. Un usuario Pro en el tope genera ≈11.5k escrituras/día; varios usuarios Pro en el tope acercarían el límite gratuito de 100k escrituras/día de D1.
- **CPU/subrequests:** Workers Free da 10 ms de CPU por ejecución programada y 50 subrequests por invocación. El scheduler procesa lotes pequeños de monitores, candidatos y entregas; las verificaciones añaden un fetch solo cuando hay un cambio pendiente.
- **Umbral de upgrade:** pasar a Workers Paid ($5/mes) antes de superar ~250 monitores activos o de usar intervalos de 5 min de forma generalizada, y cuando las métricas de D1 se acerquen a los límites gratuitos. El upgrade se financia con ingresos (ver [TRD](TRD.md#requisitos-no-funcionales)).
- **Anti-abuso:** máximo 20 reglas activas por monitor, 3 intentos de verificación por candidato, cuotas de Evidence Report por plan, links con expiración y sin API pública de reportes sin cuenta.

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
- **CI/CD:** GitHub Actions (`.github/workflows/ci.yml`) trabaja sobre la rama `master`: el job `checks` ejecuta `npm ci`, lint, format:check, typecheck, tests, `npm run audit:prod` y dry-runs de ambos Workers en PR/push; `d1-backup` semanal (domingos 03:00 UTC) y backup pre-deploy en push a `master` suben exports D1 como artefactos con 30 días de retención; el job `deploy` (solo push a `master`) hace backup, despliega `alertlark` y `alertlark-paygate` con Wrangler y ejecuta smoke test de `/health`. Las migraciones D1 son manuales con backup previo; CI no las aplica. Secretos de Worker: `ADMIN_TOKEN`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `BETA_ALLOWLIST`, `PAYGATE_WALLET_ADDRESS`, `PAYGATE_PUBLIC_KEY`, `PAYGATE_PUBLIC_KEY_PREVIOUS` (opcional, rotación), `PAYGATE_PUBLIC_KEY_ID_PREVIOUS` (opcional) y `PAYGATE_API_ENDPOINT` (este último en el Worker proxy de checkout). Secretos de GitHub Actions: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`. Variables no secretas: `APP_NAME`, `APP_URL`, `BETA_MODE`, `PAYMENTS_ENABLED`, `PAYMENT_PROVIDER`, `PAYGATE_CHECKOUT_DOMAIN`, `PAYGATE_PUBLIC_KEY_ID` (default `v1`), `VERIFICATION_ENABLED`, `EVIDENCE_REPORTS_ENABLED`. Migraciones aplicadas en D1 remota: `0001`–`0007` (`0006_rate_limits.sql` y `0007_webhook_retry_settings.sql` el 2026-12-25 tras backup).
- **Monitoreo y alertas:** endpoint `/health` verifica Worker y una consulta trivial a D1; logs estructurados en Cloudflare Logs; dashboard admin lista monitores `degraded`/vencidos, candidatos pendientes, eventos webhook `failed`, reportes activos y órdenes pendientes. Alertas externas de infraestructura: notificaciones de Cloudflare y fallo de workflow de GitHub Actions. El Evidence Report muestra huecos de cobertura para que el usuario detecte fallos del Cron/checker.
- **Feature flags de rollback:** `VERIFICATION_ENABLED=false` permite confirmar cambios sin re-chequeo si la verificación tuviera un problema operativo (el monitoreo por monitor sigue disponible); `EVIDENCE_REPORTS_ENABLED=false` deshabilita la creación/lectura de reportes nuevos sin borrar datos (`EVIDENCE_REPORTS_ENABLED=true` desde Fase 2 y activo en producción); `PAYMENTS_ENABLED=false` desactiva el cobro y el procesamiento de pagos; en producción está en `true` desde el 2026-12-25 por decisión explícita del fundador, con el pago real de prueba y la revisión legal/fiscal aún pendientes de evidencia.
- **Backups y recuperación:** export de D1 con `wrangler d1 export` antes de cada migración; export semanal guardado como artefacto de GitHub Actions con retención de 30 días. Restauración: crear D1 nuevo desde export, verificar datos y cambiar binding. Rollback de código: `wrangler rollback` al deployment anterior.

## Riesgos

- **Pasarela de pago:** PayGate.to puede fallar o congelar fondos; se mitiga con callback firmado, validación de orden/monto/tx, reconciliación limitada, prueba real pequeña y migración a FlatCryptoPay/cripto-only.
- **Límites de Workers/D1 Free:** CPU de 10 ms por ejecución programada y escrituras D1; se mitiga con lotes pequeños, baseline-only snapshots, stats agregadas, intervalos conservadores y Workers Paid cuando haya ingresos.
- **Cron único:** si el Cron no se ejecuta, no hay chequeos ni alertas; se mitiga con `/health`, smoke checks, cobertura visible y alertas `overdue`.
- **Verificación y latencia:** un cambio persistente alerta tras el re-chequeo (60 s por defecto); se mitiga con configuración por monitor y posibilidad de desactivar verificación.
- **Reglas de ruido:** una regla amplia puede ocultar un cambio o una regex puede consumir CPU; se mitiga con preview, límites de longitud, validación anti-ReDoS y texto acotado.
- **Evidencia compartida:** fuga de un link; se mitiga con token de 256 bits, hash en D1, expiración/revocación, `noindex`, `no-store`, `no-referrer` y sin PII.
- **Sitios objetivo:** bloqueo anti-bot, HTML dinámico o respuestas grandes; se mitiga con timeout, límite de tamaño, salud visible y soporte JSON posterior.
- **Dependencia de GitHub OAuth:** caída de GitHub o cuenta sin email; se mitiga con mensaje claro y magic link en Fase 5.
- **SSRF:** URLs controladas por usuarios; se mitiga con validación estricta en [SECURITY](SECURITY.md).

## Conectores (WIP en rama `feat/connectors`)

Implementación local de C2–C4: OAuth real, feature gates, límites, lifecycle, adaptadores y UI. No desplegado; `CONNECTORS_ENABLED=false`; migración `0008` no aplicada en D1 remota.

## Futuro: agente lector (documentado, no implementado)

Feature futura (Fase 4+), no del MVP. Solo lectura en Amazon y todas las webs, sin IA. El Worker nunca navega; crea órdenes (`agent_jobs`) que un agente en el dispositivo del cliente reclama, ejecuta y devuelve. Reutiliza `snapshots`, `change_candidates`, `events`, `monitor_daily_stats`, `evidence_reports` y `audit_logs`; añade tablas `agent_devices`, `agent_jobs`, `agent_approvals`, `push_subscriptions` y la columna opcional `snapshots.structured_json` (migración aditiva `0009+`, con backup previo y aplicación manual).

Aclaraciones para no contradecir el blueprint vigente:
- La restricción "sin navegador headless" del MVP aplica al Worker/infraestructura de AlertLark. El agente lector usa un navegador (Camoucat) en el dispositivo del cliente, no en el Worker.
- Screenshots opt-in y monitoreo de páginas con login son Fase 4+, no MVP.
- OTP por correo (IMAP) es email de entrada; no se envían alertas por email en el MVP.
- Amazon con sesión está en zona gris legal: sus ToS prohíben scraping con sesión. Requiere revisión legal (P10) y opt-in por plataforma.
- Retención de snapshots estructurados por plan y límites del plan gratis para el agente lector quedan por definir al implementar.
- Coordinar la migración `0008` (conectores, no aplicada) con `0009+` (agente lector).
- "Costo $0" se refiere a infraestructura; las apps (Electron/Tauri, Android) son trabajo nuevo no en el stack actual.
- Android es experimental (Chrome/WebView, más detectable); no se garantiza éxito en sitios con anti-bot. CAPTCHA no se resuelve: se pausa y pide al humano.
- P9 (validación humana de Fase 0) sigue pendiente y no se mezcla con esta feature.
- Flag `AGENT_READER_ENABLED` pendiente de implementación.
- Almacenamiento: D1 sigue siendo la fuente de verdad del estado relacional; los payloads pesados (snapshots completos, artefactos de Evidence Report, backups cifrados de la bóveda) van a Backblaze B2 (sin tarjeta, 10 GB gratis), por híbrido D1 + Backblaze B2 (hueco 5 cerrado el 2026-12-27). Heartbeat con umbral de 5 min para reducir escrituras en D1.

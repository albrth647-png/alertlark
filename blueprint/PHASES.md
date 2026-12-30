# Phases — AlertLark

> **Estado vigente (2026-12-30):** ver [docs/ops/status-clarification-2026-12-30.md](../docs/ops/status-clarification-2026-12-30.md) y el bloque “Estado vigente (2026-12-30)” de `blueprint/MEMORY.md`. Resumen: Fases 1–4 desplegadas en lo descrito; Olas 0–4 del agente lector implementadas en local con `AGENT_READER_ENABLED=false` (migraciones `0020`–`0022` aplicadas en D1 remota según documentación operativa); **Web Bot Auth WB-1–WB-4 implementados y activos en `workers.dev` (`WEB_BOT_AUTH_ENABLED=true`, well-known público verificado el 2026-12-30), WB-5/dominio propio y la integración con jobs del agente pendientes, E13/E14 diferidos**; **remediación 2026-12-30:** CI con deploy manual y backups D1 a B2 privado (AUD-01/02), WBA con API key/rotación/logs minimizados en `master` pendiente de deploy manual (AUD-03/04/05), producción sigue en `db75140d`/`45f2cbdc`; bloque A corregido el 2026-12-30 (AUD-06 `audit-local.sh` propaga fallos, AUD-07 job `static-audit` en CI, AUD-08 GitHub endurecido con protección de `master` y environment `production`), AUD-09..14 abiertos; **conectores activos solo en beta cerrada del fundador (`CONNECTORS_ENABLED=true`, MCP/WebMCP apagados, WebMCP sin adaptador real)**; P9 diferida con trigger aprobado y P10–P13 con evidencia parcial en `phase5/`, sin marcar cerrados sin evidencia humana/real. Las menciones a `CONNECTORS_ENABLED=false`, “conectores sin desplegar”, “agente no implementado” o “C13/E12 diferido” en párrafos fechados 2026-12-28/29 son históricas y esta nota las prevalece.
>
> **Estado (2026-12-28):** documentación actualizada con la investigación de mercado 2026, las mejoras aprobadas M1–M8, la remediación P1–P8 (2026-12-25), Gate 0 (2026-12-27) y las 12 decisiones de diseño aprobadas por el fundador el 2026-12-28 (`blueprint/MEMORY.md`). **Fase 0 en ejecución desde el 2026-12-24** por orden del fundador (ver `phase0/README.md`); la validación humana de Fase 0 (outreach, samples, entrevistas, compromisos, pago real y decisión) está **diferida por decisión del fundador (2026-12-27)** y no bloquea la implementación hasta el trigger; los materiales de `phase0/` se conservan. **Trigger de P9 aprobado el 2026-12-28:** se reanuda cuando el prototipo de agente/conectores y C6–C18 estén mínimamente listos, y siempre antes del registro público o de escalar planes (coordinada con P11 para el pago real). **Fase 1 completa, commiteada y desplegada desde el 2026-12-24:** `phase1-auth`, `phase1-monitors`, `phase1-api`, `phase1-checker` y `phase1-webhook-dx` (85 tests de Fase 1); incluye Webhook DX completo, rebaseline manual, diff legible, extracción sin `script`/`style`/`noscript`/`template` y dashboard completo. Migraciones `0001`–`0007` aplicadas en D1 remota y Worker desplegado. Estado en `phase1/README.md`.

**Fase 2 completa y desplegada desde el 2026-12-25:** Noise Guard, feedback, Evidence Reports, billing automático PayGate.to con callback RSA firmado, reconciliación de respaldo limitada, Worker proxy de checkout, admin de solo lectura, purga, páginas legales, `/app/settings`, eliminación de cuenta, auditoría, playbooks y landing actualizada; **242 tests en verde en 21 archivos al cierre de Fase 2/3 (suite actual 31 archivos/301 tests: 29/291 Workers + 2/10 Node: axe y contrato ruta↔docs)**. Migraciones `0001`–`0007` aplicadas en D1 remota; Worker principal y `alertlark-paygate` desplegados con `PAYMENTS_ENABLED=true` desde el 2026-12-25 por decisión explícita del fundador (antes `false`). P1–P8 de la remediación completados y P3–P7 (`fa0d6ee`) desplegados el 2026-12-25. Fases 1–3 del plan de corrección de código completadas el 2026-12-25 (axe automático + smoke E2E HTTP E2E-01..08; rate limiting D1, keyring PayGate y reintentos de webhook configurables con backoff exponencial; contrato ruta↔docs, scripts de drill de restore/rollback y navegación verificada con Lightpanda 1.0.8). **P9 diferida por decisión del fundador (2026-12-27)**, con trigger aprobado el 2026-12-28 (prototipo de agente/conectores + C6–C18 mínimamente listos, y siempre antes del registro público o de escalar planes; coordinada con P11); P10–P13 siguen pendientes (humano/operativo): pago real de prueba, revisión legal/fiscal, onboarding beta/QA de navegador real y contraste, y decisión de rollback/restore real. Estado en `phase2/README.md`.

**Fase 3 aplicada en remoto:** endurecimiento SSRF/ReDoS/logs/request-id, inmutabilidad D1 (`0004_phase3_integrity.sql` aplicada el 2026-12-24), diagnóstico admin, pruebas adversariales, latencia/load y CI con backup D1; runbooks en `phase3/`. Drill local de restore D1 ejecutado (`scripts/d1-restore-drill.sh`: 17 tablas y 6 hashes críticos OK) y script de rollback/inspección (`scripts/worker-rollback.sh`) verificado en modo lectura; el rollback real queda como decisión explícita del fundador (P13). **Fase 4 iniciada:** Gate 0 aprobado el 2026-12-27 (plan en `docs/plans/alertlark-implementation-plan-2026-12-27.md`); C1–C5 desplegados en producción el 2026-12-28 (migraciones `0008`–`0013` aplicadas en D1 remota con backup `backups/d1-backup-pre-c1c5-20261228-063959.sql`; `/health` OK); C6–C18 pendientes. **Decisiones de diseño aprobadas el 2026-12-28:** `0008` se corrige antes de aplicar y la secuencia es `0008` → `0009`–`0013` → `0023+` con backup; C1–C5 se revisan y despliegan solo tras verificar esquema remoto, backup D1, migraciones manuales y `/health`; Free 1 monitor activo total; retención de snapshots estructurados 7/90/365; D1/B2 acotado; heartbeat/polling y bóveda definidos; Amazon fuera de beta pública hasta P10; sin screenshots en primeros slices; ntfy opt-in; Web Bot Auth en `0023+` y WebMCP/MCP pospuestos a conectores; apps sin firma con checksum; P9 con trigger aprobado (ver `blueprint/MEMORY.md`). Fase 5 en curso con documentación operativa en `phase5/` (P9–P13 pendientes de evidencia humana/real); el agente lector está implementado en local con `AGENT_READER_ENABLED=false` (migraciones `0021`–`0022` aplicadas en D1 remota el 2026-12-29; siguiente libre `0023+`). **Web Bot Auth (actualizado 2026-12-30):** WB-1–WB-4 implementados y activos en `workers.dev`; WB-5/dominio propio y la integración de firma/proxy con jobs del agente pendientes. **Conectores (2026-12-30):** desplegados y activos solo en beta cerrada del fundador (`CONNECTORS_ENABLED=true`); MCP/WebMCP apagados y WebMCP sin adaptador real. **Segunda ronda de decisiones del agente lector (2026-12-28):** app de escritorio Tauri 2; Web Bot Auth Opción A con clave privada Ed25519 en el Worker/servidor del operador y dominio propio para el directorio (nunca en dispositivos de clientes; `agent_keys` se redefine para claves del operador); aprobación push con number matching/transferencia de secreto adaptativa según dónde esté el usuario (sin botón simple Aprobar); Android experimental con riesgo de límites FGS y verificación de desarrollador aceptado explícitamente, manteniendo la etiqueta experimental y sin prometer vigilancia continua. El diseño técnico fino de C13/E12 (cookies/contraseñas fuera del Worker, límites de Worker) queda pendiente antes de implementar. **Restricción de dominio (2026-12-28; matizada el 2026-12-30):** el fundador no tiene dominio propio ni presupuesto para comprarlo; la app sigue en `workers.dev`. Lo diferido por esta restricción es **WB-5/Cloudflare Verified Bots**, no el protocolo (WB-1–WB-4 activos); no bloquea E1–E11. El estado remoto de migraciones/despliegues descrito en párrafos fechados 2026-12-28 no se verificó offline entonces; la documentación operativa del 2026-12-29 registra `0001`–`0022` aplicadas y la verificación independiente queda para la auditoría.

## Mapa de mejoras aprobadas

| Mejora | Qué es | Requisitos | Fase |
| --- | --- | --- | --- |
| M1 Verified Change | Re-chequeo antes de alertar; un cambio dudoso no genera webhook ni avanza baseline. | FR-15 | Fase 1 |
| M2 Monitor Health Watchdog | Detecta selector roto, extracción vacía/encogida y fallos repetidos; emite `monitor.degraded` / `monitor.recovered`. | FR-16 | Fase 1 |
| M3 Noise Guard + feedback | Reglas por monitor, “Ignore this change”, preview y feedback `useful/noise`. | FR-17 | Fase 2 |
| M4 Evidence Report | Reporte congelado con link read-only sin login, expirable y revocable. | FR-18 | Fase 2 |
| M5 Webhook DX | Firma con timestamp, `event_id`, log de entregas, test, replay y rotación con gracia. | FR-5 | Fase 1 |
| M6 Client labels | `client_label` y filtros/agrupación por cliente para agencias. | FR-2, FR-6, FR-18 | Fase 1–2 |
| M7 Precios y retención sin créditos | Límites por monitores/intervalo; retención 7/90/365 días; reportes incluidos desde Starter; Agency queda para Fase 5. | FR-8 | Fase 2 |
| M8 Playbooks + lead magnet | Plantillas de arranque y sample gratuito de Evidence Report para validar demanda. | FR-19, FR-10 | Fase 0 / Fase 2 |

**MVP completo = Fase 1 + Fase 2.** El lanzamiento comercial ocurre en Fase 4, después del endurecimiento de Fase 3.

## Fase 0: Validación de dolor y evidencia

- **Objetivo:** validar que agencias pequeñas (5–25 clientes) y developers valoran verificación, salud y evidencia, y que el pago USD → USDC funciona, antes de construir el MVP completo.
- **Requisitos cubiertos:** FR-10 (landing y waitlist), NFR-7.
- **Entregables:**
  - Landing pública en `workers.dev` con narrativa de dolor, posicionamiento “Know. Verify. Prove.”, tres pain cards, sample ilustrativo de Evidence Report, planes Free/$19/$49, FAQ honesta, formulario de waitlist calificada y CTA de sample. Sin features anunciadas que no existan.
  - Tabla `waitlist` en D1 recibiendo email, rol, número de clientes, herramienta actual, dolor principal, disposición a pagar y consentimiento.
  - Operación manual para producir hasta 10 samples de Evidence Report de una página pública (contenido: cobertura, cambios verificados, ruido descartado, salud y límites), con permiso y borrado de material.
  - Outreach dirigido a 50 prospectos: 30 agencias de 5–25 clientes, 10 developers/freelancers y 10 de reserva; registro de respuestas y `source`.
  - 5 entrevistas profundas documentadas con citas anonimizadas (guion en [GTM.md](GTM.md)).
  - 3 compromisos de piloto/pre-venta por escrito (idealmente pagados) y 1 pago real de prueba de $5–$10 con PayGate.to a la wallet USDC Polygon.
  - Decisión escrita en [MEMORY.md](MEMORY.md) sobre avanzar, ajustar o abandonar.
- **Criterios de salida:**
  - Landing responde 200, guarda waitlist calificada y no tiene errores de consola ni claims no verificables.
  - ≥40 contactos calificados registrados (30 agencias + 10 developers/freelancers), ≥10 solicitudes de sample de Evidence Report, ≥5 entrevistas profundas y ≥3 compromisos de piloto/pre-venta.
  - Al menos 1 agencia comparte un sample con un cliente/stakeholder (con permiso) o confirma que lo usaría.
  - Al menos 1 pago real de prueba aparece en la wallet o, si no es posible, decisión documentada de cambiar a cripto-only antes de continuar.
  - Criterio de abandono/pivote: menos de 2 agencias con interés real tras 40 contactos calificados, >30% de páginas propuestas requieren JavaScript/login, o nadie acepta pagar ni $19 ni $49 ni un piloto tras 10 entrevistas → revisar mensaje/nicho/precio antes de construir.
- **Dependencias:** cuenta Cloudflare, cuenta GitHub, wallet USDC Polygon, acceso a una tarjeta para la prueba; guion y operación en [GTM.md](GTM.md).
- **Fuera de esta fase:** construir el dashboard completo, verificación, Noise Guard, Evidence Reports automáticos o billing.

## Fase 1: Fundación, verificación, salud y Webhook DX

- **Objetivo:** tener un Worker desplegado donde un usuario inicie sesión, cree un monitor, y reciba una alerta **verificada** cuando una página cambie, además de avisos si el monitor deja de funcionar.
- **Requisitos cubiertos:** FR-1, FR-2, FR-3, FR-4, FR-5, FR-6, FR-7, FR-15, FR-16; NFR-1, NFR-2, NFR-6, NFR-9.
- **Mejoras incluidas:** M1, M2, M5 y modelo de `client_label` (M6).
- **Entregables:**
  - Proyecto TypeScript + Hono con D1, migraciones versionadas `0001`–`0007` aplicadas en remoto y `wrangler.toml`.
  - GitHub OAuth, sesiones y API keys.
  - CRUD de monitores con `client_label`, intervalo, webhook, `verify_enabled` y `verify_delay_seconds`; baseline inicial y reset al cambiar URL/selector.
  - Cron + checker con HTMLRewriter, normalización, hash, diff y validación de integridad; snapshots solo de baseline y cambios verificados.
  - `change_candidates` con re-chequeo, confirmación, transitorios, superseded y expirados; ningún webhook para cambios no confirmados.
  - Salud del monitor: `healthy`/`degraded`, razones estructurales, fallos de red consecutivos, `monitor.degraded`/`monitor.recovered`, dashboard/API y `rebaseline` manual.
  - Webhook DX: HMAC-SHA256 sobre `${timestamp}.${rawBody}`, headers de timestamp/event id/kind, reintentos, `webhook_deliveries`, test, replay y rotación con gracia de 24 h.
  - API REST v1, dashboard mínimo, tests unitarios/integración y CI en GitHub Actions con deploy a Cloudflare.
- **Criterios de salida:**
  - Un usuario completa OAuth, crea un monitor y lo ve en el dashboard; no puede ver ni modificar monitores de otro.
  - Al cambiar una página de prueba controlada, se crea un candidato `pending` sin webhook; tras el re-chequeo que coincide, se guarda snapshot `verified_change` y se entrega `change.detected` con firma válida.
  - Un cambio que vuelve al baseline queda `transient` sin evento; un selector roto o extracción vacía deja el monitor `degraded` sin avanzar baseline; la recuperación emite `monitor.recovered`.
  - Test/replay conserva el mismo `event_id`; la rotación firma con actual y anterior durante la gracia; cada intento queda en `webhook_deliveries`.
  - `npm test`, lint y typecheck pasan en CI; deploy de producción responde `/health` 200.
- **Dependencias:** Fase 0; registro de app OAuth de GitHub; secrets de Cloudflare configurados; `VERIFICATION_ENABLED=true`.

## Fase 2: Ruido, evidencia y cobro antes de lanzar

- **Objetivo:** completar el MVP vendible: reducir ruido, producir evidencia para clientes, aplicar planes/precios y operar una beta cerrada con cobro automático.
- **Requisitos cubiertos:** FR-8, FR-9, FR-10, FR-17, FR-18, FR-19; NFR-4, NFR-7, NFR-8, NFR-9.
- **Mejoras incluidas:** M3, M4, M7, M8 y filtros por `client_label` (M6).
- **Entregables:**
  - Noise Guard: reglas `ignore_line_contains` / `ignore_regex` (máx. 20 activas), validación anti-ReDoS, preview, “Ignore this change” y recálculo de baseline sin `change.detected`.
  - Feedback `useful`/`noise` por evento y métricas en dashboard.
  - Evidence Report congelado con token de 256 bits (solo hash), `/r/:token` sin login, expiración/revocación, headers `noindex/no-store/no-referrer`, sin PII y estilos de impresión; cuota Starter 10/Pro 50 por mes; sin reportes compartibles en Free.
  - Planes Free/Starter/Pro en configuración central con límites aplicados en web, API y el planificador del `checker` (Free 1 monitor activo total, web o agente); retención 7/90/365 días (incluidos snapshots estructurados del agente) y purga diaria que conserva el baseline vigente.
  - Pantalla de billing, creación de orden y link PayGate.to; callback GET firmado que activa o extiende automáticamente el plan por 30 días (idempotente, `tx_hash` único global); reconciliación de respaldo limitada; job de expiración que pausa monitores sobrantes y revoca links activos al bajar a Free.
  - Playbooks de arranque (Pricing Page, Terms/Policy, Client Critical Pages, Docs/Changelog).
  - Actualización de la landing con estados reales, sample/evidence y planes; accesibilidad básica.
  - 5 usuarios beta onboardeados manualmente.
- **Criterios de salida:**
  - Tests de FR-8 demuestran que Free, Starter y Pro bloquean monitores/reportes por encima de su límite (`plan_limit`, `report_limit`) y que la purga respeta retención conservando el baseline vigente.
  - Un usuario Starter crea un Evidence Report con 0 cambios que muestra cobertura y valor; el link funciona sin login, no filtra PII, expira/revoca correctamente y no se puede crear desde Free.
  - “Ignore this change” + preview crea una regla y ajusta el baseline sin emitir `change.detected`; una regex peligrosa se rechaza.
  - Un callback PayGate firmado activa una orden pagada y el usuario pasa a plan pago por 30 días; un callback repetido es idempotente; una tx reutilizada se rechaza; al expirar/bajar a Free se revocan links activos.
  - `PAYMENTS_ENABLED=true` solo después de que M3 y M4 estén operativos, términos/privacidad/reembolso estén publicados, la revisión legal/fiscal esté cerrada y exista un pago real de prueba documentado (P10/P11/`#1`). Excepción registrada: el fundador activó `PAYMENTS_ENABLED=true` el 2026-12-25 antes de cerrar esas evidencias; P10/P11 y el pago real de prueba siguen pendientes.
  - Al menos 1 orden pagada activada automáticamente y 5 usuarios beta con monitor activo; cero violaciones críticas de axe en landing y dashboard.
- **Dependencias:** Fase 1; pago de prueba de Fase 0; términos, privacidad y política de reembolso publicados antes de cobrar.

## Fase 3: Calidad y endurecimiento

- **Objetivo:** cerrar huecos de seguridad, fiabilidad, integridad de evidencia y observabilidad antes de abrir el registro.
- **Requisitos cubiertos:** NFR-1, NFR-2, NFR-5, NFR-6, NFR-9; verificación adversarial de FR-5, FR-8, FR-9, FR-15, FR-16, FR-17, FR-18.
- **Entregables:**
  - Validación SSRF completa para URLs objetivo y webhooks, con tests de casos maliciosos y redirects.
  - Pruebas adversariales de Noise Guard (ReDoS, reglas amplias), límites de extracción y fallos de sitios.
  - Verificación de inmutabilidad de snapshots/eventos, cadena de hashes, congelamiento de Evidence Reports y ausencia de PII en `/r/:token`.
  - Logs estructurados con redacción de datos sensibles; backoff y estado final de webhooks verificados; replay y rotación probados.
  - Backups D1 antes de migración y export semanal en B2 privado (sin artefactos GitHub desde 2026-12-30; AUD-02).
  - Documento de respuesta a incidentes aplicado y prueba de rollback de Worker.
  - Medición de latencia, prueba de fallo aislado de un monitor y prueba de carga básica con candidatos.
- **Criterios de salida:**
  - Tests SSRF rechazan localhost, `127.0.0.1`, `10.x`, `169.254.169.254`, esquemas no HTTP(S) y redirects a destinos privados.
  - Un monitor que falla no impide que los demás del lote se procesen; un fallo del re-chequeo no genera evento falso ni pierde el baseline.
  - Un webhook que falla 2 veces y responde 200 al tercer intento termina `delivered`; uno que falla 3 veces termina `failed` y se puede reenviar con replay.
  - Evidencia: un token expirado/revocado devuelve respuesta genérica; cambiar el payload en D1 no es posible desde la app; el HTML no contiene email ni `github_login`; headers de seguridad verificados.
  - `p95` de API/dashboard y `/r/:token` <300 ms en logs de prueba; `/health` responde 200.
  - Checklist de [SECURITY.md](SECURITY.md) revisado y sin hallazgos críticos abiertos; rollback de deployment probado.
- **Dependencias:** Fase 2; datos de beta para probar reintentos, salud y ruido reales.

## Fase 4: Preparación de lanzamiento

> **Estado (2026-12-29):** Agente lector Fase 4 implementado en local en Olas 0–4 con `AGENT_READER_ENABLED=false`: backend E1–E7 (`0021`), app Tauri 2 con bóveda AES-256-GCM/Argon2id y recetas Ed25519 (E8/E9), UI accesible (E16), number matching y push VAPID con ntfy opt-in (E10, migración `0022`), Android experimental (E11) y CAPTCHA que pausa y avisa (E15); E12/E13/E14 diferidos con bloqueo documentado. Tests Workers/Node/Rust en verde; migraciones `0021`–`0022` y despliegue pendientes de aplicar en remoto con backup y aprobación explícita. **Estado (2026-12-28):** Gate 0 aprobado el 2026-12-27 (DIF-1..DIF-7, INV-3, scope expansion, agente lector y conectores) y 12 decisiones de diseño aprobadas el 2026-12-28. C1–C5 (review queue, Noise Ledger, clustering, Noise Packs y ventanas de mantenimiento) **desplegados en producción el 2026-12-28**: migraciones `0008`–`0013` aplicadas en D1 remota con backup `backups/d1-backup-pre-c1c5-20261228-063959.sql`, Worker principal versión `86714f67` y `/health` OK. C6–C18 pendientes. P9 sigue diferida con trigger aprobado el 2026-12-28: se reanuda cuando agente/conectores y C6–C18 estén mínimamente listos y siempre antes del registro público o de escalar planes (coordinada con P11). El agente lector y los conectores se rigen por el plan de implementación y `blueprint/MEMORY.md`; el estado remoto no se pudo verificar offline.

- **Objetivo:** abrir el registro público con métricas, carga y operación verificadas.
- **Requisitos cubiertos:** todos los FR del MVP (FR-1 a FR-10 y FR-15 a FR-19) y NFR-1 a NFR-9.
- **Entregables:**
  - Prueba de carga con 100 monitores a intervalo de 1 h (~2,400 chequeos/día) y revisión de límites de Workers/D1, incluyendo re-chequeos de candidatos.
  - Landing final en inglés con propuesta “Know. Verify. Prove.”, precios, FAQ, política de privacidad, términos y contacto.
  - Flujo de registro público habilitado (`BETA_MODE=false`) y monitoreo de métricas de activación.
  - 3 clientes pagando y al menos un caso de uso documentado con permiso; al menos una agencia compartiendo un Evidence Report real con su cliente.
  - Runbook de soporte para activar pagos, pausar pagos, rotar secretos y responder incidentes.
- **Criterios de salida:**
  - 100 monitores simulados completan chequeos dentro del presupuesto gratuito o existe decisión documentada de activar Workers Paid ($5/mes) financiado por ingresos.
  - 3 clientes con orden `paid` y plan activo; MRR ≥$57.
  - ≥1 Evidence Report compartido con `view_count > 0` por una agencia pagando (y ≥3 agencias distintas en los primeros 30 días del beta).
  - Registro público habilitado y landing sin errores de consola; `/health` 200.
  - Checklist de lanzamiento completo: backups, rollback, logs, términos, privacidad y reembolso.
- **Dependencias:** Fase 3; 3 clientes beta convertidos; presupuesto para Workers Paid si la prueba de carga lo exige.

## Fase 5: Crecimiento y evolución

- **Objetivo:** crecer a 10+ clientes pagando y añadir funcionalidad solo cuando la demanda lo justifique.
- **Requisitos cubiertos:** FR-11, FR-12, FR-13, FR-14; NFR-3 (escala más allá del plan gratuito).
- **Entregables:**
  - Extracción/diff de JSON (FR-11) con el mismo flujo de verificación/salud.
  - Magic link por email y alertas/resúmenes por email (FR-12).
  - Webhooks firmados de FlatCryptoPay y renovaciones automáticas (FR-13).
  - Plan Agency con equipos, roles, white-label y precio/capacidad revisados frente a DiffHook Business y ChangeTower Business (FR-14).
  - Contenido SEO/comparativas y campañas de outreach medibles.
  - Upgrade a Workers Paid y/o FlatCryptoPay si los ingresos lo cubren.
  - Evaluar con demanda validada: resúmenes con IA, MCP, screenshots y navegador real. Nada de esto se promete ni se construye por defecto.
- **Criterios de salida:**
  - 10 clientes pagando o MRR ≥$250; churn mensual ≤5% una vez superados los 10 clientes.
  - Cada FR de la fase tiene test de aceptación y está desplegado en producción.
  - Costo de infraestructura ≤10% del MRR mensual.
- **Dependencias:** Fase 4; ingresos recurrentes; validación de demanda para cada feature antes de construirla y decisión registrada en [MEMORY.md](MEMORY.md).

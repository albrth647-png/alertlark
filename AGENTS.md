# AGENTS.md — AlertLark

## Proyecto

**AlertLark** es un micro-SaaS de monitoreo de cambios en páginas web para agencias pequeñas y developers. Posicionamiento: **Know. Verify. Prove.** El usuario crea un monitor con URL, selector CSS opcional, intervalo y webhook; un Worker chequea la página, filtra ruido, **verifica el cambio con un re-chequeo antes de alertar**, detecta monitores degradados y genera **Evidence Reports** compartibles. Los clientes pagan en USD por tarjeta y el dueño recibe USDC en Polygon.

- **Raíz del trabajo:** `/root/ventas`
- **Estado vigente (2026-12-30):** aclaración vinculante en [docs/ops/status-clarification-2026-12-30.md](docs/ops/status-clarification-2026-12-30.md). Migraciones `0001`–`0022` aplicadas en D1 remota según la documentación operativa del 2026-12-29; `AGENT_READER_ENABLED=false` (Olas 0–4 implementadas en local; **Web Bot Auth WB-1–WB-4 implementados con `WEB_BOT_AUTH_ENABLED=true` en el repo y well-known público verificado el 2026-12-30**; WB-5/dominio propio y la integración WBA con jobs del agente pendientes; E13/E14 diferidos); **`CONNECTORS_ENABLED=true` en beta cerrada solo para el fundador**, allowlist de proveedores piloto, `CONNECTORS_CUSTOM_ENABLED=true`, `CONNECTOR_TOKEN_KEY_VERSION=1`, proveedores OAuth pendientes de client IDs/secretos y `custom_api` operativo; **MCP/WebMCP apagados** en la beta y WebMCP sin adaptador real; `PAYMENTS_ENABLED=true`; `EVIDENCE_REPORTS_ENABLED=true`; P9 diferida con trigger aprobado y P10–P13 abiertos/pendientes de evidencia. **Remediación de auditoría 2026-12-30 (aprobada por el fundador):** deploy de CI solo manual por `workflow_dispatch` con `deploy=true` desde `master` (sin auto-deploy en push), backups D1 en B2 privado mediante `scripts/b2-upload-backup.mjs` y secrets `B2_*` (17 artefactos D1 antiguos borrados, sin `upload-artifact`), y WBA con flag + `requireApiKey`, rotación con `WEB_BOT_AUTH_PRIVATE_KEY_PREVIOUS`/JWKS de dos claves/caché 300 s y logs solo con `target_host` en `master` pendiente de deploy manual; producción sigue en `db75140d`/`45f2cbdc` hasta el deploy manual; bloque A corregido el 2026-12-30 (AUD-06 `scripts/audit-local.sh` con test, AUD-07 job `static-audit` en CI, AUD-08 secret scanning/push protection/Dependabot, protección de `master` con PR y checks y environment `production` con revisor; `secret_scanning_non_provider_patterns` y `secret_scanning_validity_checks` siguen desactivados); el bloque B (AUD-09..14) se corrigió el 2026-12-30 (`security.txt`, `robots.txt`+`sitemap.xml`, allowlist en secreto de Cloudflare `CONNECTORS_BETA_ALLOWLIST`, `/health` público mínimo con detalle en `/admin`, gate del agente alineado y recibos/`_cf_KV` documentados); AUD-15..18 siguen abiertos (fase 4 de pagos/PayGate en sandbox local ejecutada el 2026-12-30 sin pago real ni escrituras en producción; AUD-15..18 abiertos). Ver [docs/ops/audit-findings-2026-12-30.md](docs/ops/audit-findings-2026-12-30.md). Las menciones anteriores a `CONNECTORS_ENABLED=false`, “conectores sin desplegar”, “C13/E12 diferido” o “agente documentado no implementado” en documentos fechados antes del 2026-12-29 son **históricas**.
- **Estado (2026-12-29):** Agente lector Fase 4 Olas 0–4 implementado en local con `AGENT_READER_ENABLED=false`: backend E1–E7 (`0021`), bóveda Rust AES-256-GCM + Argon2id y scaffold Tauri 2 con CSP (E8), recetas Ed25519 read-only (E9), UI accesible axe (E16), number matching + push VAPID + ntfy opt-in (E10, migración aditiva `0022`), Android experimental (E11) y CAPTCHA que pausa y avisa (E15); **E12: WB-1–WB-4 implementados en `src/modules/webbotauth/` con `WEB_BOT_AUTH_ENABLED=true` en `wrangler.toml`; WB-5 diferido; E13/E14 diferidos**; tests Workers/Node/Rust y `npm run audit:local` en verde. `0020`–`0022` aplicadas en D1 remota el 2026-12-29 (backup `backups/alertlark-db-pre-phase4-20261229T132028Z.sql`); Workers desplegados (principal `2f7c7c2f`, paygate `3ccf2c0b`; el 2026-12-30 el CI desplegó automáticamente principal `db75140d` y paygate `45f2cbdc` desde `d93acd2`, ver [docs/ops/audit-findings-2026-12-30.md](docs/ops/audit-findings-2026-12-30.md)); `AGENT_READER_ENABLED=false` sigue apagado y los conectores se activaron en beta cerrada el 2026-12-29 (`CONNECTORS_ENABLED=true`, allowlist solo fundador, MCP/WebMCP apagados, secreto `CONNECTOR_TOKEN_KEY` v1, backup `backups/d1-backup-pre-connectors-20261229T231006Z.sql`). **Estado (2026-12-28):** documentación v2 completa (investigación de mercado 2026 + mejoras M1–M8 aprobadas) y plan de remediación P1–P8 ejecutado sobre la rama `master`. **Fase 0 en curso desde el 2026-12-24:** landing pública “Know. Verify. Prove.” desplegada en https://alertlark.relvidra.workers.dev, migraciones `0001`–`0022` aplicadas en D1 remota, waitlist calificada, sample ilustrativo y material operativo en `phase0/`; la validación humana de Fase 0 (P9) fue **diferida por decisión del fundador (2026-12-27)**, con trigger aprobado el 2026-12-28 (se reanuda cuando el prototipo de agente/conectores y C6–C18 estén mínimamente listos, y siempre antes del registro público o de escalar planes; coordinada con P11); no bloquea la implementación hasta ese trigger. Los materiales de `phase0/` se conservan. **Fases 1–3 implementadas y desplegadas:** Worker principal y proxy `alertlark-paygate` en producción; migraciones `0001`–`0022` aplicadas en D1 remota. **Fase 4 (C1–C8) desplegada en producción (2026-12-28):** Change Feed C6 con migración `0014` aplicada en D1 remota (backup `backups/d1-backup-pre-0014-20261228-123123.sql`), Worker versión `e633de38`, `/health` OK;  review queue, Noise Ledger, clustering, Noise Packs y ventanas de mantenimiento; migraciones `0008`–`0014` aplicadas en D1 remota (backup `backups/d1-backup-pre-c1c5-20261228-063959.sql`); Worker principal desplegado (versión `86714f67`), `/health` OK. Suite actual **40 archivos y 381 tests en verde en Workers + 2 archivos y 19 tests en Node** (29 archivos/291 en Workers + 2 archivos/10 en Node: axe y contrato ruta↔docs), typecheck/lint/format check y dry-runs de ambos Workers en verde. Fases 1–3 del plan de corrección de código completadas: axe automático, smoke E2E HTTP (`E2E-01..08`), rate limiting D1 (`0006`), keyring de PayGate, reintentos de webhook configurables con backoff exponencial y jitter (`0007`), contrato ruta↔`MODULES.md` (`ROUTE-01`), scripts `d1-restore-drill.sh`, `worker-rollback.sh` y verificación de navegación con Lightpanda (`lightpanda-nav-check.sh`, `lightpanda-click-nav.mjs`); detalle en [docs/plans/alertlark-code-remediation-plan.md](docs/plans/alertlark-code-remediation-plan.md). **P9 diferida** por decisión del fundador (2026-12-27), con trigger aprobado el 2026-12-28; P10–P13 siguen abiertos (legal/fiscal, pago real, navegador real/contraste, rollback real). **Agente lector:** 16 de 16 huecos operativos cerrados y documentados el 2026-12-27 (`docs/research/agente-lector-huecos-restantes-2026-12-27.md`); el hueco 5 (costo D1 a escala) se cerró con la opción híbrida D1 + Backblaze B2 (sin tarjeta, 10 GB gratis). Incluye GitHub OAuth, monitores/verificación/salud, Webhook DX, Noise Guard, feedback, Evidence Reports, **billing automático PayGate.to** (checkout proxy, callback GET firmado RSA fail-closed, activación/extensión automática de 30 días, `tx_hash` único, reconciliación limitada, tolerancia de tarjeta del 60%), admin de solo lectura, purga, páginas legales, `/app/settings`, eliminación de cuenta, playbooks, endurecimiento SSRF/ReDoS/logs/inmutabilidad y CI con backups D1. **`PAYMENTS_ENABLED=true`** activado por decisión explícita del fundador el 2026-12-25; P10/P11 (`#1`) siguen pendientes de evidencia y el pago real de prueba no se ha ejecutado; `EVIDENCE_REPORTS_ENABLED=true`. **P1–P8 de la remediación completados y desplegados:** P1 aplica `sopothlark@gmail.com` (verificado en producción y recepción confirmada por el fundador el 2026-12-25; commit `6bdf114`); P2 (FR-17) recalcula el baseline desde `candidate_raw_content` al ignorar un candidato pendiente sin emitir `change.detected`; P3 añade Noise Guard web con preview SSR e “Ignore this change” desde el diff (CSRF, aislamiento por `user_id`, 20 reglas, anti-ReDoS); P4 limita el título de Evidence Reports a 120 caracteres y rechaza `period_out_of_retention` fuera de la retención del plan; P5 deja `al_live_` como único prefijo de API key emitido y aceptado (rechaza `al_test_` con 401); P6 elimina el secreto anterior de webhook al vencer la gracia de 24 h y no firma con secretos vencidos; P7 alinea la retención de waitlist a 90 días desde el alta o solicitud de borrado en `SCHEMA.md` y `/privacy`; P3–P7 quedaron en el commit `fa0d6ee`, desplegado el 2026-12-25; P8 completó el barrido documental (docs, flags, CI/CD, interfaces y conteos reales). **Decisiones de diseño aprobadas el 2026-12-28:** las 12 decisiones que estaban pendientes se cerraron con las opciones recomendadas (ver “Decisiones aprobadas del fundador (2026-12-28)” en `blueprint/MEMORY.md`): `0008` se corrige en la rama de integración antes de aplicar y la secuencia es `0008` → `0009`–`0013` → `0023+` con backup, manteniendo `CONNECTORS_ENABLED=false` y `AGENT_READER_ENABLED=false`; D1 conserva `content`/`raw_content`/candidatos/`evidence_reports.payload` y B2 solo `structured_json` >32 KB y backups de bóveda; heartbeat 60 s ±5 s, `last_seen_at` máximo cada 5 min, offline >10 min, poll ≤60 s en reposo (≤2.880 req/día/dispositivo; ~1.440 a 60 s) y 10–15 s solo con lease activo; bóveda AES-256-GCM con DEK de 256 bits, `KEK_keychain` y `KEK_recovery` vía Argon2id (recovery code 160 bits + passphrase, mostrado una vez); Amazon con sesión fuera de la beta pública hasta go/no-go escrito de P10 y opt-in explícito (matriz ToS en P10; si se rechaza, retirar Amazon); sin screenshots en primeros slices y solo opt-in en Fase 4+ con redacción, almacenamiento local/solo hash y consentimiento (D10); ntfy opt-in con topic aleatorio de alta entropía, sin PII/secretos y aviso de que no es E2E; Web Bot Auth (Ed25519 + `agent_keys` en `0023+`) con la beta del agente y WebMCP/MCP pospuestos a conectores; Free con 1 monitor activo total (web o agente) y retención de snapshots estructurados 7/90/365, mismos intervalos por plan (6 h/1 h/15 min), cuota diaria de jobs como calibración operativa; distribución de apps sin firma/autofirma y checksum SHA-256 público durante prototipo/beta cerrada; P9 se reanuda cuando agente/conectores y C6–C18 estén mínimamente listos y siempre antes del registro público o escalar planes (coordinada con P11). **Segunda ronda de decisiones de arquitectura del agente lector (2026-12-28):** app de escritorio Tauri 2 (CSP explícito, updater firmado con clave propia, keychain con fallback passphrase/recovery); Web Bot Auth Opción A (clave privada Ed25519 en el Worker/servidor del operador, nunca en dispositivos de clientes; `agent_keys` para claves del operador; **estado 2026-12-30: WB-1–WB-4 implementados y activos en `workers.dev`; WB-5/dominio propio y la autorización por job/integración de firma con el agente pendientes**); aprobación push por number matching/transferencia de secreto adaptativa según dónde esté el usuario (sin botón simple Aprobar; ≥6 dígitos, un solo uso, TTL 5 min, rate limit); Android experimental con riesgo de límites FGS y verificación de desarrollador aceptado explícitamente, manteniendo la etiqueta experimental y sin prometer vigilancia continua. **Restricción de dominio (2026-12-28; matizada el 2026-12-30):** el fundador no tiene dominio propio ni presupuesto para comprarlo; no se compra dominio; la app sigue en `workers.dev`. Lo diferido por esta restricción es **WB-5 (dominio propio/Cloudflare Verified Bots)**, no el protocolo: WB-1–WB-4 ya están implementados y activos en `workers.dev` (well-known público verificado el 2026-12-30). **Gate C1–C5:** revisar y desplegar solo tras resolver `0008` (si C1–C5 se despliegan primero, retirar `0008` de esa rama o aplicar antes la `0008` corregida), verificar esquema remoto, exportar backup D1, aplicar migraciones manualmente y comprobar `/health` antes de anunciar; hasta entonces siguen locales/no anunciados. **Pendientes operativos:** P9 sigue diferida hasta su trigger; P10 checklist legal/fiscal y matriz ToS, P11 runbook y pago real de prueba, P12 QA OAuth/navegador/axe/5 beta, P13 rollback/restore documentado; prerequisitos técnicos de Web Bot Auth (**WB-1–WB-4 ya implementados y activos en `workers.dev`; quedan WB-5/dominio propio y la autorización por job/integración de firma con el agente**) y spec de number matching (ya creada en `docs/specs/alertlark-number-matching-spec.md`); calibración de parámetros de Argon2id, cuota diaria de jobs y medición de 1/10/100 dispositivos; verificación remota de despliegue/migraciones (no comprobada en este ejercicio offline). **Investigación adicional (2026-12-27):** `docs/research/alertlark-scope-expansion-deep-research-2026-12-27.md` amplía el alcance (grandes empresas, solo devs, GitHub, Hugging Face, tecnologías avanzadas 2026); sus 10 propuestas fueron aprobadas en Gate 0 el 2026-12-27 (Web Bot Auth, WebMCP/MCP, review queue, SLO, WARC/WACZ, SSO, multi-asientos, i18n y accesibilidad manual); C1–C5 están desplegados en producción (2026-12-28) y el resto sigue pendiente. **Conectores (estado 2026-12-30):** desplegados y activos solo en beta cerrada para el fundador (`CONNECTORS_ENABLED=true`, `CONNECTORS_BETA_ALLOWLIST` (secreto de Cloudflare) con su cuenta, `CONNECTORS_PROVIDERS` piloto, `CONNECTORS_CUSTOM_ENABLED=true`, `CONNECTOR_TOKEN_KEY_VERSION=1`; migración `0008` corregida y aplicada en D1 remota el 2026-12-28). Los proveedores OAuth esperan sus `CONNECTOR_*_CLIENT_ID`/`_SECRET`; `custom_api` es el único operativo hoy con token de usuario. **MCP/WebMCP apagados** en la beta actual (MCP gated en código; WebMCP sin adaptador real). Ver [docs/ops/status-clarification-2026-12-30.md](docs/ops/status-clarification-2026-12-30.md). Detalle en [README.md](README.md), [phase0/README.md](phase0/README.md), [phase1/README.md](phase1/README.md), [phase2/README.md](phase2/README.md), [phase3/README.md](phase3/README.md) y [docs/plans/alertlark-remediation-plan.md](docs/plans/alertlark-remediation-plan.md).
- **Documentación fuente de verdad:** `blueprint/`
  - `blueprint/PRD.md` — producto, ICP, posicionamiento, planes, requisitos FR-1–FR-19 y métricas.
  - `blueprint/MARKET.md` — investigación competitiva al 2026-12-24, table stakes, dolores, huecos y battlecards.
  - `blueprint/GTM.md` — ICP, narrativa, sample de Evidence Report, waitlist calificada, entrevistas y plan de Fase 0.
  - `blueprint/MEMORY.md` — decisiones, supuestos y preguntas abiertas.
  - `blueprint/PHASES.md` — orden de ejecución, mapa M1–M8 y criterios de salida.
  - `blueprint/ARCHITECTURE.md`, `blueprint/SCHEMA.md`, `blueprint/SECURITY.md`, `blueprint/TRD.md`, `blueprint/MODULES.md`, `blueprint/RULES.md`, `blueprint/DESIGN.md`.
- **Agente lector (implementado en local, `AGENT_READER_ENABLED=false`):** solo lectura en webs y, sujeto a P10, Amazon con sesión; sin IA; decisiones aprobadas el 2026-12-27 y cerradas el 2026-12-28 (Camoucat en PC, Android experimental, PWA push + ntfy opt-in, bóveda AES-256-GCM con DEK de 256 bits + `KEK_keychain`/`KEK_recovery` vía Argon2id, recetas en dispositivo, snapshot JSON + `structured_json`); **segunda ronda 2026-12-28:** app de escritorio Tauri 2, Web Bot Auth Opción A (clave privada Ed25519 en el Worker/servidor del operador, nunca en dispositivos de clientes, dominio propio para el directorio), aprobación push con number matching adaptativo según dónde esté el usuario y Android experimental con riesgo de límites FGS/verificación de desarrollador aceptado explícitamente; los 16 huecos operativos cerrados (híbrido D1 + Backblaze B2 sin tarjeta para payloads pesados; D1 conserva `content`/`raw_content`/`payload`, B2 solo `structured_json` >32 KB y backups de bóveda); heartbeat/polling y exclusión de Amazon de la beta pública hasta P10 definidos en `blueprint/MEMORY.md`; flag `AGENT_READER_ENABLED=false` con implementación local E1–E16; migración aditiva `0023+` pendiente (siguiente migración libre; las `0001`–`0022` están aplicadas según la documentación operativa); **Web Bot Auth: WB-1–WB-4 implementados y con `WEB_BOT_AUTH_ENABLED=true` en el repo (well-known público verificado el 2026-12-30); WB-5 (dominio propio/Verified Bots) y la integración de firma/proxy con jobs del agente quedan pendientes/diferidos**, sin bloquear E1–E11; antes de E10 la spec de number matching ya existe en `docs/specs/alertlark-number-matching-spec.md`. P9 se reanuda cuando agente/conectores y C6–C18 estén mínimamente listos y siempre antes del registro público/escalado (coordinada con P11). Ver `docs/research/` y las secciones “Decisiones aprobadas del fundador (2026-12-28)” y “Decisiones de arquitectura del agente lector (2026-12-28, segunda ronda)” en `blueprint/MEMORY.md`.
- **No hay proyecto de videos 3D en este repositorio.** No crear ni reactivar archivos de render, Blender, packs 3D o workflows de video.

## Stack y restricciones

- **Backend:** TypeScript estricto + Hono sobre Cloudflare Workers.
- **Base de datos:** Cloudflare D1 (SQLite). Sin R2 al inicio.
- **Scheduler:** Cloudflare Cron Triggers.
- **Extracción:** `fetch` + HTMLRewriter; sin navegador headless ni GPU; sin LLM/IA, screenshots ni integraciones nativas de chat/email en el MVP. La restricción “sin navegador headless” aplica al Worker/infraestructura de AlertLark; el agente lector documentado (Fase 4+) usa un navegador en el dispositivo del cliente, no en el Worker. **MCP está permitido como protocolo de acceso (no IA/LLM) en la línea de conectores de Fase 4+**, aprobado por el fundador el 2026-12-25.
- **Agente lector (Olas 0–4 implementadas en local, flag `AGENT_READER_ENABLED=false`; E12 parcial: WB-1–WB-4 activos, WB-5 diferido; E13/E14 diferidos):** E1–E7 implementados en `src/modules/agent/` con migración aditiva `0021_phase4_agent_reader.sql` (aplicada en D1 remota el 2026-12-29) y tests `test/agent-reader.test.ts` (14): gate + allowlist beta, tablas de agente, B2 SigV4, heartbeat/polling, snapshot en dos pasos, retención 7/90/365 y borrado en cascada; rutas `POST /api/v1/agent/heartbeat` y `GET /api/v1/agent/jobs` devuelven 401 sin API key y 404 con API key válida cuando el flag está apagado. Plan en `docs/plans/alertlark-phase4-agent-reader-plan.md`. Solo lectura en Amazon y todas las webs; app de escritorio Tauri 2 y Camoucat en PC; Android experimental (riesgo de límites FGS/verificación de desarrollador aceptado explícitamente, sin prometer vigilancia continua); aprobación push con number matching adaptativo; Web Bot Auth Opción A con clave privada Ed25519 en el Worker/servidor del operador (nunca en dispositivos de clientes); WB-1–WB-4 implementados y activos en `workers.dev` (well-known público verificado 2026-12-30), WB-5/dominio propio para Verified Bots diferido por presupuesto y `agent_keys` para claves del operador pendiente de `0023+`; la firma `POST /api/v1/web-bot-auth/sign` exige flag + API key en `master` (pendiente de deploy manual) y aún no tiene autorización por job; sin IA; 16 huecos cerrados (hueco 5 con D1 + Backblaze B2); flag `AGENT_READER_ENABLED`.
- **Verificación y salud:** candidatos + re-chequeo antes de alertar; `healthy/degraded` con eventos `monitor.degraded` / `monitor.recovered`; baseline solo avanza con verificación o ajuste explícito.
- **Ruido y evidencia:** Noise Guard por reglas/preview/feedback; Evidence Reports congelados con link read-only `/r/:token` (token hasheado, expiración y revocación, sin login ni PII).
- **Auth:** GitHub OAuth en el MVP + sesiones propias hasheadas + API keys. Magic link/email en Fase 5.
- **Pagos:** PayGate.to verificado por el usuario; checkout hospedado con Worker proxy, callback GET firmado RSA y activación/extensión/expiración automática del plan sin intervención manual. Sin cobro recurrente con tarjeta guardada: cada renovación es un pago nuevo de 30 días. FlatCryptoPay en Fase 5. Precios $19 Starter / $49 Pro; sin créditos; retención 7/90/365 días.
- **Alertas:** webhooks HTTP firmados con HMAC-SHA256 sobre `${timestamp}.${rawBody}`, con timestamp, `event_id`, log de entregas, test, replay y rotación con gracia; sin email en el MVP.
- **CI/CD:** GitHub Actions + Wrangler.
- **Presupuesto:** $0 de infraestructura hasta tener ingresos; sin servicios pagos en el MVP.
- **Cuentas del usuario:** GitHub, Cloudflare y wallet USDC Polygon disponibles.
- **Reglas de seguridad:** no guardar datos de tarjeta, no exponer secretos, validar URLs contra SSRF, validar reglas de ruido contra ReDoS, aislar datos por `user_id`, seguir `blueprint/SECURITY.md`.

## Antes de implementar

1. Leer `blueprint/MEMORY.md`, `blueprint/MARKET.md`, `blueprint/GTM.md`, `blueprint/PHASES.md`, `blueprint/PRD.md` y `blueprint/RULES.md`.
2. Respetar límites de plan, retención, cuotas de Evidence Reports y alcance definidos en `blueprint/PRD.md` y `blueprint/SCHEMA.md`.
3. Estado actual: Fases 1–3 implementadas y desplegadas; la Fase 0 sigue activa y su validación humana (P9) está **diferida** (2026-12-27) con trigger aprobado el 2026-12-28 (se reanuda cuando agente/conectores y C6–C18 estén mínimamente listos, y siempre antes del registro público/escalado; coordinada con P11). C1–C5 están desplegados en producción el 2026-12-28 (migraciones `0008`–`0013` aplicadas en D1 remota con backup previo y `/health` OK); las migraciones `0014`–`0022` están aplicadas en D1 remota según la documentación operativa (ver `blueprint/SCHEMA.md`); la siguiente migración libre es `0023+` con backup D1 previo. No adelantar features de Fase 4–5 ni IA/screenshots sin decisión registrada en `blueprint/MEMORY.md`; las 12 decisiones de producto y la segunda ronda de arquitectura del agente lector están cerradas (2026-12-28: Tauri 2, Web Bot Auth Opción A, number matching adaptativo, riesgo de Android aceptado); lo que queda abierto son prerequisitos técnicos (**WB-1–WB-4 ya implementados y activos en `workers.dev`; quedan WB-5/dominio propio y la autorización por job/integración de firma con el agente**, además de la spec de number matching, que ya existe en `docs/specs/alertlark-number-matching-spec.md`) y calibración operativa/evidencia (P10–P13, Argon2id, cuota de jobs, medición de dispositivos, verificación remota); no inventar valores operativos. Sin screenshots en los primeros slices; Amazon fuera de la beta pública hasta P10 + opt-in; ntfy opt-in; agente lector implementado en local (E1–E16) con `AGENT_READER_ENABLED=false` (migraciones `0021`–`0022` aplicadas en D1 remota el 2026-12-29); no adelantarlo sin implementación aprobada. **Conectores desplegados en beta cerrada desde el 2026-12-29 (`CONNECTORS_ENABLED=true`, solo fundador, `custom_api` operativo); MCP/WebMCP apagados en la beta actual**; MCP como protocolo de acceso está aprobado (2026-12-25) solo para conectores y WebMCP/MCP como fuente funcional quedan pospuestos a esa fase; no implica IA/LLM. El despliegue de C1–C5 y las migraciones `0008`–`0013` se verificaron en producción el 2026-12-28 (`/health` OK); el well-known de Web Bot Auth se verificó en producción el 2026-12-30. **Remediación AUD-01..05 (2026-12-30):** deploy manual, backups a B2 privado y correcciones WBA en `master` pendientes de deploy manual; AUD-06..18 abiertos (AUD-15..18 de la fase 4 de pagos/PayGate en sandbox local, sin pago real). Aclaración completa: `docs/ops/status-clarification-2026-12-30.md` y `docs/ops/audit-findings-2026-12-30.md`.
4. Implementar por fases y verificar criterios de salida; respetar el alcance aprobado y los pendientes P10–P13 del plan de remediación (P9 diferida).
5. Actualizar `blueprint/MEMORY.md` cuando cambie una decisión, un supuesto o se resuelva una pregunta abierta.
6. Las migraciones `0001`–`0022` están versionadas y aplicadas en D1 remota (`0008`–`0013` aplicadas el 2026-12-28 tras backup, `0014`–`0022` aplicadas el 2026-12-28/29); toda migración nueva (incluida `0023+`) debe ser aditiva, con backup D1 previo y aplicación manual (CI no migra). El esquema vigente está en `blueprint/SCHEMA.md`.

## Memoria persistente (mnemon)

El proyecto usa `mnemon` para memoria persistente entre sesiones. El binario está instalado globalmente (`mnemon --version`).

### Reglas obligatorias para el agente

1. **Al inicio de cada sesión**, recuperar contexto:
   ```
   mnemon recall "AlertLark"
   ```
2. **Tras una decisión importante** (arquitectura, alcance, precio, pasarela, auth, workflow), guardar:
   ```
   mnemon remember "descripción de la decisión" --cat decision --imp 5 --source agent
   ```
3. **Tras descubrir un problema o limitación**, guardar:
   ```
   mnemon remember "descripción del problema" --cat insight --imp 4 --source agent
   ```
4. **Tras completar una tarea**, guardar un resumen:
   ```
   mnemon remember "resumen de lo hecho" --cat general --imp 4 --source agent
   ```

### Categorías válidas de mnemon

`preference`, `decision`, `fact`, `insight`, `context`, `general`.

No usar `task` ni `problem` como categoría: no son válidas en esta versión de mnemon.

### Notas

- Freebuff ejecuta hooks PreToolUse y PostToolUse. SessionStart/UserPromptSubmit/Stop se ignoran (issue #1834).
- Auto-captura: `.claude/hooks/mnemon/auto-remember.sh` (PostToolUse) guarda un resumen de cada Write/Edit/Bash en mnemon (contexto, imp 2). No captura el chat; solo actividad de herramientas.
- La memoria se recupera manualmente vía `mnemon recall` al inicio de sesión.
- La base de datos está en `~/.mnemon/data/default/mnemon.db`.

## Estructura del código

```
/root/ventas/
├── AGENTS.md
├── README.md
├── blueprint/
├── src/
│   ├── index.ts
│   ├── app.ts
│   └── modules/{web,api,auth,monitors,checker,notifier,evidence,billing,admin,account,shared}/
├── paygate-worker/
├── scripts/ (d1-restore-drill.sh, worker-rollback.sh, lightpanda-nav-check.sh, lightpanda-click-nav.mjs, audit-local.sh)
├── migrations/
├── test/
├── .github/workflows/ci.yml
├── .npmrc
├── wrangler.toml
├── package.json
└── tsconfig.json
```

## Comandos de proyecto

```
npm ci
npm run lint
npm run format:check
npm run typecheck
npm test
npm run audit:local                   # auditoría local offline (sin red)
./node_modules/.bin/wrangler deploy --dry-run
./node_modules/.bin/wrangler deploy --dry-run --config paygate-worker/wrangler.toml
scripts/d1-restore-drill.sh            # drill local de restore D1, sin producción
ALERTLARK_ALLOW_NETWORK=1 scripts/worker-rollback.sh  # online: deployments + /health (rollback con --rollback <id>)
scripts/lightpanda-nav-check.sh        # Lightpanda contra localhost http://127.0.0.1:8787
scripts/lightpanda-nav-check.sh --url https://alertlark.relvidra.workers.dev --allow-remote  # smoke online
node scripts/lightpanda-click-nav.mjs  # clics reales contra localhost por defecto
node scripts/lightpanda-click-nav.mjs --base https://alertlark.relvidra.workers.dev --allow-remote
```

## Herramientas y uso de red

El tooling local está configurado para no usar internet por defecto:

- **Wrangler:** `send_metrics = false` en `wrangler.toml` y `paygate-worker/wrangler.toml`; usar `./node_modules/.bin/wrangler` en scripts/CI en lugar de `npx` para no resolver paquetes. `deploy --dry-run`, `db:migrate:local`, `wrangler dev` y el drill D1 local funcionan offline. `wrangler deploy`, D1 remoto/export y el rollback real son online por naturaleza.
- **npm:** `.npmrc` fija `update-notifier=false`, `audit=false` y `fund=false`. `npm run audit:prod` (`npm audit`) sigue siendo online porque consulta el registry; `npm ci` necesita red o caché completa.
- **`scripts/audit-local.sh` (`npm run audit:local`):** auditoría local offline; ejecuta lint, `format:check`, typecheck, knip, depcruise, madge, gitleaks, actionlint, shellcheck, Semgrep con `--metrics=off --disable-version-check`, `npm test` y dry-runs de ambos Workers con `DO_NOT_TRACK=1 WRANGLER_SEND_METRICS=false`. No ejecuta `npm audit`, `osv-scanner`, deploy ni scripts online.
- **`scripts/d1-restore-drill.sh`:** solo D1 local (`--local --persist-to` temporal), usa el binario local de Wrangler y no llama a la API de Cloudflare; exporta `DO_NOT_TRACK=1` y `WRANGLER_SEND_METRICS=false`.
- **`scripts/worker-rollback.sh`:** online (API Cloudflare y `/health`), bloqueado por defecto; requiere `ALERTLARK_ALLOW_NETWORK=1`. Usa el Wrangler local, desactiva telemetría y solo hace rollback real con `--rollback <id>` explícito.
- **Lightpanda:** `scripts/lightpanda-nav-check.sh` y `scripts/lightpanda-click-nav.mjs` apuntan por defecto a `http://127.0.0.1:8787` (requiere `wrangler dev` local). Las URLs no loopback se rechazan salvo `--allow-remote` o `ALERTLARK_ALLOW_NETWORK=1`.
- **Online explícito:** `npm ci` sin caché, `npm audit`/`audit:prod`, `osv-scanner` sin base offline (para offline, sembrar la BD con `--download-offline-databases` y ejecutar con `--offline`), `wrangler deploy`, D1 remoto/export, `worker-rollback.sh` con `ALERTLARK_ALLOW_NETWORK=1`, Lightpanda remoto con `--allow-remote` y CI/GitHub Actions.

## Herramientas de auditoría instaladas (Termux Debian, sin root)

Instaladas y verificadas el 2026-12-26 en `$HOME/.local/bin` y `$HOME/.local/share/alertlark-tools`:

- `pipx` 1.22.0
- `semgrep` 1.190.0
- `go` 1.27.5 (usar `go version`)
- `gitleaks` 8.30.1
- `osv-scanner` 2.8.1
- `actionlint` 1.7.12
- `shellcheck` 0.12.0
- `jq` 1.8.2
- `madge` 8.0.0 (aislado en `$HOME/.local/share/alertlark-tools`)
- `knip` 6.58.0 (devDependency del proyecto)
- `dependency-cruiser` (`depcruise`) 18.9.1 (devDependency del proyecto)
- `@vitest/coverage-istanbul` 4.1.12 (devDependency del proyecto)

Uso de red: `osv-scanner` y `npm audit` consultan internet por defecto; `semgrep` debe invocarse con `--metrics=off --disable-version-check` para uso offline (ya aplicado en `scripts/audit-local.sh`).

`PATH` incluye `$HOME/.local/bin` y `$HOME/.local/go/bin` en `~/.bashrc`.

La rama de trabajo y CI es `master`; el estado local incluye C1–C5, conectores (beta cerrada), agente lector y Web Bot Auth. El deploy de producción es solo manual (`workflow_dispatch` con `deploy=true` desde `master`); nunca hacer push esperando auto-deploy ni publicar backups D1 como artefactos de GitHub (usar B2 privado). La rama `feat/connectors` se mantiene como referencia histórica aislada y no debe desplegarse sin revisar divergencias. Las dependencias ya se instalan y los checks se ejecutan con los comandos de `blueprint/RULES.md`. Nota verificada el 2026-12-24: se usa `@cloudflare/vitest-plugin@^1.13.2` (reemplazo de `@cloudflare/vitest-pool-workers`, deprecado y con un `workerd` que daba Bus error en este entorno), `vitest@^4.1.0` y `typescript@^6.0.3` (`typescript-eslint@8.77.0` exige `typescript <6.1.0`). `vitest.config.ts` limita los tests a `test/**/*.test.ts` para no descubrir tests de `.claude/skills` o `.agents/skills`.

# Plan Fase 4 — Agente lector (E1–E16)

> **Nota de estado (2026-12-30):** ver [docs/ops/status-clarification-2026-12-30.md](../ops/status-clarification-2026-12-30.md). Las menciones a `CONNECTORS_ENABLED=false`, conectores “sin desplegar”, `C13/E12` diferido o migraciones pendientes en este plan son históricas. Estado vigente: `AGENT_READER_ENABLED=false` (Olas 0–4 locales; migraciones `0021`–`0022` aplicadas en D1 remota el 2026-12-29 según documentación operativa); `CONNECTORS_ENABLED=true` solo en beta cerrada del fundador y MCP/WebMCP apagados (WebMCP sin adaptador real); Web Bot Auth WB-1–WB-4 implementados y activos en `workers.dev` con `WEB_BOT_AUTH_ENABLED=true` (well-known verificado el 2026-12-30), con WB-5/dominio propio y la autorización por job/integración de firma con el agente pendientes y E13/E14 diferidos.

**Estado del plan:** Olas 0–4 implementadas en local al 2026-12-29 con `AGENT_READER_ENABLED=false` (E1–E11, E15–E16; E12/E13/E14 diferidos con bloqueo documentado). Migraciones `0020`–`0022` aplicadas en D1 remota el 2026-12-29 tras backup `backups/alertlark-db-pre-phase4-20261229T132028Z.sql`; Workers desplegados (principal `ce7e598c`, paygate `3ccf2c0b`); `/health` OK; flags siguen apagados. Detalle: `agent-app/` (Tauri 2 + `vault-core`), `src/modules/agent/` (approvals, push, ntfy, captcha, routes), `migrations/0021`–`0022`, `docs/specs/alertlark-number-matching-spec.md`, `docs/qa/agent-app-wcag-2-2-aa.md`, tests Workers/Node/Rust. Borrador operativo original: Deriva de `blueprint/MEMORY.md` (decisiones 2026-12-27/28), `docs/plans/alertlark-implementation-plan-2026-12-27.md` §6 y `blueprint/PHASES.md` (Fase 4). No requiere decisiones de producto nuevas; quedan calibraciones operativas y evidencias listadas en §7.

**Alcance:** agente lector de solo lectura, sin IA/LLM en decisiones del core, sin screenshots por defecto, con login asistido del propio cliente, recetas en dispositivo y reutilización del pipeline de verificación existente.

**Guardrails:**

- `AGENT_READER_ENABLED=false` y `CONNECTORS_ENABLED=false` por defecto en cada slice.
- Migraciones aditivas, numeración real asignada al iniciar cada slice, backup D1 previo, aplicación manual (CI no migra).
- $0 de infraestructura. Sin servicios pagos. Sin dominio propio (C13/E12 diferido).
- Amazon con sesión fuera de la beta pública hasta go/no-go escrito de P10 + opt-in explícito.
- Sin `git push`, deploy ni migración remota sin aprobación explícita del fundador.
- Gate F4 por slice: tests, migración aditiva con backup, flags off por defecto, `npm run audit:local` verde, revisión de seguridad de vault/push.

**Numeración de migraciones (al 2026-12-29):** `0001`–`0019` aplicadas en D1 remota. `0020_mcp_oauth_state_server_url.sql` existe en la rama de conectores (pendiente de aplicar). Próxima libre real para el agente: `0021+` (asignar al iniciar E2, salvo que `0020` se aplique antes).

---

## 1. Orden por olas

| Ola                       | Slices                      | Motivo                                                                                                      |
| ------------------------- | --------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Ola 0                     | E1                          | Flag + gates apagados; habilita todo lo demás sin exponer nada.                                             |
| Ola 1 (backend)           | E2 → E3 → E4 → E5 → E6 → E7 | Base de datos, object storage, latido/polling, snapshot en dos pasos, retención y borrado. Sin app cliente. |
| Ola 2 (escritorio)        | E8 → E9 → E16               | Bóveda Tauri 2, recetas firmadas, WCAG 2.2 AA de la app.                                                    |
| Ola 3 (aprobación/móvil)  | E10 → E11                   | Push PWA con number matching, Android experimental. Requiere spec previa en E10.                            |
| Ola 4 (opcional/diferido) | E15 → E13 → E14 → E12       | E15 tras E9; E13 depende de C14; E14 tras P9 + legal; E12 diferido por dominio.                             |

**Camino crítico:** E1 → E2 → E3/E4 → E5; E8 → E9 → E10 → E11. E12/E13/E14 no bloquean E1–E11.

---

## 2. Slices

### E1 — Flag `AGENT_READER_ENABLED=false` + feature gates (S)

- **Entregables:** variable en `Env` y `wrangler.toml` con valor `false`; helper `agentReaderEnabled(env)`; rutas/API del agente devuelven 404/403 cuando está apagado; allowlist de beta opcional (`AGENT_READER_BETA_USER_IDS`) análoga a conectores.
- **Tests:** flag apagado bloquea todas las rutas del agente; flag encendido en test + allowlist permite solo a usuarios beta; aislamiento por `user_id`.
- **Aceptación:** `AGENT_READER_ENABLED=false` en producción; ningún endpoint del agente es accesible; `audit:local` verde.
- **Dependencias:** ninguna.

### E2 — Migración aditiva del agente (M)

- **Entregables:** migración única `0021+` (número real al iniciar) con: jobs, leases, metadatos de bóveda (sin secretos en claro), `agent_keys` (claves del **operador**, no por dispositivo), devices/push, snapshots estructurados con `structured_json`/`structured_ref`, y `payload_ref` diferido. Revisar si `0008` corregida ya admite `session_agent` (sí, aplicada 2026-12-28).
- **Tests:** migración local aplica y revierte en drill; tablas/índices/CHECK esperados; backup D1 previo documentado (no aplicar el remoto en este slice).
- **Aceptación:** migración revisada, aditiva, con backup local; sin aplicación remota sin aprobación.
- **Dependencias:** E1.

### E3 — Backblaze B2 SigV4 (M)

- **Entregables:** cliente SigV4 mínimo en Worker para `structured_json` >32 KB y backups cifrados de bóveda; credenciales en secrets (`B2_APPLICATION_KEY_ID`, `B2_APPLICATION_KEY`, `B2_BUCKET`, `B2_ENDPOINT`); application key de mínimo privilegio; `payload_ref` diferido.
- **Tests:** B2 simulado (firma, subida, descarga, 404, error de auth); umbral >32 KB se respeta; D1 conserva `content`/`raw_content`/candidatos/`evidence_reports.payload`.
- **Aceptación:** ninguna ruta sube a B2 contenido ≤32 KB; tests con fetcher simulado; sin red.
- **Dependencias:** E2.

### E4 — Heartbeat y polling (S)

- **Entregables:** heartbeat 60 s ±5 s; `last_seen_at` escrito como máximo cada 5 min; offline si `last_seen_at` >10 min; poll ≤60 s en reposo; 10–15 s solo con lease activo.
- **Tests:** reloj simulado para límites (60 s, 5 min, 10 min, 60 s, lease 10–15 s); sin lease no hay poll rápido; `last_seen_at` no se escribe más de 1 vez/5 min.
- **Aceptación:** presupuesto ≤2.880 req/día/dispositivo en reposo; tests de reloj en verde.
- **Dependencias:** E2, E3.

### E5 — Snapshot en dos pasos (S)

- **Entregables:** subir objeto primero (B2 si aplica), escribir D1 después; reintentos idempotentes; referencia `structured_ref` consistente; no dejar referencias huérfanas.
- **Tests:** fallo del segundo paso no deja referencia huérfana; reintento idempotente; objeto primero, D1 después.
- **Aceptación:** pruebas de fallo parcial en verde.
- **Dependencias:** E3.

### E6 — Retención nocturna (S)

- **Entregables:** purga por job nocturno con retención 7/90/365 días por plan; incluye `structured_json` y `structured_ref` en B2; baseline vigente nunca se purga; `payload_ref` diferido.
- **Tests:** purga por plan; objetos B2 asociados se borran; baseline activo intacto.
- **Aceptación:** tests de purga en verde; ejecución en cron nocturno.
- **Dependencias:** E2 (y E3 para objetos).

### E7 — Borrado en cascada al eliminar cuenta (S)

- **Entregables:** al eliminar cuenta se borran jobs, leases, snapshots, metadatos de bóveda, dispositivos, claves y objetos B2; tareas fallidas quedan registradas/limpiadas.
- **Tests:** cascada completa por `user_id`; fallo de borrado en B2 se maneja; sin datos residuales.
- **Aceptación:** test de borrado completo en verde.
- **Dependencias:** E2 (y E3).

### E8 — App de escritorio Tauri 2 + bóveda (M)

- **Entregables:** scaffold Tauri 2 con CSP explícito y restringido; updater firmado con clave propia respaldada **fuera del repo**; keychain del SO con fallback passphrase/recovery si falta Secret Service/D-Bus; bóveda AES-256-GCM con DEK 256 bits + `KEK_keychain` + `KEK_recovery` (Argon2id de recovery code 160 bits + passphrase); recovery code mostrado una sola vez; calibrar parámetros Argon2id antes de implementar.
- **Tests:** vectores de prueba de cifrado AES-256-GCM y derivación; round-trip con keychain y con recovery; fallback sin keychain; no recuperación sin recovery code + passphrase.
- **Aceptación:** CSP configurado y verificado; vectores de prueba en verde; parámetros Argon2id calibrados y documentados.
- **Dependencias:** E2.

### E9 — Recetas en dispositivo firmadas Ed25519 (M)

- **Entregables:** recetas locales firmadas Ed25519; verificación de firma y versionado; solo lectura; sin ejecución de acciones no declaradas.
- **Tests:** firma válida/invalida, versión incompatible, receta manipulada rechazada, solo lectura.
- **Aceptación:** receta no firmada o alterada no se ejecuta.
- **Dependencias:** E8.

### E10 — Push PWA + number matching + ntfy opt-in (M)

- **Prerrequisito:** spec de pantallas/API y límites del number matching antes de implementar.
- **Entregables:** push PWA WebCrypto/VAPID; number matching/transferencia de secreto adaptativa según dónde esté el usuario (app escritorio ↔ PWA móvil); código aleatorio ≥6 dígitos, un solo uso, ligado al job, TTL 5 min, rate limit de envíos e intentos; sin botón simple "Aprobar"; origen/sitio/campos visibles. `ntfy` opt-in apagado por defecto, topic aleatorio de alta entropía, sin PII/secretos, aviso de no E2E, fallback automático solo con consentimiento explícito.
- **Tests:** TTL, un solo uso, rate limit, intentos fallidos, dirección adaptativa, ntfy apagado por defecto y sin secretos en el mensaje.
- **Aceptación:** spec aprobada; sin botón simple Aprobar; push sin secretos del sitio.
- **Dependencias:** E2.

### E11 — Android experimental (L)

- **Entregables:** app Android experimental Chrome (aprobar/alertar), etiqueta "experimental", sin prometer vigilancia continua; riesgo de FGS (6 h/24 h Android 15+) y verificación de desarrollador documentado en la app; distribución $0 sin firma + checksum SHA-256 público en beta cerrada; `Service.onTimeout`/WorkManager cuando aplique.
- **Tests:** aprobar/alertar, etiqueta experimental visible, límites documentados; verificación de firma no aplica aún (sin firma, checksum público).
- **Aceptación:** APK sideload + checksum público; etiqueta experimental en UI.
- **Dependencias:** E9, E10.

### E12 / C13 — Web Bot Auth RFC 9421 (M) — **DIFERIDO**

- **Bloqueo:** sin dominio propio financiado (`workers.dev` no sirve); antes: diseño fino de firma/proxy (clave Ed25519 del operador en Worker, cookies/contraseñas/sesión del cliente fuera del Worker, límites CPU/subrequests, autorización por job, rotación/revocación/auditoría) y `agent_keys` para claves del operador.
- **Aceptación futura:** directorio en `/.well-known/http-message-signatures-directory` de dominio propio; no bloquea E1–E11.

### E13 — WebMCP/MCP como fuente estructurada (M) — **DEPENDE DE C14**

- WebMCP solo desde el navegador del agente; MCP como protocolo de acceso (no IA) ya implementado en conectores con `CONNECTORS_ENABLED=false`. Depende de C14.

### E14 — Screenshots (L) — **DIFERIDO**

- Solo tras P9 + revisión legal (D10). Opt-in por monitor, área de contenido, nunca login, enmascarar campos sensibles, almacenamiento local/solo hash (no D1 ni Evidence Report), consentimiento y retención. Nunca en primeros slices.

### E15 — CAPTCHA: pausar y avisar (S)

- **Entregables:** ante CAPTCHA, pausar el job y emitir aviso; no resolver.
- **Tests:** detección de página de CAPTCHA → pausa + aviso, sin intento de resolución.
- **Dependencias:** E9.

### E16 — WCAG 2.2 AA de la app Tauri 2 (M)

- **Entregables:** auditoría real de accesibilidad WCAG 2.2 AA de la app Tauri 2 (teclado, contraste, foco, etiquetas).
- **Tests:** comprobaciones automáticas disponibles + auditoría manual registrada.
- **Aceptación:** hallazgos críticos/serios cerrados o documentados.
- **Dependencias:** C16 (base web accesible) / E8.

---

## 3. Migración y datos (referencia)

- `0001`–`0019` aplicadas en D1 remota; `0020` pendiente (conectores). Agente: `0021+`.
- D1 conserva `content`, `raw_content`, candidatos pendientes, `evidence_reports.payload`. B2 solo `structured_json` >32 KB vía `structured_ref` y backups cifrados de bóveda. `payload_ref` diferido.
- Retención de snapshots estructurados: 7 días Free / 90 días Starter / 365 días Pro. Baseline vigente no se purga.
- Free: 1 monitor activo total (web o agente). Intervalos: Free 1 h, Starter 30 min, Pro 15 min (actualizados el 2027-01-01; Pro 10 min diferido hasta contar con Workers Paid y subir el lote).

## 4. Flags

| Flag                         | Valor por defecto | Uso                               |
| ---------------------------- | ----------------- | --------------------------------- |
| `AGENT_READER_ENABLED`       | `false`           | Corta todas las rutas del agente. |
| `AGENT_READER_BETA_USER_IDS` | vacío             | Allowlist de usuarios beta.       |
| `CONNECTORS_ENABLED`         | `false`           | Sin cambios; E13 depende de C14.  |

## 5. Pruebas por slice

Cada slice añade tests con ID propio (`E1-01`, `E2-01`, …), en verde junto a la suite completa. Gate por slice: `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm test`, `npm run audit:local` y dry-runs de ambos Workers.

## 6. Riesgos abiertos

- **Anti-bot duro:** pausar y avisar; no prometer evasión.
- **Recetas se rompen** con cambios de sitio: mantenimiento manual.
- **Amazon con sesión:** fuera de beta pública hasta P10 + opt-in; si P10 rechaza, se retira.
- **Coste $0 es infraestructura**, no desarrollo de apps.
- **Argon2id:** calibrar en hardware lento antes de E8.
- **Cuota diaria de jobs y medición 1/10/100 dispositivos:** antes de la beta.
- **Sin dominio propio:** E12/C13 diferido.

## 7. Prerequisitos y pendientes operativos

1. Calibrar parámetros Argon2id (antes de E8).
2. Spec de pantallas/API y límites del number matching (antes de E10).
3. Cuota diaria de jobs del agente y medición de 1/10/100 dispositivos (antes de la beta).
4. P10 (matriz ToS + go/no-go Amazon), P11 (runbook + pago real), P12 (QA OAuth/navegador/contraste/5 beta), P13 (rollback/restore real).
5. Verificación remota de despliegue/migraciones cuando se apliquen.

## 8. Definition of done de Fase 4 (código)

E1–E11 y E15–E16 implementados con tests y flags apagados; E12/E13/E14 diferidos con bloqueo documentado; `audit:local` verde; cada migración con backup local y registro; revisión de seguridad de vault/push; `blueprint/MEMORY.md` y `blueprint/PHASES.md` actualizados con el estado real.

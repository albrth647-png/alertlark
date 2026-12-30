# Plan de Implementación AlertLark — 2026-12-27

> **Nota de estado (2026-12-30):** planificación histórica. Sus menciones a `CONNECTORS_ENABLED=false`, conectores “sin desplegar”, `C13/E12` diferido y migraciones pendientes describen la fecha de redacción. Estado vigente en [docs/ops/status-clarification-2026-12-30.md](../ops/status-clarification-2026-12-30.md): conectores desplegados y activos solo en beta cerrada del fundador (`CONNECTORS_ENABLED=true`, MCP/WebMCP apagados, WebMCP sin adaptador real); Web Bot Auth WB-1–WB-4 implementados y activos en `workers.dev` (`WEB_BOT_AUTH_ENABLED=true`, well-known público verificado el 2026-12-30), WB-5/dominio propio y la integración de firma con jobs del agente pendientes; agente lector en local con `AGENT_READER_ENABLED=false`; migraciones `0001`–`0022` aplicadas en D1 remota según documentación operativa del 2026-12-29; P9 diferida y P10–P13 pendientes de evidencia.

**Generado:** 2026-12-27
**Estado:** Aprobado por el fundador el 2026-12-27 (Gate 0 completo: DIF-1..DIF-7, INV-3, 10 propuestas de scope expansion, agente lector y conectores) y **12 decisiones de diseño aprobadas el 2026-12-28** (ver `blueprint/MEMORY.md`). P9 (validación humana de Fase 0) **diferida por decisión del fundador (2026-12-27)**: se reanuda cuando el prototipo de agente/conectores y C6–C18 estén mínimamente listos, y siempre antes del registro público o de escalar planes (coordinada con P11); no bloquea la implementación.
**Alcance:** implementación (documentación, decisiones, fases, slices) de las propuestas de los 4 documentos de investigación profunda + agente lector + conectores. **No incluye código ni migraciones.**
**Owner:** fundador (decide) + agente de IA (implementa tras aprobación)
**Fuentes:** `docs/research/alertlark-differentiation-deep-research-2026-12-27.md`, `docs/research/alertlark-invention-dossier-2026-12-27.md`, `docs/research/negocios-casi-sin-competencia-dossier-2026-12-27.md`, `docs/research/alertlark-scope-expansion-deep-research-2026-12-27.md`, más los docs del agente lector y conectores.

---

## 0. Principios que rigen este plan

1. **P9 (validación humana de Fase 0) diferida.** El fundador decidió (2026-12-27) diferir P9; con el trigger aprobado el 2026-12-28 se reanuda cuando el prototipo de agente/conectores y C6–C18 estén mínimamente listos, y siempre antes del registro público o de escalar planes (coordinada con P11). La implementación de Fase 4 no está bloqueada por P9. Ver `phase0/README.md`.
2. **Solo documentación hasta aprobar.** Cada propuesta (DIF-1..DIF-7, INV-3, scope expansion, agente lector, conectores) requiere registro en `blueprint/MEMORY.md` antes de implementar.
3. **Guardrails fijos** (no se negocian en este plan): sin IA/LLM en el core de decisiones; sin screenshots por defecto; sin email nativo; sin x402/MCP desplegado; sin nuevos planes (Agency/Enterprise) sin evidencia P9; sin prometer "court-ready"/eIDAS/Bitcoin; sin evasión agresiva de anti-bot.
4. **Coste $0 de infraestructura** hasta tener ingresos. Toda nueva dependencia externa debe tener tier gratuito o ser opcional.
5. **Migraciones solo aditivas**, con backup D1 previo y aplicación manual. **Decisión 2026-12-28:** corregir `0008` (conectores) en la rama de integración antes de aplicar para admitir `session_agent` y `webmcp`/`mcp` si se prevén; aplicar en orden `0008` → `0009`–`0013` → `0023+` con backup D1 previo, manteniendo `CONNECTORS_ENABLED=false` y `AGENT_READER_ENABLED=false`. Las `0009`–`0013` ya están ocupadas por C1–C5 en la rama local `audit/offline-tooling`.
6. **Sin mezclar ramas.** La rama `feat/connectors` (C2–C4) y la línea del agente lector se mantienen aisladas hasta decisión explícita.

---

## 1. Estado actual (qué ya está hecho)

| Bloque                                                                          | Estado                                                                                                                                  | Referencia                                                          |
| ------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| Fase 0 (landing + waitlist + sample)                                            | Landing/sample desplegados; validación humana P9 **diferida** (2026-12-27), trigger aprobado 2026-12-28                                 | `phase0/README.md`                                                  |
| Fase 1 (auth, monitores, checker, webhooks)                                     | Completa, desplegada, 85 tests                                                                                                          | `phase1/README.md`                                                  |
| Fase 2 (Noise Guard, feedback, Evidence, billing, settings, admin, playbooks)   | Completa, desplegada, `PAYMENTS_ENABLED=true` desde 2026-12-25                                                                          | `phase2/README.md`                                                  |
| Fase 3 (SSRF, ReDoS, logs, inmutabilidad, CI con backup)                        | Aplicada en remoto                                                                                                                      | `phase3/README.md`                                                  |
| Remediación P1–P8                                                               | Completa y desplegada                                                                                                                   | `docs/plans/alertlark-remediation-plan.md`                          |
| Agente lector                                                                   | Documentado, 16/16 huecos cerrados, no implementado                                                                                     | `docs/research/agente-lector-huecos-restantes-2026-12-27.md`        |
| Conectores                                                                      | WIP en `feat/connectors`, `CONNECTORS_ENABLED=false`, `0008` corregida y aplicada en D1 remota el 2026-12-28 (conectores sin desplegar) | `docs/research/alertlark-connectors-apps-2026.md`                   |
| Propuestas DIF-1..DIF-7                                                         | **Aprobadas en Gate 0 el 2026-12-27**; C1–C5 desplegados el 2026-12-28, C6–C18 pendientes                                               | `blueprint/MEMORY.md` (sección propuestas)                          |
| C1–C5 de Fase 4 (review queue, Noise Ledger, clustering, Noise Packs, ventanas) | **Desplegados en producción el 2026-12-28** (commits `dacc351`, `1cc77fa`); migraciones `0008`–`0013` aplicadas en D1 remota            | `blueprint/MEMORY.md`, migraciones `0009`–`0013`                    |
| INV-1..INV-4                                                                    | Investigados; solo INV-3 merece prototipo conceptual                                                                                    | `docs/research/alertlark-invention-dossier-2026-12-27.md`           |
| Negocio cuadrillas de pollos                                                    | Solo validación 14 días, sin código                                                                                                     | `docs/research/negocios-casi-sin-competencia-dossier-2026-12-27.md` |

**Tests en verde (2026-12-28):** 31 archivos, 301 tests (29/291 Workers + 2/10 Node: 9 de axe y 1 de contrato ruta↔docs). Lint, format, typecheck y dry-runs de ambos Workers OK. Migraciones aplicadas en D1 remota: `0001`–`0013` (backup `backups/d1-backup-pre-c1c5-20261228-063959.sql`); C1–C5 desplegados y `/health` OK el 2026-12-28.

---

## 2. Gate 0 — Decisiones aprobadas el 2026-12-27

El fundador aprobó Gate 0 completo (DIF-1..DIF-7, INV-3, 10 propuestas de scope expansion, agente lector y conectores) y las decisiones quedaron registradas en `blueprint/MEMORY.md`. La implementación avanza por slices. Las 12 decisiones de detalle que estaban abiertas se **aprobaron el 2026-12-28** (ver “Decisiones aprobadas del fundador (2026-12-28)” en `blueprint/MEMORY.md`): secuencia `0008` → `0009`–`0013` → `0023+` con `0008` corregida y backup; reparto D1/B2; heartbeat/polling; bóveda DEK/KEK; Amazon fuera de beta pública hasta P10 + opt-in; sin screenshots en primeros slices; ntfy opt-in; Web Bot Auth en `0023+` y WebMCP/MCP pospuestos a conectores; Free 1 monitor activo total y retención 7/90/365; distribución de apps sin firma con checksum; gate de despliegue C1–C5; trigger de P9. **Segunda ronda de decisiones de arquitectura del agente lector (2026-12-28):** app de escritorio **Tauri 2** (CSP explícito, updater firmado con clave propia, keychain con fallback passphrase/recovery); **Web Bot Auth Opción A** (clave privada Ed25519 en el Worker/servidor del operador, nunca en dispositivos de clientes, dominio propio para el directorio; `agent_keys` para claves del operador); **aprobación push por number matching/transferencia de secreto adaptativa** según dónde esté el usuario (sin botón simple Aprobar; ≥6 dígitos, un solo uso, TTL 5 min, rate limit); **Android experimental con riesgo aceptado explícitamente** (límites FGS y verificación de desarrollador, sin prometer vigilancia continua). Quedan como prerequisitos técnicos el dominio propio y el diseño de firma/proxy Web Bot Auth en Worker (antes de C13/E12 y `0023+`) y la spec de pantallas/API del number matching (antes de E10); como calibración operativa y evidencia los parámetros de Argon2id, la cuota diaria de jobs, la medición de 1/10/100 dispositivos, P10–P13 y la verificación remota.

### 2.1 Diferenciación (DIF-1..DIF-7)

| ID    | Propuesta                                                                                          | Recomendación del plan                                                                  | Esfuerzo | Decisión fundador   |
| ----- | -------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- | -------- | ------------------- |
| DIF-1 | Certificado de Cobertura mensual ("Proof of Monitoring")                                           | **Adoptar como apuesta principal** (aprovecha datos existentes, responde "¿qué pagué?") | M        | Aprobado 2026-12-27 |
| DIF-2 | Recibo de Cambio verificable v1 (JCS + Ed25519/P-256, Merkle opcional, RFC 3161 opcional)          | **Adoptar v1** como paridad/credibilidad, no titular de marketing                       | M–L      | Aprobado 2026-12-27 |
| DIF-3 | Noise Guard 2.0 (Noise Ledger, clustering entre monitores, Noise Packs, ventanas de mantenimiento) | **Adoptar** (alto valor para agencias, sin IA)                                          | M–L      | Aprobado 2026-12-27 |
| DIF-4 | Change Feed Atom/RSS/JSON Feed + recetas de webhook                                                | **Adoptar** (canal sin email, bajo coste)                                               | S–M      | Aprobado 2026-12-27 |
| DIF-5 | Client View ligero (etiquetas + marca por cliente)                                                 | **Adoptar** asignado a Pro sin cambiar precios                                          | M        | Aprobado 2026-12-27 |
| DIF-6 | Capa máquina + Sitemap/Feed Radar                                                                  | **Adoptar plantillas**; monitor especializado solo si P9 lo pide                        | M–L      | Aprobado 2026-12-27 |
| DIF-7 | Guardrails de alcance (no IA, no screenshots por defecto, etc.)                                    | **Confirmar** (ya son regla de facto)                                                   | —        | Aprobado 2026-12-27 |

### 2.2 Invención (INV-3)

| ID    | Propuesta                                                                            | Recomendación                                                                  | Esfuerzo | Decisión fundador   |
| ----- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------ | -------- | ------------------- |
| INV-3 | Contrato de Coherencia entre Páginas (invariantes relacionales con testigo conjunto) | **Prototipo conceptual solo si el fundador lo autoriza**; no reclamar unicidad | M        | Aprobado 2026-12-27 |

INV-1 (Contrato de Cambio) → solo feature/experimento tras P9. INV-2 (Certificado Refutable) → aparcar. INV-4 (Cobertura de Silencio) → descartar.

### 2.3 Alcance total (scope expansion)

| #   | Propuesta                                                       | Recomendación                                         | Esfuerzo | Decisión fundador   |
| --- | --------------------------------------------------------------- | ----------------------------------------------------- | -------- | ------------------- |
| 1   | Web Bot Auth (RFC 9421) como primer camino del agente lector    | **Adoptar** (reduce riesgo legal, aumenta fiabilidad) | M        | Aprobado 2026-12-27 |
| 2   | WebMCP/MCP como fuente estructurada (`source_type: webmcp/mcp`) | **Adoptar** (aditivo, Fase 4+)                        | M        | Aprobado 2026-12-27 |
| 3   | Review queue humana (acknowledge/dismiss)                       | **Adoptar** (inspirado en crawlscope, bajo coste)     | S        | Aprobado 2026-12-27 |
| 4   | SLO + alertas externas (Cron detenido)                          | **Adoptar** (ya en auditoría F5)                      | S        | Aprobado 2026-12-27 |
| 5   | Export WARC/WACZ opcional                                       | **Evaluar demanda en P9**; no en MVP                  | M        | Aprobado 2026-12-27 |
| 6   | SSO empresarial (OIDC genérico)                                 | **Evaluar tras P9**; SAML solo si hay demanda         | M–L      | Aprobado 2026-12-27 |
| 7   | Multi-usuario/asientos                                          | **Fase 5**, solo si P9 lo pide                        | M        | Aprobado 2026-12-27 |
| 8   | i18n (ES/EN mínimo)                                             | **Evaluar tras P9**                                   | M        | Aprobado 2026-12-27 |
| 9   | Accesibilidad manual WCAG 2.2 AA                                | **Adoptar** (ya en auditoría F6)                      | M        | Aprobado 2026-12-27 |
| 10  | IA fuera del core (solo recetas candidatas con revisión humana) | **Confirmar** (no IA en decisiones de alerta)         | —        | Aprobado 2026-12-27 |

### 2.4 Agente lector

| Decisión                                                                   | Recomendación                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Estado                |
| -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- |
| Flag `AGENT_READER_ENABLED`                                                | Crear en `false`; mantener apagado en beta cerrada; activar solo tras prototipo y validación                                                                                                                                                                                                                                                                                                                                                                                                                            | Pendiente de código   |
| Migración `0023+` (jobs, leases, snapshots, bóveda metadata, `agent_keys`) | Aditiva, en la secuencia `0008` corregida → `0009`–`0013` → `0023+` con backup y sin reutilizar `0009`–`0013`; esquema mínimo de `agent_keys` antes de C13/C14                                                                                                                                                                                                                                                                                                                                                          | Pendiente de código   |
| Backblaze B2 (payloads pesados)                                            | Implementar SigV4 + application key en secrets; solo `structured_json` >32 KB (`structured_ref`) y backups cifrados de la bóveda; `payload_ref` diferido                                                                                                                                                                                                                                                                                                                                                                | Pendiente de código   |
| Heartbeat y polling                                                        | Heartbeat 60 s ±5 s; `last_seen_at` cada ≥5 min; offline >10 min; poll ≤60 s en reposo y 10–15 s solo con lease activo; medir 1/10/100 dispositivos antes de la beta                                                                                                                                                                                                                                                                                                                                                    | Aprobado 2026-12-28   |
| Bóveda                                                                     | AES-256-GCM con DEK aleatoria de 256 bits; `KEK_keychain` (256 bits) y `KEK_recovery` vía Argon2id de recovery code 160 bits + passphrase (mostrado una vez); calibrar parámetros Argon2id en hardware lento antes de E8                                                                                                                                                                                                                                                                                                | Aprobado 2026-12-28   |
| Amazon con sesión                                                          | Fuera de la beta pública hasta go/no-go escrito de P10 y opt-in explícito; si P10 rechaza, retirar del alcance; matriz ToS en P10 registrada en `MEMORY.md`                                                                                                                                                                                                                                                                                                                                                             | Aprobado 2026-12-28   |
| Screenshots                                                                | Sin capturas en los primeros slices; si se habilitan en Fase 4+, solo opt-in por monitor, área de contenido, nunca login, redacción, almacenamiento local/solo hash, retención y consentimiento (D10 cuando P9/legal lo permitan)                                                                                                                                                                                                                                                                                       | Confirmado 2026-12-28 |
| ntfy                                                                       | Opt-in y apagado por defecto; topic aleatorio de alta entropía; sin PII/secretos; aviso de que no es E2E; fallback automático solo con consentimiento explícito                                                                                                                                                                                                                                                                                                                                                         | Aprobado 2026-12-28   |
| App de escritorio                                                          | **Tauri 2** (segunda ronda 2026-12-28); CSP explícito y restringido (la protección CSP solo se activa si se configura); clave de firma propia del updater obligatoria y respaldada fuera del repositorio; keychain del SO con fallback de passphrase/recovery si Linux Secret Service/D-Bus no está disponible                                                                                                                                                                                                          | Aprobado 2026-12-28   |
| Aprobación push (E10)                                                      | **Number matching/transferencia de secreto con dirección adaptativa según dónde esté el usuario en ese momento** (app de escritorio ↔ PWA móvil); sin botón simple “Aprobar/Denegar”; código aleatorio ≥6 dígitos, un solo uso, TTL 5 min (≤10 min NIST), límite de envíos e intentos fallidos; sin secretos del sitio en el push                                                                                                                                                                                       | Aprobado 2026-12-28   |
| Web Bot Auth / WebMCP / MCP                                                | Web Bot Auth (Ed25519 + directorio de claves) con la beta del agente; WebMCP/MCP como fuente funcional pospuestos a conectores (`CONNECTORS_ENABLED=false`). **Segunda ronda 2026-12-28 — Opción A:** clave privada Ed25519 en el Worker/servidor del operador, nunca en dispositivos de clientes; firma/proxy con autorización por job, revocación y auditoría; directorio en dominio propio (`workers.dev` no sirve). Diseño técnico fino y `agent_keys` para claves del operador antes de C13/E12 y `0023+`; ver §15 | Aprobado 2026-12-28   |
| Planes y retención                                                         | Free 1 monitor activo total (web o agente); retención 7/90/365 días; intervalos 6 h/1 h/15 min; cuota diaria de jobs como calibración operativa                                                                                                                                                                                                                                                                                                                                                                         | Aprobado 2026-12-28   |
| Distribución de apps                                                       | Sin firma/autofirma y checksum SHA-256 público durante prototipo/beta cerrada; revisar tras ingresos o requisito de piloto                                                                                                                                                                                                                                                                                                                                                                                              | Aprobado 2026-12-28   |
| Android experimental                                                       | Etiquetar "experimental" en docs y UI; **riesgo aceptado explícitamente en la segunda ronda 2026-12-28:** límite FGS de 6 h/24 h en Android 15+ y verificación de desarrollador con fricción de sideload; sin prometer vigilancia continua 24/7                                                                                                                                                                                                                                                                         | Aprobado 2026-12-28   |

**Nota 2026-12-28 (investigación y segunda ronda):** la tabla de agente lector mantiene las decisiones aprobadas y añade las cuatro de la segunda ronda (Tauri 2, Web Bot Auth Opción A, number matching adaptativo y riesgo de Android aceptado). Quedan como prerequisitos técnicos antes de C13/E12 y `0023+`: diseño fino de firma/proxy en Worker (cookies/contraseñas/sesión del sitio fuera del Worker, límites de CPU/subrequests, autorización por job, rotación/revocación/auditoría) más el esquema de `agent_keys` para claves del operador. **Restricción de dominio (2026-12-28):** el fundador no tiene dominio propio ni presupuesto para comprarlo; el directorio exige dominio propio (`workers.dev` no sirve), así que C13/E12 queda diferido hasta que exista un dominio propio financiado y no bloquea E1–E11. Antes de E10 hay que detallar pantallas/API y rate limits del number matching; antes de E8, calibrar Argon2id; en E3/E8, usar application key B2 de mínimo privilegio.

### 2.5 Conectores

| Decisión                                                                                | Estado                                                                                                                                                                          |
| --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Proveedores prioritarios (Sheets/Docs/Drive, Notion, Shopify, HubSpot, Jira/Confluence) | Aprobados por fundador el 2026-12-25                                                                                                                                            |
| Solo lectura para todos los conectores                                                  | Aprobado                                                                                                                                                                        |
| MCP como protocolo de acceso                                                            | Aprobado (no IA/LLM)                                                                                                                                                            |
| Aplicar migración `0008` en D1 remota                                                   | **Pendiente**: corregir `0008` en la rama de integración (admitir `session_agent` y `webmcp`/`mcp` si se prevén), backup D1 y aplicar en orden `0008` → `0009`–`0013` → `0023+` |
| Fusionar `feat/connectors` a `master`                                                   | **Pendiente** (requiere revisión + tests; si C1–C5 se despliegan primero, retirar `0008` de esa rama o aplicar antes la `0008` corregida)                                       |

---

## 3. Fase B — P9 (validación humana de Fase 0) [DIFERIDA]

**Estado (2026-12-28):** diferida por decisión del fundador (2026-12-27). Se reanuda cuando el prototipo de agente/conectores y C6–C18 estén mínimamente listos, y siempre antes del registro público o de escalar planes (coordinada con P11); no bloquea la implementación de Fase 4.

**Objetivo:** validar dolor, precio y encaje; por decisión del fundador se ejecuta después de implementar el producto y no bloquea Fase 4.

**Criterios de salida (de `phase0/README.md`):**

- ≥40 contactos calificados registrados (30 agencias + 10 developers)
- ≥10 solicitudes de sample de Evidence Report
- ≥5 entrevistas profundas documentadas
- ≥3 compromisos de piloto/pre-venta (idealmente pagados)
- ≥1 pago real de prueba ($5–$10) en la wallet USDC Polygon
- Decisión escrita en `MEMORY.md` (avanzar / ajustar / abandonar)

**Guion de demo para entrevistas (de la diferenciación):**

1. Cambio real en una página (no captura inflada).
2. Candidato rechazado por rechequeo + baseline mantenido.
3. Ruido suprimido con motivo + cambio de sitio agrupado.
4. Evidence Report abierto + firma/hash verificada desde navegador.
5. Recibo exportado y verificado fuera de AlertLark (CLI/OpenSSL o página estática).
6. Certificado de Cobertura mensual que la agencia enviaría al cliente.

**Preguntas clave para P9 (de scope expansion + diferenciación):**

- ¿Qué entregas hoy al cliente? ¿Cuánto tiempo te cuesta?
- ¿Qué te pregunta el cliente cuando algo cambia?
- ¿Qué haces con los falsos positivos?
- ¿Te sirve un certificado mensual? ¿Pagabas por él dentro de un plan o aparte?
- Coste por página: ¿cuánto gastas en scraping/APIs hoy?
- Phantom diffs: ¿qué % de alertas son ruido?
- Mantenimiento de recetas: ¿cuánto tiempo dedicas a arreglar selectores?
- SSO: ¿exiges SAML/OIDC a tus proveedores?
- WARC: ¿necesitas export archivístico?

**Plan de validación de 14 días (del negocio de cuadrillas, adaptable):**

- Días 1–3: lista de 50 prospectos; contacto por email/LinkedIn.
- Días 4–8: 10–15 entrevistas; pedir hoja real de cierre.
- Días 9–12: piloto manual con 1–3 agencias usando datos reales.
- Días 13–14: pedir pago/compromiso para el siguiente ciclo.
- Día 15: decidir.

**Criterio de abandono:** <2 agencias con interés real tras 40 contactos; >30% de páginas requieren JS/login; nadie acepta pagar ni $19 ni $49 ni un piloto tras 10 entrevistas.

**No se puede marcar P9 sin evidencia real.** El tracker `phase0/outreach-tracker.csv` tiene 50 filas sin registrar.

---

## 4. Fase C — Fase 4 (lanzamiento comercial)

**Objetivo:** lanzar comercialmente con las features aprobadas en Gate 0.

**Prerequisitos:** aprobación de DIF-1..DIF-7 (Gate 0) completada (2026-12-27), 12 decisiones de diseño aprobadas (2026-12-28) + migraciones aplicadas. P9 diferida con trigger aprobado (agente/conectores + C6–C18 mínimamente listos y siempre antes del registro público/escalado).

### 4.1 Slices de Fase 4 (orden de ejecución)

Cada slice sigue el flujo tlc-spec-driven: specify → (design) → (tasks) → execute, con un commit por slice y gate verde.

**Estado al 2026-12-28:** C1–C5 **desplegados en producción** (commits `dacc351` y `1cc77fa`; migraciones `0008`–`0013` aplicadas en D1 remota con backup `backups/d1-backup-pre-c1c5-20261228-063959.sql`; Worker versión `86714f67`; `/health` OK). C6 **desplegado en producción (2026-12-28)** con migración `0014_phase4_change_feed.sql` aplicada en D1 remota (backup `backups/d1-backup-pre-0014-20261228-123123.sql`), Worker versión `e633de38-e01e-4347-b9d7-6bb60540bbf5` y `/health` OK. C7 **desplegado en producción (2026-12-28)** (`/app/recipes`, recetas de webhook, tests `C7-01..C7-07` en verde; sin migración; Worker versión `89a03f5b`). C8 **desplegado en producción (2026-12-28)** (`/app/certificates`, certificado mensual con `integrity_hash` SHA-256 y botón de impresión, tests `C8-01..C8-06` en verde; sin migración; Worker versión `89a03f5b`). C9 **desplegado en producción (2026-12-28)** (`/keys/receipts.json`, `/api/verify-receipt`, recibo JCS + ECDSA P-256, Merkle log y anclaje RFC 3161 opcional, tests `C9-01..C9-06` en verde; migración `0015` aplicada en D1 remota con backup `backups/d1-backup-pre-0015-20261228-141200.sql`; Worker versión `0ebfa815`). C10 **desplegado en producción (2026-12-28)** (`/app/clients`, agrupación por client_label, marca por cliente en `client_brands`, migración `0016` aplicada en D1 remota con backup `backups/d1-backup-pre-0016-20261228-143230.sql`; tests `C10-01..C10-07` en verde; Worker versión `0c745366`). C11 **desplegado en producción (2026-12-28)** (5 playbooks de capa máquina: robots.txt, sitemap, security.txt, JSON-LD, llms.txt; límite 1 MB por respuesta; tests `C11-01..C11-06` en verde; sin migración; Worker versión `c5c5dd08`). C12–C18 pendientes.

| Slice | Feature                                                                             | Requisitos        | Esfuerzo | Dependencias       | Notas                                                                                 |
| ----- | ----------------------------------------------------------------------------------- | ----------------- | -------- | ------------------ | ------------------------------------------------------------------------------------- |
| C1    | Review queue humana (acknowledge/dismiss)                                           | NFR-4, UX         | S        | —                  | Inspirado en crawlscope; añadir tabla `review_queue` o reutilizar `change_candidates` |
| C2    | Noise Ledger (motivos deterministas por candidato)                                  | FR-17             | M        | DIF-3 aprobado     | Extender `change_candidates` con `resolution_reason` enum; UI en detalle de monitor   |
| C3    | Clustering entre monitores del mismo tenant (SimHash/MinHash)                       | FR-17             | M        | C2                 | Agrupar cambios casi idénticos; mostrar ahorro; supresión opt-in                      |
| C4    | Noise Packs por plataforma (WordPress, Shopify, Webflow, Squarespace, Wix, HubSpot) | FR-17             | M        | C2                 | Plantillas versionadas; preview obligatorio; anti-ReDoS                               |
| C5    | Ventanas de mantenimiento (marcar cambios como "esperado")                          | FR-17             | S–M      | C2                 | Por cliente/monitor; se registran, no se ocultan                                      |
| C6    | Change Feed Atom/RSS/JSON Feed por workspace/cliente                                | FR-5              | S–M      | DIF-4 aprobado     | Tokens revocables/caducables; rate limiting; sanitización HTML                        |
| C7    | Recetas de webhook (Slack, Discord, Sheets, n8n, Zapier, Make, Notion)              | FR-5              | S        | C6                 | Documentación + plantillas de payload; sin integraciones nativas                      |
| C8    | Certificado de Cobertura mensual ("Proof of Monitoring")                            | FR-18             | M        | DIF-1 aprobado     | Agregación por día/monitor desde D1; HTML/print CSS; hash del informe                 |
| C9    | Recibo de Cambio verificable v1 (JCS + Ed25519/P-256)                               | FR-18             | M–L      | DIF-2 aprobado     | Clave pública/JWKS; rotación; Merkle log opcional; RFC 3161 opcional                  |
| C10   | Client View ligero (etiquetas + marca por cliente)                                  | FR-2, FR-6, FR-18 | M        | DIF-5 aprobado     | Sin asientos ni dominio propio; asignar a Pro                                         |
| C11   | Capa máquina (robots.txt, sitemap, security.txt, JSON-LD, llms.txt)                 | FR-3              | M        | DIF-6 aprobado     | Parsers seguros (sin XXE); límites de tamaño                                          |
| C12   | Sitemap/Feed Radar (monitor especializado)                                          | FR-3              | M–L      | C11                | Nuevo tipo de monitor; reglas de plan                                                 |
| C13   | Web Bot Auth (RFC 9421) para agente lector                                          | Agente lector     | M        | Scope expansion #1 | Identidad firmada; Camoucat como fallback                                             |
| C14   | WebMCP/MCP como fuente estructurada                                                 | Agente lector     | M        | Scope expansion #2 | `source_type: webmcp/mcp`; reutilizar capa máquina                                    |
| C15   | Export WARC/WACZ opcional                                                           | FR-18             | M        | Scope expansion #5 | Solo cuando se pida; evaluar demanda en P9                                            |
| C16   | Accesibilidad manual WCAG 2.2 AA                                                    | NFR-4             | M        | Scope expansion #9 | Auditoría manual; axe ya automatizado                                                 |
| C17   | SLO + alertas externas (Cron detenido)                                              | NFR-6             | S        | Scope expansion #4 | Uptime monitor gratuito sobre `/health`                                               |
| C18   | Export de datos (portabilidad GDPR)                                                 | Legal             | S–M      | Scope expansion    | JSON/CSV de monitores, eventos, reportes                                              |

### 4.2 Migraciones de Fase 4

| Migración                                      | Tabla/Columna                                                                                      | Coordinación                                                                                 |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `0009_phase4_review_queue.sql`                 | `review_queue`, `monitors.review_required` (C1)                                                    | Aplicada en D1 remota el 2026-12-28                                                          |
| `0010_phase4_noise_ledger.sql`                 | `change_candidates.resolution_reason/detail`, `noise_lines_removed` (C2)                           | Aplicada en D1 remota el 2026-12-28                                                          |
| `0011_phase4_clustering.sql`                   | `change_candidates.minhash_signature/cluster_id`, `cluster_suppressions`, `events.suppressed` (C3) | Aplicada en D1 remota el 2026-12-28                                                          |
| `0012_phase4_noise_packs.sql`                  | `monitor_rules.platform_pack/platform_pack_version` (C4)                                           | Aplicada en D1 remota el 2026-12-28                                                          |
| `0013_phase4_maintenance_windows.sql`          | `maintenance_windows`, `events.expected`, `change_candidates.expected` (C5)                        | Aplicada en D1 remota el 2026-12-28                                                          |
| `0014_phase4_change_feed.sql`                  | `change_feed_tokens` (C6)                                                                          | Creada en local el 2026-12-28; pendiente de aplicar en D1 remota con backup previo           |
| `0015+_phase4_coverage.sql` (número pendiente) | `coverage_reports` o generación on-demand desde agregados (C8)                                     | Pendiente de asignar                                                                         |
| `0015+` (Web Bot Auth)                         | `agent_keys` (esquema mínimo antes de C13/C14), `agent_identities` si aplica                       | Aditiva; en la secuencia `0008` corregida → `0009`–`0013` → `0014` (C6) → `0015+` con backup |

**Regla:** toda migración nueva requiere backup D1 previo (`scripts/d1-restore-drill.sh` local + export remoto manual) y aplicación manual. CI no migra.

### 4.3 Métricas de éxito de Fase 4

- 10 agencias activas con ≥1 monitor verificado.
- ≥1 agencia comparte un Certificado de Cobertura con un cliente (con permiso).
- 0 alertas falsas por ruido de sitio completo en 30 días (clustering funciona).
- Change Feed consumido por ≥1 agencia (RSS/Atom).
- Recibo verificable verificado fuera de AlertLark por ≥1 usuario.
- P95 de latencia de checker <300 ms (ya medido).
- 0 regresiones en tests (≥301 tests en verde + nuevos).

---

## 5. Fase D — Fase 5 (escala)

**Objetivo:** escalar a más clientes, equipos y casos de uso, tras Fase 4 validada.

| Slice | Feature                                            | Requisitos    | Esfuerzo | Dependencias                                         |
| ----- | -------------------------------------------------- | ------------- | -------- | ---------------------------------------------------- |
| D1    | Multi-usuario/asientos por cuenta                  | FR-1          | M        | P9 pide asientos                                     |
| D2    | SSO empresarial (OIDC genérico)                    | Auth          | M–L      | P9 demanda real                                      |
| D3    | SAML (solo si hay demanda real)                    | Auth          | L        | D2 + P9                                              |
| D4    | Plan Agency $99 (250 monitores, 5 min)             | FR-8          | M        | Equipos + white-label                                |
| D5    | White-label (logo/color por agencia)               | FR-18         | M        | D4                                                   |
| D6    | i18n (ES/EN mínimo)                                | UX            | M        | P9                                                   |
| D7    | FlatCryptoPay (webhooks firmados, non-custodial)   | Billing       | L        | Ingresos suficientes para $29/mes                    |
| D8    | x402 (pago por petición de evidencia para agentes) | Billing       | L        | P9 + decisión de pagos                               |
| D9    | MCP desplegado como conector                       | Conectores    | L        | P9 + decisión                                        |
| D10   | Screenshots opt-in con redacción                   | Agente lector | L        | P9 + revisión legal; sin capturas en primeros slices |

**Guardrail:** no crear planes nuevos (Agency/Enterprise) ni activar x402/MCP/screenshots sin evidencia P9 y decisión en `MEMORY.md`.

---

## 6. Fase E — Agente lector (Fase 4+)

**Objetivo:** agente de vigilancia de solo lectura sin IA, con login asistido, recetas en dispositivo y verificación reutilizando el pipeline existente.

**Prerequisitos:** Gate 0 aprobado (2026-12-27), 12 decisiones de diseño aprobadas (2026-12-28), segunda ronda de decisiones de arquitectura aprobada (2026-12-28: Tauri 2, Web Bot Auth Opción A, number matching adaptativo, riesgo de Android aceptado) + migración `0023+` en la secuencia `0008` corregida → `0009`–`0013` → `0023+` con backup D1 previo. Las decisiones de producto están cerradas; quedan como prerequisitos técnicos el diseño fino de firma/proxy Web Bot Auth en Worker y el dominio propio para el directorio (antes de C13/E12 y `0023+`), y la spec de pantallas/API y límites del number matching (antes de E10). **Restricción de dominio (2026-12-28):** sin dominio propio ni presupuesto para comprarlo; C13/E12 queda diferido hasta que exista dominio financiado y no bloquea E1–E11; la app sigue en `workers.dev`. como calibración operativa los parámetros de Argon2id (antes de E8), la cuota diaria de jobs y la medición de 1/10/100 dispositivos (antes de la beta), además de P10–P13 y la verificación remota.

### 6.1 Slices de implementación

| Slice | Feature                                                                                                                                                                                                                                                                                                                         | Esfuerzo | Dependencias                                     |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- | ------------------------------------------------ |
| E1    | Flag `AGENT_READER_ENABLED=false` + feature gate                                                                                                                                                                                                                                                                                | S        | —                                                |
| E2    | Migración `0023+` (jobs, leases, snapshots, bóveda metadata, `agent_keys`) en la secuencia aprobada                                                                                                                                                                                                                             | M        | Tras `0008` corregida                            |
| E3    | Backblaze B2 (SigV4 + application key en secrets; solo `structured_json` >32 KB y backups de bóveda; `payload_ref` diferido)                                                                                                                                                                                                    | M        | E2                                               |
| E4    | Heartbeat 60 s ±5 s, `last_seen_at` cada ≥5 min, offline >10 min y poll ≤60 s en reposo (10–15 s solo con lease activo)                                                                                                                                                                                                         | S        | E2, E3                                           |
| E5    | Snapshot en dos pasos (objeto primero, D1 después)                                                                                                                                                                                                                                                                              | S        | E3                                               |
| E6    | Retención por job nocturno (7/90/365 días; incluye `structured_json`/`structured_ref` y `payload_ref` diferido)                                                                                                                                                                                                                 | S        | E2                                               |
| E7    | Borrado en cascada al eliminar cuenta                                                                                                                                                                                                                                                                                           | S        | E2                                               |
| E8    | Bóveda AES-256-GCM con DEK/KEK en la app de escritorio **Tauri 2** (CSP explícito, keychain con fallback passphrase/recovery si falta Secret Service/D-Bus, updater firmado); parámetros de Argon2id calibrados antes de E8                                                                                                     | M        | E2                                               |
| E9    | Recetas en dispositivo (firmadas Ed25519)                                                                                                                                                                                                                                                                                       | M        | E8                                               |
| E10   | Push PWA (WebCrypto, VAPID) con **number matching/transferencia de secreto adaptativa según dónde esté el usuario** (≥6 dígitos, un solo uso, TTL 5 min, rate limit; sin botón simple Aprobar); ntfy opt-in y apagado por defecto (topic aleatorio, sin PII/secretos, aviso no E2E); spec de pantallas/API antes de implementar | M        | E2                                               |
| E11   | Android experimental (Chrome + aprobar/alertar; riesgo de límites FGS y verificación de desarrollador aceptado explícitamente, sin prometer vigilancia continua); distribución $0 sin firma/checksum durante prototipo/beta cerrada                                                                                             | L        | E9, E10                                          |
| E12   | Web Bot Auth (RFC 9421) como primer camino con **Opción A**: clave Ed25519 del operador en Worker/servidor, firma/proxy autorizado por job, directorio en dominio propio; `agent_keys` para claves del operador en `0023+`                                                                                                      | M        | C13, E2 + dominio propio y diseño de firma/proxy |
| E13   | WebMCP/MCP como fuente estructurada — pospuesto a la fase de conectores (`CONNECTORS_ENABLED=false`)                                                                                                                                                                                                                            | M        | C14 (`CHECK` de `0008` corregida si se prevé)    |
| E14   | Screenshots: sin capturas en los primeros slices; opt-in en Fase 4+ (D10 cuando P9/legal lo permitan)                                                                                                                                                                                                                           | L        | P9 + revisión legal                              |
| E15   | CAPTCHA: pausa y avisa (no resolver)                                                                                                                                                                                                                                                                                            | S        | E9                                               |
| E16   | WCAG 2.2 AA para la app del agente (Tauri 2)                                                                                                                                                                                                                                                                                    | M        | C16                                              |

**Nota 2026-12-28 (orden y `agent_keys`; actualizada tras la segunda ronda):** `agent_keys` entra en `0023+` (E2) y su esquema mínimo debe fijarse antes de C13/C14 y E12; la decisión de la segunda ronda es la Opción A: claves del operador custodiadas en el Worker/servidor, no claves privadas por dispositivo. Antes de cerrar el esquema y de implementar E12/C13 hay que especificar el diseño técnico fino (firma de cabeceras vs proxy, cómo mantener cookies/contraseñas/sesión del cliente fuera del Worker, autorización por job, rotación/revocación/auditoría, límites de CPU/subrequests) y contar con dominio propio para `/.well-known/http-message-signatures-directory` (no disponible hoy ni presupuestado: C13/E12 queda diferido hasta que exista dominio financiado y no bloquea E1–E11). Ver §15.

### 6.2 Huecos cerrados (16/16)

Todos los huecos operativos del agente lector están documentados en `docs/research/agente-lector-huecos-restantes-2026-12-27.md`, incluido el hueco 5 (costo D1 a escala) con el híbrido D1 + Backblaze B2. Las opciones elegidas por el fundador (1-C, 2-A, 3-A, 4-C, 6-A, 7-A, 8-A, 9-A, 10-A, 11-A, 12-A, 13-A, 14-A, 15-A, 16-A) están registradas en `MEMORY.md`. Las decisiones de diseño que quedaban abiertas se aprobaron el 2026-12-28: D1 conserva `content`/`raw_content`/candidatos/`evidence_reports.payload` y B2 solo `structured_json` >32 KB/backups de bóveda (`payload_ref` diferido); heartbeat 60 s ±5 s, `last_seen_at` cada ≥5 min, offline >10 min, poll ≤60 s en reposo y 10–15 s solo con lease activo; bóveda con DEK de 256 bits + `KEK_keychain` y `KEK_recovery` vía Argon2id de recovery code 160 bits + passphrase; Amazon fuera de la beta pública hasta P10 + opt-in; ntfy opt-in; Web Bot Auth en `0023+` y WebMCP/MCP pospuestos a conectores; distribución de apps sin firma/checksum. **Segunda ronda (2026-12-28):** Tauri 2 para escritorio, Web Bot Auth Opción A (clave del operador en Worker con dominio propio), number matching adaptativo para la aprobación push y riesgo de Android experimental aceptado explícitamente. Quedan como prerequisitos técnicos el dominio propio y el diseño fino de firma/proxy Web Bot Auth (antes de C13/E12), la spec de number matching (antes de E10) y, como calibración operativa, los parámetros de Argon2id y la cuota diaria de jobs; como evidencia pendiente P10–P13 y la verificación remota. Detalle en `docs/research/agente-lector-validacion-tecnica-2026-12-27.md` y `docs/research/agente-lector-huecos-restantes-2026-12-27.md`.

### 6.3 Impedimentos reales (no código)

- **Anti-bot duro** (DataDome persistente): no prometer evasión; pausar y avisar.
- **Recetas se rompen** con cambios de sitio: mantenimiento manual, no automático.
- **Amazon con sesión**: zona gris legal (ToS); queda fuera de la beta pública hasta el go/no-go escrito de P10 y el opt-in explícito. Si P10 la rechaza, se retira del alcance; incluir la matriz ToS por plataforma en P10 y registrarla en `MEMORY.md` antes de anunciar.
- **Screenshots**: sin capturas en los primeros slices; si se habilitan en Fase 4+, solo opt-in por monitor, área de contenido, nunca login, redacción, almacenamiento local/solo hash (no D1 ni Evidence Report en el MVP), retención y consentimiento explícito; implementar en D10 cuando P9/legal lo permitan.
- **Retención y límites**: Free 1 monitor activo total (web o agente); snapshots estructurados 7/90/365 días; intervalos 6 h/1 h/15 min; cuota diaria de jobs del agente como calibración operativa antes de la beta.
- **Costo $0 es infraestructura**, no desarrollo de apps (Android/iOS/Tauri 2). Distribución sin firma/autofirma y checksum SHA-256 público durante prototipo/beta cerrada; revisar tras primeros ingresos o requisito de piloto. La app de escritorio usa **Tauri 2** (decisión 2026-12-28, segunda ronda) con CSP explícito y clave de firma propia del updater respaldada fuera del repositorio.
- **Segunda ronda (2026-12-28):** app Tauri 2; Web Bot Auth Opción A (clave privada Ed25519 en Worker/servidor del operador, nunca en dispositivos de clientes; dominio propio para el directorio y `agent_keys` para claves del operador; pendiente diseño fino de firma/proxy antes de C13/E12); number matching adaptativo en E10 (pendiente spec de pantallas/API antes de implementar); Android experimental con riesgo de límites FGS y verificación de desarrollador aceptado explícitamente, manteniendo la etiqueta experimental y sin prometer vigilancia continua 24/7.
- **Restricción de dominio (2026-12-28):** el fundador no tiene dominio propio ni presupuesto para comprarlo; no se compra dominio ahora. La app sigue en `*.workers.dev`; C13/E12 queda diferido hasta que exista un dominio propio financiado y no bloquea E1–E11.
- **Calibración operativa pendiente**: parámetros exactos de Argon2id (hardware lento objetivo, antes de E8), cuota diaria de jobs del agente y medición de 1/10/100 dispositivos (antes de la beta).
- **Estado remoto verificado (2026-12-28)**: C1–C5 desplegados, `0008`–`0013` aplicadas y `/health` OK; `0023+` pendiente cuando se aplique.

---

## 7. Fase F — Conectores (rama `feat/connectors`)

**Objetivo:** monitoreo de apps y webs con login moderno (solo lectura), con OAuth, vault AES-256-GCM y adaptadores.

**Prerequisitos:** Gate 0 aprobado para conectores (2026-12-27), decisiones 2026-12-28 aplicadas (Free 1 monitor activo total, WebMCP/MCP pospuestos a esta fase), `0008` corregida y aplicada en la secuencia `0008` → `0009`–`0013` → `0023+` con backup previo + fusión de rama.

### 7.1 Estado actual

- Rama `feat/connectors` con C2–C4 implementados localmente (OAuth, feature gates, límites, lifecycle, adaptadores, UI).
- `CONNECTORS_ENABLED=false`.
- Migración `0008` corregida (admite `session_agent`, `webmcp` y `mcp`) y aplicada en D1 remota el 2026-12-28; conectores siguen sin desplegar (`CONNECTORS_ENABLED=false`).
- Proveedores prioritarios aprobados: Google Sheets/Docs/Drive, Notion, Shopify, HubSpot, Jira/Confluence.
- Solo lectura para todos los conectores.
- MCP aprobado como protocolo de acceso (no IA/LLM).
- Límites propuestos (opción media): Starter 8 monitores conectados / 1 h / 5 conexiones / 48 checks por día por conexión; Pro 30 / 15 min / 15 conexiones / 48 checks por día por conexión.

### 7.2 Slices pendientes

| Slice | Feature                                                                                                               | Esfuerzo | Dependencias               |
| ----- | --------------------------------------------------------------------------------------------------------------------- | -------- | -------------------------- |
| F1    | Revisar y mergear `feat/connectors` a `master`                                                                        | M        | Revisión de código + tests |
| F2    | Corregir `0008` y aplicarla en D1 remota (completado el 2026-12-28; conectores siguen con `CONNECTORS_ENABLED=false`) | S        | F1 + corrección revisada   |
| F3    | Activar `CONNECTORS_ENABLED=true` (tras validación)                                                                   | S        | F2 + tests                 |
| F4    | Adaptadores prioritarios (Sheets, Notion, Shopify, HubSpot, Jira)                                                     | L        | F3                         |
| F5    | Conector personalizado (app propia del cliente)                                                                       | M        | F4                         |
| F6    | Redes sociales y publicidad (APIs oficiales gratuitas)                                                                | M        | F4                         |
| F7    | Motor de umbrales/condiciones por adaptador                                                                           | M        | F4                         |

**Guardrail:** no desplegar ni aplicar migración remota sin aprobación explícita del fundador. No mezclar con la línea del agente lector ni con la diferenciación.

---

## 8. Fase G — Negocio de cuadrillas de pollos (SEPARADO)

**Este negocio es independiente de AlertLark.** No se implementa código de AlertLark para esto. Es un experimento de validación de 14 días.

**Resumen:**

- Candidato: cierre de destajo + bitácora de bioseguridad para cuadrillas independientes de captura de pollos en EE. UU. (español primero).
- Competidor directo dedicado: 1 (DlaFerm.pl, Polonia).
- Demanda operativa: documentada; disposición a pagar: no validada.
- Recomendación: **no programar todavía**. Validar con 10–15 entrevistas y 1–3 pilotos pagados/manuales en 14 días.

**Plan de validación (de `negocios-casi-sin-competencia-dossier-2026-12-27.md`):**

- Días 1–3: lista de 50 contratistas; contacto por WhatsApp/teléfono.
- Días 4–8: 10–15 entrevistas; pedir hoja real de cierre.
- Días 9–12: piloto manual con 1–3 contratistas usando datos reales.
- Días 13–14: pedir pago/compromiso para el siguiente ciclo.
- Día 15: decidir (matar si no se cumplen criterios).

**Criterio de construcción:** 3 compromisos pagados (aunque sean $99/mes) de 10–15 entrevistas, y 2 pilotos completados sin error crítico de cálculo.

**Oferta 0 (servicio productizado, sin software):** piloto de cierre de destajo por $150–$250 por ciclo; continuidad a $99–$199/mes por contratista.

**No se necesita IA/automatización para validar.** Hojas de cálculo, PDFs, formularios y WhatsApp son suficientes.

**Decisión pendiente del fundador (fuera de las 12 decisiones de diseño de AlertLark):** si se permite IA/automatización en el experimento del nuevo negocio de cuadrillas.

---

## 9. Guardrails (lo que NO se hace en este plan)

1. **No IA/LLM en el core** (decisiones de alerta, baseline, verificación). IA solo para generar recetas candidatas (revisión humana).
2. **No screenshots por defecto** (coste, PII, legal). Opt-in con redacción.
3. **No prometer "court-ready", "válido en juicio", eIDAS, Bitcoin** sin revisión legal (P10).
4. **No crear planes nuevos** (Agency, Enterprise) sin evidencia P9.
5. **No mezclar la rama de conectores** sin decisión explícita.
6. **No activar x402, MCP desplegado, email nativo, FlatCryptoPay** sin decisión en `MEMORY.md`.
7. **No prometer evasión de anti-bot duro** (DataDome persistente). Pausar y avisar.
8. **No usar IA para filtrar ruido** (open-monitor muestra la dependencia dura). Noise Guard sigue siendo reglas deterministas.
9. **No prometer 94–100% de éxito de Camoucat**; medir por sitio (~83% headed / ~75% headless en independientes).
10. **No añadir IA al agente lector** (solo lectura, sin IA).
11. **No tocar código ni migraciones** hasta que el fundador apruebe las decisiones. Las 12 decisiones de diseño se aprobaron el 2026-12-28; el trabajo de código/migraciones sigue el plan y los gates (revisión, `0008` corregida, backup, aplicación manual y `/health`). P9 se difiere hasta su trigger: agente/conectores + C6–C18 mínimamente listos y siempre antes del registro público/escalado (coordinada con P11).

---

## 10. Riesgos y mitigaciones

| Riesgo                                          | Impacto | Mitigación                                                                                                                                                                                                            |
| ----------------------------------------------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P9 no valida (poco interés, JS/login requerido) | Alto    | Criterio de abandono claro; revisar mensaje/nicho/precio antes de construir                                                                                                                                           |
| Adopción de DIF-1..DIF-7 sin evidencia          | Alto    | Gate 0: aprobación explícita antes de implementar; registrar en `MEMORY.md`                                                                                                                                           |
| Migraciones conflictivas (`0008` vs `0023+`)    | Medio   | Corregir `0008` antes de aplicar; secuencia aprobada `0008` → `0009`–`0013` → `0023+` con backup; no reutilizar `0009`–`0013`                                                                                         |
| Costo D1 a escala (agente lector)               | Medio   | Híbrido D1 + B2 acotado; `last_seen_at` cada ≥5 min; offline >10 min; poll ≤60 s en reposo y 10–15 s solo con lease; medir 1/10/100 dispositivos antes de la beta y financiar Workers Paid con ingresos si hace falta |
| Anti-bot duro bloquea agente lector             | Medio   | Web Bot Auth primero; Camoucat fallback; pausar y avisar                                                                                                                                                              |
| Recetas se rompen con cambios de sitio          | Medio   | Mantenimiento manual; versionado de recetas                                                                                                                                                                           |
| Scope creep (demasiadas features)               | Alto    | Guardrails + P9 como filtro; priorizar Certificado de Cobertura + Noise Ledger                                                                                                                                        |
| Legal (Amazon con sesión, screenshots)          | Alto    | Revisión P10 antes de activar; documentar zona gris                                                                                                                                                                   |
| Conectores mezclados con diferenciación         | Medio   | Ramas aisladas; decisión explícita para mergear                                                                                                                                                                       |
| Negocio de cuadrillas desvía foco               | Bajo    | Validación 14 días sin código; matar si no valida                                                                                                                                                                     |

---

## 11. Orden de ejecución recomendado (critical path)

```
1. Gate 0: fundador aprueba/rechaza DIF-1..DIF-7, INV-3, scope expansion, agente lector, conectores. (Completado 2026-12-27.)
   ↓
2. Registrar decisiones aprobadas en blueprint/MEMORY.md. (Completado 2026-12-27; 12 decisiones de diseño aprobadas 2026-12-28.)
   ↓
3. P9: validación humana (diferida; se reanuda cuando agente/conectores y C6–C18 estén mínimamente listos y siempre antes del registro público/escalado, coordinada con P11).
   ↓
4. Fase 4 (slices C1–C18 en orden, migraciones aditivas).
   ↓
5. Fase 4 métricas de éxito (10 agencias, 0 alertas falsas, etc.).
   ↓
6. Fase 5 (slices D1–D10) si hay demanda.
   ↓
7. Agente lector (slices E1–E16) en paralelo con Fase 4/5 tras Gate 0.
   ↓
8. Conectores (slices F1–F7) tras Gate 0 y revisión de rama.
   ↓
9. Negocio de cuadrillas: validación 14 días independiente (sin código AlertLark).
```

**Paralelización posible:**

- Agente lector (E) puede avanzar en paralelo con Fase 4 (C) una vez aprobado Gate 0.
- Conectores (F) puede avanzar tras revisión de rama, independiente de C.
- Negocio de cuadrillas (G) es totalmente independiente.

**Bloqueadores:**

- P9 diferida por decisión del fundador (2026-12-27), con trigger aprobado el 2026-12-28; no bloquea Fase 4 hasta ese trigger.
- Gate 0 completado (2026-12-27) y 12 decisiones de diseño aprobadas (2026-12-28).
- `0008` corregida y aplicada el 2026-12-28; la secuencia `0023+` requiere revisión, backup y aplicación manual.
- Migración `0023+` (en la secuencia aprobada) bloquea agente lector (E2).

---

## 12. Métricas de éxito del plan

| Métrica                              | Objetivo                                               | Cómo medir                                            |
| ------------------------------------ | ------------------------------------------------------ | ----------------------------------------------------- |
| Decisiones aprobadas en Gate 0       | ≥10 de las propuestas                                  | `MEMORY.md` actualizado                               |
| P9 completada                        | ≥40 contactos, ≥5 entrevistas, ≥3 compromisos, ≥1 pago | `phase0/outreach-tracker.csv`, `phase0/interviews.md` |
| Fase 4 lanzada                       | Slices C1–C18 implementados y desplegados              | Tests verdes, `/health` 200                           |
| Tests en verde                       | ≥301 + nuevos (sin regresiones)                        | `npm test`                                            |
| Agencias activas                     | ≥10 con ≥1 monitor verificado                          | D1 query                                              |
| Alertas falsas por ruido de sitio    | 0 en 30 días                                           | `change_candidates` con `resolution_reason`           |
| Certificado de Cobertura compartido  | ≥1 agencia con cliente                                 | Manual (P9 follow-up)                                 |
| Recibo verificado fuera de AlertLark | ≥1 usuario                                             | Logs de verificación                                  |
| Latencia checker P95                 | <300 ms                                                | `test/performance.test.ts`                            |
| Costo infraestructura                | $0                                                     | Cloudflare dashboard                                  |

---

## 13. Próximos pasos inmediatos (para el fundador)

1. **Revisar las 12 decisiones aprobadas** en `blueprint/MEMORY.md` (sección “Decisiones aprobadas del fundador (2026-12-28)”) y la **segunda ronda de arquitectura del agente lector** (sección “Decisiones de arquitectura del agente lector (2026-12-28, segunda ronda)”): Tauri 2; Web Bot Auth Opción A con dominio propio (C13/E12 diferido por falta de dominio y presupuesto, sin bloquear E1–E11); number matching adaptativo; riesgo de Android experimental aceptado. Repaso de las 12: secuencia `0008` → `0009`–`0013` → `0023+` con `0008` corregida; reparto D1/B2; heartbeat/polling; bóveda DEK/KEK; Amazon/ToS; screenshots; ntfy; Web Bot Auth/MCP; Free 1 monitor activo total y retención 7/90/365; distribución de apps sin firma; gate de C1–C5; trigger de P9.
2. **C1–C5 (completado el 2026-12-28):** `0008` corregida y aplicada, `0009`–`0013` aplicadas/registradas, backup `backups/d1-backup-pre-c1c5-20261228-063959.sql`, Worker versión `86714f67` y `/health` OK.
3. **P9 sigue diferida** hasta su trigger (prototipo de agente/conectores + C6–C18 mínimamente listos, y siempre antes del registro público/escalado; coordinada con P11); cuando se ejecute, usar el guion de demo y las preguntas clave (sección 3).
4. **Continuar Fase 4** slice por slice (C6–C18, tlc-spec-driven), con un commit por slice, gate verde y migraciones aditivas coordinadas.
5. **Avanzar agente lector (E1–E11) y conectores (F1–F7)** con las decisiones ya cerradas; calibrar parámetros de Argon2id antes de E8, cuota diaria de jobs y medición de 1/10/100 dispositivos antes de la beta, y mantener `CONNECTORS_ENABLED=false` y `AGENT_READER_ENABLED=false` hasta sus gates. **C13/E12 queda diferido por falta de dominio propio y presupuesto (2026-12-28), sin bloquear E1–E11;** cuando exista un dominio financiado, antes de retomar C13/E12 y de cerrar `agent_keys` en `0023+`, registrar el dominio y especificar el diseño de firma/proxy Web Bot Auth en Worker (sin exponer cookies/contraseñas del sitio ni superar límites del Worker). Antes de E10, especificar pantallas/API y límites del number matching; ver §15.

**Gate 0 aprobado el 2026-12-27, 12 decisiones de diseño y segunda ronda de arquitectura del agente lector aprobadas el 2026-12-28. Implementación autorizada; quedan prerequisitos técnicos (diseño de firma/proxy Web Bot Auth; dominio propio para retomarlo, hoy diferido por presupuesto; spec de number matching), calibraciones operativas, P10–P13 y verificación remota.**

---

## 14. Fuentes

- `docs/research/alertlark-differentiation-deep-research-2026-12-27.md`
- `docs/research/alertlark-invention-dossier-2026-12-27.md`
- `docs/research/negocios-casi-sin-competencia-dossier-2026-12-27.md`
- `docs/research/alertlark-scope-expansion-deep-research-2026-12-27.md`
- `docs/research/agentes-login-seguro-determinista-2026-12-27.md`
- `docs/research/agente-lector-huecos-restantes-2026-12-27.md`
- `docs/research/agente-lector-mejoras-seguridad-2026-12-27.md`
- `docs/research/agente-lector-validacion-tecnica-2026-12-27.md`
- `blueprint/MEMORY.md`, `blueprint/PHASES.md`, `blueprint/PRD.md`, `blueprint/SCHEMA.md`
- `phase0/README.md`, `phase1/README.md`, `phase2/README.md`, `phase3/README.md`
- `docs/plans/alertlark-remediation-plan.md`, `docs/plans/alertlark-code-remediation-plan.md`
- `docs/plans/alertlark-advanced-audit-plan.md`

## 15. Hallazgos de investigación (2026-12-28)

Revisión con fuentes actuales sin cambiar decisiones ni alcance. **Guardrails verificados:** solo lectura, sin IA/LLM, sin screenshots en los primeros slices, $0 de infraestructura, `CONNECTORS_ENABLED=false`, `AGENT_READER_ENABLED=false`; P10–P13, parámetros de Argon2id, cuota diaria de jobs, medición 1/10/100 dispositivos y verificación remota siguen pendientes; estado remoto no verificable offline.

**Nota de la segunda ronda (2026-12-28):** los bloqueos de decisión de abajo quedan resueltos por el fundador (Tauri 2; Web Bot Auth Opción A; number matching adaptativo; riesgo de Android aceptado). Los requisitos técnicos de Cloudflare/NIST/Android se mantienen, y siguen pendientes los prerequisitos de implementación: diseño fino de firma/proxy Web Bot Auth (antes de C13/E12 y `0023+`; C13/E12 diferido por falta de dominio propio y presupuesto, sin bloquear E1–E11), spec de number matching (antes de E10), CSP/updater de Tauri y calibración de Argon2id (antes de E8).

- **Web Bot Auth (C13/E12, `agent_keys` en `0023+`) — resuelto con la Opción A:** Cloudflare exige la clave privada Ed25519 en servidores del operador y que el software de dispositivos de clientes nunca la contenga; el directorio debe publicarse en `/.well-known/http-message-signatures-directory` de un dominio propio (`workers.dev` no vale); una clave no puede pertenecer a más de un bot (rotación añadiendo la nueva y quitando la vieja); alta hasta 1 día; `expires` corto (~1 min) recomendado porque no valida `nonce` ni mantiene base de replays; `Signature-Agent` HTTPS entrecomillado (se rechaza la forma diccionario). **Decisión del fundador (segunda ronda):** Opción A — la clave privada reside en el Worker/servidor del operador, que firma o hace de proxy con autorización por job, revocación y auditoría; nunca en dispositivos de clientes. Quedan como prerequisitos antes de C13/E12 y de cerrar `agent_keys` en `0023+`: dominio propio, diseño técnico fino (cookies/contraseñas/sesión del sitio fuera del Worker, firma de cabeceras vs proxy, límites de CPU/subrequests) y esquema de `agent_keys` para claves del operador. Fuente: <https://developers.cloudflare.com/bots/reference/bot-verification/web-bot-auth/>
- **E10 — aprobación push (NIST SP 800-63B-4):** “aprobar/denegar” sin secreto ya no es aceptable como autenticador out-of-band por fatiga de push; usar number matching/transferencia de secreto, código aleatorio ≥6 dígitos, un solo uso, ≤10 min y límite de tasa de pushes; el correo no puede ser autenticador OOB. El TTL de 5 min cumple el máximo. **Decisión del fundador (segunda ronda):** number matching con dirección adaptativa según dónde esté el usuario en ese momento (escritorio ↔ PWA móvil), sin botón simple “Aprobar/Denegar”; el detalle de pantallas/API y el caso sin otro canal se definen en la spec de E10. Fuente: <https://pages.nist.gov/800-63-4/sp800-63b/authenticators/>
- **E11 — Android y distribución:** Android 15+ limita `dataSync`/`mediaProcessing` a 6 h/24 h (se reinicia solo con la app en primer plano; `shortService` más restrictivo; implementar `Service.onTimeout`), por lo que Android experimental no puede prometer vigilancia continua. Verificación de desarrollador: aplica desde 2026-09-30 en tiendas participantes de Brasil, Indonesia, Singapur y Tailandia (Android 8+), global en 2027; sideload sin verificar usa flujo avanzado (espera 24 h, biometría/PIN, ventana de 7 días o indefinida), ADB exento, cuenta limitada hasta 50 dispositivos sin ID/cuota y completa US$25. La distribución sin firma/checksum sigue para prototipo/beta cerrada, pero Tauri exige clave de firma propia del updater (no desactivable); GitHub artifact attestations es complemento opcional para repos públicos Free/Pro/Team (privados requieren Enterprise Cloud). **Decisión del fundador (segunda ronda):** riesgo y fricción aceptados explícitamente; se mantiene la etiqueta experimental, la divulgación de límites y la distribución sin firma/checksum, sin prometer vigilancia continua 24/7. Fuentes: <https://developer.android.com/develop/background-work/services/fgs/timeout> · <https://developer.android.com/developer-verification/guides/faq> · <https://v2.tauri.app/plugin/updater/> · <https://docs.github.com/en/actions/how-tos/secure-your-work/use-artifact-attestations/use-artifact-attestations>
- **E8/E16 — bóveda y app de escritorio:** Linux Secret Service depende de D-Bus y puede faltar; mantener desbloqueo por passphrase/recovery y drill de backup/restore. RFC 9106 da dos perfiles uniformes (`t=1, m=2 GiB, p=4`; `t=3, m=64 MiB, p=4`) solo como metodología: calibrar en hardware lento antes de E8. **Decisión del fundador (segunda ronda): Tauri 2** para la app de escritorio; definir un CSP explícito (la protección solo se activa si se configura), generar y respaldar la clave de firma propia del updater fuera del repositorio, y mantener fallback passphrase/recovery si falta Secret Service/D-Bus. Fuentes: <https://www.rfc-editor.org/rfc/rfc9106.html> · <https://specifications.freedesktop.org/secret-service-spec/latest/> · <https://v2.tauri.app/security/csp/>
- **E3/E7 — B2 y D1:** usar application key estándar de B2 con alcance a un bucket, capacidades mínimas, prefijo y expiración si aplica; nunca la master application key; guardar en Worker secrets. D1 aplica FK por defecto y `ON DELETE CASCADE` sigue activo aunque se difieran checks; probar rebuilds sobre copia. Fuentes: <https://www.backblaze.com/docs/cloud-storage-application-keys> · <https://developers.cloudflare.com/d1/sql-api/foreign-keys/>
- **E10/ntfy y calendario de coste:** ntfy.sh es TLS sin E2E por defecto, cachea mensajes 12 h y procesa nombres de topic; mantener opt-in, topic aleatorio, sin PII/secretos y aviso no E2E. Límites Free de Workers verificados (100.000 req/día, 10 ms CPU, 50 subrequests) como techo para calibrar polling/cuota; no inventar cuota antes de medir 1/10/100 dispositivos. Fuentes: <https://ntfy.sh/docs/privacy/> · <https://developers.cloudflare.com/workers/platform/limits/>
- **C14/MCP futuro (pospuesto):** cuando se active MCP como conector, la especificación 2026-07-28 exige OAuth 2.1, `resource` de RFC 8707, validación de audiencia y prohíbe token passthrough; OWASP Agentic Top 10 como checklist para esa fase. No aplica al lector determinista actual ni activa `CONNECTORS_ENABLED=false`. Fuentes: <https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/security-considerations> · <https://genai.owasp.org/top-10-for-agentic-applications-2026/>

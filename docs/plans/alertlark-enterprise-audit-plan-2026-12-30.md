# Plan de auditoría integral estilo gran empresa — AlertLark

**Fecha:** 2026-12-30  
**Estado:** propuesta para aprobación del fundador. **No ejecuta** la auditoría ni modifica código, flags, migraciones o producción.  
**Supera a:** [plan avanzado 2026-12-27](alertlark-advanced-audit-plan.md) (histórico: describe `0001`–`0007`, `feat/connectors` y C1–C5 como futuros; la realidad ya cambió). Se conserva el registro histórico.

> **Regla de honestidad:** P9–P13, la calibración de Argon2id, la cuota diaria de jobs, las mediciones de dispositivos y la verificación remota no se marcan como cerrados sin evidencia reproducible. La auditoría verifica; no fabrica evidencia ni sustituye asesoría legal, fiscal o contable.

## 0. Resumen ejecutivo

Las empresas grandes no auditan con un escaneo aislado. Ejecutan un **programa de aseguramiento basado en riesgo** que combina:

1. **Gobierno independiente** (IIA Global Internal Audit Standards 2024: 5 dominios y 15 principios; NIST CSF 2.0: 6 funciones, 22 categorías, 106 subcategorías). El dueño del proceso no es el único que evalúa su control.
2. **Ciclo de vida seguro medible** (NIST SSDF SP 800-218 v1.1 —la Rev. 1/v1.2 es borrador, no estándar final—; OWASP SAMM 2.0, 5 funciones y 15 prácticas; Microsoft SDL, 10 prácticas).
3. **Pruebas técnicas contra criterios externos** (OWASP ASVS 5.0: 17 capítulos, 345 requisitos; OWASP Top 10 2025; API Security Top 10 2023; WSTG v4.2; STRIDE y PASTA; NIST SP 800-115; revisión de código y threat modeling).
4. **Cadena de suministro y nube** (SLSA v1.2 con tracks Build y Source; OpenSSF Scorecard; CycloneDX 1.7/SPDX 3.0.1; AWS Well-Architected y buenas prácticas de Cloudflare Workers/D1).
5. **Respuesta, continuidad y evidencia** (NIST SP 800-61r3; NIST SP 800-34 Rev. 1; Google SRE; backups, restore, rollback y SLO con dueño y alerta externa).
6. **Gestión de hallazgos** con severidad reproducible, dueño, plazo, retest independiente y aceptación formal del riesgo residual. El estándar de cierre es **evidencia verificable**, no una captura o una afirmación.

AlertLark es un micro-SaaS de un fundador con presupuesto $0. No puede replicar un equipo de auditoría interno ni pagar una certificación SOC 2/ISO 27001 hoy. Sí puede ejecutar una **auditoría interna rigurosa, reproducible y proporcional**, con separación de funciones por revisión cruzada/externa cuando haya ingresos, y usar marcos de gran empresa como **lentes de cobertura**, no como sello de cumplimiento.

### Enfoque propuesto

- **Fases F0–F7:** preparar y congelar → gobernanza y alcance → threat model y diseño → revisión de código y configuración → pruebas dinámicas/adversariales → datos, pagos, conectores, agente y privacidad → resiliencia, operación y legal → retest, informe y plan de acción.
- **Dos carriles:** (A) auditoría profunda única de línea base; (B) aseguramiento continuo barato (controles en CI, revisión trimestral, simulaciones y seguimiento).
- **Regla de $0:** primero herramientas locales/libres y staging sintético; nada de pentest externo, bug bounty ni certificación pagada hasta que existan ingresos y decisión explícita.

## 1. Alcance, bases y exclusiones

### 1.1 Base a congelar en F0

| Base | Estado conocido al 2026-12-30 | Acción de auditoría |
|---|---|---|
| Producción | Workers desplegados; commit `HEAD` local `def300b`; árbol local sucio (8 archivos modificados y `phase5/`, `test/playbook-behavior.test.ts` sin rastrear) | Leer versión/SHA desplegado real en Cloudflare y fijar el SHA exacto; no asumir que producción = disco local |
| Código | `src/`, `paygate-worker/`, `agent-app/`, `scripts/`, `test/`, CI | Congelar un commit/tag limpio y generar inventario de archivos + hashes |
| Datos | Migraciones `0001`–`0022` aplicadas en D1 remota según documentación; siguiente libre `0023+` con backup previo | Verificar esquema remoto, drift, migraciones aplicadas y backups; usar copia sintética o export local anonimizado, nunca datos reales en artefactos públicos |
| Flags | `BETA_MODE=true`, `PAYMENTS_ENABLED=true`, `VERIFICATION_ENABLED=true`, `EVIDENCE_REPORTS_ENABLED=true`, `CONNECTORS_ENABLED=true` (solo beta fundador), `CONNECTORS_CUSTOM_ENABLED=true`, `CONNECTOR_TOKEN_KEY_VERSION=1`, `AGENT_READER_ENABLED=false`, `WEB_BOT_AUTH_ENABLED=true`, MCP/WebMCP apagados | Confirmar valores efectivos por entorno (producción vs local) y que no haya divergencia peligrosa entre `wrangler.toml`, secretos y despliegue |
| Agente lector | E1–E16 en local con flag apagado; Tauri 2, bóveda Rust AES-256-GCM/Argon2id, Android experimental; E12/E13/E14 diferidos | Auditar código aunque esté apagado, porque un flag no es control de seguridad definitivo; verificar rutas 404 con flag off y ausencia de secretos/KEKs en claro |
| Conectores | Beta cerrada solo fundador; OAuth/cifrado de tokens, MCP/WebMCP apagados; `CONNECTOR_TOKEN_KEY_VERSION=1` | Revisar aislamiento por usuario, OAuth state/PKCE, cifrado y rotación, webhooks, allowlist beta y comportamiento fail-closed |
| Web Bot Auth | `WEB_BOT_AUTH_ENABLED=true`; WB-1–WB-4 activos en `workers.dev` (well-known público verificado el 2026-12-30); sin dominio propio; WB-5/Cloudflare Verified Bots diferido; integración con jobs del agente pendiente; `POST /api/v1/web-bot-auth/sign` sin autenticación y rotación con clave anterior incompleta | Verificar qué está realmente activo en Cloudflare, claves/rotación, directorio, autenticación de la API de firma, ausencia de secretos en repo/D1 y alcance read-only antes de usar WBA con el agente |
| Operación | P9 diferida con trigger aprobado (2026-12-28); P10–P13 abiertos; drill local P13 ejecutado; alerta externa/UptimeRobot sin evidencia | Auditar artefactos de `phase5/` y exigir prueba reproducible; no marcar P10–P13 cerrados por documentación |
| Documentación | Aclaración de estado 2026-12-30 en `docs/ops/status-clarification-2026-12-30.md` y notas de vigencia en docs canónicos/planes; quedan menciones históricas a `CONNECTORS_ENABLED=false`, migraciones pendientes y conteos/hashes viejos; la spec de number matching ya existe | Tratar `AGENTS.md`, `wrangler.toml`, código y evidencia operativa reciente como fuentes primarias; en F0 comprobar que todo documento con estado operativo apunta a la aclaración vigente y abrir hallazgo por cualquier contradicción residual |s de documentación obsoleta |

### 1.2 Dentro del alcance

- Aplicación web SSR/API, autenticación GitHub OAuth, sesiones, API keys, CSRF, aislamiento multiusuario.
- Monitores, checker, verificación con re-chequeo, salud/degradación, Noise Guard, clustering, ventanas de mantenimiento, Change Feed, sitemap/feed radar, playbooks, Evidence Reports, Data Export, client view, receipts/certificates y rutas públicas.
- Billing PayGate: checkout proxy, callback firmado RSA, idempotencia, activación/expiración, reconciliación, reembolsos/contracargos operativos, PII y PCI DSS 4.0.1 SAQ A (aplicabilidad a confirmar con PayGate).
- Conectores y MCP: OAuth, tokens cifrados, permisos, SSRF, webhooks, aislamiento, límites, kill switch y logs.
- Agente lector: backend/Worker, heartbeat/jobs, snapshots, B2 SigV4, approvals/number matching, push VAPID/ntfy, app Tauri 2, `vault-core` Rust, CSP/capabilities, updater, Android experimental y su etiqueta.
- Web Bot Auth/RFC 9421, claves Ed25519, directorio, firmas, replay y proxy.
- Nube: Wrangler, D1, Cron, límites, Time Travel, backups, CI/CD, GitHub Actions, secretos, OIDC, ramas, artefactos, dependencias y SBOM.
- Observabilidad/SLO, runbooks, on-call de una persona, respuesta a incidentes, continuidad, rollback/restore, privacidad/RGPD, páginas legales, accesibilidad WCAG 2.2 AA, QA manual y estado de P9–P13.

### 1.3 Fuera de alcance o limitaciones explícitas

- No se audita infraestructura de Cloudflare, GitHub o PayGate más allá de la configuración y uso que AlertLark controla; se revisan controles compartidos y responsabilidades del proveedor.
- No se prueban con datos reales de clientes ni se extraen credenciales de producción. Pruebas destructivas solo en staging/local con datos sintéticos y autorización escrita.
- No se afirma cumplimiento SOC 2, ISO 27001, PCI DSS ni RGPD por leer marcos; el resultado es un mapa de controles y brechas.
- No se incluye IA/LLM (fuera de alcance del producto) ni pruebas de penetración externas pagadas en la fase de presupuesto $0.

## 2. Marcos y cómo se usan (sin “checkbox compliance”)

| Lente | Uso concreto en AlertLark |
|---|---|
| **IIA GIAS 2024 + NIST CSF 2.0** | Gobierno, independencia, plan basado en riesgo, comunicación, seguimiento. Mapa de funciones GV/ID/PR/DE/RS/RC a controles y hallazgos |
| **NIST SSDF SP 800-218 v1.1 + Microsoft SDL + OWASP SAMM 2.0** | Evaluar ciclo de vida: requisitos, diseño, build, dependencias, revisión, verificación, release, respuesta. Madurez SAMM por práctica (0–3) sin inflar niveles |
| **OWASP ASVS 5.0** | Criterios de verificación web/API; priorizar L1 y L2 según superficie y riesgo; documentar excepciones. No dictar 345 ítems de forma mecánica: muestrear y justificar |
| **OWASP Top 10 2025 + API Security Top 10 2023 + WSTG v4.2** | Pruebas de acceso, autenticación, diseño, cripto, inyección, configuración, autorización, consumo de recursos y lógica de negocio |
| **STRIDE + PASTA + NIST SP 800-115** | Threat model por flujo (pago, OAuth, webhook, agente, snapshots, Evidence Report) y método de pruebas adversariales |
| **SLSA v1.2 + OpenSSF Scorecard + CycloneDX 1.7/SPDX 3.0.1** | Nivel real de build/source, protecciones de rama, dependencias fijadas, tokens de CI, SBOM, procedencia y respuesta a vulnerabilidades |
| **AWS Well-Architected (6 pilares) + Google SRE** | Operación, seguridad, fiabilidad, eficiencia, coste y sostenibilidad; SLO, error budgets, postmortems sin culpa |
| **NIST SP 800-61r3 + SP 800-34 Rev. 1 + NIST SP 800-115** | Preparación/detección/respuesta/recuperación; BIA ligero, RTO/RPO, backups, continuidad, tabletop y pruebas |
| **PCI DSS 4.0.1 SAQ A + RFC 9700 + RFC 9421** | Alcance de pagos con checkout hospedado, OAuth 2.0 actual, firmas HTTP y Web Bot Auth. Validar aplicabilidad SAQ A con el proveedor; si hay iframe/scripts de pago, revisar 6.4.3/11.6 |
| **RGPD + WCAG 2.2 AA + CVSS 4.0 + SSVC** | Privacidad y bases legales, accesibilidad (86 criterios, 55 A/AA), puntuación de severidad y priorización explotación/exposición/impacto |
| **Cloudflare Workers/D1 best practices + NIST/OWASP Cheat Sheets + MITRE ATT&CK + disclose.io** | Límites de plataforma, compatibilidad, D1 Time Travel (30 días pagado/7 gratis), deployments graduales y rollback; tácticas de ataque y divulgación responsable |

## 3. Gobierno, independencia y reglas de juego

### 3.1 Roles mínimos (proporcionales a un fundador)

| Rol | Responsabilidad | Independencia |
|---|---|---|
| Patrocinador / dueño de cuenta | Aprueba alcance, presupuesto, riesgo residual y cambios de producción | Fundador |
| Líder de auditoría | Mantiene plan, matriz de controles, evidencias, cadena de custodia y calendario | Fundador o auditor interno/freelance con mandato escrito |
| Dueño de control | Implementa y aporta evidencia de cada control (código, datos, pagos, operación) | Fundador |
| Verificador independiente | Ejecuta revisión de código/pruebas y retest sin haber escrito el control | Revisor externo, socio o segunda sesión/agente con contexto limitado; obligatorio antes de escala pública, SOC 2/ISO o pago real relevante |
| Custodio de evidencia | Versiona informe, hashes, logs redactados y decisiones | Fundador; no puede editar evidencia histórica, solo adjuntar adendas |

**Separación de funciones:** ninguna persona debe ser única revisora de su propio cambio. Mientras el fundador sea el único humano, separar por **momentos y artefactos**: rama congelada, criterios pre-registrados, ejecución por herramientas/otro revisor, evidencia inmutable y aprobación posterior. No presentar una autoevaluación como auditoría independiente.

### 3.2 Reglas de enfrentamiento (RoE)

- **Autorización escrita** del fundador antes de cualquier prueba; alcance, ventanas, entornos y contacto de emergencia.
- **Producción:** solo lecturas, consultas acotadas y verificaciones no destructivas (health, headers, autenticación propia, rate limits con cuentas de prueba). Prohibido fuzzing masivo, fuerza bruta, extracción de datos, modificación de planes/órdenes o borrado.
- **Staging/local:** pruebas adversariales permitidas con D1 local/staging y datos sintéticos; usar copias anonimizadas si se necesita volumen. Nunca subir dumps reales a GitHub Actions, artefactos públicos o herramientas de terceros.
- **Datos personales:** minimización, redacción de tokens/cookies/emails/contenido, retención corta y borrado al cierre.
- **Parada:** ante inestabilidad, posible acceso a datos reales, riesgo de cobro o caída, detener y reportar.
- **Crítico durante la auditoría:** notificación inmediata al fundador; no publicar; contener con cambio mínimo y documentar. Divulgación externa solo por canal coordinado (disclose.io/security.txt si existe).
- **Integridad:** no modificar el alcance ni los criterios después de ver resultados; cambios van a adenda versionada.
- **Sin “auditar hacia el verde”:** un control no ejecutado se reporta como “no verificado”, no como “cumple”.

### 3.3 Gestión de riesgo y severidad (propuesta a aprobar)

- **Escala primaria:** CVSS 4.0 o vector justificado; **ajuste de negocio** con SSVC (explotación, automatizable, impacto técnico) y exposición real (beta cerrada, flag apagado, requiere sesión, impacto económico/legal/reputacional).
- **Escala secundaria:** probabilidad × impacto con activos de `blueprint/SECURITY.md`: cuentas, sesiones, API keys, tokens OAuth, órdenes/pagos, Evidence Reports, snaps de agente, vault/DEK, reputación y disponibilidad.
- **Plazos propuestos:** Crítico = contención ≤24 h, corrección ≤7 días; Alto = ≤30 días; Medio = ≤90 días; Bajo = próximo ciclo (≤180 días) o aceptación. Todo riesgo aceptado requiere dueño, justificación, mitigación compensatoria, fecha de expiración y reclasificación al cambiar el contexto.
- Un hallazgo solo pasa a **Cerrado** tras retest independiente y evidencia adjunta; “corregido por diseño” exige prueba o revisión de código + configuración.

## 4. Fases de ejecución (F0–F7) y puertas de salida

Duración estimada: **4–6 semanas de esfuerzo efectivo** a tiempo parcial del fundador, calendario realista 6–8 semanas. La estimación se recalibra tras F0; no autoriza a saltarse puertas.

| Fase | Objetivo y actividades | Salida / puerta |
|---|---|---|
| **F0 — Preparación y congelado** (1–2 días) | Confirmar SHA/versión desplegada, flags y migraciones aplicadas; respaldar D1 antes de cualquier cambio; crear rama/tag de auditoría; inventariar archivos con SHA-256; fijar criterios de éxito y RoE; preparar entorno local/staging con datos sintéticos; verificar herramientas y versiones | **Gate F0:** commit/tag inmutable, inventario y backup verificados, matriz de alcance firmada, entorno de pruebas listo. Si el árbol está sucio, separar cambios ajenos y no auditarlos como si fueran producción |
| **F1 — Gobierno, alcance y riesgo** (1–2 días) | Revisar políticas/blueprint, decisiones en `MEMORY.md`, mapas de activos y flujos; construir registro de riesgos; RACI; revisar P9–P13, estado legal/fiscal y contradicciones documentales; definir muestreo | **Gate F1:** registro de riesgos inicial, matriz marco↔control↔evidencia, lista de hipótesis priorizadas, huecos documentales registrados |
| **F2 — Arquitectura y threat modeling** (2–3 días) | Diagramas de contexto, contenedores y flujos de datos; límites de confianza; STRIDE por flujo crítico (OAuth/sesión, monitor→fetch→webhook, pago→callback→plan, OAuth conector→token, agente→B2/approval, Evidence Report público, WBA). Revisar multi-tenancy, privilegios, secretos y superficies públicas | **Gate F2:** threat model versionado con actores, activos, entradas, supuestos, abusos y controles; riesgos nuevos incorporados al registro |
| **F3 — Código, configuración y supply chain** (3–5 días) | Revisión dirigida de `src/`, `paygate-worker/`, `agent-app/`, `vault-core/`, scripts y CI; búsqueda de patrones peligrosos (SQL, HTML/SSR, redirects, fetch/SSRF, regex/ReDoS, cripto, comparación de secretos, logs, parsing de webhooks); revisar `wrangler.toml`, bindings, secretos, CORS, CSP, headers, cache; SAST/secret scanning/SCA/SBOM/Scorecard; permisos de GitHub Actions, ramas, OIDC y artefactos | **Gate F3:** informe estático con archivo/línea, evidencia, severidad tentativa y reproducibilidad; hallazgos de CI/secretos/dependencias priorizados |
| **F4 — Pruebas dinámicas y adversariales** (3–5 días) | Staging/local: autenticación/sesiones/CSRF, IDOR/BOLA/BFLA, SSRF/redirect/DNS rebinding, XSS/SSR, inyección, ReDoS y límites de recursos, webhooks/firmas/replay, rate limiting, abuso de API keys, inputs de parsers, cache poisoning, manipulación de Evidence Reports y flujos de pago con sandbox/mocks; pruebas de carga básicas y comportamiento fail-closed | **Gate F4:** resultados reproducibles con request/response redactados, logs y comparación esperado/real; cada hipótesis marcada confirmada/descartada/no verificable |
| **F5 — Workstreams especializados** (3–5 días) | Pagos/PayGate (canonicalización de callback, RSA fail-closed, idempotencia, orden/plan, PII, PCI); conectores/MCP (OAuth state/PKCE, token cifrado/rotación, scopes, SSRF, webhooks, beta gate); agente/vault/Tauri/Android (cripto Rust, Argon2id, keychain/fallback, CSP/capabilities, updater, snapshots/B2, number matching, ntfy/push, FGS/experimental); WBA/RFC 9421; privacidad/RGPD/legal; accesibilidad WCAG 2.2 AA | **Gate F5:** dictamen por superficie crítica, evidencia de abuso y controles compensatorios; bloqueos explícitos para lo no verificable (dominio propio, dispositivo real, firma/updater, pago real) |
| **F6 — Resiliencia, operación y continuidad** (2–3 días) | Revisar SLO, `/health`, Cron/heartbeat, alerta externa, runbooks, logs redactados, backups, Time Travel, restore drill, rollback, RTO/RPO, respuesta a incidentes, tabletop de fuga/caída/cobro erróneo, dependencia de proveedores y costes; revisar P9–P13 | **Gate F6:** evidencia de restore/rollback (o “no ejecutado” explícito), gaps de observabilidad y continuidad con dueño y fecha; P9–P13 con estado real |
| **F7 — Retest, informe y cierre** (2–3 días) | Retest de Críticos/Altos corregidos; revisión de consistencia y calidad; informe ejecutivo + técnico + registro de riesgos; aceptación formal del riesgo residual; plan de remediación y aseguramiento continuo; lecciones aprendidas | **Gate F7:** informe firmado, hallazgos con estado y evidencia, aprobación del fundador, calendario de retest y controles continuos activados |

## 5. Matriz de trabajo y pruebas por superficie

| ID | Superficie / activos | Pruebas mínimas y preguntas de control | Evidencia esperada |
|---|---|---|---|
| **A. Web, sesión y API** | Login GitHub OAuth, sesiones, cookies, CSRF, API keys `al_live_`, CORS, headers, SSR, cache, rate limit | Flujo OAuth state/nonce/redirect; fijación de sesión, logout/revocación, expiración, rotación; CSRF en formularios y mutaciones API (no confiar solo en `Sec-Fetch-Site`/`Origin`: probar clientes que omiten cabeceras); XSS en HTML/SSR y atributos; open redirect; cabeceras/CSP; CORS con credenciales; enumeración de IDs; límites y respuestas ante abuso; comportamiento de API keys revocadas/expiradas | Trazas redactadas, comparación con ASVS L1/L2, tests automáticos y resultados manuales |
| **B. Multi-tenant y autorización** | `user_id`, monitores, cambios, reglas, Evidence Reports, exports, conectores, órdenes, approvals, receipts | IDOR/BOLA/BFLA horizontal y vertical en cada ruta; acceso a recursos por token/share link; borrado y exportación de cuenta; filtraciones en listados, logs y errores; consistencia en operaciones asíncronas/Cron | Matriz ruta↔rol↔recurso y pruebas con dos usuarios sintéticos |
| **C. Checker, parsers y ruido** | `fetch`, HTMLRewriter, selectores, sitemap/feed radar, playbooks, clustering, Noise Guard, regex de usuario | SSRF (IPv4/IPv6, decimal/hex, DNS rebinding, redirecciones, puertos, esquemas, metadata cloud); límites de tamaño/tiempo; bomba de regex/ReDoS; parser differentials; contenido malicioso; límites de jobs y cuotas; aislamiento entre dominios | Casos de prueba con servidor local controlado o mocks, límites observados y revisión de código |
| **D. Alertas y webhooks** | Webhooks salientes HMAC, timestamp, `event_id`, entregas, reintentos, replay, rotación con gracia, secretos vencidos | Firma sobre `${timestamp}.${rawBody}`, comparación en tiempo constante, ventana de replay, deduplicación, reintentos/backoff/jitter, límites de destino y SSRF **saliente**, secretos en logs, rotación y expiración tras 24 h | Capturas de entrega firmada, verificación independiente de firma y pruebas de replay/expirado |
| **E. Pagos y PayGate** | Checkout proxy, callback GET RSA, activación/extensión 30 días, `tx_hash` único, reconciliación, PII, SAQ A | Revisar canonicalización exacta de lo firmado y parseo de query/headers; rechazo fail-closed ante firma ausente/inválida; replay/idempotencia; manipulación de plan/precio/moneda; proxy abierto y CORS; aislamiento de órdenes; logs sin datos de tarjeta; alcance PCI SAQ A y scripts/iframe; procedimiento de reembolso/contracargo y reconciliación limitada; P10/P11 y pago real pendientes | Matriz de callback, pruebas con mocks/claves de prueba, revisión de configuración PayGate/Cloudflare y evidencia legal/fiscal |
| **F. Conectores y MCP** | OAuth de proveedores, tokens cifrados, `CONNECTOR_TOKEN_KEY_VERSION`, beta allowlist, webhooks, custom OAuth/API, MCP/WebMCP apagados | OAuth state/PKCE/redirect_uri exacto; scopes mínimos; cifrado autenticado y rotación de claves; separación por usuario; gestión de revocación/refresh; SSRF y destinos permitidos; validación de webhooks; límites de uso; gate de beta no solo en UI; confusión de proveedores y logs; verificar que MCP/WebMCP no estén expuestos | Diagrama de flujo de tokens, pruebas con cuentas sandbox, revisión de claves/versiones y endpoints |
| **G. Agente lector y bóveda** | Heartbeat/jobs, snapshots, B2 SigV4, retención 7/90/365, borrado en cascada, approvals/number matching, push VAPID, ntfy opt-in, Tauri 2, `vault-core` Rust, Android experimental | Verificar 404 con `AGENT_READER_ENABLED=false`; autenticación de dispositivo y lease; replay/duplicación de jobs; path traversal/IDOR en snapshots; SigV4, permisos de clave B2 por bucket; AES-256-GCM (nonce único, AAD, versionado), DEK 256 bits, Argon2id (parámetros calibrados, sal, memoria), recovery code 160 bits y passphrase, borrado seguro, fallback/keychain; number matching ≥6 dígitos, un solo uso, TTL 5 min, rate limit; revocación push/ntfy; Tauri CSP/capabilities, aislamiento, updater firmado y checksum; Android experimental sin promesa de vigilancia continua; riesgos FGS | Revisión Rust + tests vectoriales, pruebas de cripto/negativos, configuración Tauri, matriz de amenazas y evidencia de limitaciones de dispositivo |
| **H. Web Bot Auth / RFC 9421** | Claves Ed25519, directorio, firma de requests, proxy, `WEB_BOT_AUTH_ENABLED` | Resolver discrepancia flag/doc/despliegue; clave privada solo en Worker/servidor del operador (nunca en cliente); protección de `agent_keys`, rotación/revocación; componentes firmados y canonicalización RFC 9421; ventana temporal/replay; validación de directorio/`keyid`; ausencia de dominio propio y alcance en `workers.dev`; fallback fail-closed | Revisión de código/config y pruebas de firma válida/inválida/replay; decisión escrita sobre alcance y limitaciones |
| **I. Datos, privacidad y legal** | D1, B2, backups, Evidence Reports, exports, waitlist, logs, páginas legales, subencargados | Inventario de datos/PII, finalidad, base legal, retención (waitlist 90 días, planes 7/90/365), derechos ARCO/borrado/exportación, borrado en cascada y copias; transferencias internacionales; DPA/subencargados (Cloudflare, GitHub, PayGate, B2); menores/edad; cookies/analítica; términos/privacidad/reembolsos; P10 legal/fiscal abierto; accesibilidad de páginas legales | Data map, tabla de retención, revisión de textos y flujos de borrado/exportación; lista de preguntas para asesoría legal/fiscal |
| **J. CI/CD y supply chain** | GitHub Actions, dependencias, Wrangler, secretos, ramas, artefactos, deploys | Permisos mínimos, acciones fijadas por SHA, ausencia de `pull_request_target` inseguro, OIDC vs secretos de larga vida, protección de `master`, revisión obligatoria, `npm ci`, lockfile, `npm audit`, SBOM, acciones no confiables, logs y artefactos con PII (backups D1 semanales/pre-deploy), retención y acceso, separación de entornos, deploy gradual/rollback; comparar lo que corre CI con `audit-local.sh` (Semgrep/gitleaks/knip/depcruise/actionlint/shellcheck hoy no están todos en CI) | Configuración de GitHub, runs de CI, SBOM, matriz de controles y evidencia de protección de rama/artefactos |
| **K. Resiliencia, operación y SLO** | `/health`, Cron cada minuto, heartbeat, `SLO_CRON_STALE_SECONDS=600`, D1 Time Travel, backups, restore, rollback, runbooks, incidentes | Revisar SLO y medición; alerta externa (UptimeRobot u otra) sin evidencia; fallo de Cron, jobs atascados, reintentos, idempotencia; Time Travel 7 días en Free/30 en Paid; restore local y remoto (sin tocar prod), RTO/RPO y BIA ligero; `worker-rollback.sh` real pendiente; D1 no se revierte con rollback de Worker; runbook de incidentes/abuso/cobro; tabletop de fuga, caída y compromiso de token; bus factor de un fundador; costes/límites $0 | Resultados de restore/rollback, cronología de tabletop, runbook probado, SLO con error budget y gaps explícitos |
| **L. Accesibilidad y QA** | Web app, app Tauri, páginas públicas, Evidence Report, emails/ntfy (si aplica) | WCAG 2.2 AA: teclado, foco, orden lógico, lectores de pantalla, contraste, zoom 200%, reflow, targets 24×24, formularios/errores, movimiento, autenticación accesible; axe automático no sustituye prueba manual; QA de flujos felices y errores, navegación Lightpanda y checklist manual P12 | Informe axe + sesión manual documentada (aún pendiente si no hay lector de pantalla/dispositivo); evidencia de P12 sin marcar lo no realizado |

## 6. Hipótesis iniciales a verificar (no son hallazgos todavía)

Estas hipótesis salen de la lectura del proyecto y deben confirmarse o descartarse con evidencia en F2–F6:

| # | Hipótesis | Cómo verificarla |
|---|---|---|
| H1 | Divergencia entre SHA local (`def300b` + árbol sucio), SHA desplegado, flags de `wrangler.toml` y documentación (conectores/agente/WBA/migraciones) | Leer deployments/versiones, `wrangler.toml`, secretos por nombre y esquema D1 remoto; comparar con `AGENTS.md`, `phase5/` y planes |
| H2 | CSRF depende de `Sec-Fetch-Site`/`Origin` y puede fallar en clientes que no envían esas cabeceras o en flujos cross-site | Revisar middleware/validación y probar mutaciones con/sin cabeceras y orígenes permitidos |
| H3 | Callback PayGate o proxy de checkout tiene debilidades de canonicalización, replay, CORS abierto o confianza en parámetros | Revisar firma RSA, parseo de URL/query, constantes, mocks y configuración del proxy |
| H4 | Existe algún IDOR/BOLA en recursos por `user_id` o tokens públicos (Evidence Reports, exports, órdenes, conectores, snapshots) | Mapa de rutas y pruebas con dos usuarios sintéticos; revisar consultas SQL y comprobaciones de propiedad |
| H5 | Checker/fetch permite SSRF o bypass de allowlist por redirecciones, DNS rebinding, IPv6/decimal o destinos internos | Revisión de `fetch.ts`, pruebas con servidor local, resolución DNS y redirecciones |
| H6 | Reglas de ruido/selectores/parsers permiten ReDoS, agotamiento de CPU o parser differentials | Revisar límites, regex, HTMLRewriter; pruebas de entradas adversariales y timeouts |
| H7 | SSR/Evidence Reports/exportaciones tienen riesgo de XSS o fuga de contenido entre usuarios | Revisión de escape/sanitización/CSP; payloads sintéticos en staging |
| H8 | Webhooks/firmas/secretos tienen riesgos de replay, timing, logs o gracia vencida mal aplicada | Probar firma, timestamp, rotación, expiración 24 h y redacción de logs |
| H9 | Backups D1 en artefactos de GitHub contienen PII y su acceso/retención no está suficientemente restringido | Revisar workflow, permisos, retención, visibilidad del repo y necesidad de cifrado/redacción |
| H10 | Controles de `audit-local.sh` no están todos en CI y la protección de rama/secretos no está demostrada | Revisar `.github/workflows/ci.yml`, reglas de rama, tokens, OIDC y artefactos |
| H11 | Flags (`CONNECTORS_ENABLED`, `AGENT_READER_ENABLED`, beta allowlist) podrían ser solo control de aplicación y no defensa en profundidad | Buscar rutas/endpoints, middlewares, gates de datos y probar con flag off/on en local |
| H12 | Tokens de Evidence Report, approvals/number matching o WBA tienen riesgos de adivinación, replay, expiración o clave mal custodiada | Revisar generación/almacenamiento hash/TTL/rate limit; pruebas de token inválido, reutilización y expiración |
| H13 | `vault-core`/Tauri/Android tienen riesgos de cripto, keychain, CSP/capabilities o updater | Revisión Rust, tests de nonce/AAD/AAD vacío, Argon2id, configuración Tauri, firma de updater y alcance experimental |
| H14 | Observabilidad/SLO y alerta externa no están cerrados; un fallo de Cron o de un solo fundador puede pasar inadvertido | Revisar `/health`, heartbeat, alertas, runbook y ejecutar tabletop; verificar si UptimeRobot existe realmente |
| H15 | Documentación y pruebas legales/fiscales (P10/P11) no reflejan el estado real de pagos activos | Revisar `phase5/p10-legal-fiscal.md`, `p11-runbook.md`, páginas legales, recibos y contratos de proveedores |
| H16 | Parámetros Argon2id, cuota diaria de jobs y mediciones 1/10/100 dispositivos siguen sin calibración/evidencia | Buscar evidencia en `phase5/calibration.md` y código; ejecutar mediciones controladas si se aprueba |

## 7. Evidencia, cadena de custodia y entregables

### 7.1 Estándar de evidencia

- **Repositorio local versionado y cifrado** (fuera de artefactos públicos): `audit/2026-12-30/` con manifiesto `SHA256SUMS`; no incluir tokens, cookies, emails reales, dumps ni claves. Los logs se redactan antes de guardar.
- **Trazabilidad:** cada hallazgo referencia control/marco, archivo/línea o endpoint, commit congelado, fecha, probador, comando/pasos reproducibles, resultado esperado vs. observado y evidencia adjunta (hash).
- **Formato de hallazgo:** `AL-AUD-2026-###`, título, severidad CVSS 4.0/SSVC, activo, descripción, impacto de negocio, probabilidad, evidencia, remediación recomendada, dueño, plazo, estado (`abierto`, `mitigado`, `corregido pendiente de retest`, `cerrado`, `aceptado`), fecha de retest y riesgo residual.
- **Distinción estricta:** hecho observado / inferencia / recomendación / no verificado. Un escaneo sin revisión no se presenta como prueba de ausencia de vulnerabilidades.
- **Calidad:** revisión de pares o segunda pasada de consistencia; verificar que cada Crítico/Alto sea reproducible y que no haya duplicados; calibrar severidad con impacto real (beta cerrada vs público; flag off vs ruta activa).
- **Inmutabilidad:** correcciones y adendas se añaden como versiones nuevas; no se sobrescribe la evidencia original. El informe final incluye fecha de corte y SHA auditado.

### 7.2 Entregables

1. **Charter y RoE firmados** (alcance, bases, exclusiones, autorización, contacto de emergencia).
2. **Inventario congelado** (SHA/versión desplegada, archivos, migraciones, flags, secretos por nombre sin valor).
3. **Registro de riesgos y arquitectura** (diagramas, límites de confianza, data map, tabla de retención).
4. **Threat models** por flujo crítico con supuestos y controles.
5. **Matriz marco↔control↔evidencia** (NIST CSF/SSDF, ASVS, SAMM, SLSA/Scorecard, PCI/RGPD/WCAG según aplique) con estado `cumple / parcial / no cumple / no verificado / no aplica`.
6. **Matriz y resultados de pruebas** (A–L) con reproducibilidad.
7. **Registro de hallazgos** con severidad, evidencia, remediación, dueño y plazos.
8. **Informe ejecutivo** (para fundador/inversores/posible cliente: postura, riesgos top, decisiones y bloqueos) y **informe técnico detallado**.
9. **Plan de remediación priorizado** (quick wins, dependencias, costo $0, secuencia) y **aceptación formal de riesgo residual**.
10. **Plan de aseguramiento continuo** y calendario de retest; actualización de documentos del proyecto solo tras aprobar cambios.

## 8. Herramientas ($0, locales primero)

| Área | Herramientas disponibles / propuestas | Uso |
|---|---|---|
| Calidad y tests | `npm run lint`, `format:check`, `typecheck`, `test`, `test:a11y`, Vitest, axe | Evidencia de regresión y accesibilidad automatizada; no ejecutar en esta fase de planificación |
| Auditoría local | `npm run audit:local` (knip, depcruise, madge, gitleaks, actionlint, shellcheck, Semgrep, dry-runs) | Línea base de controles locales; comparar con CI |
| Seguridad de código | Revisión manual dirigida, Semgrep, CodeQL si está disponible gratis para el repo, `npm audit`, `osv-scanner` | SAST/SCA/secretos; revisar falsos positivos y reglas personalizadas |
| Cloud/Worker | Wrangler local, D1 local, `scripts/d1-restore-drill.sh`, `scripts/worker-rollback.sh`, Lightpanda y scripts de navegación | Staging, restore/rollback, smoke funcional; comandos online solo con autorización explícita |
| Pagos/conectores | PayGate sandbox/mocks, claves de prueba, servidor local de callback, cuentas sandbox de proveedores | Canonicalización, replay, firma, OAuth y aislamiento sin dinero/datos reales |
| Agente/Rust/Tauri | `cargo test`, `clippy`, `cargo audit`/`cargo deny`, revisión de configuración Tauri, vectores criptográficos propios; dispositivo Android solo si existe y se aprueba | Pruebas de bóveda, keychain, CSP, capabilities, updater y límites experimentales |
| Dinámicas web/API | Navegador + DevTools, ZAP baseline (local, sin ataques masivos), scripts HTTP propios, servidor DNS/fetch controlado, pruebas de carga acotadas | XSS, CSRF, CORS, IDOR, SSRF, ReDoS, rate limits y replay en staging |
| Supply chain | GitHub Actions logs/config, protección de ramas, Scorecard, Syft/CycloneDX o herramientas equivalentes para SBOM | Verificar permisos, fijado por SHA, procedencia y artefactos |
| Operación | Cloudflare dashboard/logs (lectura), Time Travel (consulta), cronómetro/simulación de fallo, runbooks, tabletop | SLO, alertas, continuidad, respuesta a incidentes y costes |

**Regla de uso:** ninguna herramienta sustituye la verificación manual del impacto; los escáneres generan candidatos, no cierran hallazgos. Todo comando que toque red/producción requiere autorización y registro previo.

## 9. Calendario operativo: primeros 10 días

| Día | Trabajo | Salida |
|---|---|---|
| 1 | Aprobar charter/RoE; confirmar SHA desplegado, flags, migraciones y backups; congelar tag; inventario SHA-256; preparar staging/local sintético | Gate F0 |
| 2 | Registro de riesgos, matriz de controles, muestreo, revisión de P9–P13 y contradicciones documentales | Gate F1 |
| 3–4 | Threat modeling de 6 flujos críticos (auth, monitor/webhook, pago, conector, agente/approval, Evidence Report/WBA); data map y retención | Gate F2 |
| 5–7 | Revisión estática dirigida + supply chain/CI/secretos/backups; ejecutar en local los controles que el fundador autorice | Borrador F3 y quick wins |
| 8–10 | Pruebas dinámicas de mayor riesgo: sesión/CSRF, multi-tenant, SSRF/ReDoS, webhooks, pago/callback con mocks; revisar accesibilidad automatizada | Evidencia F4 inicial y ajuste de hipótesis |
| Semana 3 | Workstreams de conectores, agente/vault/Tauri, WBA y privacidad/legal | F5 |
| Semana 4 | Resiliencia, restore/rollback, SLO, tabletop, accesibilidad manual y P9–P13 | F6 |
| Semana 5–6 | Retest, informes, aceptación de riesgo residual y controles continuos | Gate F7 |

Si el tiempo del fundador es menor, priorizar F0–F4 y los flujos con mayor impacto (pago, auth/multitenancy, agente si se va a activar, conectores en beta); no reducir la profundidad de los Críticos/Altos.

## 10. Criterios de aceptación del programa de auditoría

La auditoría se considera **completa y creíble** cuando:

1. Existe base congelada trazable (commit/tag + SHA desplegado + inventario) y toda evidencia referencia esa base.
2. Todos los flujos y activos del alcance tienen dueño, control esperado y resultado en la matriz; los “no verificados” son explícitos y tienen plan/fecha.
3. Todas las hipótesis H1–H16 están confirmadas, descartadas o justificadamente no verificables; los Críticos/Altos confirmados tienen reproducción y evidencia redactada.
4. Todo Crítico/Alto está corregido con retest independiente o tiene aceptación formal, temporal y aprobada por el fundador; no queda ningún Crítico sin contención.
5. P9–P13 y la calibración pendiente tienen estado basado en evidencia, no en afirmaciones; se respetan los triggers aprobados (P9 diferida hasta que agente/conectores y C6–C18 estén mínimamente listos, siempre antes de registro público/escalado; P10–P13 abiertos hasta completarse).
6. No hay secretos, tokens, dumps ni PII real en el informe, repositorio, artefactos de CI o herramientas de terceros.
7. El informe ejecutivo y el técnico son consistentes, con severidades calibradas y un plan de remediación ejecutable con esfuerzo/costes $0.
8. Los controles continuos están activados: CI con los checks acordados, protección de rama, revisión de dependencias/secretos, calendario de restore/rollback, revisión trimestral y retest programado.
9. El fundador aprobó formalmente el riesgo residual y las decisiones de alcance (incluido qué hacer con WBA, conectores, agente y pagos antes de cualquier apertura pública).

### Indicadores de seguimiento (evitar métricas vanidosas)

- Cobertura de controles ASVS L1/L2 aplicables y de flujos con threat model vigente.
- Número y antigüedad de hallazgos abiertos por severidad; % de Críticos/Altos cerrados con retest dentro del plazo.
- % de controles automatizados en CI vs. manuales; tiempo desde detección hasta contención/corrección.
- Resultado del último restore/rollback y del ejercicio de alerta/tabletop (éxito/fecha).
- Nivel SAMM observado por práctica (línea base honesta, no objetivo aspiracional) y evolución trimestral.

## 11. Aseguramiento continuo (después de la auditoría)

| Frecuencia | Control |
|---|---|
| Cada PR/commit | Lint, format, typecheck, tests, axe, audit de dependencias, Semgrep/gitleaks/actionlint/shellcheck acordados, dry-run; revisión humana/independiente; sin secretos ni datos reales |
| Semanal | Revisar alertas de dependencias/secretos, hallazgos abiertos y logs de producción; confirmar job de backup y su acceso/retención |
| Mensual | Revisión de accesos, rotación/vencimiento de secretos y tokens, muestra de entregas webhook/pagos, verificación de SBOM/artefactos |
| Trimestral | Mini threat model de cambios, muestreo ASVS, revisión de configuración Cloudflare/GitHub, prueba de alerta externa, restore del backup más reciente y actualización del registro de riesgos |
| Semestral | Tabletop de incidentes (fuga, caída, cobro erróneo, compromiso de token), revisión de continuidad/RTO-RPO, revisión de proveedores y privacidad |
| Anual o antes de hito | Repetir auditoría completa; antes de registro público, escala de planes, SOC 2/ISO o clientes empresariales: revisión externa independiente, legal/fiscal y, cuando haya presupuesto, pentest profesional |

**Disparadores inmediatos de auditoría extraordinaria:** cambio de proveedor de pagos/cripto, activación de agente/conectores a más usuarios, dominio propio/WBA, nueva migración destructiva, incidente de seguridad, apertura de registro público o exigencia de cliente/legal.

## 12. Presupuesto, límites y decisiones solicitadas

- **Fase actual ($0):** herramientas locales/libres, staging/local, revisión interna con evidencia; sin servicios pagos ni pentest externo. El coste principal es tiempo del fundador y disciplina de evidencia.
- **Cuando existan ingresos:** priorizar (1) revisión independiente externa de código/pentest acotado, (2) asesoría legal/fiscal P10–P11, (3) backup/almacenamiento con controles adecuados y (4) preparación SOC 2/ISO solo si un cliente o mercado lo exige. No comprar certificaciones sin necesidad comercial.
- **Límites honestos:** un fundador solo no puede aportar independencia total ni cobertura de todos los proveedores; un escaneo no prueba ausencia de vulnerabilidades; la auditoría no sustituye asesoría legal, fiscal ni la validación humana P9.

### Decisiones que se solicitan antes de F0

1. **Aprobar este plan y el RoE**, con presupuesto $0 y sin ejecutar pruebas todavía.
2. **Resolver la base congelada:** decidir qué hacer con los cambios locales sin commit (no auditarlos como producción), confirmar SHA/versión desplegada y aclarar la contradicción de `WEB_BOT_AUTH_ENABLED`/C13-E12 y el estado real de conectores/MCP.
3. **Aprobar la escala de severidad y plazos propuestos**, y fijar RTO/RPO y aceptación de riesgo residual (o delegarlos en F1).
4. **Confirmar alcance de pruebas:** qué se permite en staging/local y qué lecturas no destructivas se autorizan en producción; confirmar si se podrá probar PayGate en sandbox y con dispositivo Android/Tauri real.
5. **Mantener los gates aprobados:** P9 no se marca completada sin evidencia y conserva su trigger; P10–P13 no se cierran ficticiamente; registro público/escala de planes bloqueados hasta revisión legal/operativa y evidencia suficiente.

## 13. Fuentes primarias consultadas (investigación web, diciembre 2026)

- IIA Global Internal Audit Standards 2024: <https://www.theiia.org/en/standards/global-internal-audit-standards/>
- NIST Cybersecurity Framework 2.0: <https://www.nist.gov/cyberframework>
- NIST SP 800-218 (SSDF) y borrador Rev. 1/IPD: <https://csrc.nist.gov/pubs/sp/800/218/final> · <https://csrc.nist.gov/pubs/sp/800/218/r1/ipd>
- OWASP SAMM 2.0: <https://owaspsamm.org/model/>
- Microsoft Security Development Lifecycle — Practices: <https://www.microsoft.com/en-us/securityengineering/sdl/practices>
- OWASP ASVS 5.0: <https://owasp.org/www-project-application-security-verification-standard/>
- OWASP Top 10 2025 y API Security Top 10 2023: <https://owasp.org/Top10/> · <https://owasp.org/API-Security/editions/2023/en/0x11-t10/>
- OWASP Web Security Testing Guide v4.2: <https://owasp.org/www-project-web-security-testing-guide/>
- SLSA v1.2: <https://slsa.dev/spec/v1.2/> · OpenSSF Scorecard: <https://github.com/ossf/scorecard>
- AWS Well-Architected Framework: <https://docs.aws.amazon.com/wellarchitected/>
- NIST SP 800-61r3: <https://csrc.nist.gov/pubs/sp/800/61/r3/final> · SP 800-34 Rev. 1: <https://csrc.nist.gov/pubs/sp/800/34/r1/final> · SP 800-115: <https://csrc.nist.gov/pubs/sp/800/115/final>
- PCI DSS 4.0.1 / SAQ A: <https://www.pcisecuritystandards.org/document_library/>
- RFC 9700 (OAuth 2.0 Security BCP): <https://www.rfc-editor.org/rfc/rfc9700> · RFC 9421 (HTTP Message Signatures): <https://www.rfc-editor.org/rfc/rfc9421>
- FIRST CVSS v4.0: <https://www.first.org/cvss/v4-0/> · CISA SSVC: <https://www.cisa.gov/ssvc>
- Cloudflare Workers Best Practices, D1 Time Travel y graduales/rollback: <https://developers.cloudflare.com/workers/best-practices/> · <https://developers.cloudflare.com/d1/reference/time-travel/> · <https://developers.cloudflare.com/workers/versions-and-deployments/>
- Tauri 2 Security (CSP, capabilities, isolation): <https://v2.tauri.app/security/>
- W3C WCAG 2.2: <https://www.w3.org/TR/WCAG22/> · RGPD (texto consolidado EUR-Lex): <https://eur-lex.europa.eu/eli/reg/2016/679/oj>
- Backblaze B2 Application Keys: <https://www.backblaze.com/docs/cloud-storage-application-keys>

# Plan de auditoría avanzada — AlertLark

> **Histórico/superado (2026-12-30):** este plan describe el estado anterior (migraciones `0001`–`0007`, `0008` pendiente, `CONNECTORS_ENABLED=false`, C1–C5 futuros). El plan vigente es [alertlark-enterprise-audit-plan-2026-12-30.md](alertlark-enterprise-audit-plan-2026-12-30.md). Estado real vigente en [docs/ops/status-clarification-2026-12-30.md](../ops/status-clarification-2026-12-30.md): conectores activos solo en beta cerrada del fundador (`CONNECTORS_ENABLED=true`, MCP/WebMCP apagados), Web Bot Auth WB-1–WB-4 activos en `workers.dev` (`WEB_BOT_AUTH_ENABLED=true`, WB-5/dominio propio pendiente), `0001`–`0022` aplicadas según documentación operativa. No usar los flags de este documento para ejecutar una auditoría actual.

**Fecha:** 2026-12-27
**Estado:** Propuesta — pendiente de aprobación. No ejecuta la auditoría ni modifica código, configuración, flags ni migraciones.
**Bases a auditar:**

- **Producción:** commit desplegado de `master` (confirmar SHA con `wrangler deployments list`). Es la base que realmente atiende usuarios.
- **Candidata WIP:** `feat/connectors` @ `fb356bd` + cambios locales sin commit. Se audita como puerta de habilitación de conectores, no como producción.
- **Hito anterior:** [auditoría 2026-12-26](alertlark-audit-report-2026-12-26.md) y [plan de auditoría completa](alertlark-full-audit-plan.md).

Restricciones vigentes: `CONNECTORS_ENABLED=false`; `migrations/0008_connectors.sql` **no aplicar** en D1 remota mientras no se corrija y se cumpla la secuencia aprobada; no desplegar durante la auditoría; `PAYMENTS_ENABLED=true` se mantiene por decisión del fundador; P9 está diferida por decisión del fundador (2026-12-27) con trigger aprobado el 2026-12-28 (agente/conectores + C6–C18 mínimamente listos y siempre antes del registro público/escalado) y P10–P13 siguen pendientes; ninguna se marca sin evidencia humana real.

> **Estado al 2026-12-28:** C1–C5 fueron **desplegados en producción el 2026-12-28** (migraciones `0008`–`0013` aplicadas en D1 remota con backup `backups/d1-backup-pre-c1c5-20261228-063959.sql`; `/health` OK). Este plan se redactó antes de ese despliegue y no los audita como superficie de producción; sus restricciones de entonces (`0008` sin aplicar) quedan como registro histórico. Estado vigente de ramas y migraciones en `blueprint/MEMORY.md`.

---

## 1. Por qué este plan es distinto de la auditoría del 2026-12-26

La auditoría anterior fue una **revisión estática y de herramientas locales** (lint, tipos, tests, cobertura, gitleaks, Semgrep, OSV, scripts, dry-runs y smoke con Lightpanda). Cerró deuda de higiene y verificación automática, pero no respondió preguntas que una gran empresa considera obligatorias antes de escalar:

| Ya cubierto (2026-12-26)                             | Hueco que cubre esta auditoría avanzada                                                               |
| ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Herramientas estáticas y tests unitarios/integración | Pruebas adversariales manuales y explotación controlada en entorno aislado                            |
| Revisión línea a línea de hallazgos concretos        | Modelo de amenazas por frontera de confianza y casos de abuso de negocio                              |
| Aislamiento por `user_id` cubierto por tests         | Matriz exhaustiva de autorización entre dos tenants, anónimo, API key y admin                         |
| Callback PayGate con fixtures                        | Criptografía, replay, carreras, expiración, umbral 60 %, proxy de checkout y fraude de negocio        |
| SSRF/ReDoS revisados en código                       | Corpus de bypass, diferenciales de parser, DNS rebinding/redirecciones y agotamiento de CPU           |
| CI y scripts validados                               | IAM, protección de rama, cadena de suministro, backups con PII, restore real y tabletop de incidentes |
| Cobertura y mutation testing pendientes              | Umbral de cobertura en rutas críticas + mutation testing de invariantes                               |
| Funcionalidad y axe automático                       | WCAG 2.2 AA manual (contraste, teclado, lector de pantalla), SLO, caos y privacidad                   |
| Evidencia sobre árbol de trabajo sucio               | Evidencia sobre commit limpio, con verificación independiente y riesgo residual firmado               |

**Principio rector:** no re-ejecutar la auditoría anterior como si fuera nueva. Se conserva como puerta de regresión y se avanza hacia **aseguramiento continuo + revisión profunda adversarial + verificación independiente**.

---

## 2. Cómo auditan las grandes empresas (síntesis de investigación)

Las organizaciones maduras no dependen de un escaneo puntual. Combinan controles automáticos continuos, revisiones de diseño, pruebas adversariales periódicas, respuesta a incidentes ensayada y rendición de cuentas ejecutiva. Para AlertLark se adoptan estos marcos como lentes, sin convertirlos en burocracia:

| Marco / práctica                                                            | Uso concreto en AlertLark                                                                                                                                              |
| --------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **NIST CSF 2.0** (Govern, Identify, Protect, Detect, Respond, Recover)      | Estructura ejecutiva del riesgo y del plan; el eje `Govern` evita que la auditoría sea solo técnica.                                                                   |
| **NIST SSDF SP 800-218**                                                    | Prácticas de SDLC seguro y puertas de release; integrado con CI/CD.                                                                                                    |
| **OWASP SAMM 2** (5 funciones, 15 prácticas)                                | Medir madurez actual y objetivo por práctica, no por intuición.                                                                                                        |
| **OWASP ASVS 5.0**                                                          | Estándar principal de verificación: **L2 para producción** y **L3 selectivo** en sesión/OAuth, pagos, aislamiento multi-tenant, admin y tokens de evidencia.           |
| **OWASP Top 10 2025 + API Security Top 10 2023 + WSTG v4.2 + Cheat Sheets** | Catálogo de casos de prueba y trazabilidad de hallazgos (incluye A03 Cadena de suministro, A06 Diseño inseguro, A09 Logging/detección, A10 Condiciones excepcionales). |
| **STRIDE + LINDDUN + PASTA**                                                | Modelado de amenazas de seguridad, privacidad y riesgo de negocio.                                                                                                     |
| **Microsoft SDL**                                                           | Disciplina de threat modeling, requisitos de seguridad y gates de liberación.                                                                                          |
| **NIST SP 800-115 + PTES/OSSTMM + CVSS 4.0**                                | Método de pruebas técnicas y severidad; CVSS no es riesgo por sí solo: se combina con impacto de negocio.                                                              |
| **RFC 9700 (OAuth 2.0 Security BCP)**                                       | Revisión de OAuth, PKCE, `state` ligado a sesión, redirect URI y manejo de tokens.                                                                                     |
| **AWS Well-Architected Security Pillar** (adaptado a Cloudflare)            | IAM de mínimo privilegio, protección de datos, logging, respuesta y continuidad.                                                                                       |
| **SLSA v1.0 + OpenSSF Scorecard + CycloneDX/SPDX**                          | Integridad de la cadena de suministro, SBOM y línea base de postura del repositorio.                                                                                   |
| **Google SRE + NIST SP 800-61r3 + Chaos Engineering**                       | SLI/SLO, postmortems sin culpa, respuesta a incidentes y experimentos de fallo controlados.                                                                            |
| **MITRE ATT&CK + disclose.io**                                              | Mapeo de técnicas de ataque a detección y política de divulgación responsable (VDP).                                                                                   |
| **RGPD (mapeo de datos y ciclo de vida)**                                   | Inventario PII, retención, borrado, subencargados y coherencia con la política de privacidad.                                                                          |

**Patrón operativo de gran empresa aplicado a un micro-SaaS:** controles automáticos en cada PR + revisión profunda trimestral/semestral + pruebas rojas con autorización + tabletop de incidentes + verificación independiente de remediaciones + aceptación ejecutiva del riesgo residual. El auditor no es el remediador. Con presupuesto $0 se usan herramientas libres, entorno local/staging y, cuando haya ingresos, una revisión externa puntual.

---

## 3. Alcance, reglas de juego y entorno

### 3.1 Dentro del alcance

- Worker principal (`src/`): web, auth, API, monitores, checker, notifier, evidence, billing, admin, account, shared.
- Worker proxy `paygate-worker/` y su contrato con PayGate.to.
- Esquema D1 `0001`–`0007` y reglas de retención/borrado.
- Rama `feat/connectors` y `0008_connectors.sql` **solo como revisión de preparación**, sin aplicar en remoto ni activar el flag.
- Repositorio GitHub: workflows, secretos (sin revelar valores), permisos, protección de rama, artefactos de backup.
- Configuración de cuenta Cloudflare: bindings, vars, secretos, deployments, logs, Time Travel y límites del plan.
- Documentación, políticas públicas y runbooks (`blueprint/`, `phase0/`–`phase3/`).
- Superficie pública de producción: solo comprobaciones pasivas y de bajo volumen (cabeceras, TLS, `/health`, páginas públicas, rate limit básico con autorización).

### 3.2 Fuera del alcance

- Pruebas destructivas o de alta carga contra producción; ingeniería social; ataques a Cloudflare/GitHub/PayGate como terceros.
- Cobros reales: el pago de prueba es P11 y requiere runbook y aprobación explícita aparte.
- Activar conectores, aplicar `0008`, desplegar o cambiar flags.
- Asesoría legal/fiscal (P10): la auditoría verifica coherencia técnica, no sustituye abogado ni contador.
- Validación de Fase 0 (P9): outreach, entrevistas, samples y compromisos no se fabrican ni se marcan aquí.
- Funciones de Fase 4–5 no aprobadas o fuera de este alcance (IA/LLM en el núcleo, screenshots, email, FlatCryptoPay, etc.). Las aprobaciones de Gate 0 del 2026-12-27 (Web Bot Auth, WebMCP/MCP como protocolo, review queue, SLO, WARC/WACZ, SSO, multi-asientos, i18n y accesibilidad manual) no convierten C1–C5 locales ni conectores WIP en superficie desplegada; este plan no audita su implementación como producción.

### 3.3 Entorno y datos

- **Staging local:** `wrangler dev` + D1 local migrada con `0001`–`0007`; base local separada para probar `0008` solo si se revisa la ruta de conectores.
- **Dobles de proveedor:** IdP GitHub simulado; PayGate simulado con par RSA de prueba; receptor de webhooks local; DNS/respuestas controladas para SSRF.
- **Datos sintéticos:** dos tenants `A` y `B`, un admin y una API key por tenant. Cero datos reales, cero secretos de producción.
- **Congelado previo:** resolver el árbol de trabajo sucio en commits revisados; etiquetar cada base auditada. El plan no puede ejecutarse sobre un diff sin commitear ni mezclando `master` con `feat/connectors`.
- **Evidencia:** carpeta fuera del repo (`/tmp/alertlark-audit/<fecha>/`) con índice y SHA-256; secretos, tokens y PII redactados antes de guardar o compartir.

### 3.4 Reglas de autorización

1. El auditor no corrige código durante la auditoría: primero reporta con evidencia reproducible.
2. Todo hallazgo incluye commit base, precondiciones, pasos, resultado esperado vs. real y evidencia redactada.
3. Los cambios en producción quedan prohibidos salvo lectura; cualquier prueba activa requiere aprobación escrita del fundador.
4. La verificación de remediaciones la hace un rol distinto del autor del arreglo (verificación independiente).
5. Los riesgos de negocio/legales, P9 (diferida) y P10–P13 se registran como riesgos abiertos, no se “cierran” con controles técnicos.

---

## 4. Roles, entregables y criterios de gravedad

### 4.1 Roles adaptados al tamaño del proyecto

| Rol                             | Responsabilidad                                                                                 |
| ------------------------------- | ----------------------------------------------------------------------------------------------- |
| Líder de auditoría              | Metodología, alcance, matriz de controles, registro de riesgos, evidencia y cierre.             |
| Revisor de seguridad/aplicación | Modelo de amenazas, revisión de diseño, pruebas manuales adversariales y harness.               |
| Revisor de plataforma/CI        | GitHub, Cloudflare, backups, IAM, cadena de suministro y continuidad.                           |
| Revisor de producto/negocio     | Invariantes de facturación, retención, evidencia, conectores y coherencia documental.           |
| Verificador independiente       | Re-ejecuta hallazgos críticos/altos sobre el fix, en contexto limpio; no participó en corregir. |
| Fundador                        | Acepta formalmente el riesgo residual y prioriza las remediaciones.                             |

### 4.2 Severidad y plazos de remediación

| Gravedad | Criterio                                                                                                                         | Plazo objetivo                           |
| -------- | -------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| Crítica  | Compromiso directo de dinero, datos de otro tenant, sesión/admin o cadena de suministro; CVSS 4.0 9.0–10.0 o impacto equivalente | Mitigación inmediata; corrección 24–72 h |
| Alta     | Bypass de control relevante, SSRF/ReDoS explotable, fuga de PII, fallo de backup/rollback; CVSS 7.0–8.9                          | 7 días                                   |
| Media    | Debilidad con precondiciones, defensa en profundidad incompleta, drift de CI/docs; CVSS 4.0–6.9                                  | 30 días                                  |
| Baja     | Endurecimiento, higiene, observaciones sin explotación demostrada; CVSS 0.1–3.9                                                  | 90 días                                  |

La gravedad final puede elevarse respecto de CVSS por contexto de negocio (por ejemplo, activación de plan sin pago es crítica aunque el vector sea de complejidad alta).

### 4.3 Entregables

1. Carta de auditoría, alcance, RACI y calendario.
2. Inventario de activos, diagramas de flujo y fronteras de confianza actualizados.
3. Modelo de amenazas STRIDE/LINDDUN/PASTA con escenarios priorizados.
4. Matriz de controles y trazabilidad ASVS 5.0 L2 (+ L3 selectivo) / Top 10 / API Top 10 ↔ código ↔ prueba ↔ estado.
5. Plan y resultados de pruebas adversariales con evidencia reproducible.
6. Línea base SBOM (CycloneDX/SPDX), OpenSSF Scorecard y revisión de cadena de suministro.
7. Resultados de restore/rollback, pruebas de fallo, SLO y observabilidad.
8. Registro de riesgos con severidad, impacto de negocio, owner, plazo y excepción aprobada si aplica.
9. Informe técnico, resumen ejecutivo y plan de remediación separado.
10. Informe de retest independiente y calendario de aseguramiento continuo.

---

## 5. Fases del plan

| Fase | Enfoque                                | Esfuerzo estimado | Salida principal                                |
| ---- | -------------------------------------- | ----------------- | ----------------------------------------------- |
| F0   | Preparación, congelado y entorno       | 1 día             | Base reproducible y staging aislado             |
| F1   | Gobierno, amenazas y requisitos        | 2–3 días          | Threat model, matriz ASVS y registro de riesgos |
| F2   | Diseño y lógica de negocio             | 3–4 días          | Hallazgos de diseño e invariantes priorizados   |
| F3   | Verificación adversarial               | 4–6 días          | Explotación controlada y evidencia              |
| F4   | Cloud, CI/CD, suministro y continuidad | 2–3 días          | IAM/CI/backups/restore revisados                |
| F5   | Resiliencia, SLO y caos                | 2 días            | SLO, alertas y experimentos de fallo            |
| F6   | Privacidad y transparencia             | 1 día             | Mapa PII y coherencia legal-técnica             |
| F7   | Verificación independiente y cierre    | 2 días            | Informe final y riesgo residual firmado         |

Total aproximado: **17–23 días-persona** (calendario realista de 3–5 semanas a tiempo parcial para un fundador solo; el retest independiente y la remediación van después). Presupuesto de herramientas: **$0** con el stack local; revisión externa opcional cuando haya ingresos.

### F0 — Preparación, congelado y entorno (1 día)

- Confirmar el commit desplegado de `master` y el SHA de `feat/connectors`; commitear/stashear los cambios locales o separarlos en una rama de trabajo con revisión propia.
- Verificar estado real: flags (`CONNECTORS_ENABLED=false`, `PAYMENTS_ENABLED=true`), migraciones aplicadas (`0001`–`0007`; `0008` pendiente y a corregir antes de aplicar), rama y árbol limpio.
- Inventariar rutas, endpoints, jobs Cron, bindings, secretos (solo nombres), tablas y flujos desde `blueprint/` y código.
- Levantar staging local con D1 sintética, dos tenants, IdP/PayGate simulados y sink de webhooks; verificar que no usa secretos ni datos de producción.
- Redactar carta de autorización, reglas de enfrentamiento, contacto de emergencia y estructura de evidencia.

**Criterio de salida:** SHA congelado, staging reproducible desde cero, datos sintéticos verificados, cero cambios a producción.

### F1 — Gobierno, modelo de amenazas y requisitos (2–3 días)

- Fijar el objetivo de aseguramiento: **ASVS 5.0 L2** para la base de producción y **L3 selectivo** en autenticación/sesión, autorización multi-tenant, callback de pago y secreto de evidencia/admin.
- Evaluar madurez SAMM/CSF sin inflar: prácticas reales vs. documento; registrar brechas de gobierno, métricas y política.
- Modelar activos y fronteras: navegador ↔ Worker; lector anónimo de `/r/:token`; sitios objetivo; webhooks; PayGate; GitHub OAuth; GitHub Actions ↔ Cloudflare; admin; Cron; conectores (gated).
- Aplicar **STRIDE** por frontera, **LINDDUN** para PII y **PASTA** para escenarios de negocio.
- Escenarios de abuso prioritarios (no solo vulnerabilidades): activación de plan sin pago o con pago insuficiente; lectura cruzada de otro tenant; XSS almacenado en dashboard/diff/reporte; SSRF a red interna o metadata; toma de sesión/OAuth; fuga de link de evidencia; falsificación/replay de webhook; agotamiento de CPU por regex/extracción; fraude en checkout proxy; interrupción de Cron sin alerta.
- Construir la matriz de trazabilidad y el registro de riesgos inicial; incluir P9 (diferida) y P10–P13 como riesgos abiertos separados.

**Criterio de salida:** threat model aprobado, top de escenarios con IDs de prueba, matriz ASVS con estado “no verificado/pasa/falla/NA” y registro de riesgos priorizado.

### F2 — Revisión de diseño y lógica de negocio (3–4 días)

Revisión manual + invariantes ejecutables + mesa roja de diseño, por dominio:

1. **Auth, sesión y OAuth**
   - `state` de un solo uso, TTL, binding a sesión/navegador, callback GitHub, redirect URI, scopes, email nulo, rotación de sesión tras login, fijación de sesión, flags de cookie, logout, expiración/limpieza y revocación.
   - API keys: prefijo `al_live_`, hash en D1, revocación, `last_used_at`, enumeración y oracle de validez.
   - Admin: token separado, comparación, rate limit (¿por isolate o compartido?), solo lectura real de rutas, auditoría y ausencia de enlaces públicos.
   - Beta allowlist, rate limits y claves de IP detrás de Cloudflare.

2. **Aislamiento multi-tenant y autorización**
   - Matriz completa ruta × rol (anónimo, tenant A, tenant B, API keys, admin): BOLA, BOPLA, IDOR, escritura/borrado cruzado, paginación, exportaciones, entregas, órdenes, reportes y API keys.
   - Verificar que todo `user_id` sale de sesión/token y nunca del cliente; revisar SQL preparado, filtros y restricciones D1; cascadas de eliminación de cuenta.

3. **Monitoreo, verificación y salud**
   - Invariantes: el baseline solo avanza con verificación o rebaseline explícito; candidato confirmado/transitorio/superseded/expired; recálculo FR-17; reglas de ruido aplicadas una sola vez y sin bypass; `degraded` no avanza baseline; estados y eventos `degraded/recovered`.
   - Carreras y concurrencia del Cron: invocaciones solapadas, doble evento, actualizaciones perdidas, límites de lote, D1 y límites de CPU del plan gratuito.
   - Retención y purga: no borrar baseline vigente, respetar ventanas 7/90/365, límites de reportes y waitlist.

4. **Facturación, PayGate y checkout**
   - Máquina de estados de orden: `pending → paid → expiración/renovación`, extensión de 30 días, pago tardío, orden vencida, doble callback, concurrencia.
   - Verificación RSA-2048 SHA-256 PKCS#1 v1.5 sobre URL registrada + query exacta: canonicalización, orden/duplicado de parámetros, host/proxy, `kid` desconocido, keyring incompleto, rotación de clave y fallo cerrado.
   - `tx_hash` único global, binding orden/monto/moneda/address, umbral de liquidación con tarjeta del 60 %, upgrades/downgrades, reembolsos/expiración, reconciliación limitada, imposibilidad de activación manual desde admin.
   - Proxy de checkout: métodos/rutas reenviadas, filtro del parámetro `domain`, cabeceras reenviadas, respuestas 3xx, CORS y riesgo de proxy abierto.
   - Revisar documentación legal/fiscal y política de reembolso como riesgo abierto (P10) sin emitir concepto legal.

5. **Webhooks**
   - HMAC sobre `${timestamp}.${rawBody}` byte a byte, reloj ±5 min, `event_id`, deduplicación; rotación con doble firma 24 h y eliminación del secreto anterior; logs sin cuerpo ni secreto; validez de URLs; redirecciones, timeouts, tamaño de respuesta, reintentos, backoff y jitter; test/replay y aislamiento por dueño.

6. **Evidence Reports**
   - Token 256 bits URL-safe, hash en D1, regeneración invalida el anterior, expiración/revocación, respuesta uniforme, headers `no-store`/`no-referrer`/`noindex`, sin PII, payload congelado sin XSS, rate limit y efecto de vistas, comportamiento tras downgrade/expiración de plan.

7. **Extracción, SSRF y ReDoS**
   - Diferenciales de parser de URL y fetch; rebinding DNS; redirecciones y validación de cada salto; esquemas no HTTP; IPv4/IPv6, decimal/octal, IDN, userinfo, puertos, localhost y metadata; límites de bytes antes/después de compresión; timeouts; tamaños; charset; JSON y HTML malformado.
   - Selector y regex de Noise Guard: validador anti-ReDoS vs. motor V8 real; patrones catastróficos; límites de longitud; interacción con el límite de CPU.

8. **Frontend, cabeceras y API**
   - Escape SSR, CSP, HSTS, XFO/frame-ancestors, Permissions-Policy, COOP, tipos MIME; CSRF actual basado en `Sec-Fetch-Site`/`Origin` (¿qué pasa si faltan ambos?); SameSite/Lax; CORS; métodos; errores que filtren datos; validación Zod y límites de cuerpo; open redirects; caché; clickjacking.

9. **Conectores (solo preparación, gated)**
   - Flag en todas las capas; contrato de `0008` y rollback; AES-256-GCM y AAD, origen/rotación de claves, versión de clave; OAuth PKCE/state/binding; refresh concurrente; scopes; revocación borra tokens; proveedores custom y SSRF; MCP solo como protocolo; redacción en logs/auditoría; plan de migración/backup antes de habilitar.

**Criterio de salida:** hallazgos de diseño documentados, invariantes convertidos en pruebas y lista priorizada adjunta a F3.

### F3 — Verificación adversarial y pruebas técnicas (4–6 días)

Ejecutar sobre staging aislado, con scripts reproducibles fuera de producción:

- **Matriz de autorización automatizada:** recorrer todas las rutas con tenant A/B, anónimo, API keys y admin; probar IDs ajenos, métodos incorrectos y escrituras cruzadas; fallar ante cualquier 2xx o fuga.
- **Sesión/OAuth/CSRF:** replay y manipulación de `state`, estado vencido, sesión fijada, cookie manipulada, logout, sesión revocada, peticiones sin `Origin`/`Sec-Fetch-Site`, formularios cross-site, JSON/form, métodos override, redirects.
- **Fuzzing y propiedades:** corpus SSRF (IPv6 mapeada, decimal/octal, DNS rebinding, redirecciones, credenciales en URL, esquemas alternativos), ReDoS con medición de tiempos, HTML anidado/enorme, cuerpos en límites, tipos inesperados, payloads XSS en dashboard/diff/reporte/admin.
- **Harness de pagos:** firmas válidas/inválidas, alteración de query/monto/moneda/orden/address, `kid` desconocido, clave previa faltante, replay, callbacks paralelos, colisión de `tx_hash`, pago al 59/60/61 %, expiración y callback tardío, reconciliación; proxy: rutas, métodos, cabeceras, redirecciones, `domain` codificado/duplicado y CORS.
- **Harness de webhooks:** firma, cuerpo alterado, timestamp viejo, replay, rotación con gracia y expiración, destino privado/redirección, reintentos y límites, verificación de logs limpios.
- **Evidencia y enlaces:** enumeración, expirados/revocados, cabeceras, caché, ausencia de PII, XSS en payload congelado.
- **Escaneo dinámico:** OWASP ZAP (línea base y activo selectivo) contra staging; revisión de cabeceras/TLS; axe + revisión manual; gitleaks en historial completo; OSV/npm audit incluyendo devDependencies; Semgrep con reglas adicionales.
- **Calidad de pruebas:** mutation testing con Stryker en módulos críticos (validación, URL, tokens/sesión, firma HMAC, callback RSA, máquina de estados de billing); umbral de cobertura en rutas críticas; documentar intermitencias previas (p. ej. medianoche UTC).
- **Supply chain:** generar SBOM CycloneDX o SPDX; ejecutar OpenSSF Scorecard; revisar lockfile, scripts de instalación, acciones fijadas por SHA, permisos de workflows y credenciales de terceros.

**Criterio de salida:** todas las hipótesis de F2 con resultado pasa/falla/bloqueada y evidencia reproducible; ningún crítico/alto sin documentar y ninguna prueba destructiva contra producción.

### F4 — Cloud, CI/CD, cadena de suministro y continuidad (2–3 días)

- **GitHub:** 2FA, protección de rama `master` (PR obligatorio, revisiones, checks requeridos, sin force-push, incluir admins), entornos y aprobaciones, permisos por defecto de workflows, acciones fijadas por SHA, `pull_request_target`, secret scanning/push protection, Dependabot/OSV, política de rotación de secretos.
- **Backups:** revisar que los exports D1 subidos como artefactos de GitHub contienen datos personales/financieros; evaluar acceso, retención 30 días, cifrado/redacción y minimización. Verificar que CI no migra D1.
- **Cloudflare:** 2FA, alcance mínimo de tokens API (separar deploy/backup si es posible), secretos y vars, límites del plan gratuito de Workers/D1, Cron, Workers Logs (retención) y Time Travel. Hacer **restore real en una D1 nueva** y validar la aplicación contra ella (P13), midiendo RTO/RPO.
- **Rollback:** validar procedimiento de `wrangler rollback` y cambios de flag; tabletop de incidentes: fuga de tokens de evidencia, activación fraudulenta de pagos, caída de Cron, fuga de secreto admin, D1 corrupta. Verificar el runbook y la rotación de secretos.
- **Suministro:** línea base Scorecard + SBOM; riesgos de devDependencies (aunque `npm audit --omit=dev` pase, el build instala devDeps); plan de provenance/SLSA razonable para el tamaño del proyecto.
- **Continuidad de CI:** llevar a CI los controles que hoy solo viven en `scripts/audit-local.sh` (gitleaks, Semgrep, OSV, knip, depcruise, actionlint, shellcheck, cobertura) o documentar excepción y cadencia; proteger los checks.

**Criterio de salida:** evidencias de restore y rollback, brechas de IAM/CI con severidad, SBOM y Scorecard guardados, runbooks probados sin tocar producción.

### F5 — Resiliencia, rendimiento, SLO y operación (2 días)

- Definir SLI/SLO mínimos: disponibilidad, frescura del Cron, latencia de chequeo, tasa de verificación confirmada, entrega de webhooks en ventana, aceptación de callbacks, errores/latencia D1 y 429.
- Revisar planes de consulta e índices D1; modelar peor caso de monitores Pro con límites gratuitos (CPU 10 ms por invocación programada, escrituras/día) y umbral de upgrade.
- Inyección de fallos controlada en staging: D1 lenta/error, GitHub OAuth caído, PayGate demorado/duplicado/fuera de orden, webhook lento/500, sitio objetivo con timeout/redirección/respuesta enorme, Cron saltado o solapado, deploy parcial.
- Verificar degradación elegante: baseline intacto, sin alertas falsas, estados visibles, recuperación determinista, idempotencia, sin tormenta de reintentos.
- Revisar observabilidad y alertas externas: detectar Cron detenido, aumento de fallos, webhooks `failed`, órdenes trabadas; periodo de retención de logs y redacción.
- Verificar purgas con reloj controlado; costo/abuso y límites de planes.

**Criterio de salida:** SLO y alertas definidos, resultados de los experimentos de fallo, hallazgos de rendimiento/costo y riesgos aceptados.

### F6 — Privacidad, transparencia y confianza (1 día)

- Inventario PII y datos confidenciales; mapa de retención real vs. documentado (monitores, snapshots, candidatos, audit logs, waitlist 90 días, Evidence Reports, backups).
- Eliminación de cuenta y derechos del titular: cascada real, ventana de 30 días, tratamiento de backups, exportación si existe.
- Revisión de logs/auditoría/HTML público: sin tokens, secretos, IPs, emails completos ni contenido innecesario.
- Terceros y transferencias: Cloudflare, GitHub OAuth, PayGate y GitHub Actions (backups); reflejar en política de privacidad y lista de subencargados.
- Cookies: solo esenciales; no rastreadores; coherencia de consentimiento.
- Política de seguridad/divulgación: proponer `security.txt`, canal de reporte y práctica VDP/disclose.io; no es obligatorio para el MVP pero es señal de madurez.
- Verificar accesibilidad manual WCAG 2.2 AA (contraste que axe tiene desactivado, teclado, foco, lector de pantalla, mensajes de error) y navegación real en navegador.

**Criterio de salida:** mapa de datos y brechas de privacidad documentados; contradicciones código-política con dueño y plazo; P10 derivado a revisión legal/fiscal.

### F7 — Verificación independiente, triage y cierre (2 días)

- Retest independiente de todos los críticos/altos sobre el commit corregido; verificación por un rol distinto al que arregló.
- Clasificación final (CVSS 4.0 + impacto de negocio), descarte de falsos positivos y consolidación del registro de riesgos.
- Plan de remediación separado con owners, plazos, tests de regresión y evidencia de cierre.
- Resumen ejecutivo (postura, riesgos residuales, decisiones necesarias) + informe técnico + paquete de evidencia.
- Confirmar explícitamente qué sigue pendiente (P9 diferida, P10–P13 abiertos, pago real, legal/fiscal, habilitación de conectores) y calendarizar aseguramiento continuo.

**Criterio de salida:** informe final aprobado, riesgo residual aceptado por el fundador y ningún crítico/alto abierto sin mitigación.

---

## 6. Matriz resumida de pruebas

| Dominio           | Pruebas representativas                                                        | Evidencia esperada                        |
| ----------------- | ------------------------------------------------------------------------------ | ----------------------------------------- |
| Auth/sesión/OAuth | Replay de `state`, fijación, cookie, logout, revocación, API keys, admin       | Transcripciones HTTP, tests automatizados |
| Autorización      | Matriz 2 tenants × roles × rutas, BOLA/BOPLA/IDOR                              | Matriz ejecutada y salida de fallos       |
| SSRF/entrada      | Corpus de URLs, redirecciones, parser diferencial, ReDoS, límites de respuesta | Tiempos, respuestas, pruebas de regresión |
| Pagos             | Firmas RSA, replay, concurrencia, umbral 60 %, keyring, proxy                  | Claves de prueba, trazas y asserts        |
| Webhooks          | HMAC, replay, rotación, SSRF, reintentos, logs                                 | Receptor de prueba y firmas verificadas   |
| Evidencia         | Token, expiración, revocación, caché, XSS, PII                                 | Respuestas y cabeceras                    |
| Conectores        | Flag, 0008, cifrado/AAD, PKCE, SSRF, rollback                                  | Revisión de diseño y harness local        |
| CI/suminento      | Scorecard, SBOM, permisos, backup/restore, rollback                            | Informes, artefactos y hashes             |
| Resiliencia       | Fallos D1/OAuth/PayGate/webhook/Cron, carga, SLO                               | Resultados de experimentos y métricas     |
| Privacidad/UX     | Mapa PII, retención, borrado, accesibilidad manual                             | Matriz de datos y auditoría WCAG          |

---

## 7. Hipótesis iniciales a verificar (no son hallazgos)

Surgidas de la lectura del proyecto; deben probarse en F1–F3 y no reportarse como vulnerabilidades sin evidencia:

1. **Doble línea base:** auditar `master` desplegado y `feat/connectors` sin congelar commits podría dar una falsa sensación de cobertura.
2. **CSRF basado en metadatos:** `csrfProtection` bloquea con `Sec-Fetch-Site: cross-site` u `Origin` inválido, pero permite si faltan ambos; verificar cobertura de todas las rutas mutantes y el efecto de `SameSite=Lax`.
3. **Aislamiento multi-tenant:** comprobar cada consulta y endpoint, no solo los tests existentes; incluir reportes congelados, entregas, eventos, órdenes, API keys y borrado de cuenta.
4. **Callback PayGate:** la firma depende de la URL exacta; probar orden/duplicado/codificación de query, proxies, `kid`, claves previas, replay, callbacks paralelos, colisión de `tx_hash`, umbral 60 %, extensión y carrera expiración-callback.
5. **Proxy de checkout:** reenvía rutas/métodos/cabeceras arbitrarias, devuelve 3xx sin filtrar y usa `Access-Control-Allow-Origin: *`; validar abuso como proxy abierto, fuga de cabeceras, redirecciones y filtro de `domain`.
6. **SSRF/ReDoS:** revisar diferenciales de parser, redirecciones, DNS rebinding, IPv6/decimal/octal, compresión/límites reales y regex catastróficas frente al límite de CPU en Workers; la validación por heurística puede diferir del motor V8.
7. **XSS/SSR:** auditar todo contenido de monitor/evidencia/diff/títulos en dashboard, reporte público, admin y JavaScript inline; la CSP es fuerte, pero verificar escape y contextos.
8. **Cron y concurrencia:** invocaciones solapadas, lotes, fairness, baseline bajo doble ejecución, tormentas de reintentos y ausencia de alerta externa si el Cron deja de ejecutarse.
9. **Backups con PII:** los exports SQL completos se suben como artefactos de GitHub con retención de 30 días; revisar acceso, cifrado, minimización y que un restore real a D1 nueva funcione.
10. **Controles solo locales:** gitleaks, Semgrep, OSV, knip, depcruise, actionlint, shellcheck y cobertura están en `audit-local.sh` pero no todos en CI; verificar protección de rama, aprobaciones y riesgo de devDependencies.
11. **Observabilidad:** `/health` y logs pueden no detectar Cron detenido o fallos silenciosos; admin es de solo lectura y manual; validar alertas y retención.
12. **Conectores gated:** confirmar que todas las capas respetan el flag, que `0008` no está aplicada, que el cifrado/AAD y la rotación de claves son sólidos y que el rollback antes de habilitar está probado.
13. **Evidence Reports:** verificar rate limit efectivo, respuestas uniformes, ausencia de PII, headers en errores y comportamiento tras expiración/revocación/downgrade.
14. **Pagos y negocio:** `PAYMENTS_ENABLED=true` con P10/P11 abiertos es un riesgo de negocio vigente; el pago real de prueba solo debe ejecutarse con runbook y aprobación, nunca como parte de esta auditoría.

---

## 8. Criterios de cierre de la auditoría

La auditoría puede declararse cerrada solo si:

- [ ] Existe un commit limpio por base auditada (producción y, si aplica, conectores) y evidencia indexada con SHA-256.
- [ ] La matriz ASVS 5.0 L2 (+ L3 selectivo) está completa: pasa o tiene excepción aprobada con fecha y dueño.
- [ ] No quedan hallazgos críticos ni altos abiertos; los medios tienen plan y fecha.
- [ ] Cero bypass de autorización entre tenants y cero bypass de autenticación/sesión/admin demostrables.
- [ ] Pagos fallan cerrado ante firma inválida, replay, manipulación de monto/orden y carreras; no hay activación sin pago.
- [ ] SSRF/ReDoS/XSS no tienen bypass explotable pendiente; pruebas de regresión añadidas.
- [ ] Restore real de D1 y rollback están evidenciados en entorno aislado con RTO/RPO registrados.
- [ ] SBOM y Scorecard están guardados; los gates críticos corren en CI y están protegidos por rama/entorno.
- [ ] SLO y alertas mínimas existen; el tabletop de incidentes quedó documentado.
- [ ] Privacidad y retención son coherentes entre código, política y backups.
- [ ] Un verificador independiente re-ejecutó los críticos/altos corregidos.
- [ ] El fundador firmó el riesgo residual y P9 (diferida) y P10–P13 se mantienen marcados honestamente según su estado.

**No se puede cerrar** sobre un árbol sucio, con auto-revisión exclusiva, con pruebas solo unitarias, con escaneos a producción no autorizados o marcando P9–P13 como cerrados sin evidencia real.

---

## 9. Primeros 7 días (arranque práctico)

1. **Día 0:** congelar commits; confirmar SHA desplegado en `master`; separar `feat/connectors`; anotar flags y migraciones; crear carpeta de evidencia.
2. **Día 1:** levantar staging local reproducible con D1 `0001`–`0007`, dos tenants sintéticos, IdP/PayGate simulados y sink de webhooks.
3. **Días 2–3:** completar threat model STRIDE/LINDDUN/PASTA y matriz ASVS L2; priorizar top 10 escenarios de abuso.
4. **Día 4:** ejecutar matriz de autorización entre tenants y pruebas de sesión/OAuth/CSRF.
5. **Día 5:** construir harness de callback PayGate y proxy de checkout; probar firmas, replay, concurrencia, umbral 60 % y filtro `domain`.
6. **Día 6:** ejecutar corpus SSRF/ReDoS/XSS y harness de webhooks en staging; registrar evidencia redactada.
7. **Día 7:** triage preliminar, actualizar registro de riesgos y planificar F4–F7; no corregir aún.

---

## 10. Aseguramiento continuo (post-auditoría)

- **Cada PR:** lint, formato, tipos, tests, cobertura de rutas críticas, gitleaks/Semgrep/OSV, actionlint/shellcheck, dry-runs y contrato ruta↔docs.
- **Semanal:** revisión de alertas/Scorecard, auditoría de dependencias incluido dev, backup D1 verificado y gitleaks histórico.
- **Mensual:** revisión de accesos/secrets (GitHub, Cloudflare), verificación de retención/purga y revisión de logs de auditoría.
- **Trimestral:** actualizar threat model, tabla de riesgos y tabletop de incidentes; simular restore.
- **Semestral o antes de ingresos:** prueba de penetración externa independiente; VDP/bug bounty ligero cuando el volumen lo justifique.
- **Antes de habilitar conectores o Fase 4–5:** gate específico con backup, migración revisada, flag por capas, rollback probado y revisión de seguridad dedicada.

---

## 11. Fuentes de referencia

- OWASP ASVS 5.0 — <https://owasp.org/www-project-application-security-verification-standard/>
- OWASP Top 10 2025 — <https://top10.owasp.org/2025/>
- OWASP API Security Top 10 2023 — <https://owasp.org/API-Security/editions/2023/en/0x11-t10>
- OWASP WSTG v4.2 — <https://owasp.org/www-project-web-security-testing-guide/>
- OWASP SAMM 2 — <https://owaspsamm.org/model>
- OWASP Cheat Sheet Series — <https://cheatsheetseries.owasp.org/>
- NIST Cybersecurity Framework 2.0 — <https://www.nist.gov/cyberframework>
- NIST SSDF SP 800-218 — <https://csrc.nist.gov/pubs/sp/800/218/final>
- NIST SP 800-115 — <https://csrc.nist.gov/pubs/sp/800/115/final>
- NIST SP 800-61r3 — <https://csrc.nist.gov/pubs/sp/800/61/r3/final>
- Microsoft Security Development Lifecycle — <https://www.microsoft.com/en-us/securityengineering/sdl>
- AWS Well-Architected Security Pillar — <https://docs.aws.amazon.com/wellarchitected/latest/security-pillar/welcome.html>
- SLSA v1.0 — <https://slsa.dev/spec/v1.0/>
- OpenSSF Scorecard — <https://scorecard.dev/>
- CycloneDX — <https://cyclonedx.org/> · SPDX — <https://spdx.dev/>
- RFC 9700 OAuth 2.0 Security BCP — <https://www.rfc-editor.org/rfc/rfc9700.html>
- CVSS v4.0 — <https://www.first.org/cvss/v4-0/>
- MITRE ATT&CK — <https://attack.mitre.org/>
- Google SRE — <https://sre.google/sre-book/postmortem-culture/>
- NIST SP 800-115, PTES y OSSTMM como métodos de prueba; BSIMM como modelo de madurez.
- Cloudflare Workers Security Model, Workers Logs y D1 Time Travel — <https://developers.cloudflare.com/workers/>, <https://developers.cloudflare.com/d1/>
- disclose.io — <https://disclose.io/>

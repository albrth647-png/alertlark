# AlertLark — Investigación profunda de alcance total (empresas, devs independientes, solo devs, GitHub, Hugging Face)

**Fecha de corte:** 2026-12-27
**Estado:** Investigación y propuesta estratégica **aprobada en Gate 0 el 2026-12-27** (ver `blueprint/MEMORY.md` y `docs/plans/alertlark-implementation-plan-2026-12-27.md`). No cambia por sí sola precios, planes, flags, código, migraciones ni el alcance del MVP. Al 2026-12-28 los slices C1–C5 (review queue, Noise Ledger, clustering, Noise Packs y ventanas de mantenimiento) están desplegados en producción (migraciones `0008`–`0013` aplicadas); C6–C18 y el resto siguen pendientes de implementación. **P9 (validación humana de Fase 0) está diferida** por decisión del fundador (2026-12-27); se reanuda cuando el prototipo de agente/conectores y C6–C18 estén mínimamente listos, y siempre antes del registro público o de escalar planes (coordinada con P11).
**Relacionado:** [Diferenciación profunda](alertlark-differentiation-deep-research-2026-12-27.md) · [Dossier de invención](alertlark-invention-dossier-2026-12-27.md) · [Agente lector](agentes-login-seguro-determinista-2026-12-27.md) · [Mejoras de seguridad](agente-lector-mejoras-seguridad-2026-12-27.md) · [Validación técnica](agente-lector-validacion-tecnica-2026-12-27.md) · [Plan de auditoría avanzada](../plans/alertlark-advanced-audit-plan.md)

> Precios, límites y features cambian con frecuencia y las afirmaciones de producto de terceros son suyas, no verificadas en uso real. Confirmar en la fuente antes de usarlas en copy, propuestas o comparativas. Las fuentes se consultaron el 2026-12-27.

---

## 0. Por qué esta investigación (y qué la diferencia de las anteriores)

Las investigaciones anteriores cubrieron: mercado y competidores (MARKET), diferenciación (evidencia, ruido, Certificado de Cobertura), invención (4 candidatos, ninguno “único”), agente lector (login asistido, solo lectura, recetas) y seguridad del agente (Camoucat, bóveda, broker). Todas son valiosas, pero ninguna miró el ecosistema **completo** de cómo trabajan hoy:

- las **grandes empresas** (compliance, archivado legal, SSO, equipos, WORM, eIDAS),
- los **desarrolladores independientes y solo devs** (stacks baratos, coste por página, pain points),
- **GitHub** (qué se está construyendo ahora en código abierto, patrones emergentes),
- **Hugging Face** (qué modelos y datasets existen para agentes web, y qué implica para un producto que promete “sin IA”).

Tampoco se cubrieron a fondo las **tecnologías avanzadas de 2026** que cambian las reglas: Web Bot Auth, PACT, WebMCP, Model Context Protocol (MCP), accessibility-tree snapshots, agent-browser protocol, firmas HTTP (RFC 9421), y el movimiento de “agentes que se identifican criptográficamente” en lugar de “humanizarse para evadir”.

**Tesis de esta investigación:** AlertLark no debe perseguir “ser el monitor con más features”. Debe convertirse en la **capa de confianza y rendición de cuentas del monitoreo** que sirve por igual a (a) agencias pequeñas que hoy usan Visualping/PageCrawl, (b) solo devs que hoy se montan su propio scraper con Playwright, y (c) equipos de compliance que hoy pagan Pagefreezer/Hanzo. Y su agente lector debe dejar de “simular humano” como única estrategia y adoptar la identidad firmada cuando el sitio lo permita, manteniendo Camoucat como fallback.

---

## 1. Resumen ejecutivo (hallazgos que cambian decisiones)

1. **La evidencia ya es categoría disputada y barata** (SnagKit $29–$199, Captureze $19–$149, Elucora gratis 500 recibos/mes). AlertLark no gana vendiendo “recibo”. Gana vendiendo **operación de monitoreo con rendición de cuentas** (Certificado de Cobertura + Noise Ledger), que nadie empaqueta así. (Ya documentado; aquí se refuerza con datos de empresas y solo devs.)
2. **Los solo devs y agentes IA ya monitorizan con scraping barato** (Scrape.do $0.58/1.000 checks, ZenRows $0.79, Firecrawl $3.80; Crawl4AI gratis self-hosted). El dolor no es el coste del fetch: es el **ruido, el mantenimiento de selectores y la falta de prueba**. Ahí está el hueco.
3. **Las grandes empresas exigen WORM, hash, timestamp, retención gobernada y SSO**. AlertLark no debe prometer “court-ready”, pero sí puede ofrecer hash + timestamp + export WARC/WACZ opcional y, a futuro, SAML/OIDC. No competir en eIDAS/Bitcoin.
4. **Los agentes de 2026 se identifican, no se disfrazan.** Web Bot Auth (HTTP Message Signatures con `Signature-Agent`), PACT (reputación portable), WebMCP y MCP permiten que un sitio _invite_ al agente. AlertLark adoptó en Gate 0 (2026-12-27) identidad firmada como primer camino y Camoucat como fallback. Esto reduce riesgo legal y mejora fiabilidad.
5. **Las capturas (screenshots) son caras y legales débiles** (requieren testigo; hash-verified records se auto-autentican bajo FRE 902(13)/(14)). AlertLark mantiene su decisión: sin screenshots en MVP, texto + hash + selector.
6. **Accessibility tree > screenshots para agentes.** Los agentes modernos (agent-browser, Playwright MCP) usan ~200–400 tokens por interacción con snapshots de accesibilidad. Esto valida la extracción estructurada y el “sin screenshots”.
7. **Los modelos open (MolmoWeb, WebWorld, WebChain) existen y son buenos**, pero AlertLark se mantiene sin LLM por decisión (coste $0, determinismo, seguridad). La investigación en HF confirma que la IA para navegación es cara y no determinista; el hueco de AlertLark es la **garantía**, no la generalidad.
8. **GitHub muestra un patrón claro:** los proyectos que triunfan combinan (a) SSRF protection, (b) evidencia con hash, (c) review queue humana, (d) determinismo, (e) zero LLM calls. CrawlScope, kontourai/lookout y flowproof son los más cercanos a la filosofía AlertLark.
9. **Huecos reales en AlertLark hoy:** multi-usuario/asientos, SSO empresarial, export de datos (portabilidad GDPR), SLO/observabilidad externa, i18n, accesibilidad manual WCAG 2.2 AA, Web Bot Auth para el agente, WebMCP/MCP como fuente de datos estructurados, WARC/WACZ export, Sitemap/Feed Radar, Change Feed (RSS/Atom) ya propuesto, Noise Ledger ya propuesto.
10. **No tocar:** IA/LLM en el core, screenshots por defecto, email nativo, x402, MCP desplegado como conector (sigue gated), nuevos planes, eIDAS/Bitcoin como producto.

---

## 2. Cómo trabajan las grandes empresas

### 2.1 Monitoreo y archivado como registro (no como alerta)

Para grandes empresas y regulados (finanzas, legal, gobierno), una página web es un **registro**. Los requisitos típicos:

- **Retención gobernada** alineada a un schedule aprobado (records management), con trigger de retención y hold/freeze.
- **Inventario del entorno**: sitios públicos e internos, tipos de contenido, owners, sistemas publicadores.
- **Captura con contexto**: contenido + fecha/hora de publicación/cambio/retiro + estructura (sitemaps) + transacciones.
- **Integridad verificable**: SHA-256, timestamp, almacenamiento WORM o audit-trail completo.
- **Admisibilidad**: bajo FRE 902(13)/(14), un registro electrónico con hash se auto-autentica con certificación escrita, sin testigo. Un screenshot **no** se auto-autentica (requiere testigo).
- **SEC Rule 17a-4**: broker-dealers retienen comunicaciones al público (incluido web) ≥3 años, 2 en lugar de fácil acceso; WORM o audit-trail.
- **Completitud demostrable**: reconciliar catálogo vs. conteos del sitio, numeración, sitemap; reintentos resumables; rechazar archivos con tipo/tamaño/marcador final incorrecto.

**Implicación para AlertLark:** el Certificado de Cobertura y el recibo verificable ya apuntan a esto. Añadir **export WARC/WACZ opcional** (solo cuando se pida) y **firma + timestamp** por lote. No prometer “court-ready” ni eIDAS. Definir en términos que la revocación de un enlace no des-verifica un bundle exportado (ya en diferenciación).

### 2.2 SSO, equipos y asientos

Las empresas usan SAML/OIDC, roles y workspaces. Competidores (PageCrawl Ultimate, ChangeTower) ofrecen SAML en planes altos. AlertLark MVP solo tiene GitHub OAuth (un IdP). **Hueco:** agencias con varios usuarios y clientes enterprise que exigen SSO. Decisión propuesta: mantener GitHub OAuth para MVP; evaluar OIDC genérico (y SAML si hay demanda P9) en Fase 5, sin tocar precios ahora. No añadir planes nuevos por imitación.

### 2.3 Observabilidad y SLO

Grandes empresas definen SLI/SLO, postmortems sin culpa, tabletop de incidentes, alertas externas. AlertLark tiene `/health` y admin de solo lectura, pero **no detecta Cron detenido** ni fallos silenciosos. Hueco: alertas externas mínimas (uptime monitor gratuito sobre `/health` + email del fundador) y SLO documentado. Coste $0 con UptimeRobot/Healthchecks.io free tier.

### 2.4 Seguridad y cumplimiento (marcos)

NIST CSF 2.0, SSDF, OWASP ASVS 5.0 L2 (+L3 selectivo), STRIDE/LINDDUN/PASTA, RFC 9700 (OAuth BCP), SLSA, SBOM. Ya recogido en el plan de auditoría avanzada. **No duplicar** aquí; solo señalar que AlertLark ya tiene el plan y que la ejecución es P9–P13.

---

## 3. Cómo trabajan los desarrolladores independientes y solo devs

### 3.1 Coste por página (datos reales, dic-2026)

| Enfoque                                                | Coste                                  | Notas                                            |
| ------------------------------------------------------ | -------------------------------------- | ------------------------------------------------ |
| Crawl4AI (self-hosted, open source)                    | $0/página                              | Mejor tasa de “phantom diff” (14 %) en benchmark |
| Scrape.do                                              | $0.58/1.000 checks                     | Más barato entre APIs medidas                    |
| ZenRows                                                | $0.79/1.000                            | —                                                |
| ScrapingBee                                            | $0.67/1.000                            | —                                                |
| Geekflare                                              | $1.22–$1.40/1.000                      | —                                                |
| Firecrawl                                              | $3.80/1.000                            | Caché sirve copias viejas                        |
| ScraperAPI                                             | $6.37/1.000                            | —                                                |
| Hyperbrowser                                           | $45/1.000 (mensual 1.000 URLs diarias) | —                                                |
| Computer-use agent (Anthropic/OpenAI CUA)              | $0.20–$0.50/tarea                      | 30–61 % de éxito en tests independientes         |
| Stagehand                                              | $0.05–$0.15/tarea                      | —                                                |
| Pieter Levels (Playwright + Chrome real, proxy $1/mes) | ~$1/mes total                          | 90 % de búsquedas Google pasan                   |

**Lección:** el coste del fetch ya no es el problema para un solo dev. El problema es **mantenimiento** (selectores que se rompen), **ruido** (phantom diffs 14–64 %) y **falta de prueba/evidencia** para justificar el trabajo ante un cliente.

### 3.2 Stacks típicos de solo devs (2026)

- **Local/no-cloud:** Requests + BeautifulSoup, lxml, Scrapy, Playwright, Selenium. Coste $0, pero el dev posee browser rendering, auth, retries, baseline, alertas.
- **No-code/cloud:** Octoparse, ParseHub, Browse AI, Apify, Firecrawl. Gratis limitado, luego $19–$69/mes.
- **Agentes IA:** Stagehand, Browser Use, Skyvern, MolmoWeb. Caros por tarea y no deterministas.
- **Self-hosted monitoring:** changedetection.io ($8.99/mes hosted, gratis self-hosted), WebMonitor-Agent (conversacional), crawlscope (evidencia + SSRF), kontourai/lookout (drift determinista + provenance).

### 3.3 Pain points que se repiten

1. **“It changed” no basta; falta “qué decía antes”** (storage, historial, timestamp).
2. **Ruido de phantom diffs** (cookies, nonces, timestamps, banners) → alert fatigue.
3. **Mantenimiento de selectores** cuando el sitio cambia.
4. **Auth detrás de login** (cookies expiran, SSO, passkeys) → el dev lo hace manual.
5. **Anti-bot** (Cloudflare, DataDome) → bloqueos; IP manda más que el navegador.
6. **Falta de prueba ante el cliente** (agencias): “¿por qué no me avisaste?” / “¿qué vigilaste?”.
7. **Coste de LLM** si se usa IA para filtrar (open-monitor exige LLM o falla).

**Implicación:** AlertLark ya resuelve 1, 2 (Noise Guard), 6 (Evidence/Certificado). El agente lector resuelve 4 y 5 parcialmente. El hueco que queda es **3 (mantenimiento de recetas)** y **5 (anti-bot duro)**, que son impedimentos reales, no código.

---

## 4. Qué muestra GitHub (patrones emergentes)

Repos representativos (consultados 2026-12-27):

| Repo                                     | Filosofía                                                                                                  | Lección para AlertLark                                                                                                               |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `zixuanxu-dev/crawlscope`                | Evidencia + SSRF protection + review queue humana + SHA-256 + `mock://` para demo                          | **El patrón más cercano a AlertLark.** Adoptar: review queue con acknowledge/dismiss, export CSV estable, SSRF como feature visible. |
| `kontourai/lookout`                      | Drift determinista, conditional 304, proposal-identity diff, eventos Hachure-evidence-shaped, never throws | **Drift como “propuesta”**, no como alerta. Alinear con candidato → rechequeo.                                                       |
| `automators-com/flowproof`               | Grabar una vez, replay con cero LLM calls, evidencia cada push                                             | **Valida la tesis “grabar receta una vez, ejecutar determinista”.** Mismo ADN que el agente lector.                                  |
| `OfficialSpicrawl/change-monitor`        | CLI + cron/GitHub Actions + agente skill (Claude/Codex)                                                    | **Monitoreo como skill de agente.** AlertLark podría exponerse como tool/MCP para agentes (futuro, gated).                           |
| `webmonitor/WebMonitor-Agent`            | Configuración conversacional, regex determinista con timeout 50 ms                                         | Conversación solo para crear el monitor; ejecución determinista. Idea para onboarding (Fase 4+).                                     |
| `context-dot-dev/webdog`                 | Scrape a markdown + IA summaries + screenshots + diffs                                                     | **Anti-patrón para AlertLark:** depende de IA y screenshots. Confirma el diferenciador.                                              |
| `sunil-gumatimath/web-observer`          | 10 modos, IA triage, webhooks firmados                                                                     | Modos múltiples (RSS, sitemap, price, JSON) → **Sitemap/Feed Radar** y capa máquina.                                                 |
| `vincenzo-afk/AgentWeb`                  | Grounded research con evidence score, `insufficient_evidence` en vez de fabricar                           | **Honestidad de evidencia.** AlertLark ya hace esto (no alerta sin verificar).                                                       |
| `Dhananjay-JSR/open-monitor`             | Self-hosted, LLM judge 0–1, falla si no hay LLM                                                            | **Anti-patrón:** dependencia dura de LLM. AlertLark evita esto.                                                                      |
| `Erikiss/Universal-Web-Monitoring-Agent` | GitHub Actions scheduled, email digest, logging de evidencia                                               | **Monitoreo serverless barato** con GitHub Actions. AlertLark ya usa Cron Triggers (equivalente, más fiable).                        |

**Patrón ganador en GitHub:** SSRF explícito + hash + review queue + determinismo + cero LLM. AlertLark ya está en esa línea; falta hacerlo **visible** (Certificado de Cobertura, Noise Ledger, review queue).

---

## 5. Qué muestra Hugging Face (y por qué AlertLark sigue sin IA)

Modelos y datasets relevantes (consultados 2026-12-27):

| Recurso                                                            | Qué es                                                | Implicación para AlertLark                                                                                                                                                         |
| ------------------------------------------------------------------ | ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sukritvemula/WebScrapeAgent-7B-v1` (Qwen2.5-7B)                   | Agente de scraping con login, recuperación de errores | Confirma que el “agente IA que lee webs” ya existe y es barato de alojar. Pero es **no determinista** y requiere GPU. AlertLark no lo adopta (coste, seguridad, prompt injection). |
| `allenai/molmoweb2_9B` (MolmoWeb)                                  | Agente visual open, screenshots → acciones            | Muy bueno, pero depende de screenshots y GPU. AlertLark mantiene “sin screenshots en MVP”.                                                                                         |
| `Qwen/WebWorldData` (1.06M trayectorias)                           | Dataset para browser world models                     | Muestra la escala de datos necesaria para IA de navegación. AlertLark no la necesita.                                                                                              |
| `webagentlab/webchain` (trayectorias humanas)                      | Entrenamiento de agentes web                          | Idem.                                                                                                                                                                              |
| `ChilleD/WebHarbor-Tasks` (3.518 tareas, verificador determinista) | Benchmark con **verificador determinista** por sitio  | **Idea clave:** un verificador determinista por sitio es exactamente lo que AlertLark ya hace con recetas. Validación de la tesis.                                                 |
| `dheerajguru79/agent-observatory-census`                           | Censo de crawlers/agentes IA en la web                | Muestra que los sitios ya distinguen agentes IA y los bloquean. Refuerza Web Bot Auth.                                                                                             |
| `WootzappLab/browser-agent-tasks`                                  | 100 tareas, 3 runs, rubric + evidencia audit          | Patrón de “evidencia auditada” aplicable a Evidence Reports.                                                                                                                       |

**Conclusión honesta:** la IA de navegación es real, buena y cada vez más barata. Pero sigue siendo **no determinista, cara de operar a escala, vulnerable a prompt injection y legalmente gris**. AlertLark mantiene su decisión de “sin IA en el core” y gana en **confianza, coste y seguridad**. La IA puede usarse **fuera** del core (p. ej., para generar una receta candidata que el humano revisa), nunca para tomar decisiones de alerta.

---

## 6. Tecnologías avanzadas de 2026 que cambian el alcance

### 6.1 Identidad firmada de agentes (Web Bot Auth, PACT)

- **Web Bot Auth**: agentes firman peticiones HTTP con HTTP Message Signatures (RFC 9421), con cabecera `Signature-Agent`. AWS WAF, Cloudflare, DataDome ya lo soportan. Un sitio puede **invitar** al agente en lugar de bloquearlo.
- **PACT (Akamai + navegadores)**: reputación portable y privada entre sitios (moderador, endorsements). Propuesta, no estándar aún.

**Implicación:** el agente lector de AlertLark debería, en este orden:

1. Si el sitio soporta Web Bot Auth/MCP/WebMCP, **identificarse criptográficamente** y usar la API estructurada (sin simular humano, sin riesgo legal de evasión).
2. Si no, usar Camoucat + humanización + perfil persistente (fallback).
3. Nunca prometer evasión de anti-bot duro; pausar y avisar.

Esto aumenta el alcance (soporte de firmas, gestión de claves del agente, descubrimiento de capacidades del sitio) pero **reduce riesgo legal y aumenta fiabilidad**. **Aprobado en Gate 0 (2026-12-27)** como dirección: Web Bot Auth primero y Camoucat como fallback (hueco 1-C). **Decisión 2026-12-28:** implementar Web Bot Auth (Ed25519 + directorio de claves + `agent_keys` en `0023+`) con la beta del agente; definir el esquema mínimo de `agent_keys` en `0023+` antes de C13/C14; ver `docs/research/agente-lector-validacion-tecnica-2026-12-27.md`. **Nota 2026-12-28 (investigación):** Cloudflare exige la clave privada en servidores del operador (nunca en dispositivo del cliente) y el directorio en `/.well-known/http-message-signatures-directory` de un dominio propio (`workers.dev` no cuenta). **Resuelto en la segunda ronda (2026-12-28): Opción A** — la clave privada Ed25519 reside en el Worker/servidor del operador, que firma o hace de proxy con autorización por job, revocación y auditoría; `agent_keys` modela claves del operador, no claves privadas por dispositivo. Quedan como prerequisitos antes de C13/E12 y `0023+`: dominio propio y diseño técnico fino (cookies/contraseñas/sesión del sitio fuera del Worker, firma de cabeceras vs proxy, límites de CPU/subrequests). Ver hallazgos al final.

### 6.2 WebMCP y MCP (sitios que se ofrecen a agentes)

Cloudflare Browser Run ahora soporta WebMCP: un sitio declara acciones disponibles para agentes. MCP está bajo gobernanza neutral. **Implicación:** la “capa máquina” (robots.txt, sitemap, security.txt, llms.txt, JSON-LD) se amplía a **WebMCP/MCP discovery**. Si un sitio expone WebMCP, AlertLark puede leer datos estructurados sin scraping frágil. Esto es un **nuevo tipo de fuente** (`source_type: webmcp` / `mcp`) además de `http` y `session_agent`. **Aprobado en Gate 0 (2026-12-27)** como dirección. **Decisión 2026-12-28:** posponer WebMCP/MCP como fuente funcional a la fase de conectores con `CONNECTORS_ENABLED=false`; incluir `webmcp`/`mcp` en el `CHECK`/triggers de `0008` corregida antes de aplicar si se prevén, y no reutilizar `0009`–`0013`. **Nota 2026-12-28 (investigación):** cuando se active MCP como conector, la especificación 2026-07-28 exige OAuth 2.1, `resource` de RFC 8707, validación de audiencia y prohíbe token passthrough; OWASP Agentic Top 10 sirve de checklist para esa fase, no para el lector determinista actual. Ver hallazgos al final.

### 6.3 Accessibility tree snapshots (agent-browser, Playwright MCP)

Los agentes modernos usan snapshots de accesibilidad (~200–400 tokens/interacción) en lugar de HTML o screenshots. **Implicación:** valida la extracción estructurada de AlertLark y el “sin screenshots”. También sugiere que el dashboard y los Evidence Reports deberían ser accesibles (WCAG 2.2 AA) no solo por ética sino porque los agentes (y lectores de pantalla) los consumen. Hueco: auditoría manual de accesibilidad (axe automático ya existe).

### 6.4 Firmas y recibos (RFC 9421, RFC 3161, RFC 8785, Merkle)

Ya en diferenciación. Aquí solo se añade: **Web Bot Auth reutiliza RFC 9421**, así que la infraestructura de firmas del agente y la del recibo de cambio pueden compartir código (Web Crypto Ed25519). Ahorro.

### 6.5 Anti-bot avanzado (PACT, detección de agentes)

Los detectores (cside, HUMAN, DataDome, Cloudflare, Akamai, AWS WAF, Fingerprint, Resemble, Rupt) ya identifican agentes IA por nombre/firma. **Implicación:** “disfrazarse de humano” tiene fecha de caducidad. La estrategia ganadora a largo plazo es **identidad firmada + consentimiento del sitio + baja frecuencia + cuenta propia del cliente**. AlertLark debe documentar esto como posición (no evasión agresiva de ToS).

---

## 7. Huecos reales en AlertLark (lo que falta hoy)

Consolidado de secciones anteriores + auditoría + diferenciación:

| Hueco                                      | Impacto                 | Esfuerzo | Decisión                                                                                                    |
| ------------------------------------------ | ----------------------- | -------- | ----------------------------------------------------------------------------------------------------------- |
| Multi-usuario/asientos por cuenta          | Alto para agencias      | M        | Sí (Fase 5)                                                                                                 |
| SSO empresarial (OIDC/SAML)                | Medio-alto              | M-L      | Evaluar tras P9                                                                                             |
| Export de datos (portabilidad GDPR)        | Medio (legal)           | S-M      | Sí (Fase 4)                                                                                                 |
| SLO + alertas externas (Cron detenido)     | Alto (operación)        | S        | Sí (ya en auditoría F5)                                                                                     |
| Accesibilidad manual WCAG 2.2 AA           | Medio (calidad/legal)   | M        | Sí (ya en auditoría F6)                                                                                     |
| i18n (ES/EN mínimo)                        | Medio                   | M        | Evaluar tras P9                                                                                             |
| Web Bot Auth para agente lector            | Alto (fiabilidad/legal) | M        | Sí (amplía agente)                                                                                          |
| WebMCP/MCP como fuente estructurada        | Medio-alto              | M        | Sí (amplía capa máquina)                                                                                    |
| Export WARC/WACZ opcional                  | Medio (compliance)      | M        | Evaluar demanda P9                                                                                          |
| Sitemap/Feed Radar (monitor especializado) | Alto (utilidad)         | M-L      | Sí (ya propuesto)                                                                                           |
| Change Feed RSS/Atom/JSON Feed             | Medio (distribución)    | S-M      | Sí (ya propuesto)                                                                                           |
| Noise Ledger + clustering                  | Alto (diferenciador)    | M-L      | Sí (ya propuesto)                                                                                           |
| Certificado de Cobertura                   | Alto (diferenciador)    | M        | Sí (ya propuesto)                                                                                           |
| Review queue humana (acknowledge/dismiss)  | Medio                   | S        | Sí — C1 desplegado en producción (2026-12-28)                                                               |
| Web Bot Auth en el Worker (firmar salidas) | Bajo-medio              | S        | Aprobado en segunda ronda 2026-12-28 (Opción A, clave del operador en Worker; diseño fino antes de C13/E12) |
| `security.txt` + VDP                       | Bajo (señal)            | S        | Sí (ya en auditoría F6)                                                                                     |
| `llms.txt` (propuesta, no estándar)        | Bajo                    | S        | Opcional                                                                                                    |

**Estado de implementación al 2026-12-28:** C1 (review queue), C2 (Noise Ledger), C3 (clustering entre monitores), C4 (Noise Packs) y C5 (ventanas de mantenimiento) están desplegados en producción el 2026-12-28 (migraciones `0008`–`0013` aplicadas en D1 remota con backup previo y `/health` OK). El resto de huecos de la tabla sigue pendiente; las evaluaciones “tras P9” esperan a que se ejecute P9 (diferida con trigger aprobado) o a evidencia real.

---

## 8. Lo que NO se debe hacer (guardrails)

- **No añadir IA/LLM al core** (decisiones de alerta, baseline, verificación). La IA solo puede ayudar a redactar recetas candidatas fuera del core, con revisión humana.
- **No activar screenshots por defecto** (coste, PII, legal). Opt-in con redacción.
- **No prometer “court-ready”, “válido en juicio”, eIDAS, Bitcoin** sin revisión legal (P10).
- **No crear planes nuevos** (Agencia, Enterprise) sin evidencia P9.
- **No mezclar la rama de conectores** (`feat/connectors`, `0008`) con esta línea sin decisión.
- **No activar x402, MCP desplegado, email nativo, FlatCryptoPay** sin decisión en MEMORY.md.
- **No prometer evasión de anti-bot duro** (DataDome persistente). Pausar y avisar.
- **No usar IA para filtrar ruido** (open-monitor muestra la dependencia dura). Noise Guard sigue siendo reglas deterministas.
- **No prometer 94–100 % de éxito de Camoucat**; medir por sitio (~83 % headed / ~75 % headless en independientes).

---

## 9. Decisiones para `blueprint/MEMORY.md` (aprobadas en Gate 0, 2026-12-27; pendientes de implementación)

Las 10 propuestas fueron **aprobadas por el fundador el 2026-12-27** (Gate 0 completo; ver decisión registrada en `blueprint/MEMORY.md`). Se conservan aquí como registro. P9 está diferida (2026-12-27): los puntos que decían “evaluar tras P9” (SSO, WARC/WACZ, multi-asientos, i18n) se revisarán cuando se ejecute P9 o exista evidencia real, sin bloquear la implementación ya aprobada. “IA fuera del core” se limita a recetas candidatas con revisión humana, nunca a decisiones de alerta/baseline.

1. **Identidad firmada del agente:** adoptar Web Bot Auth (RFC 9421) como primer camino cuando el sitio lo soporte; Camoucat como fallback; documentar la posición “no evasión agresiva de ToS”.
2. **WebMCP/MCP como fuente estructurada:** añadir `source_type: webmcp`/`mcp` al modelo de monitor (aditivo, Fase 4+), reutilizando la capa máquina.
3. **Certificado de Cobertura + Noise Ledger + clustering:** adoptar como diferenciador principal (ya propuesto; aquí se refuerza con evidencia de empresas/solo devs).
4. **Change Feed RSS/Atom/JSON Feed + recetas de webhook:** adoptar como canal sin email.
5. **Client View ligero** (etiquetas por cliente + marca): asignar a Pro sin cambiar precios.
6. **SSO empresarial:** evaluar OIDC genérico tras P9; SAML solo si hay demanda real.
7. **Export WARC/WACZ opcional:** evaluar demanda en P9; no en MVP.
8. **Multi-usuario/asientos:** Fase 5, solo si P9 lo pide.
9. **IA fuera del core:** permitir IA solo para generar recetas candidatas (revisión humana), nunca para decisiones de alerta/baseline.
10. **Review queue humana** (acknowledge/dismiss) en el dashboard, inspirada en crawlscope.

---

## 10. Próximos pasos (orden recomendado)

1. **Registrar esta investigación** en mnemon (decisión + insight) y añadir nota en MEMORY.md/AGENTS.md sin cambiar código. **Hecho:** aprobada en Gate 0 (2026-12-27) y registrada en `blueprint/MEMORY.md`.
2. **P9 (validación humana de Fase 0):** diferida por decisión del fundador (2026-12-27); se reanuda cuando el prototipo de agente/conectores y C6–C18 estén mínimamente listos, y siempre antes del registro público o de escalar planes (coordinada con P11). Al ejecutarse, usar el guion de la sección 5 de la diferenciación profunda + las preguntas de esta investigación (coste por página, phantom diffs, mantenimiento de recetas, SSO, WARC).
3. **Implementar por slices** según `docs/plans/alertlark-implementation-plan-2026-12-27.md`: C1–C5 ya están desplegados en producción (2026-12-28); siguen C6–C18 (Certificado de Cobertura, Noise Ledger/Change Feed, etc.) y la ampliación del agente lector con Web Bot Auth (`agent_keys` en `0023+` con la beta del agente; WebMCP/MCP pospuestos a conectores) en la secuencia `0008` corregida → `0009`–`0013` → `0023+` con backup. **Segunda ronda (2026-12-28):** Web Bot Auth se implementa con la Opción A (clave privada Ed25519 en el Worker/servidor del operador, nunca en dispositivos de clientes, dominio propio para el directorio); antes de C13/E12 hay que cerrar el diseño fino de firma/proxy y el dominio propio. La app de escritorio es Tauri 2, la aprobación push usa number matching adaptativo y el riesgo de Android experimental (FGS/verificación de desarrollador) está aceptado explícitamente, sin prometer vigilancia continua.
4. **Auditoría avanzada** (plan ya existe) para asegurar antes de escalar.
5. **No tocar** los guardrails de la sección 8.

---

## 11. Fuentes consultadas (acceso 2026-12-27)

### Grandes empresas / compliance / archivado

- Hanzo — “What Courts and Regulators Look For in a Web Archive”: <https://hanzo.co/what-courts-and-regulators-look-for-in-a-web-archive-and-what-makes-one-hold-up>
- Chronexa — archivado de regulador (SEBI): <https://chronexa.io/case-studies/regulator-document-archive-law-firm>
- Library of Congress — Web Archiving FAQ: <https://www.loc.gov/programs/web-archiving/frequently-asked-questions>
- Sekin — Website Archiving for Compliance: <https://sekin.in/website-archiving-for-compliance-a-practical-records-management-guide>
- NCSC — Provenance / web archiving: <https://www.ncsc.gov.uk/collection/public-content-provenance-for-organisations/selecting-suitable-system-technologies>
- Queensland Gov — web content records: <https://www.forgov.qld.gov.au/information-technology/recordkeeping-and-information-management/recordkeeping/resources-and-tools-for-records-management/web-content-websites-and-online-resources>
- Archives NZ — managing websites as records: <https://www.archives.govt.nz/manage-information/how-to-manage-your-information/digital/managing-websites-as-records>
- Canada TBS — managing and archiving web content: <https://publications.gc.ca/collections/collection_2024/sct-tbs/BT48-49-2024-eng.pdf>

### Solo devs / coste / scraping

- allmychanges.com — benchmarks de scraping APIs (dic-2026): <https://allmychanges.com/benchmarks/best-scraping-api-change-monitoring>, <https://allmychanges.com/benchmarks/scrapingbee-scraperapi-alternatives-monitoring>, <https://allmychanges.com/benchmarks/diff-noise-false-change-alerts>
- zeroraised.com — Best Web Scraping API for Indie Developers: <https://zeroraised.com/blog/best-web-scraping-api-for-indie-developers>
- proxyfield.io — Web Scraping Business Ideas: <https://proxyfield.io/blog/web-scraping-business>
- scrapingagency.com — browser agents vs. scrapers: <https://scrapingagency.com/guides/browser-agents-vs-scrapers>
- specifiction.org — local web scraping tools: <https://specifiction.org/best-local-web-scraping-tools>
- velavix.com — open source scraping tools: <https://velavix.com/blog/best-open-source-web-scraping-tools>
- datafume.com — free scraping tools: <https://datafume.com/free-web-scraping-tools>
- flaviocopes.com — building a scraping tool (Pieter Levels): <http://flaviocopes.com/scraping-tool>
- PageCrawl — build vs buy: <https://pagecrawl.io/blog/build-vs-buy-website-change-monitoring>
- PageCrawl — best tools 2026: <https://pagecrawl.io/blog/best-website-change-monitoring-tools-for-business>
- ChangeTower — professional use cases: <https://changetower.com/insights/7-ways-professionals-use-website-change-monitoring>
- exviv.com — competitor monitoring: <https://exviv.com/guides/competitor-monitoring>
- deployinstant.com — changedetection.io for business: <http://deployinstant.com/blog/changedetection-io-for-business>
- diffhook.com — track content at scale: <https://www.diffhook.com/blog/how-to-track-content-on-website-pages-at-scale>
- agentable.is — developer guide 2026: <https://agentable.is/blog/website-monitoring-changes>
- 5xtechnology — monitor competitor websites: <https://www.5xtechnology.com/data-sources/competitor-website-changes>

### GitHub

- `zixuanxu-dev/crawlscope`: <https://github.com/zixuanxu-dev/crawlscope>
- `kontourai/lookout`: <https://github.com/kontourai/lookout>
- `automators-com/flowproof`: <https://github.com/automators-com/flowproof>
- `OfficialSpicrawl/change-monitor`: <https://github.com/OfficialSpicrawl/change-monitor>
- `webmonitor/WebMonitor-Agent`: <https://github.com/webmonitor/WebMonitor-Agent>
- `context-dot-dev/webdog`: <https://github.com/context-dot-dev/webdog>
- `sunil-gumatimath/web-observer`: <https://github.com/sunil-gumatimath/web-observer>
- `vincenzo-afk/AgentWeb`: <https://github.com/vincenzo-afk/AgentWeb>
- `Dhananjay-JSR/open-monitor`: <https://github.com/Dhananjay-JSR/open-monitor>
- `Erikiss/Universal-Web-Monitoring-Agent`: <https://github.com/Erikiss/Universal-Web-Monitoring-Agent>

### Hugging Face

- `sukritvemula/WebScrapeAgent-7B-v1`: <https://huggingface.co/sukritvemula/WebScrapeAgent-7B-v1>
- `allenai/molmoweb2_9B`: <https://huggingface.co/allenai/molmoweb2_9B>
- `Qwen/WebWorldData`: <https://huggingface.co/datasets/Qwen/WebWorldData>
- `webagentlab/webchain`: <https://huggingface.co/datasets/webagentlab/webchain>
- `ChilleD/WebHarbor-Tasks`: <https://huggingface.co/datasets/ChilleD/WebHarbor-Tasks>
- `dheerajguru79/agent-observatory-census`: <https://huggingface.co/datasets/dheerajguru79/agent-observatory-census>
- `WootzappLab/browser-agent-tasks`: (referenciado en wootzapp.com/research/browser-agent-tasks)

### Tecnología avanzada 2026

- BVDNET — deterministic agent web automation: <https://bvdnet.nl/en/blog/what-is-deterministic-agent-web-automation>
- Akamai — PACT privacy-first: <https://www.akamai.com/blog/security/2026/dec/akamai-leading-browsers-privacy-first-curbing-web-abuse>
- AWS WAF — Web Bot Auth: <https://docs.aws.amazon.com/waf/latest/developerguide/waf-bot-control-use-cases.html>
- Cloudflare — Browser Run for AI agents: <https://blog.cloudflare.com/browser-run-for-ai-agents>
- Vercel — browser automation tools: <https://vercel.com/i/browser-automation-tools>
- Progressive Web Apps — AI agents and the web: <https://progressivewebapps.com/ai/agents>
- System2 — how the internet is being unlocked for AI agents: <https://system2.co/writing/how-is-the-internet-being-unlocked-for-ai-agents>
- Run-Sherlock — AI agent detectors compared: <https://run-sherlock.com/guides/ai-agent-detectors-compared.html>
- serpastra — browser automation tools: <http://serpastra.com/blog/best-browser-automation-tool>
- WCAG 2.2: <https://www.w3.org/TR/WCAG22>

### Competidores de evidencia (ya citados antes, revalidados)

- SnagKit, Captureze, Elucora, Keepword, GetProofAnchor, Ironfang Audit, PageCrawl, WebsiteChange (ver [diferenciación profunda](alertlark-differentiation-deep-research-2026-12-27.md) sección 9).

## Hallazgos de investigación (2026-12-28)

Revisión con fuentes actuales; no cambia decisiones ni alcance. **Guardrails verificados:** sin IA/LLM en el core, sin screenshots por defecto, $0 de infraestructura, `CONNECTORS_ENABLED=false`, `AGENT_READER_ENABLED=false`; P9/P10–P13, calibraciones y verificación remota siguen pendientes; estado remoto no verificable offline.

- **Web Bot Auth (C13/E12):** Cloudflare exige clave privada en servidores del operador (nunca en el dispositivo del cliente) y directorio en `/.well-known/http-message-signatures-directory` de un dominio propio (`workers.dev` no vale); una clave no puede pertenecer a más de un bot (rotación añadiendo la nueva y quitando la vieja), alta hasta 1 día, `expires` ~1 min recomendado sin validación de `nonce`, `Signature-Agent` HTTPS entrecomillado. **Resuelto en la segunda ronda (2026-12-28) con la Opción A:** la clave privada Ed25519 reside en el Worker/servidor del operador, que firma o hace de proxy con autorización por job, revocación y auditoría; nunca en dispositivos de clientes. Quedan como prerequisitos antes de C13/E12 y `0023+`: dominio propio, diseño técnico fino (cookies/contraseñas/sesión del sitio fuera del Worker, firma de cabeceras vs proxy, límites de CPU/subrequests) y `agent_keys` para claves del operador. **Nota 2026-12-28:** el fundador no tiene dominio propio ni presupuesto para comprarlo; C13/E12 queda diferido hasta que exista dominio financiado y no bloquea E1–E11. Fuente: <https://developers.cloudflare.com/bots/reference/bot-verification/web-bot-auth/>
- **MCP y conectores futuros (pospuestos):** la especificación MCP 2026-07-28 exige OAuth 2.1, `resource` de RFC 8707, validación de audiencia y prohíbe token passthrough; tokens cortos y almacenamiento seguro. OWASP Top 10 for Agentic Applications 2026 sirve como checklist para conectores/automatización con agentes (ASI01–ASI10), no para el lector determinista actual. Aplicar solo cuando D9/`CONNECTORS_ENABLED` se activen. Fuentes: <https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/security-considerations> · <https://genai.owasp.org/top-10-for-agentic-applications-2026/>
- **Supply chain de builds:** GitHub artifact attestations (Sigstore) está disponible en repos públicos para planes Free/Pro/Team; repos privados/internos exigen GitHub Enterprise Cloud. Es complemento opcional de los checksums SHA-256 públicos, no reemplazo de firma de SO/updater. Fuente: <https://docs.github.com/en/actions/how-tos/secure-your-work/use-artifact-attestations/use-artifact-attestations>
- **PWA y servicio local:** si una PWA pública intentara hablar con un companion local (`127.0.0.1`), Chrome exige permiso Local Network Access (`loopback-network`/`local-network` según espacio de direcciones); el diseño actual de polling saliente agente→Worker evita esa dependencia y debe mantenerse. Fuente: <https://developer.chrome.com/docs/modern-web-guidance/guides/security/local-network-access>
- **Coste Workers:** límites Free verificados (100.000 req/día, 10 ms CPU, 50 subrequests) sirven de techo de calibración para polling/cuota de jobs; no se fija cuota nueva hasta medir 1/10/100 dispositivos. Fuente: <https://developers.cloudflare.com/workers/platform/limits/>

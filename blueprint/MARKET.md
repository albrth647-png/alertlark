# Market — AlertLark

> **Nota de estado (2026-12-30):** este documento es investigación de mercado; sus menciones a flags o despliegues reflejan la fecha de redacción. Estado vigente: conectores activos solo en beta cerrada del fundador (`CONNECTORS_ENABLED=true`), MCP/WebMCP apagados en la beta actual (WebMCP sin adaptador real), Web Bot Auth WB-1–WB-4 activos en `workers.dev` (WB-5/dominio propio diferido). Ver [docs/ops/status-clarification-2026-12-30.md](../docs/ops/status-clarification-2026-12-30.md).
>
> **Fecha de corte:** 2026-12-27 (base 2026-12-24; actualización de competidores de evidencia del 2026-12-27). Precios, límites y features cambian con frecuencia; confirmar en la fuente antes de usarlos en copy público, propuestas o comparativas. Este documento es investigación interna, no una promesa contractual.

## Resumen ejecutivo

El monitoreo de cambios web es una categoría madura y saturada de producto. En diciembre de 2026, **resúmenes con IA, MCP, REST API, webhooks, screenshots, navegador real e integraciones de chat ya son table stakes** en los competidores principales. AlertLark no debe posicionarse como “otro monitor con IA/MCP” ni competir por paridad de features: sería un clon caro de DiffHook, PageCrawl o Visualping.

La oportunidad defendible para un micro-SaaS es más estrecha y concreta:

> **AlertLark ayuda a agencias pequeñas a saber qué cambió en las páginas que vigilan, verificar que el cambio es real y probar con evidencia que estaban vigilando.**

Posicionamiento propuesto y adoptado en el blueprint: **Know. Verify. Prove.**

- **ICP primario:** agencias de SEO, marketing, ecommerce o desarrollo de 2–20 personas que atienden entre 5 y 25 clientes.
- **ICP secundario:** freelancers y developers que necesitan monitores fiables con API/webhooks.
- **No es el wedge inicial:** builders de agentes IA, monitoreo de Amazon, consumidores finales ni uptime/status pages genéricos.

La combinación que AlertLark puede defender en el segmento de agencias es:

1. **Verified Change:** confirmar un cambio con un re-chequeo antes de emitir la alerta (sin depender de un modelo de IA).
2. **Monitor Health:** no actualizar el baseline cuando la extracción falla, queda vacía o se encoge de golpe; emitir `monitor.degraded` / `monitor.recovered` y mostrar salud y cobertura.
3. **Noise Guard:** reglas de exclusión por monitor, botón “Ignore this change”, preview y feedback `útil / ruido`.
4. **Evidence Report:** reporte congelado y compartible por link read-only, sin login, con cobertura, cambios verificados, ruido suprimido, incidentes de salud y hashes.
5. **Precio simple sin créditos:** límites por monitores e intervalo, no por packs de checks; reportes de evidencia incluidos desde Starter ($19/mes), no reservados a planes Business de $78–$140/mes.
6. **Webhook DX:** firma con timestamp, idempotencia por `event_id`, log de entregas, test, replay y rotación de secreto.

Ninguna pieza aislada es un foso permanente. El foso debe ser la **combinación enfocada en agencias**, la calidad de ejecución y la confianza. Cualquier competidor puede copiar una feature; la validación con clientes y el foco de mensaje son la ventaja real.

> **Corrección de investigación (2026-12-24):** Visualping ya ofrece un dashboard **Monitor Health** en todos los planes, incluido Free, con detalle de chequeos, monitores que fallan repetidamente y notificación por email ante fallos. Por tanto, “monitor health” **no puede venderse como exclusivo del mercado**. La diferenciación de AlertLark está en tratarlo como **evento de primera clase para webhooks/API**, integrarlo a la evidencia compartible y combinarlo con verificación y Noise Guard a precio de agencia pequeña.

> **Actualización de investigación (2026-12-27):** una segunda ronda encontró competidores centrados en evidencia web verificable (SHA-256, RFC 3161, verificación pública y bundles exportables desde $19–$29/mes o gratis). La evidencia ya es **paridad necesaria, no el único diferenciador**. La propuesta revisada —**aprobada en Gate 0 el 2026-12-27** (DIF-1..DIF-7; ver [MEMORY.md](MEMORY.md))— es vender **monitoreo con rendición de cuentas para agencias**: verificación visible, contabilidad del ruido (Noise Ledger) y un Certificado de Cobertura mensual. La aprobación fija dirección y no cambia por sí sola precios, planes, flags ni el alcance del MVP; C1–C5 están implementados localmente sin desplegar y el resto sigue pendiente. Detalle completo, ideas, límites y fuentes en [Investigación profunda de diferenciación (2026-12-27)](../docs/research/alertlark-differentiation-deep-research-2026-12-27.md).

## Contexto y tamaño de mercado

Las estimaciones de firmas de research sobre “website change detection / web monitoring” son dispares y difíciles de comparar por la definición del mercado: los rangos revisados van de aproximadamente **USD $1.0B–$1.5B en 2025** con CAGR de **8%–18%**, y algunas proyecciones llegan a **USD $5B+** en años posteriores. Son cifras de contexto, no una base sólida para un pitch ni para decisiones de precio. No usar “mercado de X billones” como argumento central en la landing.

Datos de producto más útiles para entender el dolor (declarados por los propios actores, por lo que deben leerse como evidencia direccional):

- **Visualping** reporta cerca de **1.8 millones de monitores activos** y **52.67 millones de cambios detectados** en lo que va de 2026; su IA clasifica **83% de los cambios detectados como no importantes** (solo ~17% merece atención).
- En la misma fuente, **47% de los monitores enviaron al menos una alerta en 30 días** y **25% en los 7 días previos**. El silencio es el estado normal: un reporte de agencia debe mostrar valor incluso cuando no hubo cambios.
- **Visualping Free** incluye 150 checks/mes para 5 páginas y frecuencia máxima de 60 minutos; en la práctica, monitorear las 5 páginas a diario consume el cupo completo. Es su propio argumento de “conocer antes de quedarse sin checks”.
- **DiffHook** usa comercialmente el mensaje “sin créditos que quemar”, lo que confirma que la ansiedad por créditos es un dolor reconocido en la categoría.

Conclusión: el mercado existe y paga, pero está disputado. La entrada debe ser una cuña específica, no “más monitoreo”.

## Table stakes en diciembre de 2026

Estas capacidades ya no diferencian por sí solas; si AlertLark las omite, debe ser una decisión consciente de alcance y no un olvido:

| Capacidad | Estado en el mercado | Decisión para AlertLark |
| --- | --- | --- |
| Resúmenes/Clasificación con IA | Visualping, Distill, ChangeTower, DiffHook, PageCrawl, Hexowatch/Orion, Firecrawl y changedetection.io (BYO key) lo ofrecen o están añadiendo | **No** en MVP. No vender IA como diferenciador. Evaluar solo con demanda validada en Fase 5. |
| MCP | Visualping (todos los planes), PageCrawl, Hexowatch/Orion desde Plus, ChangeTower Business, changedetection.io y Firecrawl | **No** en MVP. Aprobado en Gate 0 (2026-12-27) solo como protocolo de acceso en conectores de Fase 4+. Estado 2026-12-30: conectores desplegados y activos solo en beta cerrada del fundador (`CONNECTORS_ENABLED=true`); **MCP/WebMCP apagados en la beta actual** (MCP gated en código; WebMCP sin adaptador real); el `CHECK` de `0008` aplicada en D1 remota el 2026-12-28 los admite; Web Bot Auth WB-1–WB-4 implementados y activos en `workers.dev` (WB-5/dominio propio y la integración con jobs del agente pendientes); el núcleo sigue sin IA/LLM. |
| REST API + webhooks | Visualping todos los planes; DiffHook, PageCrawl, ChangeTower Business, Firecrawl, etc. | **Sí** en MVP, con Webhook DX superior (timestamp, log, test, replay, rotación). |
| Screenshots / comparación visual | Visualping, DiffHook, PageCrawl, ChangeTower, Hexowatch | **No** en MVP. El posicionamiento es text-first honesto. Decisión 2026-12-28: sin screenshots en los primeros slices; si se habilitan en Fase 4+, solo opt-in por monitor, área de contenido, nunca pantallas de login, enmascarar campos sensibles por selector, almacenamiento local/solo hash (no D1 ni Evidence Report en MVP), retención planificada y consentimiento explícito (D10 cuando P9/legal lo permitan). |
| JavaScript / navegador real / acciones | Visualping, Distill (macros), PageCrawl, ChangeTower, changedetection.io | **No** en MVP. Páginas HTML renderizadas en servidor o JSON simple. No prometer cobertura JS ni login. |
| Slack / Discord / Teams / email nativo | Visualping Business, DiffHook, PageCrawl, ChangeTower Business, changedetection.io | **No** en MVP como integraciones nativas. Cubrir Slack/Discord vía webhook + plantillas firmadas. Email en Fase 5. |
| Historial de 1 año | Visualping Business, DiffHook Business, PageCrawl Standard (12 meses) | **Sí** en Pro ($49) con 365 días; Starter 90 días; snapshots solo de baseline y cambios verificados. |
| Privacidad / no vender datos | PageCrawl lo declara en términos; Visualping declara que no revende datos ni entrena IA | **Compromiso explícito** en AlertLark: no vender contenido ni usarlo para entrenar modelos. No es diferenciador único, pero es requisito de confianza. |

## Matriz competitiva

Precios mensuales salvo que se indique “anual”. Verificar siempre en la fuente antes de publicar comparativas.

| Competidor | Precio de entrada | Capacidad / límites clave | Lo que ya resuelve | Hueco o debilidad para agencias pequeñas |
| --- | --- | --- | --- | --- |
| **Visualping** | Free; Personal $14/mes ($10/mes anual); $35; $70. Business $140–$350/mes | Free: 5 páginas, 150 checks/mes, 60 min. Personal 1K/5K/10K checks, 10/20/40 páginas, 15/5/2 min. Business 20K–50K checks, 200–500 páginas, 5–11 usuarios | Líder de categoría; IA, API, MCP, webhooks, email, Telegram, n8n y Zapier incluso en Free; **Monitor Health** en todos los planes; reportes avanzados, labels, Slack/Teams/Discord, false alert management, 1 año de historial en Business | Reportes avanzados, labels, Slack/Teams y retención de 1 año están en Business ($140+/mes); el cupo de checks se agota y no se acumula; quejas de falsos positivos y sobrecarga de alertas; varias features de agencia requieren plan alto |
| **DiffHook** | $12 Starter / $29 Pro / $79 Business | 20/100/500 monitores; 15K/150K/750K checks/mes; 15/5/1 min; visual checks; 30/90/365 días de historial; AI alerts en Pro; HMAC, API, Slack, Discord, Telegram, Jira, Teams, Sheets; asientos 2/5/ilimitados | Competidor más directo en precio y propuesta “API-first barata”; producto pulido para devs/equipos; Business con 500 monitores, 1 min y usuarios ilimitados a $79 | No está posicionado como prueba para clientes de agencia; el modelo sigue atado a checks/mes y extras; no se encontró foco en Evidence Report ni en verificación determinista por re-chequeo; marca/dominio ya ocupados por otro producto |
| **Distill.io** | Free; Starter $15 / Pro $35 / Flexi $80+ | Free 25 monitores (5 cloud), 1K checks/mes, 6 h. Starter 50 monitores/30K/10 min; Pro 150/100K/5 min; AI summaries e historial limitado de versiones desde Starter; API solo Enterprise | Muy conocido; monitores locales con browser extension + nube; macros/condiciones; flexi pago por uso | API solo Enterprise; UI/curva de aprendizaje; falsos positivos y fallos de extensión reportados; poca narrativa de evidencia para clientes; planes por checks |
| **PageCrawl.io** | Free; Standard $13.33/mes con anual ($160/año); Enterprise $25/mes anual; Ultimate $83.25/mes anual | Free 6 páginas/220 checks/60 min/90 días. Standard hasta 200–300 páginas, 15K–45K checks, 15 min, 12 meses. Enterprise 500+ páginas/100K+, 5 min, 4+ usuarios, historial ilimitado. Ultimate 1,000+ páginas, 1 min, archiving WACZ | Suite amplia: IA/smart filtering, MCP, JS, screenshots, documentos, condiciones, Slack/Discord/Telegram/Teams/Sheets/Zapier/n8n/webhooks/API, privacidad fuerte | Muchas features y créditos de IA; foco amplio, no específico de agencia/evidencia; precio anual y cuotas de checks/IA; no ofrece una propuesta de “prueba verificada” como centro |
| **ChangeTower** | Free (3 páginas, diario); Lite $12/día; Essential $36/hora; Business $78/hora | 25/100/200 páginas; historial 30/60 días/6 meses; IA en todos; selectivo desde Essential; Slack/webhooks/MCP y reportes agendados en Business; reportes de agencia/white-label y equipos; Enterprise multi-workspace | Fuerte en compliance, equipos y reportes de agencias; más funciones de colaboración y archivo | Más caro y lento en entrada (Facturación por hora en $78); reportes por email y flujos pesados; no enfocado en developers/webhooks DX ni en verificación por re-chequeo; historial de 6 meses en Business |
| **Firecrawl `/monitor`** | Free; Hobby $19/mes ($16/mes anual) con 15K créditos | Monitores de página, crawl de sitio y búsqueda web; goals en lenguaje natural con juez AI; webhooks/email/Slack; retención 30 días por defecto hasta 365; intervalo mínimo 5 min; créditos por scrape + judge por página cambiada | Muy fuerte para agentes IA y developers; juez AI, diffs estructurados, webhooks con reintentos; ecosistema de scraping | Modelo de créditos; enfoque agentes/extracción, no agencias con clientes; sin foco en evidencia compartible, salud o explicación de cobertura; los checks pueden consumir créditos rápido |
| **changedetection.io** | Open source Apache-2.0; hosted $8.99/mes | Self-host gratis; hosted hasta 5,000 monitores; fetcher HTTP o Chrome real; browser steps; filtros CSS/XPath/JSONPath/ignore text; restock; 170+ notificaciones; MCP; API | Mejor relación precio/valor para técnicos; comunidad grande; control self-hosted; mucha flexibilidad | Requiere criterio técnico para self-host; hosted es una herramienta, no un deliverable de agencia; sin Evidence Report ni flujo de cliente; UI menos orientada a negocio |
| **Hexowatch / Orion** | Free; Personal $10.50/mes anual ($126/año); Plus $38.50/mes anual; Scale $133/mes anual; mensual más caro | Free 2 watches; Personal 25; Plus 50/3 usuarios/API/webhooks/MCP/Slack/Teams; Scale 400/10 usuarios; múltiples tipos de watch (visual, contenido, precio, keyword, HTML, tech, WHOIS, RSS, sitemap, etc.) | Muchos tipos de monitoreo en un solo lugar; opción anual agresiva; buenos para no-técnicos | Sistema de tokens/créditos y precios anuales; foco en cantidad de tipos de watch, no en flujo de agencia/evidencia; API/MCP desde Plus |
| **Wachete / Sken.io / Fluxguard / Browse AI / Little Warden** | Wachete desde ~$5.40/mes; Sken.io desde ~€3/mes; Fluxguard desde ~$110/mes; Browse AI desde ~$19/mes anual; etc. | Monitoreo general, cambios de sitio, compliance con evidencia (Fluxguard), automatizaciones (Browse AI), SEO (Little Warden) | Cubren nichos adyacentes y precio bajo | No son el benchmark principal para el wedge de agencias, pero presionan precio hacia abajo y validan disposición a pagar por evidencia/compliance en el extremo alto |

## Competidores de evidencia (actualización 2026-12-27)

La investigación del 2026-12-27 encontró actores que ya ofrecen capturas o recibos con hash, sellado temporal, verificación pública y bundles exportables. Las cifras son afirmaciones de sus páginas públicas consultadas ese día, no una validación independiente. La implicación es directa: **la capa de prueba verificable ya es paridad competitiva; no alcanza como único eje de posicionamiento**.

| Actor | Propuesta pública (consultada 2026-12-27) | Precio / modelo | Lección para AlertLark |
| --- | --- | --- | --- |
| **[SnagKit](https://snagkit.io/pricing)** | Capturas programadas con SHA-256 + RFC 3161, verificación pública y bundle de evidencia; [docs de verificación](https://snagkit.io/docs/verification). | $29/mes (10 páginas, diario); $79/mes (50 páginas, 10 cada hora, Slack/webhooks/API); $199/mes (250 páginas, espacios de cliente y white-label). | Ya ofrece evidencia + timestamp + workspaces de agencia a precio medio; la evidencia es mesa de apuestas, no titular. |
| **[Captureze](https://captureze.com/pricing)** | Certificado de Captura con SHA-256 y RFC 3161, verificación pública, capturas y PDF; [detalle](https://captureze.com/certificate-of-capture). | Desde $19/mes (10 sitios, cada 4 h); $49/mes (50 sitios, cada hora); $149/mes (200 sitios, cada 15 min). | Compite de cerca en precio/frecuencia, con capturas visuales y enfoque legal; no puede ser el único eje. |
| **[Elucora](https://elucora.com/pricing)** | Recibos firmados (JSON canónico RFC 8785 + ES256), log público enlazado por hash, RFC 3161/OpenTimestamps opcional, API y MCP; [seguridad](https://elucora.com/security). | Gratis 500 recibos/mes; $29/mes por 5.000; $99/mes por 25.000. | La capa de recibo verificable para agentes/desarrolladores ya existe y es barata; los conectores WIP no deben ser la única defensa. |
| **[Keepword](https://keepword.net/)** | Red de testigos independientes open source (AGPL-3.0, Rust), aleatoriedad pública + Bitcoin, Merkle log y verificación offline; [repositorio](https://git.keepword.net/keepword/keepword). | Proyecto abierto; no se comparó su costo operativo. | “No confíes en el proveedor” ya es una narrativa disponible; no competir en infraestructura de testigos. |
| **[GetProofAnchor](https://getproofanchor.com/pricing)** | Timestamp cualificado eIDAS + anclaje Bitcoin/OpenTimestamps + Evidence ZIP; [website monitoring](https://getproofanchor.com/website-monitoring). | Desde 9 € por 3 pruebas; 19 €/mes; 39 €/mes; monitorización desde 99 €/mes; captura asistida desde 49 €. | Ocupa el extremo legal/enterprise; no intentar igualarlo en eIDAS/Bitcoin/PDF pesado. |
| **[Ironfang Audit](https://ironfang.com/audit)** | Reglas deterministas de compliance, Merkle root firmado + RFC 3161, webhooks firmados, export a S3; [pricing](https://ironfang.com/pricing). | 100 capturas gratis/mes y £6 por 1.000. | Incluso “reglas deterministas + evidencia” ya existe en compliance adyacente; la diferencia debe estar en el trabajo de agencia y el control de ruido. |

Además, los monitores masivos ya cubren workspaces y white-label: PageCrawl Ultimate (~$99/mes anual con reportes de marca) y WebsiteChange Growth ($99/mes anual, 3 workspaces y 10 asientos), entre otras suites de agencia/enterprise revisadas. AlertLark no debe ganar copiando features genéricas.

**Conclusión:** AlertLark está en un sándwich competitivo —monitores masivos con más canales/capturas/IA/portales arriba; actores de evidencia con timestamp y verificación pública desde $19–$29/mes o gratis a los lados—. Sus activos reales (rechequeo antes de alertar, `degraded/recovered`, Noise Guard, webhooks firmados y bajo coste) todavía no forman una categoría propia. La oportunidad propuesta es **monitoreo con rendición de cuentas para agencias**: verificación visible, contabilidad del ruido (Noise Ledger/clustering) y un **Certificado de Cobertura** mensual que muestre qué se vigiló, qué cambió, qué se descartó y qué salud tuvo el servicio. Fue **aprobada como dirección en Gate 0 el 2026-12-27** (DIF-1..DIF-7; ver [MEMORY.md](MEMORY.md)); no cambia por sí sola precios, planes, flags ni el alcance del MVP y su implementación sigue pendiente (C1–C5 locales sin desplegar). El análisis completo está en [Investigación profunda de diferenciación (2026-12-27)](../docs/research/alertlark-differentiation-deep-research-2026-12-27.md).

## Dolores validados

### 1. Ruido y fatiga de alertas

**Evidencia:**

- Visualping declara que su IA clasifica **83% de los cambios detectados como no importantes**. Su propio blog reconoce que banners rotativos, popups de cookies y timestamps generan alertas irrelevantes.
- En la revisión de reseñas de G2 de Visualping (diciembre 2026), los contras más repetidos incluyen **“False Change Alerts” (22 menciones)**, **“Alert Inbox Overload” (17)**, límites del plan gratuito (14) y costo creciente (14). El conteo es una foto mutable de la página de reseñas, no una métrica auditable.
- Una reseña reportada en G2 señala que el flag de “important” “solo funciona bien el 70% de las veces” y que no hay forma sencilla de decirle al sistema “ya vi este cambio, no me avises más”.
- Un estudio de unitQ (258 respuestas, junio de 2026) reporta que **42%** señala preocupación por ruido de alertas y **33%** dice que unos pocos falsos positivos bastan para silenciar la herramienta.
- PageCrawl afirma que la causa número uno de abandono del monitoreo no es dejar de detectar cambios, sino **detectar demasiados cambios irrelevantes**.
- En el foro de Distill hay casos de 2026 de alertas repetidas por parámetros dinámicos de eBay, notificaciones en cada chequeo sin cambios reales y extractores inconsistentes entre dispositivos.

**Implicación:** el cliente no quiere “más alertas”; quiere **confiar en la próxima notificación**. AlertLark debe reducir el ruido antes de avisar y permitir corregir el ruido en un clic, sin obligar a escribir selectores CSS ni a depender de IA.

### 2. Fallos silenciosos: el monitor que vigila nada

El miedo más caro no es una alerta de más: es **creer que estás protegido y estar ciego**. Cuando un selector deja de coincidir, un sitio devuelve un challenge o el HTML llega vacío, un monitor ingenuo puede mantener el hash anterior y parecer sano. Un monitor roto y una página que nunca cambia se ven igual en un dashboard básico.

**Evidencia:**

- Visualping ya lanzó un dashboard de **Monitor Health** (todos los planes) con checks exitosos, alertas, fallos, monitores que fallan repetidamente y notificación por email; la categoría está reaccionando a este dolor.
- Reseñas de Distill de 2026 reportan monitores que dejan de chequear o extracciones inconsistentes.
- Artículos técnicos de change detection de 2026 recomiendan separar estados (`unchanged`, `changed`, `collection_error`) y alertar cuando la extracción queda vacía o se encoge de golpe.
- Herramientas de uptime usan checks de keyword/contenido porque un HTTP 200 puede servir una página de error.

**Implicación:** Monitor Health es necesario, pero **no único**. La oportunidad de AlertLark es hacerlo **evento de primera clase** (`monitor.degraded`, `monitor.recovered`) para webhooks/API, no solo un dashboard/email, y exponerlo en el reporte de evidencia para el cliente. Además, evitar actualizar el baseline con extracciones inválidas previene alertas falsas y pérdida silenciosa de cobertura.

### 3. La agencia no puede probar que estaba vigilando

**Evidencia:**

- Los clientes de agencias piden **prueba, no impresiones**: texto viejo y nuevo con fechas, capturas o extractos verificables. Un reporte de agencia debe justificar el retainer incluso en un mes tranquilo.
- El trabajo de monitoreo es invisible: cuando funciona, no pasa nada; el cliente pregunta “¿para qué pago?”.
- El silencio es normal: Visualping reporta que solo **47% de los monitores alertaron en 30 días** y **25% en 7 días**. Sin un reporte de cobertura, un mes sin cambios se ve igual que un mes sin trabajo.
- Los reportes para agencias ya existen, pero en planes altos: **Visualping Business desde $140/mes** (reportes avanzados, labels, retención de 1 año) y **ChangeTower Business $78/mes** (reportes agendados; reportes de agencia/white-label en su oferta de agencia). Son soluciones válidas, pero dejan un hueco de precio y simplicidad para agencias pequeñas que solo necesitan un link de evidencia claro.
- Visualping Reports permite compartir reportes live con login y exportaciones CSV/Excel/HTML sin login; el flujo sigue siendo pesado para el caso “mándale a mi cliente un link con lo que cambió este mes”.

**Implicación:** un **Evidence Report** congelado, con link expirable sin login, imprimible a PDF desde el navegador y con cobertura + cambios verificados + ruido suprimido + salud es un wedge concreto para agencias de 5–25 clientes. Debe estar incluido desde Starter, no escondido en un plan de $140.

### 4. Ansiedad por créditos, tokens y checks que no alcanzan

**Evidencia:**

- Visualping Free: 150 checks/mes para 5 páginas = 30 checks por página al mes si se reparten; no alcanza para un chequeo diario de las 5 páginas. Los checks no se acumulan.
- Visualping Business 20K: $140/mes para 200 páginas y 20.000 checks; si monitoreas las 200 páginas a máxima frecuencia, el cupo no alcanza para el intervalo prometido.
- DiffHook, PageCrawl, Hexowatch y Firecrawl usan créditos, tokens, checks/mes o límites de IA; los usuarios deben calcular cuánto “les queda”.
- Distill y Firecrawl tienen reglas de consumo por checks/créditos que no son obvias para un dueño de agencia.

**Implicación:** el modelo de AlertLark de **límites por monitores e intervalo, sin créditos**, es una promesa comercial fuerte y coherente con su arquitectura. Debe comunicarse con honestidad: no es uso ilimitado; son monitores e intervalos acotados por plan, sin contador de checks ni cargos sorpresa. Los re-chequeos de verificación son parte de la verificación, no créditos extra.

### 5. Confianza, privacidad y miedo a perder datos

- PageCrawl declara que no vende datos ni los usa para entrenar IA; Visualping declara que no revende datos ni entrena modelos.
- Para agencias que monitorean páginas de clientes, el contenido monitoreado es confidencial y los links de evidencia no pueden filtrar datos a terceros.
- **Implicación:** el compromiso “no vendemos tu contenido ni lo usamos para entrenar modelos” y controles claros de expiración/revocación de links son requisitos de confianza. No son un diferenciador único, pero su ausencia sí es una objeción de venta.

## Battlecards

### Contra Visualping

- **Ellos:** líder, IA, MCP/API en todos los planes, health dashboard en todos los planes, reportes y colaboración en Business.
- **Nosotros:** Verification determinista + Noise Guard + Evidence Report en Starter ($19) / Pro ($49), sin créditos, webhook events de salud, foco en agencias pequeñas y flujo “link de evidencia” simple.
- **No decir:** “ellos no tienen salud de monitores” (falso en dic-2026). Decir: “su health dashboard es para tu equipo; AlertLark además emite eventos de salud a tu webhook y los incluye en la evidencia que compartes con tu cliente, desde $19”.

### Contra DiffHook

- **Ellos:** precio agresivo ($12/$29/$79), API-first, webhook-first, visual checks, AI alerts, 500 monitores/1 min en Business, 1 año de historial.
- **Nosotros:** no competir por paridad ni por precio más bajo; competir por prueba para clientes de agencia, verificación antes de alertar, salud + Noise Guard integrados y reporte congelado/links de evidencia. DiffHook tiene más monitores/checks brutos por dólar; AlertLark debe justificar el premium con menor ruido y entregable para cliente.
- **Objeción esperada:** “DiffHook es más barato y tiene más monitores”. Respuesta: “Si tu problema es volumen y webhooks, DiffHook es buena opción. Si tu problema es demostrarle a 10 clientes que vigilaste bien y filtrar ruido sin quemar créditos, AlertLark te da evidencia y verificación desde $19”.

### Contra PageCrawl

- **Ellos:** suite amplia, IA/MCP/webhooks/JS/screenshots, precio anual bajo, privacidad fuerte.
- **Nosotros:** simplicidad y foco en agencia; verificación determinista sin créditos de IA; Evidence Report y salud de monitores como flujo principal. No prometer paridad en JS, PDFs, screenshots ni IA.

### Contra Firecrawl `/monitor`

- **Ellos:** scraping profundo, juez AI por goal, webhooks, orientado a agentes IA/developers.
- **Nosotros:** segmento distinto (agencias con clientes), sin créditos ni juez AI, evidencia textual trazable y salud; developers secundarios que quieren webhooks predecibles y HMAC con replay/test.

### Contra ChangeTower

- **Ellos:** equipos, compliance, reportes de agencia/white-label, MCP/Slack en Business, más madurez en colaboración.
- **Nosotros:** entrada más barata y rápida, verificación + Noise Guard + evidencia compartible sin login desde Starter; no competir aún en white-label, equipos ni compliance enterprise.

### Contra changedetection.io

- **Ellos:** open source, self-host gratis, hosted $8.99/mes, Chrome real, browser steps, 170+ notificaciones, MCP, API.
- **Nosotros:** no competir con técnicos que quieren self-host; servir a agencias que quieren un flujo gestionado, evidencia para clientes y cero mantenimiento. Para developers, el argumento es Webhook DX y salud predecible, no cantidad de features.

## Huecos reales para AlertLark

> **Revisión 2026-12-27:** el hueco #2 cambió de forma importante. La evidencia compartible con hashes, timestamp y verificación pública ya se ofrece desde $19–$29/mes o gratis (SnagKit, Captureze, Elucora, Ironfang, Keepword, GetProofAnchor). “Tener Evidence Reports” es paridad; el hueco revisado es **contabilidad del ruido + Certificado de Cobertura del trabajo de monitoreo**, no la evidencia en abstracto. Ver [Competidores de evidencia](#competidores-de-evidencia-actualización-2026-12-27) y el [informe completo](../docs/research/alertlark-differentiation-deep-research-2026-12-27.md).

1. **Verificación como mecanismo de producto, no como filtro opaco:** confirmar por re-chequeo que un cambio persiste antes de notificar. No encontramos un competidor que documente esto como pieza central; Visualping/Firecrawl usan IA como filtro y Visualping tiene “false alert management” en Business. Validar en Fase 0; no asumir exclusividad.
2. **Evidencia para el cliente a precio de agencia pequeña:** reporte congelado, link read-only sin login, cobertura, `client_label` para agrupar monitores/reportes por cliente y prueba de trabajo invisible; hoy los reportes avanzados de agencia están en planes de $78–$140/mes. **Actualización 2026-12-27:** la evidencia verificable ya es paridad; el diferencial propuesto pasa a ser mostrar qué se suprimió y por qué (Noise Ledger/clustering) y un Certificado de Cobertura mensual del servicio, no solo una captura o lista de cambios.
3. **Salud accionable por webhook + evidencia:** Visualping tiene health dashboard/email; AlertLark puede hacer `monitor.degraded/recovered` eventos firmados, reintentables y visibles en el reporte.
4. **Ruido corregible sin IA ni selectores:** “Ignore this change” y feedback útil/ruido; Visualping tiene false alert management en Business; AlertLark lo lleva a Starter/Pro con flujo simple. **Actualización 2026-12-27:** ampliar a agrupación entre monitores del mismo sitio, motivos deterministas y supresiones visibles/opt-in.
5. **Precio sin créditos:** monitores + intervalo, con una promesa explícita y fácil de entender; validar que el límite de checks no se convierta en letra pequeña.
6. **Webhook DX de nivel producción:** timestamp + firma, event ID idempotente, log por intento, test, replay y rotación con período de gracia. Es table stakes para developers y refuerza la confianza.

## Implicaciones de precios y posicionamiento

- **Mantener $19 Starter / $49 Pro** como ancla durante la validación. No competir con DiffHook por ser más barato; el valor está en verificación + evidencia + salud + sin créditos.
- **No lanzar Agency $99 hasta Fase 5.** Antes de venderlo hay que tener equipos, roles, white-label y una revisión de capacidad/precio frente a DiffHook Business ($79, 500 monitores, 1 min) y ChangeTower Business ($78). El precio y los límites de Agency quedan como pregunta abierta para Fase 5.
- **Free:** útil para probar verificación/salud con **1 monitor activo total** (web o agente; actualizado el 2026-12-28, antes 1–2 monitores), pero sin Evidence Reports compartibles; sirve de escalera a Starter. Retención de snapshots estructurados 7 días Free / 90 Starter / 365 Pro; intervalos mínimos Free 1 h / Starter 30 min / Pro 15 min (actualizados el 2027-01-01; Pro 10 min diferido hasta contar con Workers Paid y subir el lote).
- **Starter:** incluye el wedge (Evidence Reports, Noise Guard, webhooks DX) y retención de 90 días; es el plan para agencias pequeñas.
- **Pro:** 60 monitores, 15 min, 365 días y más cuota de reportes; compite por valor de agencia/developer intensivo, no por monitores brutos contra DiffHook Business. La escalera actual 1 h/30 min/15 min no tiene Workers Paid como prerrequisito para un usuario; retomar Pro 10 min sí exigiría Workers Paid ($5/mes) y subir `CHECK_BATCH_LIMIT`, financiado con ingresos.
- **Promesa “sin créditos”:** los límites son monitores e intervalo mínimo; los re-chequeos de verificación no son créditos. Debe estar acompañado de topes razonables anti-abuso (reglas por monitor, intentos de verificación, links expirables) para mantener el costo $0 hasta ingresos.

## Preguntas de investigación abiertas para Fase 0

- ¿Cuánto pagan hoy las agencias de 5–25 clientes por su stack de monitoreo y cuánto tiempo dedican al reporte mensual?
- ¿Prefieren un Evidence Report con link sin login o un PDF/email? (El MVP asume link read-only imprimible; email queda para Fase 5.)
- ¿Qué porcentaje de sus páginas objetivo son HTML/SSR vs JavaScript-heavy? Si más de ~30% requiere JS, revisar alcance o precio.
- ¿El precio de $19/$49 se percibe como barato frente a $78–$140 de reportes de agencia, o como “otro monitor barato”? Probar en entrevistas con el reporte de muestra.
- ¿La verificación con 60 segundos de retraso es aceptable para precios/changelogs? Si no, ajustar `verify_delay_seconds` por caso de uso o desactivar en monitores urgentes.

## Fuentes consultadas (acceso 2026-12-24; ampliado 2026-12-27)

### Investigación base (2026-12-24)

- Visualping — Pricing y límites/FAQs: https://visualping.io/pricing
- Visualping — Monitor Health: https://visualping.io/monitor-health
- Visualping — Cómo reduce falsos positivos (83% no importantes): https://visualping.io/blog/how-visualping-cuts-false-positives
- Visualping — Reports y compartición: https://visualping.io/blog/visualping-reports-updates
- Visualping — cifras de monitores/cambios: https://visualping.io/blog/visualping-10-million-monitors
- Visualping — reseñas G2: https://www.g2.com/products/visualping/reviews?qs=pros-and-cons
- DiffHook — Pricing: https://www.diffhook.com/pricing
- Distill.io — Pricing: https://distill.io/pricing/
- Distill.io — Foro de notificaciones repetidas: https://forums.distill.io/t/distill-sending-notifications-every-run-even-tho-no-new-listings/5895
- PageCrawl.io — Pricing: https://pagecrawl.io/pricing
- PageCrawl.io — MCP: https://pagecrawl.io/mcp-server
- PageCrawl.io — Falsos positivos/abandono: https://pagecrawl.io/blog/reduce-website-monitoring-false-positives
- ChangeTower — Pricing: https://changetower.com/pricing
- ChangeTower — Agency & Client Reporting: https://changetower.com/features/agency-client-reporting
- Firecrawl — Monitoring docs y créditos: https://docs.firecrawl.dev/features/monitoring
- Firecrawl — Pricing: https://www.firecrawl.dev/pricing
- changedetection.io — llms.txt / features y hosted: https://changedetection.io/llms.txt
- Hexowatch / Orion — Pricing: https://orion.hexowatch.com/pricing
- unitQ — Feature validation (ruido de alertas): https://www.unitq.com/research/reports/feature-validation
- Artículo de agencia sobre prueba y monitoreo: https://clerkwatch.com/blog/agency-competitor-monitoring
- Informes de tamaño de mercado: estimaciones privadas dispares consultadas; no se usan como cifra dura.

### Actualización de evidencia y diferenciación (acceso 2026-12-27)

- SnagKit — Pricing: https://snagkit.io/pricing
- SnagKit — Verification: https://snagkit.io/docs/verification
- Captureze — Pricing: https://captureze.com/pricing
- Captureze — Certificate of Capture: https://captureze.com/certificate-of-capture
- Elucora — Pricing: https://elucora.com/pricing
- Elucora — Security: https://elucora.com/security
- Elucora — How to prove when a web page changed: https://elucora.com/learn/prove-when-a-page-changed
- Keepword: https://keepword.net/
- Keepword — Repositorio: https://git.keepword.net/keepword/keepword
- GetProofAnchor — Pricing: https://getproofanchor.com/pricing
- GetProofAnchor — Website monitoring: https://getproofanchor.com/website-monitoring
- Ironfang Audit: https://ironfang.com/audit
- Ironfang — Pricing: https://ironfang.com/pricing
- PageCrawl — Pricing: https://pagecrawl.io/pricing
- WebsiteChange — Comparativa para agencias: https://websitechange.com/blog/best-website-change-monitoring-software-for-agencies
- Cloudflare Workers Web Crypto: https://developers.cloudflare.com/workers/runtime-apis/web-crypto
- Cloudflare D1 — Límites: https://developers.cloudflare.com/d1/platform/limits
- Cloudflare Workers — Pricing: https://developers.cloudflare.com/workers/platform/pricing/
- x402 en Polygon: https://docs.polygon.technology/payment-services/agentic-payments/x402/intro
- Informe completo con estándares (RFC 3161, 6962, 8785, 6902, 7396, 4287, 9309, 9116, 7089), formatos y librerías: [Investigación profunda de diferenciación (2026-12-27)](../docs/research/alertlark-differentiation-deep-research-2026-12-27.md)

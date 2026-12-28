# AlertLark — Investigación profunda de diferenciación (2026-12-27)

**Fecha de corte:** 2026-12-27
**Estado:** Investigación y propuesta estratégica **aprobada en Gate 0 el 2026-12-27** (DIF-1..DIF-7; ver `blueprint/MEMORY.md` y `docs/plans/alertlark-implementation-plan-2026-12-27.md`). No cambia por sí sola precios, planes, flags, código, migraciones ni el alcance del MVP. Al 2026-12-28 los slices C1–C5 (review queue, Noise Ledger, clustering, Noise Packs y ventanas de mantenimiento) están desplegados en producción (migraciones `0008`–`0013` aplicadas); el resto sigue pendiente. **P9 está diferida** por decisión del fundador (2026-12-27) y se reanuda cuando el prototipo de agente/conectores y C6–C18 estén mínimamente listos, y siempre antes del registro público o de escalar planes (coordinada con P11).
**Relacionado:** [Market](../../blueprint/MARKET.md) · [Memoria](../../blueprint/MEMORY.md) · [Plan de auditoría avanzada](../plans/alertlark-advanced-audit-plan.md)

> Precios, límites y features cambian con frecuencia y las afirmaciones de producto de competidores son suyas, no verificadas en uso real. Confirmar en la fuente antes de usarlas en copy, propuestas o comparativas. Las fuentes se consultaron el 2026-12-27.

## 1. Hallazgo principal: el mapa competitivo cambió

La conclusión de la investigación anterior —“el hueco de AlertLark es verificación determinista + evidencia compartible”— **ya no es suficiente por sí sola**. Al ampliar la búsqueda apareció una camada de competidores centrados precisamente en evidencia web verificable. No todos tendrán tracción ni el mismo rigor, pero sus precios y propuestas públicas obligan a corregir el posicionamiento.

| Actor                 | Propuesta pública (consultada 2026-12-27)                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Lección para AlertLark                                                                                                                                                             |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **SnagKit**           | Capturas programadas con SHA-256 + RFC 3161, verificación pública y bundle de evidencia. Precios: $29/mes (10 páginas, diario), $79/mes (50 páginas, 10 cada hora, Slack/webhooks/API), $199/mes (250 páginas, espacios de cliente y reportes white-label). Fuente: [snagkit.io/pricing](https://snagkit.io/pricing), [docs de verificación](https://snagkit.io/docs/verification).                                                                                                            | Ya ofrece evidencia + timestamp + workspaces de agencia a precio medio. La evidencia ya es “mesa de apuestas”, no titular.                                                         |
| **Captureze**         | Certificado de Captura con SHA-256 y RFC 3161, página pública de verificación, capturas y PDF. Desde $19/mes (10 sitios, cada 4 h), $49/mes (50 sitios, cada hora), $149/mes (200 sitios, cada 15 min). Fuente: [captureze.com/pricing](https://captureze.com/pricing), [certificate-of-capture](https://captureze.com/certificate-of-capture).                                                                                                                                                | Compite de cerca en precio/frecuencia, con capturas visuales y enfoque legal. No puede ser el único eje de AlertLark.                                                              |
| **Elucora**           | Recibos firmados (JSON canónico RFC 8785 + ES256), log público enlazado por hash, RFC 3161/OpenTimestamps cuando está configurado, API y MCP. Gratis 500 recibos/mes; $29/mes por 5.000; $99/mes por 25.000. Fuente: [elucora.com/pricing](https://elucora.com/pricing), [seguridad](https://elucora.com/security).                                                                                                                                                                            | La capa de “recibo verificable para agentes/desarrolladores” ya existe y es barata. Los conectores WIP de AlertLark no deben ser la única defensa.                                 |
| **Keepword**          | Red de testigos independientes open source (AGPL-3.0, Rust), sellado con aleatoriedad pública + Bitcoin, Merkle log y verificación offline. Fuente: [keepword.net](https://keepword.net/), [repositorio](https://git.keepword.net/keepword/keepword).                                                                                                                                                                                                                                          | Demuestra que “no confíes en el proveedor” ya es una narrativa disponible. No intentar competir en infraestructura de testigos.                                                    |
| **GetProofAnchor**    | Evidencia con timestamp cualificado eIDAS + anclaje Bitcoin/OpenTimestamps + Evidence ZIP. Desde 9 € por 3 pruebas, 19 €/mes, 39 €/mes; monitorización desde 99 €/mes; captura asistida desde 49 €. Fuente: [getproofanchor.com/pricing](https://getproofanchor.com/pricing), [website-monitoring](https://getproofanchor.com/website-monitoring).                                                                                                                                             | Ocupa el extremo legal/enterprise. AlertLark no debe intentar igualarlo en eIDAS/Bitcoin/PDF pesado.                                                                               |
| **Ironfang Audit**    | Reglas deterministas de compliance, Merkle root firmado + RFC 3161, webhooks firmados, export a S3; 100 capturas gratis/mes y £6 por 1.000. Fuente: [ironfang.com/audit](https://ironfang.com/audit), [pricing](https://ironfang.com/pricing).                                                                                                                                                                                                                                                 | Incluso “reglas deterministas + evidencia” ya existe en compliance adyacente. La diferenciación debe estar en el trabajo de agencia y el control de ruido, no en una sola feature. |
| **Monitores masivos** | Visualping, PageCrawl, WebsiteChange, Little Warden, Crawlify, etc. tienen capturas, resúmenes con IA, Slack/email, carpetas/workspaces y white-label desde ~$99–$199/mes. PageCrawl anuncia planes desde $13,33/mes y white-label en Ultimate; WebsiteChange desde $24/mes con workspaces en Growth $99/mes. Fuentes: [pagecrawl.io/pricing](https://pagecrawl.io/pricing), [websitechange comparativa](https://websitechange.com/blog/best-website-change-monitoring-software-for-agencies). | AlertLark no puede ganar copiando features genéricas: sería una versión más barata y más incompleta.                                                                               |

Otros actores revisados en la ronda de investigación, sin tabla propia por no ser el eje del análisis: CheckSite (clustering, correlaciones estadísticas y pipeline de etapas), Rotomal ($29/mes, hash chain, PDF/WARC y RFC 3161 anunciado como próximo), ProofSnap, Pagefreezer, Page Vault, Hunchly y TrueScreen (archivo/evidencia legal y enterprise). La existencia de todos ellos refuerza que la evidencia por sí sola es una categoría disputada; no se usaron sus cifras para fijar precios.

### Conclusión incómoda

AlertLark está en un **sándwich competitivo**:

- por arriba, los monitores masivos tienen más canales, capturas, IA y portales;
- por abajo y a los lados, los nuevos actores de evidencia ofrecen timestamp, verificación pública y bundles desde $19–$29/mes o gratis;
- en el medio, AlertLark tiene activos reales —rechequeo antes de alertar, `degraded/recovered`, Noise Guard, webhooks firmados, bajo coste— pero **todavía no los ha convertido en una categoría propia**.

La oportunidad no está en vender “otra herramienta con evidencia”. Está en vender **monitoreo con rendición de cuentas para agencias**: demostrar no solo qué cambió, sino **qué se vigiló, qué se ignoró, qué se verificó y qué se entregó**.

## 2. Tesis de diferenciación propuesta

> **AlertLark no vende capturas ni alertas. Vende trabajo de monitoreo verificable para agencias: menos ruido, cada alerta rechequeada y un informe mensual que demuestra al cliente qué se vigiló, qué cambió y qué se descartó, sin IA generativa y sin depender de capturas pesadas.**

Tres pilares:

1. **Verificación antes de alertar (ya existe, hay que hacerlo visible).**
   Convertir el flujo candidato → rechequeo → baseline, y los estados `monitor.degraded` / `monitor.recovered`, en una prueba para el cliente. La mayoría de competidores compara capturas o manda alertas; AlertLark puede demostrar que **no alerta hasta verificar** y que **avisa cuando no puede verificar**.

2. **Contabilidad del ruido (nuevo y diferencial).**
   No basta con “ignorar” cambios: hay que registrar **qué se suprimió, con qué regla y por qué**, y detectar ruido de sitio completo entre varios monitores. El ruido también deja recibo. Esto responde a la objeción típica del cliente: “¿por qué no me avisaste de esto?” y a la del agency: “¿por qué me llegan 20 alertas de la misma cookie?”.

3. **Prueba de trabajo para la agencia.**
   Un **Certificado de Cobertura** mensual, compartible y firmado, que la agencia envía al cliente para justificar su retainer. No es un reporte de cambios más: es un estado de cuenta del servicio de monitoreo.

**Límites explícitos de la promesa:**

- No es asesoría legal ni certificación eIDAS.
- No es reconstrucción visual fiel con navegador/JS.
- No es un resumen generado por IA.
- No es una red descentralizada de testigos.
- Un recibo o timestamp prueba **integridad y existencia**, no que la página dijera la verdad ni que todos los usuarios vieran lo mismo.

## 3. Cartera de ideas priorizada

### 3.1 Apuesta principal: Certificado de Cobertura (“Proof of Monitoring”)

**Qué es:** informe mensual o bajo demanda, con marca de la agencia, generado desde los datos reales de D1: monitores, chequeos ejecutados, cambios verificados, ruido suprimido, candidatos rechazados por rechequeo, incidentes `degraded/recovered`, entregas webhook y enlaces a Evidence Reports.

**Por qué sorprende:** no vende “lo que cambió”, vende **“lo que hicimos y lo que decidimos no molestar”**. Secciones propuestas:

- **Cobertura:** URLs vigiladas, frecuencia, chequeos planificados vs. ejecutados. Sin inflar “uptime”: si faltaron chequeos, se muestran.
- **Cambios verificados:** antes/después, rechequeo, enlace a evidencia.
- **Ruido descartado:** cuántos cambios se suprimieron y por qué (cookie, nonce, fecha, patrón de sitio, selector fuera de área…).
- **Salud:** monitores degradados/recuperados, selectores vacíos, errores HTTP.
- **Integridad:** hash del informe, firma, anclaje temporal opcional, botón “verificar”.
- **Entrega:** resumen de webhooks/feed enviados.

**Por qué es difícil de copiar rápido:** los capturadores legales prueban una captura; los monitores masivos prueban alertas y resúmenes IA. Ninguno empaqueta la **operación de monitoreo** como rendición de cuentas de agencia. No es imposible de copiar, pero exige otro modelo de datos y otra narrativa.

**Encaje:** Workers + D1 + HTML/print CSS. Se puede construir sin email, sin headless y sin PDF servidor (el navegador imprime). Requiere definir métricas honestas y coste de consultas D1.

**Esfuerzo/riesgo:** M / bajo-medio. **Decisión requerida en `MEMORY.md`:** sí (nuevo tipo de informe, definiciones, plan y cuota).

### 3.2 Base de confianza: Recibo de Cambio verificable

**Qué es:** paridad con el mercado, no titular. Cada cambio verificado produce un bundle exportable:

- payload JSON canónico (RFC 8785 / JCS), con hashes SHA-256 de contenido antes/después, selector, resultado del rechequeo y metadatos del monitor;
- firma asimétrica (Ed25519 o ECDSA P-256; Workers Web Crypto soporta Ed25519 con `compatibility_date` moderno, según [docs de Cloudflare](https://developers.cloudflare.com/workers/runtime-apis/web-crypto));
- clave pública publicada (JWKS o `/.well-known/…`), con rotación y conservación de claves antiguas;
- opcional: Merkle log append-only estilo RFC 6962 y anclaje diario/horario del root con RFC 3161 (**solo el hash sale del servidor**, nunca el contenido ni la URL);
- verificación en navegador y con OpenSSL/CLI; el verificador público es gratis.

**Qué aporta AlertLark frente a SnagKit/Captureze/Elucora:** el recibo puede incluir la **evidencia del proceso de verificación** —candidato pendiente, rechequeo, salud del monitor—, no solo una captura. Aun así, es una capa de paridad: no debe ser el titular de marketing.

**Cuidados:** no prometer “court-ready” ni eIDAS. Un timestamp RFC 3161 prueba que un hash existía en un momento; no prueba veracidad. Definir política de revocación: revocar un enlace aloja la página, pero un bundle ya exportado sigue siendo verificable offline; eso debe explicarse en términos y UI. External TSA/Wayback/OpenTimestamps deben ser opcionales con fallback.

**Esfuerzo/riesgo:** M–L / medio. **Decisión requerida:** sí (algoritmo, custodia de claves, Merkle/TSA, retención de claves).

### 3.3 El foso de calidad: Noise Guard 2.0 + contabilidad del ruido

Tres piezas que convierten “filtrar ruido” en una ventaja defendible:

1. **Noise Ledger:** cada candidato termina con un estado y un motivo determinista: alertado, pendiente, rechazado por rechequeo, suprimido por regla, fuera de selector, duplicado, cambio de sitio completo. Visible en UI y en el Certificado de Cobertura. Nada se suprime “en silencio”.

2. **Agrupación entre monitores del mismo sitio:** si 12 páginas de un cliente cambian en la misma ventana y el diff añadido/eliminado es casi idéntico (footer, banner de cookies, navegación, aviso legal), agrupar en un solo incidente en lugar de 12 alertas. Implementable con shingling + **SimHash/MinHash** (algoritmos clásicos, deterministas, sin LLM); primero agrupar/etiquetar y mostrar el ahorro, y solo después permitir supresión automática opt-in.

3. **Noise Packs y ventanas esperadas:** plantillas de reglas por plataforma (WordPress, Shopify, Webflow, Squarespace, Wix, HubSpot) con preview obligatoria, reglas versionadas y validación anti-ReDoS; selector con cadena de fallback; ventanas de mantenimiento/deploy donde un cambio se registra como “esperado” sin ocultarlo.

**Por qué es diferencial:** los monitores tienen reglas de ignorar o IA; los nuevos actores tienen selectores, pero **nadie en la muestra consultada combina clustering entre monitores, motivos explicables y un registro de supresiones que el cliente pueda ver**. Es útil justo para agencias, que sufren ruido multiplicado por cliente.

**Esfuerzo/riesgo:** M–L / medio (falsos positivos de agrupación, riesgo de suprimir algo real). **Decisión requerida:** sí (comportamiento por defecto, opt-in, retención de fingerprints, aislamiento por `user_id`).

### 3.4 Distribución sin email: Change Feed + recetas de webhook

**Qué es:** feed Atom/RSS y JSON Feed por workspace/cliente con token revocable y caducable, más recetas probadas de webhook para Slack, Discord, Google Sheets, n8n, Zapier, Make y Notion. Sin integraciones nativas de chat/email; el cliente o la agencia conectan su propia herramienta.

**Por qué importa:** convierte la restricción “sin email en MVP” en **automatización nativa**. RSS/Atom siguen siendo formatos vivos y Slack tiene app RSS; además, los feeds son fáciles de consumir por agentes y scripts. Los competidores suelen cobrar Slack/webhooks en planes altos; AlertLark puede incluirlo en el flujo de agencia sin coste de infraestructura de email.

**Cuidados:** tokens de alta entropía, expiración/revocación, rate limiting, sanitización de HTML, sin PII innecesaria. La seguridad del enlace es equivalente a la de un Evidence Report tokenizado.

**Esfuerzo/riesgo:** S–M / bajo. **Decisión requerida:** sí (endpoint, alcance del token, plan).

## 4. Siguientes ideas y experimentos

| Idea                                                                | Qué es                                                                                                                                                                                                                                                                                   | Valor / madurez                                                                                                    | Coste y riesgo                                                 | Decisión                                 |
| ------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------- | ---------------------------------------- |
| **Client View ligero**                                              | Etiquetar monitores por cliente, página compartida con logo/color y reportes agrupados; sin asientos ni dominio propio. No es un portal completo.                                                                                                                                        | Alto para agencias; los competidores ya tienen workspaces/white-label, así que es paridad con ángulo de precio.    | M / bajo-medio                                                 | Sí: modelo de agrupación y plan (¿Pro?)  |
| **Capa máquina**                                                    | Plantillas y parsers semánticos para `robots.txt` (RFC 9309), `sitemap.xml`, `llms.txt` (propuesta, no estándar), `security.txt` (RFC 9116), `ads.txt`, JSON-LD/schema.org y meta robots/canonical. Diff legible: “GPTBot bloqueado”, “precio cambió de 29 a 35”, “security.txt expiró”. | Oportuno para SEO/visibilidad IA/seguridad; poco atendido por monitores visuales. Puede distraer si P9 no lo pide. | M / medio (parsers XML seguros, límites, sin XXE)              | Sí                                       |
| **Sitemap/Feed Radar**                                              | Un solo monitor especializado en sitemap o feed que avisa de URLs/ítems nuevos o eliminados, sin crear un monitor por artículo.                                                                                                                                                          | Muy útil para agencias; revive RSS/sitemap sin consumir 50 monitores.                                              | M–L / medio; requiere nuevo tipo de monitor y reglas de planes | Sí                                       |
| **Contexto Wayback/Memento**                                        | Al crear un monitor o abrir un reporte, mostrar línea de tiempo pública de Wayback CDX/Memento (RFC 7089) como contexto de terceros, claramente separado de la cadena de evidencia.                                                                                                      | “Wow” de demo y contexto histórico; no apto como prueba propia.                                                    | S–M / bajo-medio (dependencia externa, caché)                  | Sí, como extra                           |
| **Ventanas de mantenimiento**                                       | Franjas por cliente/monitor donde los cambios se marcan como esperados; se registran, no se ocultan.                                                                                                                                                                                     | Reduce falsas alarmas en deploys de agencia.                                                                       | S–M / bajo                                                     | Incluir en Noise Guard 2.0               |
| **PDF/A-3, WACZ/WARC, eIDAS, Bitcoin/OpenTimestamps como producto** | Export legal/archivístico pesado y sellado de alta garantía.                                                                                                                                                                                                                             | Ya ocupado por GetProofAnchor, Captureze, SnagKit, Keepword; no es el wedge de AlertLark.                          | L / alto (CPU, almacenamiento, claims legales)                 | No ahora                                 |
| **x402 / API de pago por prueba para agentes**                      | Cobro por petición de evidencia en USDC Polygon vía HTTP 402; encaja con [x402 en Polygon](https://docs.polygon.technology/payment-services/agentic-payments/x402/intro).                                                                                                                | Interesante a futuro, pero exige decisión de pagos y producto; Elucora ya ataca API/MCP.                           | L / alto                                                       | No ahora; revisar tras P9                |
| **MCP / conectores**                                                | Línea WIP en `feat/connectors`, `CONNECTORS_ENABLED=false`, migración `0008` aplicada en D1 remota el 2026-12-28; conectores sin desplegar.                                                                                                                                              | MCP está aprobado solo como protocolo de conectores; no está desplegado.                                           | —                                                              | No mezclar con esta apuesta sin decisión |
| **Extensión/bookmarklet o captura con navegador**                   | Selector picker en el navegador del usuario o captura de páginas logueadas/JS.                                                                                                                                                                                                           | Útil, pero cambia el modelo de confianza y el alcance “sin headless/extensiones”.                                  | L / alto                                                       | No ahora; solo si P9 lo exige            |

### Si solo pudieras construir una cosa

**Construye el Certificado de Cobertura con Noise Ledger.** Es lo que más se aleja de “otro monitor con evidencia”, aprovecha datos y controles que AlertLark ya tiene, y responde a una pregunta que el cliente de la agencia sí hace: _“¿qué estoy pagando y por qué confío en tu monitoreo?”_.

Si pudieras construir dos, añade **Noise Guard 2.0** (clustering entre monitores + motivos de supresión). El **recibo verificable** es la infraestructura de credibilidad y la paridad necesaria, pero no el titular.

## 5. Paquete, precio y demo para P9

### Recomendación de empaquetado (hipótesis, no cambio de precio)

No subir precios ni crear un plan nuevo antes de validar con P9. Probar esta historia con los planes actuales:

- **Free:** 1 monitor activo total (web o agente) / 6 h / sin reports; retención de snapshots estructurados 7/90/365 días (actualizado el 2026-12-28; la propuesta original decía 2 monitores). Usar un certificado/evidence report de ejemplo claramente marcado como ilustrativo en la landing y en outreach.
- **Starter $19:** cambios verificados, recibo exportable, Change Feed/webhooks, reportes compartibles. El “freelancer” puede entregar algo creíble sin pagar $99.
- **Pro $49:** añadir **Certificado de Cobertura**, Noise Ledger/clustering, Client View con marca y capa máquina. Es el plan “agencia pequeña” que puede justificar el retainer.
- **Futuro:** si P9 muestra demanda de varios asientos/dominio propio, evaluar un plan Agencia; no crearlo por imitación.

**Regla comercial:** el verificador público debe ser gratis y sin cuenta. Se cobra la operación de monitoreo y la comodidad del flujo de agencia, no el acto de verificar.

### Demo guionizada para entrevistas P9

1. Un cambio real en una página (no una captura inflada).
2. Mostrar un candidato que el rechequeo **rechazó** y el baseline que se mantuvo.
3. Mostrar un ruido suprimido con motivo y un cambio de sitio agrupado.
4. Abrir el Evidence Report y verificar la firma/hash desde el navegador.
5. Exportar el recibo y verificarlo fuera de AlertLark (CLI/OpenSSL o página estática).
6. Mostrar el Certificado de Cobertura mensual que la agencia enviaría al cliente.

Preguntas de entrevista: ¿qué entregas hoy al cliente?, ¿cuánto tiempo te cuesta?, ¿qué te pregunta el cliente cuando algo cambia?, ¿qué haces con los falsos positivos?, ¿te sirve un certificado mensual?, ¿pagabas por él dentro de un plan o aparte?

**Mensaje de posicionamiento probado:**

> “AlertLark es monitoreo verificado para agencias: menos ruido, cada alerta rechequeada antes de avisarte, y un certificado mensual que demuestra a tu cliente qué se vigiló, qué cambió y qué se ignoró. Sin IA generativa y sin depender de capturas pesadas.”

## 6. Tecnologías olvidadas y librerías antiguas: qué rescatar y qué descartar

| Tecnología / origen                                                                           | Uso concreto en AlertLark                                                                                 | Veredicto                                                                                                                                |
| --------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| **RFC 3161 (2001)**, timestamps con OpenSSL; FreeTSA, Sigstore timestamp                      | Anclaje temporal de un root hash por lote; verificación con `openssl ts -verify`; solo sale el hash.      | **Paridad opcional**, no titular. Validar TSA, disponibilidad, política y coste. Sin eIDAS.                                              |
| **Merkle logs RFC 6962 / C2SP tlog**, estilo Rekor/Trillian                                   | Inclusion/consistency proofs para recibos; log append-only en D1; sin blockchain.                         | **Adoptar de forma simple** si se hace recibo; no prometer “transparencia pública” sin testigos.                                         |
| **RFC 8785 JCS + Web Crypto Ed25519/ECDSA P-256**                                             | Payload canónico y firma reproducible del recibo; claves públicas JWKS y rotación.                        | **Adoptar**. Confirmar compatibilidad de runtime y planificar conservación de claves.                                                    |
| **RFC 6902 JSON Patch / RFC 7396 Merge Patch**                                                | Diff machine-readable para webhooks/bundles; no sustituye el diff legible.                                | **Opcional**; útil para integraciones.                                                                                                   |
| **diff-match-patch (Google, 2006)** con limpieza semántica                                    | Diff de palabras legible en Evidence Reports; menos “ruido de letras” que un diff ingenuo.                | **Prototipo recomendado**; pequeña, Apache-2.0.                                                                                          |
| **Readability (Arc90, 2009 → Mozilla)** y concepto **DaisyDiff** (diff consciente de HTML)    | Extracción de contenido principal y diff que entiende estructura HTML, no solo texto plano.               | **Prototipo acotado**: Readability requiere DOM y puede pesar; evaluar HTMLRewriter/heurísticas propias antes de incorporar dependencia. |
| **SimHash / MinHash / shingling** (Broder, Charikar)                                          | Fingerprints de diffs para agrupar ruido de sitio completo y near-duplicates; sin IA, sin dependencias.   | **Alta prioridad** para Noise Guard 2.0. Implementación pequeña y explicable.                                                            |
| **CUSUM / Page-Hinkley** (detección secuencial de cambios)                                    | Detección de deriva numérica en precios/stock si se añaden monitores estructurados.                       | **Laboratorio**, no core del MVP.                                                                                                        |
| **RSS 2.0 / Atom RFC 4287 / JSON Feed 1.1**                                                   | Change Feed de salida por workspace/cliente; compatible con Slack RSS, Feedly, scripts.                   | **Adoptar** como canal sin email. **WebSub**: descartar por ahora (depende de hubs del publicado).                                       |
| **Robots RFC 9309, security.txt RFC 9116, sitemap, llms.txt (propuesta), JSON-LD/schema.org** | Plantillas de “capa máquina” y diffs semánticos; `llms.txt` debe etiquetarse como propuesta, no estándar. | **Validar demanda**; parsers seguros, sin entidades externas, límites de tamaño.                                                         |
| **Memento RFC 7089 / Wayback CDX API**                                                        | Contexto histórico público y “cómo venía cambiando antes de monitorear”.                                  | **Extra opcional**, cacheado y claramente etiquetado como tercero; no bloquear el reporte si falla.                                      |
| **WACZ/WARC, PDF/A-3, OpenTimestamps/Bitcoin, eIDAS**                                         | Export legal/archivístico de alta garantía.                                                               | **Diferir**; ya hay especialistas y el coste de almacenamiento/CPU/claims es alto. Si se pide PDF, empezar por print CSS del navegador.  |
| **x402**                                                                                      | Pago por petición de evidencia para agentes.                                                              | **Diferir**; decisión de pagos y producto posterior a P9.                                                                                |
| **Webmention / Pingback**                                                                     | Protocolos de notificación de enlaces, no de cambios de página.                                           | **Descartar**; no resuelven el problema.                                                                                                 |
| **Bookmarklet / extensión**                                                                   | Selector picker o captura de páginas logueadas.                                                           | **Experimento futuro**; antes definir privacidad y alcance.                                                                              |

## 7. Riesgos y guardrails

- **Seguridad:** todos los fetchers nuevos (feeds, sitemaps, Wayback) deben reutilizar la validación SSRF existente; XML sin entidades externas ni “billion laughs”; límites de tamaño/tiempo; tokens de feed con entropía, caducidad y revocación; aislamiento estricto por `user_id`.
- **ReDoS y ruido:** las reglas de Noise Packs deben pasar el validador anti-ReDoS y probarse con preview; las supresiones automáticas deben ser opt-in y reversibles.
- **D1:** no guardar una fila por chequeo para el ledger: agregar por día/monitor y mantener eventos relevantes. Límites a tener presentes: fila máxima de 2 MB, 5 GB gratis por cuenta/500 MB por base en Free, 100.000 filas escritas/día en Workers Free ([límites D1](https://developers.cloudflare.com/d1/platform/limits), [precios](https://developers.cloudflare.com/workers/platform/pricing/)).
- **Privacidad:** al TSA solo debe ir el hash raíz; el contenido y la URL nunca salen. El log Merkle debe almacenar hashes/IDs opacos, no HTML ni PII. El verificador público no debe filtrar datos del tenant.
- **Legal:** nada de “court-ready”, “válido en juicio” ni “certificación eIDAS” sin revisión P10. Un timestamp prueba existencia/integridad, no veracidad. La revocación de un enlace no puede “des-verificar” un bundle exportado; definirlo en términos y UI.
- **Dependencias externas:** TSA, Wayback y OpenTimestamps son opcionales; si fallan, el reporte debe generarse igual sin prometer anclaje que no existe.
- **Alcance:** no añadir IA, screenshots, email nativo, MCP desplegado, x402 ni nuevos planes sin decisión en `MEMORY.md`. P9 está diferida (2026-12-27); P10–P13 siguen abiertos.

## 8. Decisiones para `blueprint/MEMORY.md` (aprobadas en Gate 0, 2026-12-27; pendientes de implementación)

Las propuestas DIF-1..DIF-7 fueron **aprobadas por el fundador el 2026-12-27** (Gate 0 completo; ver `blueprint/MEMORY.md`). Se conservan como registro de las decisiones a implementar; C1–C5 están desplegados en producción al 2026-12-28 y el resto sigue pendiente:

1. **Apuesta principal:** adoptar el Certificado de Cobertura como diferenciador de producto y definir sus métricas honestas, cuota y plan.
2. **Capa de confianza:** adoptar recibo v1 con JCS + Ed25519/P-256 y claves públicas; decidir si el anclaje RFC 3161 es diario/horario y opcional, sin eIDAS/Bitcoin.
3. **Noise Guard 2.0:** adoptar Noise Ledger, clustering entre monitores del mismo tenant, Noise Packs y ventanas de mantenimiento; definir opt-in de supresión.
4. **Distribución:** adoptar Change Feed Atom/RSS/JSON Feed y recetas de webhook; política de tokens.
5. **Client View:** agrupación y marca ligera por cliente; asignación a Pro sin cambiar precios todavía.
6. **Capa máquina / Sitemap-Feed Radar:** decidir si son plantillas o un nuevo tipo de monitor y cómo cuentan en el plan.
7. **Restricciones del MVP:** revisar “sin email/sin capturas” solo si P9 aporta evidencia; no tocar x402, MCP ni la rama de conectores por ahora.

## 9. Fuentes consultadas (acceso 2026-12-27)

### Competidores de evidencia y monitoreo

- SnagKit — pricing: <https://snagkit.io/pricing>
- SnagKit — verification docs: <https://snagkit.io/docs/verification>
- Captureze — pricing: <https://captureze.com/pricing>
- Captureze — Certificate of Capture: <https://captureze.com/certificate-of-capture>
- Elucora — pricing: <https://elucora.com/pricing>
- Elucora — security: <https://elucora.com/security>
- Elucora — “How to prove when a web page changed” (2026-08-19): <https://elucora.com/learn/prove-when-a-page-changed>
- Keepword — sitio: <https://keepword.net/>
- Keepword — repositorio: <https://git.keepword.net/keepword/keepword>
- GetProofAnchor — pricing: <https://getproofanchor.com/pricing>
- GetProofAnchor — website monitoring: <https://getproofanchor.com/website-monitoring>
- Ironfang Audit: <https://ironfang.com/audit>
- Ironfang — pricing: <https://ironfang.com/pricing>
- PageCrawl — pricing: <https://pagecrawl.io/pricing>
- WebsiteChange — comparativa para agencias: <https://websitechange.com/blog/best-website-change-monitoring-software-for-agencies>

### Estándares, formatos y tecnología

- RFC 3161 (Time-Stamp Protocol): <https://www.rfc-editor.org/rfc/rfc3161>
- RFC 6962 (Certificate Transparency / Merkle logs): <https://www.rfc-editor.org/rfc/rfc6962>
- RFC 8785 (JSON Canonicalization Scheme): <https://www.rfc-editor.org/rfc/rfc8785>
- RFC 6902 (JSON Patch): <https://www.rfc-editor.org/rfc/rfc6902>
- RFC 7396 (JSON Merge Patch): <https://www.rfc-editor.org/rfc/rfc7396>
- RFC 4287 (Atom): <https://www.rfc-editor.org/rfc/rfc4287>
- RFC 9309 (Robots Exclusion Protocol): <https://www.rfc-editor.org/rfc/rfc9309>
- RFC 9116 (security.txt): <https://www.rfc-editor.org/rfc/rfc9116>
- RFC 7089 (Memento): <https://www.rfc-editor.org/rfc/rfc7089>
- RSS 2.0: <https://www.rssboard.org/rss-specification>
- JSON Feed 1.1: <https://www.jsonfeed.org/version/1.1/>
- llms.txt (propuesta, no estándar): <https://llmstxt.org/>
- Google diff-match-patch: <https://github.com/google/diff-match-patch>
- Mozilla Readability: <https://github.com/mozilla/readability>
- Wayback CDX API: <https://web.archive.org/cdx/search/cdx>

### Plataforma y pagos

- Cloudflare Workers Web Crypto: <https://developers.cloudflare.com/workers/runtime-apis/web-crypto>
- Cloudflare D1 — límites: <https://developers.cloudflare.com/d1/platform/limits>
- Cloudflare Workers — pricing: <https://developers.cloudflare.com/workers/platform/pricing/>
- x402 en Polygon: <https://docs.polygon.technology/payment-services/agentic-payments/x402/intro>

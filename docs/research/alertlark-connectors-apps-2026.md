# AlertLark — Apps y webs más usadas por clientes (investigación de conectores 2026)

**Fecha:** 2026-12-25
**Estado:** Investigación / discovery (no aprobado ni implementado)
**Ámbito:** lista de aplicaciones y plataformas web que más usan las agencias y sus clientes (SMB), con viabilidad de conexión por OAuth/API/MCP y opciones de monitoreo.
**Relacionado:** [Catálogo de opciones de monitoreo](alertlark-monitoring-use-cases-2026.md) · [Precios, redes sociales y APIs](alertlark-connectors-pricing-social-2026.md) · [Discovery de conectores](../plans/alertlark-connectors-discovery.md) · [Especificación técnica](../specs/alertlark-connectors-implementation-spec.md) · [Backlog](../plans/alertlark-connectors-backlog.md) · [Plan de completitud](../plans/alertlark-completeness-plan.md) · [MEMORY](../../blueprint/MEMORY.md)

## Resumen ejecutivo

El fundador plantea conectar AlertLark con las apps o webs donde trabajan los clientes para monitorear cambios con login moderno, en dos vías:

1. **App SaaS con OAuth y API:** el dueño de la cuenta autoriza a AlertLark y AlertLark lee el recurso vía API (o MCP) sin recibir contraseñas.
2. **App propia del cliente con OAuth/API/MCP:** la app propietaria del cliente debe exponer OAuth, una API o un servidor MCP para que AlertLark se conecte.

La vía 1 tiene un catálogo finito y priorizable. La vía 2 no es una lista de marcas: es una capacidad que debe ofrecer la app del cliente. Que una app use “Login con Google/GitHub” para sus propios usuarios **no** permite que AlertLark entre; el dueño de la app debe registrar o autorizar a AlertLark, o exponer API/MCP.

Recomendación inicial (sin implementar nada todavía):

- **Base casi universal:** Google Workspace, Microsoft 365, WordPress + WooCommerce y Shopify.
- **Agencias y clientes SMB:** HubSpot, Notion, Atlassian (Jira/Confluence), Stripe, Zoho, los PM populares (Asana, Monday, ClickUp, Trello, Linear, Teamwork), Wix/Squarespace/Webflow, Mailchimp/Klaviyo/ActiveCampaign, GoHighLevel, Canva, DocuSign/PandaDoc/Dropbox Sign, Dropbox/Box, Google Analytics/Search Console y Pipedrive como CRM alternativo.
- **Salida, no fuente:** Slack/Teams/email y Zapier/Make/n8n; son destinos o cobertura larga y encajan mejor con el issue #9 (canales de salida) y el webhook actual.
- **Fase posterior o baja prioridad:** QuickBooks/Xero/FreshBooks, Zendesk/Freshdesk/Intercom/Zoho Desk/Help Scout/Gorgias, GitHub, Calendly/Cal.com, redes sociales, formularios, Google Ads/Meta Ads Manager y Figma.
- **Redes sociales y anuncios:** solo con APIs oficiales, revisión de app y consentimiento; cuentas propias/gestionadas sí son viables según proveedor; perfiles públicos de competidores no se pueden prometer (detalle en [Precios, redes sociales y APIs](alertlark-connectors-pricing-social-2026.md)).

Tres advertencias:

- No existe un ranking único de “apps más usadas”: las fuentes miden cosas distintas (compras empresariales, detecciones en sitios web, encuestas a dueños). Las cifras no son comparables entre sí; se cita la métrica y la fuente en cada caso.
- `AGENTS.md` y `blueprint/MEMORY.md` excluyen MCP del MVP. Varios proveedores ya ofrecen MCP remoto oficial, y usarlo como protocolo de conexión requeriría una decisión explícita del fundador y actualizar esa exclusión. MCP como acceso no implica usar IA/LLM.
- El conector solo obtiene un snapshot; la verificación, salud, Noise Guard y Evidence Report siguen siendo el pipeline de AlertLark. No se promete monitoreo de precios personalizados por usuario, checkout, stock en tiempo real ni scraping con login.

## Metodología y límites

Se revisaron fuentes públicas de 2026 con cuatro tipos de métrica:

| Tipo de métrica     | Fuentes usadas                                                                      | Qué mide                                                                                 | Cuidado                                                                                           |
| ------------------- | ----------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Compras/gasto real  | Cledara, Ramp                                                                       | % de compras o empresas que compran una herramienta dentro de su categoría en la muestra | Muestras sesgadas a empresas cloud-native o clientes de esas plataformas; no es población general |
| Detecciones web     | W3Techs, HTTP Archive, Incumbently, Metatrail, Pushbuild, TechnologyChecker, Leavsy | Presencia de una tecnología en sitios rastreados                                         | No detecta apps internas ni uso tras login; sesgo por CMS/webs públicas                           |
| Encuestas           | Tropic, Adyen/Visa, 451 Research                                                    | % de empresas que dicen usar una herramienta en un segmento                              | Tamaños de muestra y preguntas distintas                                                          |
| Cifras de proveedor | Xero, Intuit, Zapier, Dropbox, Box, X                                               | Clientes declarados o precios oficiales                                                  | Autoreportadas y no separan pagos de cuentas gratuitas; los precios de API cambian                |

La lista es una foto para priorizar discovery y pilotos; antes de implementar cada adaptador hay que verificar disponibilidad de API, scopes, requisitos de verificación de app OAuth y términos del proveedor.

## Las dos vías de conexión

| Vía                                   | Qué requiere                                                                                                  | Ejemplos                                                                              | Límite principal                                                                                                    |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| **A. SaaS con OAuth/API/MCP**         | Registrar AlertLark como app OAuth en el proveedor o usar su MCP; el cliente autoriza scopes de solo lectura  | GitHub, Google Sheets/Drive, Notion, Slack, Jira/Confluence, Shopify, HubSpot, Stripe | Cada proveedor exige adaptador o autenticación propia; algunos piden verificación de app y consentimiento del admin |
| **B. App propia del cliente**         | El dueño de la app implementa OAuth 2.0, una API con token, un MCP remoto o webhooks salientes para AlertLark | Portal/SaaS a medida, app interna, producto del propio cliente                        | El cliente debe desarrollarlo o habilitarlo; AlertLark no puede “entrar” solo porque la app tenga login propio      |
| **Solo login con usuario/contraseña** | Navegador headless con sesión guardada                                                                        | Web sin API ni OAuth                                                                  | Fuera del stack actual y del presupuesto $0; frágil, sensible y con riesgo de términos de servicio                  |

### Qué debe ofrecer una app propia del cliente (vía B)

| Modo             | Qué expone el cliente                                                            | Qué hace AlertLark                                                        |
| ---------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| OAuth 2.0        | Authorization Code + PKCE, redirect URI, scopes de lectura                       | Inicia consentimiento, cambia código por tokens, refresca y revoca        |
| API con token    | Endpoint REST/GraphQL con API key o bearer token de solo lectura                 | Guarda el token cifrado y consulta snapshot                               |
| MCP remoto       | Servidor MCP con OAuth 2.1 (DCR/CIMD o cliente registrado) o cabeceras estáticas | Cliente MCP lista herramientas, lee el recurso y lo convierte en snapshot |
| Webhook saliente | La app del cliente envía eventos firmados al webhook de AlertLark                | Recibe cambios, pero conviene un snapshot/fetch para verificación         |

## Opciones de monitoreo (qué se puede vigilar)

El catálogo completo —con valor para agencias, requisitos, riesgos y fase— está en [alertlark-monitoring-use-cases-2026.md](alertlark-monitoring-use-cases-2026.md). Resumen:

| Opción                                 | Ejemplos de fuente                                                          | Fase sugerida   |
| -------------------------------------- | --------------------------------------------------------------------------- | --------------- |
| **Precios, productos, stock y planes** | Shopify, WooCommerce, Stripe, Sheets/Excel, Notion, Wix/Squarespace/Webflow | Núcleo          |
| **Contenido web y CMS**                | WordPress, Wix, Squarespace, Webflow, landings, Help Center                 | Núcleo          |
| **Documentos, hojas y wikis**          | Google Workspace, Microsoft 365, Notion, Confluence, Dropbox/Box            | Núcleo          |
| **CRM, pipeline y formularios**        | HubSpot, Salesforce, Zoho, Pipedrive, formularios de HubSpot                | Núcleo / luego  |
| **Proyectos y entregables**            | Jira, Asana, Monday, ClickUp, Trello, Linear, Teamwork                      | Luego           |
| **Pagos, suscripciones y finanzas**    | Stripe, PayPal, Square, QuickBooks, Xero, FreshBooks                        | Núcleo / luego  |
| **Diseño y marca**                     | Canva, Figma                                                                | Luego           |
| **Firmas y contratos**                 | DocuSign, PandaDoc, Dropbox Sign                                            | Luego           |
| **Marketing y email**                  | Mailchimp, Klaviyo, ActiveCampaign, GoHighLevel, MailerLite                 | Luego           |
| **Soporte y éxito del cliente**        | Zendesk, Freshdesk, Intercom, Zoho Desk, Help Scout, Gorgias                | Fase posterior  |
| **Analítica y SEO**                    | Google Analytics, Google Search Console                                     | Luego           |
| **Publicidad**                         | Google Ads, Meta Ads Manager, LinkedIn Ads                                  | Fase posterior  |
| **Redes sociales (cuentas propias)**   | Facebook, Instagram, X, TikTok, LinkedIn, YouTube                           | Fase posterior  |
| **Agenda y reservas**                  | Calendly, Cal.com                                                           | Baja prioridad  |
| **App propia / interna del cliente**   | OAuth, API REST/GraphQL, MCP remoto o webhook                               | Conector custom |

## Lista priorizada de aplicaciones y webs

### Nivel 1 — Base casi universal (empezar por aquí)

| App / Web                                                       | Uso 2026                                                                                                                                                                            | Entrada técnica                                                                                                                                                            | Qué monitorear                                                                                              |
| --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| **Google Workspace** (Sheets, Docs, Drive, Calendar)            | 1.14M empresas detectadas (Incumbently, nov-2026); 71% de empresas que compran alguna office suite usan Google Workspace (Cledara, dic-2026)                                        | OAuth 2.0 + APIs de Drive, Sheets y Docs; MCP remoto por producto en developer preview                                                                                     | Hoja o rango de Sheets, documento de Docs, archivo o carpeta de Drive (p. ej. lista de precios de clientes) |
| **Microsoft 365** (SharePoint, OneDrive, Excel, Outlook, Teams) | 2.67M empresas detectadas (Incumbently, nov-2026); 73% de empresas que compran office suite pagan Microsoft 365 (Cledara); 46.7% de webs de negocio usan M365 para email (Asterion) | Microsoft Graph OAuth 2.0; MCP Work IQ en preview según listados de terceros                                                                                               | Archivos de OneDrive/SharePoint, listas, tablas de Excel, páginas de SharePoint, canales de Teams           |
| **WordPress + WooCommerce**                                     | 38.2% de todos los sitios y 57.4% de los que tienen CMS (W3Techs, dic-2026); WooCommerce 37.1% de sitios ecommerce detectados en desktop (HTTP Archive, oct-2026)                   | REST API + Application Passwords (sin OAuth nativo); WooCommerce REST con consumer key/secret; plugins OAuth opcionales. Páginas públicas ya se pueden monitorear por HTML | Posts/páginas, productos, precios, variantes y stock (WooCommerce)                                          |
| **Shopify**                                                     | 5.5% de todos los sitios y 8.3% de los que tienen CMS (W3Techs, dic-2026); 34.7% de tiendas activas en EE.UU. (Store Leads, oct-2026)                                               | OAuth (app pública) o custom app token + Admin API GraphQL/REST + webhooks                                                                                                 | Producto, precio, variante y stock, páginas, colecciones, tema                                              |

### Nivel 2 — Alto uso en agencias y clientes SMB

| App / Web                                      | Uso 2026                                                                                                                                                                                                | Entrada técnica                                                                                                                      | Qué monitorear                                                                                           |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| **HubSpot**                                    | 37% de adopción dentro de CRM (Ramp, dic-2026); 41.8% en SMB (Tropic Q3-2026); 494k empresas detectadas (Incumbently)                                                                                   | OAuth 2.0 + APIs (MCP listado por terceros)                                                                                          | Landing pages, formularios, listas, propiedades y etapas de deals                                        |
| **Notion**                                     | 32% de adopción en project management (Ramp, dic-2026); 34% en SMB (Ramp)                                                                                                                               | OAuth + MCP oficial hospedado (`mcp.notion.com/mcp`)                                                                                 | Páginas y bases de datos (wikis de cliente, calendarios de contenido)                                    |
| **Atlassian: Jira + Confluence**               | Jira 46% en project management (Ramp); Atlassian 49.3% en SMB (Tropic Q3-2026)                                                                                                                          | OAuth 2.1 + MCP oficial (`mcp.atlassian.com/v2/mcp`)                                                                                 | Issues y consultas JQL, páginas de Confluence                                                            |
| **Asana / Monday / ClickUp / Trello / Linear** | Asana 22%, Monday 19%, Linear 16%, ClickUp 9% y Trello 6% (Ramp, dic-2026); Trello 13.1% de detección web en herramientas de proyecto (wmtips)                                                          | OAuth/API; Asana y Linear tienen MCP oficial; Trello usa OAuth 1.0a/API key                                                          | Tareas, proyectos, estados, fechas y comentarios                                                         |
| **Salesforce / Zoho**                          | Salesforce 75% en CRM (Ramp) y 60.5% en SMB (Tropic); Zoho 13% en CRM (Ramp); Zoho Desk 16k empresas detectadas (Incumbently, nov-2026)                                                                 | OAuth 2.0 + APIs; Zoho cubre CRM, Desk, Books y WorkDrive con el mismo OAuth                                                         | Registros, objetos y reportes (Salesforce, cuidado con PII); tickets y canales de soporte (Zoho)         |
| **Wix / Squarespace / Webflow**                | Wix 4.1% de todos los sitios (6.2% de CMS) y 12.3% de tiendas en EE.UU.; Squarespace 2.4% (3.7%) y 8.9%; Webflow 0.8% (1.2%) (W3Techs y Store Leads, 2026)                                              | OAuth + REST APIs; Squarespace expone sobre todo APIs de Commerce, verificar cobertura de contenido; Webflow Data API cubre CMS      | Páginas, colecciones CMS, productos y precios                                                            |
| **Mailchimp / Klaviyo / ActiveCampaign**       | Mailchimp 23.6%, Klaviyo 10.2%, MailerLite 8.3%, HighLevel 6.2% y ActiveCampaign 2.0% de las detecciones de marketing automation (Metatrail, nov-2026); Mailchimp 494k empresas detectadas              | OAuth 2.0/API keys                                                                                                                   | Campañas, plantillas, landing pages, catálogo de productos                                               |
| **GoHighLevel**                                | 9.6% de detección en agencias de marketing de UK (Firmbase, 2026) y 6.2% de detecciones de marketing automation en la muestra de Metatrail; producto horizontal usado por agencias                      | OAuth 2.0 + API (verificar scopes por cuenta/agencia)                                                                                | Embudos, páginas, formularios, calendarios, pipelines y plantillas de campaña                            |
| **Stripe / PayPal / Square**                   | Stripe 30,911 empresas y PayPal 35,196 (runsonwhat, dic-2026); PayPal 56% y Square 42% de SMBs en EE.UU. según encuesta (Adyen/Visa, 2026); Stripe ~16% de SMBs de 2–249 empleados (451 Research, 2026) | OAuth/API keys + webhooks; Stripe tiene MCP oficial                                                                                  | Productos, precios, payment links, planes y cambios de checkout                                          |
| **Canva**                                      | 88% de adopción entre empresas que compran herramientas de creación de contenido; #1 en la categoría (Ramp, dic-2026)                                                                                   | OAuth 2.0 + Connect API (lectura de diseños, carpetas, marca; verificar scopes y disponibilidad de brand kit)                        | Diseños, carpetas, plantillas, brand kits y anuncios creativos                                           |
| **DocuSign / PandaDoc / Dropbox Sign**         | DocuSign 57% de compras de e-signature, PandaDoc 18% y Dropbox Sign 14% (Cledara, dic-2026); DocuSign ~23.6k empresas con evidencia pública (runsonwhat, dic-2026)                                      | OAuth 2.0 + REST APIs; DocuSign eSignature API; PandaDoc/Dropbox Sign APIs                                                           | Plantillas de contrato, envelopes/estado de firma y documentos (solo metadatos; datos legales sensibles) |
| **Dropbox / Box**                              | Dropbox 74% de compras de cloud storage y Box 6.4% (Cledara, dic-2026); Dropbox 18.2M usuarios pagos (10-Q sep-2026); Box >100k organizaciones pagas (10-K ene-2026)                                    | OAuth 2.0 + APIs de archivos (Dropbox API, Box Content API); webhooks/notificaciones                                                 | Archivos, carpetas, listados, metadatos y versiones; útil para propuestas, contratos y catálogos         |
| **Google Analytics / Search Console**          | 53.8% de homepages de pequeñas empresas cargan alguna herramienta de analítica; 28.4% carga GA4 directo (Leavsy, dic-2026; 24,993 homepages)                                                            | OAuth 2.0 + Google Analytics Data API / Search Console API; MCP de terceros para GA (verificar); Search Console no tiene MCP oficial | Métricas de tráfico, conversiones, indexación, consultas, sitemaps y errores de cobertura                |
| **QuickBooks / Xero**                          | QuickBooks 82.55% del software contable SMB en EE.UU. (6sense, 2026); Xero 4.92M clientes y 81% de compras de contabilidad en Cledara (muestra UK/EU, dic-2026)                                         | OAuth 2.0 + webhooks                                                                                                                 | Facturas, presupuestos, listas de precios (dato financiero sensible: solo lectura y fase posterior)      |

### Nivel 3 — Salida y cobertura larga (no son fuentes de monitoreo)

| Herramienta                         | Uso 2026                                                                                                                                                                            | Rol en AlertLark                                                                                                           |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| **Slack / Microsoft Teams / email** | Slack 56% de adopción en comunicación (Ramp, dic-2026) y 398k empresas detectadas (Incumbently); Teams viene incluido en Microsoft 365 aunque Ramp solo mide compras directas (12%) | Destino de alertas y reportes (issue #9). Slack ya tiene MCP oficial (`mcp.slack.com/mcp`)                                 |
| **Zapier / Make / n8n**             | Zapier 58% de las empresas que usan plataformas de automatización, Make 22% y n8n 12% (Cledara, mar-2026); Zapier declara 3M+ negocios                                              | Conector universal de salida: AlertLark dispara un evento y Zapier/Make/n8n lo llevan a miles de apps sin adaptador propio |
| **Webhook actual**                  | Ya implementado                                                                                                                                                                     | Cubre cualquier app propia o servicio con endpoint HTTP                                                                    |

### Nivel 4 — Recurrentes, menor encaje o fase posterior

| App / Web                                                             | Señal 2026                                                                                                                                                   | Por qué queda después                                                                                                 |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| **Zendesk / Freshdesk / Intercom / Zoho Desk / Help Scout / Gorgias** | Zendesk 23.8k, Intercom 19k, Zoho Desk 16k y Freshdesk 14.2k empresas detectadas (Incumbently, nov-2026); en SMB, Zendesk 14.6k e Intercom 4.7k (runsonwhat) | Útil para centro de ayuda, pero es secundario frente a datos y documentos; APIs OAuth/API key disponibles             |
| **GitHub**                                                            | 45.5% en SMB (Tropic Q3-2026); 56.5% global (Cledara)                                                                                                        | Muy útil para clientes técnicos (archivos, releases, repos privados); OAuth/GitHub App + MCP oficial; nicho developer |
| **Pipedrive / Attio**                                                 | Pipedrive 5% de adopción CRM y 5% en SMB; Attio 5% en CRM (Ramp, dic-2026); Pipedrive lanzó MCP nativo (jun-2026)                                            | CRM alternativo para equipos de ventas; agregar si los pilotos lo piden                                               |
| **FreshBooks**                                                        | Candidato secundario de contabilidad para freelancers/agencias; sin cifra 2026 verificada en esta ronda                                                      | QuickBooks/Xero cubren la mayoría; sumar solo con demanda concreta                                                    |
| **Teamwork**                                                          | 1% de adopción en project management (Ramp, dic-2026); 2% en enterprise                                                                                      | Gestión de proyectos para agencias y servicios profesionales; nicho frente a Asana/Jira/Monday                        |
| **Figma**                                                             | 36.6% en SMB (Tropic) y 59% global (Cledara)                                                                                                                 | Cambios de diseño; posible valor para agencias de diseño, pero no es sistema de registro de negocio                   |
| **Calendly / Cal.com**                                                | Calendly 63.7% de los sitios con software de agenda detectado (180,383 sitios; TechnologyChecker, oct-2026); Cal.com 2.3%                                    | Monitorea agenda/disponibilidad, no suele ser “cambio de contenido”                                                   |
| **Redes sociales: Buffer, Sprout Social, Hootsuite, Later**           | Buffer 31.9k, Sprout 25.4k, Hootsuite 24.8k y Later 22.4k empresas detectadas (Incumbently, nov-2026)                                                        | Bajo encaje salvo campañas de agencia; APIs OAuth                                                                     |
| **Plataformas sociales directas**                                     | Ver [Precios, redes sociales y APIs](alertlark-connectors-pricing-social-2026.md): Meta/Instagram, X, TikTok, LinkedIn y YouTube                             | Solo cuentas propias/gestionadas con APIs oficiales; revisión de app y costos variables; competidores no garantizados |
| **Google Ads / Meta Ads Manager**                                     | Centrales en el stack de agencias de marketing (fuentes de agencia 2026)                                                                                     | APIs con permisos/aprobación y datos sensibles; fase específica de agencias posterior                                 |
| **Formularios: Jotform / Typeform**                                   | Jotform 0.79% y Typeform 0.15% de webs de negocios en EE.UU. (Pushbuild, nov-2026)                                                                           | Bajo uso para monitoreo; API disponible si surge demanda                                                              |
| **Airtable**                                                          | Uso común en operaciones de agencias, sin cifra 2026 verificada en esta investigación                                                                        | Buen candidato si los pilotos lo piden; OAuth/API key + webhooks                                                      |

## MCP: oportunidad y choque con la decisión vigente

Varios proveedores de la lista ya exponen servidores MCP remotos oficiales (o en preview):

- **Con documentación oficial revisada:** Slack (`mcp.slack.com/mcp`), Notion (`mcp.notion.com/mcp`), Linear (`mcp.linear.app/mcp`), Atlassian/Jira/Confluence (`mcp.atlassian.com/v2/mcp`), Asana (`mcp.asana.com/v2/mcp`) y Google Workspace (un servidor remoto por producto, developer preview).
- **Listados por terceros/directorios MCP:** GitHub, Stripe, Intercom, Figma, Zapier, Box, Vercel, Cloudflare, Supabase, Sentry, PagerDuty, Pipedrive y Microsoft 365 (Work IQ, preview). Verificar documentación y condiciones antes de implementar.

Un solo cliente MCP en AlertLark podría abrir varios proveedores sin adaptador HTTP a medida por cada uno. Pero:

- MCP es un protocolo de herramientas, no un sustituto del modelo de verificación/salud/evidencia de AlertLark; el snapshot obtenido por MCP entra al mismo pipeline.
- Cada proveedor sigue exigiendo autorización OAuth de la cuenta y puede requerir registro de app, consentimiento del admin o soporte limitado de DCR/CIMD.
- **`AGENTS.md` y `blueprint/MEMORY.md` excluyen MCP del MVP.** Para usarlo como protocolo de conectores haría falta decisión explícita del fundador y actualizar esa exclusión. Usarlo como acceso no implica añadir LLM/IA.

## Encaje con el pipeline actual (propuesta, no aprobada)

El conector solo aporta un **origen de monitor** distinto del HTML público:

1. Autorizar la conexión (OAuth con state + PKCE, API token o MCP).
2. Listar recursos accesibles (hojas, documentos, productos, páginas, bases de datos).
3. Elegir un recurso concreto por monitor y tomar un snapshot canónico con hash/versión.
4. Reutilizar el flujo existente: candidato de cambio, re-chequeo, solo `verified_change` alerta, Noise Guard, salud y Evidence Report.
5. Si el token expira o el permiso se revoca: marcar el monitor `degraded`, generar evento y pedir reconexión; no fallar en silencio.

La conexión pertenece a la cuenta/agencia y se asigna a un `client_label` o monitor; los tokens deben guardarse cifrados (AES-256-GCM con secreto del Worker), nunca en logs, HTML, API de vuelta ni Evidence Reports, y las operaciones deben ser de solo lectura y con scopes mínimos.

La especificación técnica propuesta (modelo de datos, cifrado, rutas, contrato de adaptadores, seguridad, pruebas y despliegue) está en [alertlark-connectors-implementation-spec.md](../specs/alertlark-connectors-implementation-spec.md) y el trabajo desglosado en [alertlark-connectors-backlog.md](../plans/alertlark-connectors-backlog.md).

## Preguntas abiertas para la siguiente conversación

1. ¿Cuáles son los 3–5 conectores de entrada prioritarios para el primer pilot? (recomendación: Google Sheets/Docs/Drive, Notion, Shopify y HubSpot o WordPress/WooCommerce).
2. ¿El foco inicial es el stack de la **agencia** o los activos de sus **clientes**? ¿Quién autoriza: la agencia con su cuenta o el cliente final?
3. ¿Se aprueba **solo lectura** para conectores, o se prevén acciones/escritura en el futuro?
4. ¿Se aprueba MCP como protocolo de acceso (actualiza la exclusión de `AGENTS.md`/`MEMORY.md`) o se empieza solo con APIs REST/OAuth directas?
5. ¿Se ofrece un “conector personalizado” para que clientes con app propia se integren vía OAuth/API key/MCP, con documentación pública y soporte?
6. ¿Los monitores conectados estarán disponibles en Free o solo desde Starter/Pro? ¿Cómo se aplican límites de cuota e intervalo?
7. ¿Las redes sociales se limitan a cuentas propias/gestionadas con APIs oficiales y quedan fuera los perfiles públicos de competidores?
8. ¿El monitoreo de precios será solo detección de cambios (diff verificado) o también umbrales/condiciones (p. ej. “avisar si precio < X”)?
9. ¿Qué opciones de monitoreo entran en el primer release además de contenido/precios (documentos, CRM, proyectos, e-signature, analítica)?

## Fuentes principales

Todas consultadas el 2026-12-25:

- [W3Techs / eComBusinessHub — CMS y ecommerce, dic-2026](https://ecombusinesshub.com/ecommerce-platform-statistics)
- [HTTP Archive / estasoft — plataformas ecommerce oct-2026](https://estasoft.com/blogs/insights/top-ecommerce-platforms-2026-why-trackers-disagree)
- [Store Leads / RetentionEdge — tiendas EE.UU. oct-2026](https://retentionedge.co/articles/ecommerce-platform-market-share-usa)
- [Incumbently — 100 productos de negocio más usados, nov-2026](https://www.incumbently.com/research/most-used-business-software)
- [Cledara — market share office suites, dic-2026](https://data.cledara.com/market-share/software/office-suite)
- [Cledara — accounting software, dic-2026](https://data.cledara.com/market-share/software/accounting)
- [Cledara — e-signature, dic-2026](https://data.cledara.com/market-share/product/docusign)
- [Cledara — cloud storage, dic-2026](https://data.cledara.com/market-share/software/cloud-storage)
- [Cledara — Zapier vs Make vs n8n, mar-2026](http://www.cledara.com/blog/zapier-vs-make-vs-n8n)
- [Ramp — project management, dic-2026](https://ramp.com/vendors/categories/project-management)
- [Ramp — CRM, dic-2026](https://ramp.com/vendors/categories/crm)
- [Ramp — Canva, dic-2026](https://ramp.com/vendors/canva)
- [Ramp — Slack](https://ramp.com/vendors/slack), [Notion](https://ramp.com/vendors/notion), [HubSpot](https://ramp.com/vendors/hubspot), [Salesforce](https://ramp.com/vendors/salesforce), [Zapier](https://ramp.com/vendors/zapier), [Pipedrive](https://ramp.com/vendors/pipedrive), [Teamwork](https://ramp.com/vendors/teamwork)
- [Tropic — software más usado por tamaño, Q3-2026](https://www.tropicapp.io/intelligence-hub/most-used-software-tools-by-company-size-q3-2026)
- [Metatrail — marketing automation, nov-2026](https://metatrail.io/categories/marketing-automation)
- [Firmbase — marketing automation en agencias de UK, 2026](https://firmbase.co/resources/technology-lists/marketing-automation-used-by-uk-marketing-agency)
- [runsonwhat — pagos dic-2026](https://www.runsonwhat.com/blog/stripe-vs-paypal), [help desk](https://www.runsonwhat.com/blog/best-help-desk-software) y [DocuSign](https://www.runsonwhat.com/reverse/docusign)
- [Adyen/Visa — pagos SMB 2026](https://www.adyen.com/knowledge-hub/embedded-payments-trends-report)
- [451 Research — pagos SMB 2026](https://www.451alliance.com/resources/reports/view/articleid/3354/small-and-midsize-businesses-want-integrated-automated-financial-tools)
- [6sense — small business accounting 2026](https://technographics.6sense.com/small-business-accounting)
- [TechnologyChecker — appointment scheduling oct-2026](https://technologychecker.io/category/appointment-scheduling)
- [Pushbuild — web tools en sitios de negocios EE.UU. nov-2026](https://pushbuild.com/reports/small-business-web-tools-2026-11.html)
- [Leavsy — analítica en webs de pequeñas empresas, dic-2026](https://leavsy.com/research/small-business-website-analytics)
- [Incumbently — social media management nov-2026](https://www.incumbently.com/lists/social-media-management)
- [Dropbox 10-Q Q3-2026 (18.2M usuarios pagos)](https://www.sec.gov/Archives/edgar/data/1467623/000146762326000061/dbx-20260930.htm) y [Box 10-K FY2026 (>100k organizaciones pagas)](https://www.sec.gov/Archives/edgar/data/1372612/000119312526098466/box-20260131.htm)
- [MCP oficial: Slack](https://docs.slack.dev/ai/slack-mcp-server), [Notion](https://developers.notion.com/guides/mcp/get-started-with-mcp), [Linear](https://linear.app/docs/mcp), [Atlassian](https://github.com/atlassian/atlassian-mcp-server), [Asana](https://developers.asana.com/docs/integrating-with-asanas-mcp-server), [Google Workspace](https://developers.google.com/workspace/guides/configure-mcp-servers)
- [Squarespace OAuth 2.0](https://developers.squarespace.com/commerce-apis/oauth)
- [Pipedrive MCP nativo (jun-2026)](https://www.pipedrive.com/en/newsroom/pipedrive-launches-native-mcp-server-bringing-crm-workflows-directly-into-ai-assistants)

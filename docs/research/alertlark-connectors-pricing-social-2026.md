# AlertLark — Precios, redes sociales y APIs de terceros (investigación operativa 2026)

**Fecha:** 2026-12-25
**Estado:** Investigación / discovery (no aprobado ni implementado)
**Relacionado:** [Apps y webs más usadas](alertlark-connectors-apps-2026.md) · [Catálogo de opciones de monitoreo](alertlark-monitoring-use-cases-2026.md) · [Especificación técnica](../specs/alertlark-connectors-implementation-spec.md) · [Backlog](../plans/alertlark-connectors-backlog.md)

## Resumen ejecutivo

1. **Precios:** sí se pueden monitorear de forma fiable cuando el precio vive en una **API de catálogo** (Shopify, WooCommerce, Stripe, Sheets/Excel, Notion/Airtable, etc.). Se vigila precio de catálogo, variante, moneda, promoción y disponibilidad; **no** precio final de checkout, precio personalizado por usuario/geografía/cookie, A/B test ni marketplaces como Amazon.
2. **Redes sociales:** sí, en principio, para **cuentas propias o gestionadas por la agencia** usando APIs oficiales con consentimiento. Cada plataforma exige login OAuth, permisos y, si AlertLark sirve a negocios de terceros, **revisión de app**; algunas cobran por uso o tienen cuotas diarias. No se promete monitoreo de perfiles públicos de competidores ni scraping con login.
3. **Costo y esfuerzo:** las APIs de catálogo suelen ser gratis; las redes sociales pueden implicar revisión de app (semanas), verificación de negocio, costos variables (X) o restricciones de uso comercial (TikTok Research API, LinkedIn). Por eso las redes van **después** de precios, documentos y CMS.
4. **Decisión recomendada:** lanzar primero conectores de precios/catálogo, documentos y CMS; dejar redes propias y anuncios para una fase posterior con solicitud de acceso y presupuesto aprobados.

## 1. Monitoreo de precios

### 1.1 Dónde vive el precio por plataforma

| Plataforma                          | Fuente de precio                                                              | Qué se puede vigilar                                                                              | Límites / notas                                                                                                          |
| ----------------------------------- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| **Shopify**                         | Admin API (productos, variantes, inventario, colecciones, precios) + webhooks | `price`, `compare_at_price`, moneda, variante/SKU, disponibilidad, estado del producto, colección | Requiere app OAuth o custom app token con scopes de lectura; límites de API por tienda; precio de checkout no            |
| **WooCommerce / WordPress**         | WooCommerce REST API + webhooks; campos de WordPress                          | Precio, precio regular/oferta, stock, variantes, atributos, estado del producto                   | Consumer key/secret de solo lectura; el sitio debe ser HTTPS y público; plugins de precios dinámicos pueden quedar fuera |
| **Stripe**                          | API de productos/precios/planes, payment links; webhooks                      | Precio unitario, moneda, intervalo (mes/año), producto/plan activo, importe de payment link       | OAuth/API key de solo lectura; Stripe tiene MCP oficial; no ve impuestos/descuentos de checkout final                    |
| **Google Sheets / Excel**           | Sheets API (rango) / Microsoft Graph (tabla de Excel)                         | Celdas o rango de lista de precios, tabla por producto                                            | El formato de la hoja es responsabilidad del cliente; celdas volátiles (fecha/hora) deben excluirse                      |
| **Notion / Airtable**               | API de bases de datos (página o base)                                         | Propiedades de precio, moneda, estado, stock                                                      | Se monitorea la base de datos acordada, no toda la obra; cambios de esquema pueden requerir reconfigurar el monitor      |
| **Wix / Squarespace / Webflow**     | APIs de comercio/CMS (según cobertura)                                        | Productos y precios publicados, variantes, páginas de producto                                    | Verificar cobertura real de la API antes de prometer; Squarespace se concentra en Commerce APIs                          |
| **PayPal / Square**                 | APIs de catálogo/órdenes/pagos                                                | Productos, planes, payment links                                                                  | Revisar permisos y disponibilidad por país; más complejo que Stripe                                                      |
| **Página pública**                  | HTML actual (sin conector)                                                    | Precio visible en una URL pública renderizada en servidor                                         | No funciona si la página carga por JS, requiere login o personaliza por región/cookie                                    |
| **Amazon / marketplaces**           | **No incluido**                                                               | —                                                                                                 | APIs restringidas, anti-bot y fuera del alcance; no prometer                                                             |
| **Checkout / precio personalizado** | **No disponible**                                                             | —                                                                                                 | El precio final puede variar por cupón, envío, impuesto, país, usuario, test A/B o sesión; queda fuera                   |

### 1.2 Qué significa “monitorear precios” en AlertLark

- El adaptador lee el recurso (producto, variante, rango de hoja, plan de Stripe) y produce un **snapshot canónico** con solo los campos elegidos: p. ej. `sku=ABC-1`, `variant=Blue/M`, `price=49.00 USD`, `compare_at=59.00 USD`, `available=true`.
- El pipeline existente compara ese snapshot contra el baseline. Si hay cambio, crea un **candidate** y **re-chequea** vía API antes de alertar. Si el precio vuelve al valor anterior, el candidato queda `transient` sin evento.
- El evento incluye diff legible (precio anterior → nuevo), enlace canónico y Evidence Report. Las reglas de Noise Guard permiten ignorar fluctuaciones de campos que no importan (p. ej. un timestamp de sincronización).
- **Fase futura (no aprobada):** reglas de umbral/condición (`price < 40`, `stock = 0`, `variación > 10%`). Requieren un motor de reglas distinto del diff verificado y definición de planes.

### 1.3 Normalización y ruido

| Regla propuesta                                       | Por qué                                                        |
| ----------------------------------------------------- | -------------------------------------------------------------- |
| Importes en unidad menor (centavos) + moneda ISO      | Evita `49.0` vs `49.00` y compara correctamente                |
| Orden estable de variantes/SKU                        | Evita alertas por reordenamiento de la respuesta de la API     |
| Incluir solo campos seleccionados                     | Reduce ruido y PII; el usuario elige precio, stock y estado    |
| Ignorar `updated_at`, `etag`, IDs de request          | Cambian en cada lectura sin cambio real                        |
| Tratar `null` vs `0` y “no disponible” explícitamente | Evita falsos cambios por campos ausentes                       |
| Re-chequeo por API con el mismo selector              | Confirma que el cambio persiste y no es un cache/bola de nieve |
| Límite de 200 KB de snapshot normalizado              | Mantiene costo D1/Workers acotado y evita listados enormes     |

### 1.4 Frecuencia, cuotas y costo

- Un monitor conectado hace al menos un fetch por intervalo; cuando detecta cambio candidato, hace **re-chequeos** adicionales (hasta 3). Eso multiplica llamadas a la API del proveedor.
- Los límites del plan actual (Free 1 monitor activo total/360 min — actualizado el 2026-12-28, antes 2 monitores; Starter 15/60 min; Pro 60/15 min) se aplican también a monitores conectados; si un proveedor exige un mínimo mayor, se usa `max(plan, proveedor)`.
- Webhooks del proveedor (Shopify, Stripe, WooCommerce) pueden avisar de cambios para reducir polling, pero no sustituyen la verificación; su planificación es posterior.
- Para mantener $0: cachear respuestas por recurso dentro de un ciclo, evitar listar catálogos completos por monitor (leer producto/variante específico), acotar tamaño y usar `ETag`/`updated_at` del proveedor cuando exista.
- Shopify/WooCommerce pueden tener tiendas con muchos productos; el selector debe guardar `product_id`/`variant_id` o rango de hoja, no “todo el catálogo” en el primer release.

### 1.5 Recomendación de lanzamiento para precios

| Fase               | Adaptadores                                                                                                | Motivo                                                                               |
| ------------------ | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| **Primer piloto**  | Google Sheets/Docs (rangos), Shopify (producto/variante), WooCommerce (producto), Stripe (producto/precio) | Alto uso, APIs estables, precio estructurado y valor directo para ecommerce/agencias |
| **Segundo bloque** | Notion/Airtable, Wix/Squarespace/Webflow (si su API lo cubre), Excel/SharePoint                            | Amplía cobertura con clientes que no usan Shopify/WooCommerce                        |
| **Fase posterior** | QuickBooks/Xero/FreshBooks, PayPal/Square, marketplaces (solo si hay API oficial viable)                   | Más permisos, datos financieros sensibles o APIs restringidas                        |

## 2. Redes sociales

### 2.1 La distinción clave

| Escenario                                                           | ¿Se puede?                                                       | Qué requiere                                                                                                |
| ------------------------------------------------------------------- | ---------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| **Cuenta propia o gestionada por la agencia** con su consentimiento | Sí, según plataforma y permisos                                  | OAuth de la cuenta, app registrada/revisada, scopes de lectura; para publicar no se requiere (solo lectura) |
| **Cuenta de un cliente** gestionada por la agencia                  | Sí, si la agencia tiene acceso o el cliente autoriza a AlertLark | Consentimiento del titular; permisos de negocio/página; revisión de app si se sirve a terceros              |
| **Perfil público de competidor o influencer**                       | **No garantizado**                                               | APIs oficiales limitadas o inexistentes, requisitos de negocio, cuotas y términos de servicio               |
| **Scraping con login o navegador headless**                         | **No** en el MVP                                                 | Fuera de stack y presupuesto, frágil y con alto riesgo de términos de servicio                              |
| **Mensajes privados (DMs) / comentarios sensibles**                 | **No** en el alcance inicial                                     | PII y permisos especiales; no es el caso de uso de monitoreo de cambios públicos                            |

### 2.2 Plataformas: requisitos, costos y veredicto

| Plataforma                              | API / login                                                                                  | Permisos de lectura relevantes                                                                                                                               | Requisitos para servir a terceros                                                                                                     | Costo / cuotas                                                                                                                                  | Qué se podría monitorear                                                               | Veredicto                                                             |
| --------------------------------------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| **Facebook Pages**                      | Graph API con Facebook Login for Business                                                    | `pages_read_engagement`, `pages_show_list`; según caso `instagram_basic`                                                                                     | App Review para Advanced Access si se sirve a empresas que no se poseen/gestionan; verificación de negocio y política de privacidad   | Límites de llamadas por app/página; revisión puede tardar semanas                                                                               | Nombre, descripción, posts públicos de páginas autorizadas, enlaces/CTA                | Viable con revisión; fase posterior                                   |
| **Instagram (cuenta profesional)**      | Instagram API con Instagram Login o Unified Login (Facebook Login for Business)              | `instagram_business_basic`, `instagram_business_manage_insights`; en Facebook Login: `instagram_basic`, `instagram_manage_insights`, `pages_read_engagement` | App Review para Advanced Access al servir cuentas que no se poseen/gestionan; cuenta profesional vinculada; configuración de webhooks | Límites de API por cuenta/app; revisión de app                                                                                                  | Bio, enlaces, publicaciones, métricas básicas e insights de cuenta autorizada          | Viable con revisión; fase posterior                                   |
| **X (Twitter)**                         | X API v2; OAuth 2.0 con PKCE                                                                 | `tweet.read`, `users.read`, `offline.access` (según endpoint)                                                                                                | Registro de app; planes pagos; términos de API                                                                                        | **Pay-per-usage:** lectura de posts ~$0.005 por recurso y usuarios ~$0.010; tope de 3M post reads/mes en pay-per-usage; Enterprise aparte       | Posts/perfil de la cuenta autorizada si se paga; búsqueda y cuota consumen rápido      | Posible para cuenta propia, pero **costo variable**; no prioridad     |
| **TikTok**                              | Login Kit + Display API; Research API solo investigadores; API for Business para anunciantes | `user.info.basic`, `video.list`                                                                                                                              | App con Login Kit y productos aprobados; el creador autoriza; Research API no aplica a agencias/comercial                             | Display API ~600 req/min por endpoint (según documentación/terceros); sin costo público listado; revisión de app                                | Perfil y videos recientes de la cuenta que autoriza; no otros perfiles por Display API | Solo cuentas propias; fase posterior                                  |
| **LinkedIn**                            | LinkedIn Marketing API / Community Management API                                            | `r_organization_social`, `r_ads_reporting`, etc. (según API)                                                                                                 | App asociada a una LinkedIn Company Page verificada por super admin; organización registrada, email corporativo, solicitud y vetting  | Acceso gratuito pero sujeto a aprobación; tiempos variables; restricciones de uso comercial                                                     | Publicaciones/métricas de Company Page y anuncios autorizados; no perfil personal      | Fase posterior; requiere entidad/empresa y revisión                   |
| **YouTube**                             | YouTube Data API v3; OAuth 2.0 o API key para datos públicos                                 | Lectura de canales, videos, playlists y comentarios; scopes `youtube.readonly` según operación                                                               | Proyecto Google Cloud; API habilitada; app OAuth verificada si accede a datos de usuario; compliance audit para más cuota             | **10,000 unidades/día** por proyecto por defecto; 100 `search.list`/día y 100 `videos.insert`/día en buckets propios; lecturas típicas 1 unidad | Título/descripción/estado de videos, playlists, metadatos de canal y comentarios       | La más accesible para lectura pública con cuota; limitada para escala |
| **Buffer / Hootsuite / Later / Sprout** | APIs de gestión social (OAuth)                                                               | Según API de cada herramienta (posts, perfiles, calendario)                                                                                                  | Contrato/plan y aprobación del proveedor; cobertura variable                                                                          | Varía por plan; no todas exponen API pública completa                                                                                           | Posts programados y estados de cuentas gestionadas                                     | Solo si los pilotos lo piden; verificar cobertura                     |
| **Threads / Pinterest / otras**         | APIs oficiales en evolución                                                                  | Verificar documentación vigente                                                                                                                              | Puede requerir revisión de app/negocio                                                                                                | No investigado a fondo en esta ronda                                                                                                            | —                                                                                      | No prometer hasta verificar                                           |

### 2.3 Requisitos de App Review que afectan el timeline

- **Meta (Facebook/Instagram):** la revisión de permisos con **Advanced Access** es obligatoria cuando la app sirve a empresas que el desarrollador no posee ni gestiona. Para una app usada solo por el negocio propio o cuentas que gestiona, puede bastar acceso estándar, pero AlertLark es multi-cliente ⇒ planificar revisión, política de privacidad, dominio verificado, screencasts y eliminación de datos.
- **LinkedIn:** el acceso a Community Management API está restringido a organizaciones legales registradas y requiere página de empresa verificada, email corporativo y formulario de acceso; puede haber rechazo o demoras.
- **TikTok:** solo la Display API para cuentas que autorizan; la Research API está reservada a académicos/instituciones sin fines de lucro y no es un camino comercial. La API for Business es para cuentas de anuncios, no para perfiles públicos generales.
- **X:** el modelo pagado por uso y el tope mensual hacen que monitorear competidores sea caro y difícil de presupuestar; para cuentas propias puede ser viable pero requiere control de gasto por cuenta.
- **YouTube:** la cuota gratuita es atractiva, pero 10,000 unidades/día por proyecto Google Cloud se comparte entre todos los clientes; `search.list` tiene solo 100 llamadas/día. Un modelo multi-tenant necesita medir y asignar cuota o pedir más con auditorías.

### 2.4 Qué se puede prometer (y qué no)

**Se puede prometer con APIs oficiales, solo lectura y consentimiento:**

- Cambios de **perfil/bio/enlaces** de cuentas autorizadas.
- Cambios de **publicaciones recientes** o metadatos de videos de la cuenta que autoriza (según API y permisos).
- Para **YouTube**, metadatos de canales/videos/playlists públicos sujeto a cuota; comentarios solo con permisos y sin PII innecesaria.
- Estado de **campañas/anuncios** si el anunciante autoriza y su API lo permite (fase posterior).

**No se promete:**

- Monitoreo de perfiles de competidores o influencers sin autorización; scraping; historias/DMs; conteos de seguidores en tiempo real.
- Publicación, respuestas o moderación (AlertLark es solo lectura en conectores).
- Cobertura uniforme entre plataformas: cada una tiene API, permisos y costos distintos.

### 2.5 Recomendación para redes sociales

1. **No incluirlas en el primer release de conectores.** Primero precios, documentos, wikis y CMS (valor directo, APIs estables, menor costo legal).
2. Cuando se apruebe la línea social, empezar por **YouTube** y **cuentas propias de Meta/Instagram** (con revisión de app), por tener casos claros de cuentas gestionadas.
3. **X y LinkedIn** solo con un cliente piloto que justifique costo/vetting; no prometer competidores.
4. **TikTok** solo cuentas propias vía Display API; no construir sobre Research API.
5. Incluir en el diseño: consentimiento explícito del titular, desconexión, eliminación de tokens, límites de gasto y documentación de términos por plataforma.
6. Cualquier nueva plataforma pasa por un checklist de acceso: documentación oficial, permisos, revisión, cuota/costo, términos de datos, soporte de webhooks y prueba de lectura.

## 3. Analítica y publicidad (nota operativa)

- **Google Analytics 4 / Search Console:** OAuth de Google con scopes de solo lectura; los datos no son en tiempo real (GA4 puede tardar horas; Search Console 1–3 días) y los snapshots deben comparar periodos cerrados para no alertar por variaciones normales. Útil para agencias SEO; fase posterior.
- **Google Ads / Meta Ads Manager / LinkedIn Ads:** APIs con revisión de aplicación, cuentas publicitarias autorizadas y datos comerciales sensibles. Se vigilan presupuesto, estado de campaña y URL final, no métricas que cambian cada minuto. Requiere decisión de producto y presupuesto; fase posterior.

## 4. Fuentes

Consultadas el 2026-12-25:

- [Cledara — market share e-signature](https://data.cledara.com/market-share/product/docusign)
- [Cledara — market share cloud storage](https://data.cledara.com/market-share/software/cloud-storage)
- [Meta for Developers — App Review for Instagram API](https://developers.facebook.com/documentation/instagram-platform/app-review)
- [Meta for Developers — Instagram Platform insights y permisos](https://developers.facebook.com/docs/instagram-api/guides/insights)
- [Meta for Developers — Instagram API with Instagram Login](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login)
- [X API — pricing pay-per-usage](https://docs.x.com/x-api/getting-started/pricing)
- [X API — rate limits](https://docs.x.com/x-api/fundamentals/rate-limits)
- [TikTok for Developers — Display API overview](https://developers.tiktok.com/docs/en/display-api-overview)
- [TikTok for Developers — Research Tools access and eligibility](https://developers.tiktok.com/products/research-api)
- [TikTok for Developers — Research API FAQ](https://developers.tiktok.com/docs/en/research-api-faq)
- [LinkedIn — Community Management App Review](https://learn.microsoft.com/en-us/linkedin/marketing/community-management-app-review)
- [LinkedIn — Quick Start / apply for API access](https://learn.microsoft.com/en-us/linkedin/marketing/quick-start)
- [LinkedIn — Increasing Access](https://learn.microsoft.com/en-us/linkedin/marketing/increasing-access)
- [YouTube Data API — Quota Calculator](https://developers.google.com/youtube/data/determine_quota_cost)
- [YouTube Data API — Quota and Compliance Audits](https://developers.google.com/youtube/data/guides/quota_and_compliance_audits)
- [YouTube Data API — Search: list](https://developers.google.com/youtube/v3/docs/search/list)
- [Leavsy — analítica en webs de pequeñas empresas, dic-2026](https://leavsy.com/research/small-business-website-analytics)
- [Shopify Admin API](https://shopify.dev/docs/api/admin) · [WooCommerce REST API](https://woocommerce.github.io/woocommerce-rest-api-docs/) · [Stripe API](https://docs.stripe.com/api)
- [Google Sheets API](https://developers.google.com/sheets/api) · [Google Drive API scopes](https://developers.google.com/drive/api/guides/api-specific-auth) · [Microsoft Graph permissions](https://learn.microsoft.com/en-us/graph/permissions-reference)

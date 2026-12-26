# AlertLark — Backlog de conectores de aplicaciones (propuesta)

**Fecha:** 2026-12-25
**Estado:** Borrador de planificación. Decisiones del fundador registradas el 2026-12-25 (gate CN-0.1 parcialmente resuelto): proveedores prioritarios, solo lectura, roles, conector custom desde inicio, conectados en Starter/Pro, redes/ads con APIs oficiales gratuitas, MCP aprobado, presupuesto $0, umbrales condicionales. **No se crearon issues ni se modificó código/configuración.**
**Referencias:** [Discovery](alertlark-connectors-discovery.md) · [Especificación técnica](../specs/alertlark-connectors-implementation-spec.md) · [Apps 2026](../research/alertlark-connectors-apps-2026.md) · [Opciones de monitoreo](../research/alertlark-monitoring-use-cases-2026.md) · [Precios y redes](../research/alertlark-connectors-pricing-social-2026.md) · [Plan de completitud](alertlark-completeness-plan.md) · [MEMORY](../../blueprint/MEMORY.md)

## Cómo leer este backlog

- Los puntos usan escala powers-of-two (`1, 2, 4, 8, 16`) como el plan de completitud; `1 punto ≈ 1 día` de implementación en un carril, sin contar esperas de revisión de apps de terceros.
- **No todo entra en el primer release.** La columna “Prioridad” distingue `P0` (núcleo y pilotos), `P1` (alto valor para agencias), `P2` (segunda ola), `P3` (condicional/aprobación) y `Gate` (decisión del fundador).
- Cada tarea tiene criterio de aceptación; una tarea no se cierra sin tests, auditoría sin secretos y actualización de documentos cuando cambie una decisión.
- La estimación es preliminar; se recalcula al convertir cada bloque en issue de GitHub. **Nada de esto crea issues todavía.**
- Dependencias con el plan vigente: `#1` pago real (no bloquea conectores técnicos, pero sí el lanzamiento cobrable), `#2` email/outbox (bloquea notificaciones por email de conexión degradada), `#3` watchdog/métricas, `#10` alertas proactivas (puede avisar `needs_reauth`), `#12` escala/presupuesto.

## Resumen de epics

| Epic | Nombre                                     | Puntos  | Prioridad | Depende de           |
| ---- | ------------------------------------------ | ------- | --------- | -------------------- |
| E0   | Decisiones y gates                         | 0       | Gate      | Fundador             |
| E1   | Núcleo de conexiones (vault, OAuth, UI)    | 26      | P0        | E0                   |
| E2   | Framework de monitores conectados          | 32      | P0        | E1                   |
| E3   | Seguridad, privacidad, legal y operaciones | 18      | P0        | E1/E2                |
| E4   | Adaptadores prioritarios                   | 80      | P0/P1     | E2                   |
| E5   | Conector personalizado (app propia)        | 20      | P1        | E2, E3               |
| E6   | Segunda ola de adaptadores                 | 52      | P2        | E2, E3               |
| E7   | Redes sociales propias y publicidad        | 64      | P3        | E0, E3, app reviews  |
| E8   | Precios y reglas de valor                  | 16      | P1/P3     | E2, E4               |
| E9   | Cliente MCP (condicionado)                 | 16      | P3        | Aprobación explícita |
| E10  | Observabilidad, escala y documentación     | 12      | P1/P2     | E1/E2, #12           |
|      | **Total preliminar**                       | **336** |           |                      |

> **Lectura realista:** P0 (E0–E3 + primeros adaptadores de E4) ≈ 70–100 puntos; el resto es hoja de ruta condicionada a pilotos, revisión de apps y presupuesto. No empezar E7/E9 sin aprobación.

## E0 — Decisiones y gates (0 puntos)

| ID     | Tarea                                                                                                                                             | Criterio de aceptación                                                                                                                                                                                                                                                    | Pts | Prioridad | Depende |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --- | --------- | ------- |
| CN-0.1 | Confirmar alcance y proveedores prioritarios (3–5), quién autoriza (agencia/cliente), solo lectura, planes/límites, custom, MCP, redes y umbrales | **Parcialmente resuelto 2026-12-25:** proveedores, roles, solo lectura, custom, MCP, redes, presupuesto y umbrales condicionales definidos en `MEMORY.md`. Límites por plan propuestos (opción media) pendientes de ajuste fino. Issues solo después de aprobación final. | 0   | Gate      | —       |

## E1 — Núcleo de conexiones (26 puntos)

| ID     | Tarea                                                                                                                               | Criterio de aceptación                                                                                                                      | Pts | Prioridad | Depende        |
| ------ | ----------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | --- | --------- | -------------- |
| CN-1.1 | Migración `0006_connectors.sql`: `connections`, `oauth_connection_states`, `connector_usage_daily`, columnas/triggers de `monitors` | Migración aplicada en local sobre copia con datos; triggers de invariantes y FK probados; backup/rollback documentado; sin pérdida de filas | 4   | P0        | CN-0.1         |
| CN-1.2 | `crypto.ts`: AES-256-GCM, AAD, sellado, descifrado, rotación de clave, redacción de logs                                            | Tests de roundtrip, manipulación, AAD incorrecto, clave rotada/ausente, redacción; ninguna clave/token en logs o fixtures                   | 4   | P0        | CN-1.1         |
| CN-1.3 | Registro de proveedores, flags (`CONNECTORS_*`), allowlist y Env                                                                    | Proveedores declarativos con metadata; flag apagado por default; pruebas de proveedor deshabilitado                                         | 2   | P0        | CN-1.1         |
| CN-1.4 | OAuth base: `state`/PKCE, callback, intercambio, refresh, revocación                                                                | Flujo completo con proveedor fake; state de un solo uso/vencido/mismatch; PKCE; scopes; errores; callback duplicado rechazado               | 8   | P0        | CN-1.2, CN-1.3 |
| CN-1.5 | Servicio de conexiones: CRUD, estados, auditoría, límites, reconexión/desconexión                                                   | Aislamiento por `user_id`; tokens nunca en respuestas; auditoría de acciones; transiciones de estado probadas                               | 4   | P0        | CN-1.4         |
| CN-1.6 | UI `/app/connections`, `/app/connections/new`, formularios custom y mensajes de estado                                              | Listar/conectar/desconectar/reconectar con confirmación; accesible (labels, foco, errores); sin tokens en HTML; responsive                  | 4   | P0        | CN-1.5         |

## E2 — Framework de monitores conectados (32 puntos)

| ID     | Tarea                                                                                                                | Criterio de aceptación                                                                                                              | Pts | Prioridad | Depende        |
| ------ | -------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | --- | --------- | -------------- |
| CN-2.1 | Extender validación, creación y API de monitores con `source_type`, `connection_id`, `source_config`, `source_label` | Zod estricto; rechaza conexión ajena/inactiva; límites de plan; `web_html` sigue funcionando; API compatible                        | 4   | P0        | CN-1.5         |
| CN-2.2 | `sources.ts` + scheduler/checker para `connected_app`; refresh proactivo y bloqueo de refresh concurrente            | Check conectado usa adaptador; baseline/candidato/verificación reutilizan pipeline; no doble refresh; tests de concurrencia         | 8   | P0        | CN-2.1         |
| CN-2.3 | Mapeo de errores a salud y eventos (`monitor.degraded`/`recovered`)                                                  | Token revocado/scope ⇒ degraded inmediato y motivo; 429/5xx ⇒ tras 2 fallos; recuperación emite recovered; no avanza baseline       | 4   | P0        | CN-2.2         |
| CN-2.4 | Webhooks, API de eventos y Evidence Report con metadata de fuente                                                    | Campos aditivos `source_type`/`source`; envelope compatible; sin tokens/PII; reportes congelados y tests de no regresión            | 4   | P0        | CN-2.3         |
| CN-2.5 | UI de creación de monitor conectado: selector de recursos, campos, rango, confirmación                               | Permite listar recursos paginados, elegir recurso, campos permitidos, validar y crear monitor; estados vacíos/error accesibles      | 4   | P0        | CN-1.6, CN-2.1 |
| CN-2.6 | Verificación de candidatos conectados, Noise Guard sobre snapshots canónicos y pruebas de pipeline                   | Cambio confirmado/transient/superseded/expired; reglas aplican al texto canónico; fallo auth no pierde candidato ni avanza baseline | 4   | P0        | CN-2.2, CN-2.3 |
| CN-2.7 | API REST `/connections`, `/connections/:id/resources`, `/connections/:id/usage`; tests IDOR                          | API keys del dueño; filtros por `user_id`; segunda cuenta no accede; respuestas sin secretos; rate limit básico                     | 4   | P0        | CN-1.5, CN-2.1 |

## E3 — Seguridad, privacidad, legal y operaciones (18 puntos)

| ID     | Tarea                                                                                                    | Criterio de aceptación                                                                                                                 | Pts | Prioridad | Depende        |
| ------ | -------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | --- | --------- | -------------- |
| CN-3.1 | Endurecimiento: SSRF en custom/MCP/webhooks, XSS en snapshots/reportes, redacción de logs, open redirect | Tests adversariales (localhost/IP privada/redirect/URL con credenciales, XSS, state/return_to); logs revisados sin tokens              | 4   | P0        | CN-2.2         |
| CN-3.2 | Límites por plan, presupuesto diario opcional, feature flags y beta allowlist                            | `plans.ts` (si se aprueba) sin regresiones; flags apagan la línea; límites devuelven error claro; prueba de presupuesto por conexión   | 4   | P0        | CN-2.2         |
| CN-3.3 | Desconexión, eliminación de cuenta, purga de tokens/conexiones y auditoría                               | Tokens borrados al desconectar; monitores pausados; eliminación de cuenta purga conexiones; auditoría sin secretos; backup documentado | 4   | P0        | CN-1.5         |
| CN-3.4 | Actualizar términos, privacidad, soporte y documentación pública del conector custom                     | Textos revisados por fundador; mencionan proveedores, datos, retención, revocación y contacto `sopothlark@gmail.com` cuando se aplique | 4   | P0        | CN-0.1         |
| CN-3.5 | Runbooks: rotación de clave de tokens, incidente de fuga, incidente de proveedor, rollback de flags      | Runbooks en `phase4/` o carpeta acordada; simulacro local de rotación y flag off                                                       | 2   | P0        | CN-3.2, CN-3.3 |

## E4 — Adaptadores prioritarios (80 puntos)

| ID     | Tarea                                                                                                | Criterio de aceptación                                                                                                               | Pts | Prioridad | Depende |
| ------ | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | --- | --------- | ------- |
| CN-4.1 | Adaptador **Google Workspace** (Sheets, Docs, Drive con Picker/scope mínimo)                         | Lista hojas/Docs/archivos autorizados; snapshot determinista de rango/Docs; tests de fixtures; app verificada/test users documentado | 16  | P0        | E2, E3  |
| CN-4.2 | Adaptador **Shopify** (producto/variante/colección; OAuth o custom token)                            | Validación HMAC/state/shop; snapshot de precio/stock/SKU; tests 429/401; scopes read-only; guía de conexión                          | 8   | P0        | E2, E3  |
| CN-4.3 | Adaptador **WordPress + WooCommerce** (Application Password/WooCommerce keys; producto/post)         | Valida sitio HTTPS/público; snapshot de producto/precio/stock y posts; credenciales cifradas; revocación; tests SSRF                 | 8   | P0        | E2, E3  |
| CN-4.4 | Adaptador **Notion** (página/base de datos; OAuth; MCP no incluido)                                  | Lista páginas/bases compartidas; snapshot de página/filas; paginación y 429 respetados; token de larga duración; tests de fixtures   | 8   | P0        | E2, E3  |
| CN-4.5 | Adaptador **Stripe** (productos/precios/planes/payment links; solo lectura, sin datos de pago)       | OAuth/restricted key; snapshot de precio/moneda/intervalo; nunca lee customers/cards; tests de fixtures y scopes                     | 8   | P0        | E2, E3  |
| CN-4.6 | Adaptador **HubSpot** (formularios, landings, deals/campos seleccionados)                            | Scopes read-only verificados; snapshot de campos sin PII de contactos; refresh de token; límites; tests                              | 8   | P1        | E2, E3  |
| CN-4.7 | Adaptador **Atlassian Jira + Confluence** (JQL acotado, issues, páginas)                             | OAuth con `cloud_id`; JQL acotado y paginado; snapshot de issue/página; tests de campos y 403/401                                    | 8   | P1        | E2, E3  |
| CN-4.8 | Adaptador **Microsoft 365** (OneDrive/SharePoint, Excel, listas; sin Outlook/Teams salvo aprobación) | Graph OAuth/consent; snapshot de archivo/rango/lista; refresh; tests de permisos; documentación de consentimiento admin              | 16  | P1        | E2, E3  |

## E5 — Conector personalizado (20 puntos)

| ID     | Tarea                                                                                         | Criterio de aceptación                                                                                                                       | Pts | Prioridad | Depende |
| ------ | --------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | --- | --------- | ------- |
| CN-5.1 | Conector custom API token (endpoint GET, bearer/header, JSONPath/campos, UI y docs)           | URL HTTPS validada SSRF; token cifrado y no devuelto; snapshot de campos/JSONPath; errores accionables; tests adversariales; página de ayuda | 8   | P1        | E2, E3  |
| CN-5.2 | Conector custom OAuth 2.0 (credenciales de la app del cliente, PKCE, endpoints configurables) | State/PKCE; client secret cifrado; redirect URI fija; scopes de lectura; reconexión; tests de callback y aislamiento                         | 8   | P1        | CN-5.1  |
| CN-5.3 | Entrada por webhook firmado del cliente + re-chequeo por API                                  | Valida HMAC/timestamp/replay; deduplica; encola check del monitor; no alerta sin snapshot verificado; tests                                  | 4   | P2        | CN-5.1  |

## E6 — Segunda ola de adaptadores (52 puntos)

| ID     | Tarea                                                                                                     | Criterio de aceptación                                                                                | Pts | Prioridad | Depende |
| ------ | --------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | --- | --------- | ------- |
| CN-6.1 | Adaptador **Canva** (diseños, carpetas, brand kits)                                                       | OAuth y scopes verificados; lista recursos; snapshot de metadatos; sin renderizado; tests             | 8   | P2        | E2, E3  |
| CN-6.2 | Adaptador **DocuSign** (o PandaDoc/Dropbox Sign según demanda): plantillas y estado de envelopes          | S solo metadatos; sin descargar contratos; snapshot determinista; permisos revisados; tests           | 8   | P2        | E2, E3  |
| CN-6.3 | Adaptador **Dropbox/Box** (archivos, carpetas, metadatos/versiones)                                       | OAuth; listado acotado; metadatos estables; sin descargar binarios; tests de paginación               | 8   | P2        | E2, E3  |
| CN-6.4 | Adaptador **Google Analytics 4 / Search Console** (reportes de periodo cerrado)                           | OAuth; reportes comparables; sin alertar métricas volátiles minuto a minuto; cuotas respetadas; tests | 8   | P2        | E2, E3  |
| CN-6.5 | Adaptador **Pipedrive/Attio** (deals/campos seleccionados)                                                | OAuth/API key; campos sin PII de contactos; snapshot y tests; documentación de scopes                 | 4   | P2        | E2, E3  |
| CN-6.6 | Adaptador **GoHighLevel** (embudos, formularios, calendarios/pipelines)                                   | OAuth/API verificado; selector de subcuenta; snapshot de campos; tests                                | 4   | P2        | E2, E3  |
| CN-6.7 | Adaptadores contables **QuickBooks/Xero/FreshBooks** (listas de precios, presupuestos/facturas metadatos) | Solo lectura; datos financieros cifrados/aislados; sin PII innecesaria; revisión de términos; tests   | 8   | P3        | E2, E3  |
| CN-6.8 | Adaptador **Teamwork** (proyectos/tareas)                                                                 | OAuth/API; campos estables; tests de paginación y ruido                                               | 4   | P3        | E2, E3  |

## E7 — Redes sociales propias y publicidad (64 puntos; aprobado 2026-12-25, solo con APIs oficiales y gratuitas)

| ID     | Tarea                                                                                                                     | Criterio de aceptación                                                                                                     | Pts | Prioridad | Depende |
| ------ | ------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | --- | --------- | ------- |
| CN-7.1 | Registro/verificación de apps y cumplimiento: Meta, X, TikTok, LinkedIn, YouTube, Google; política de datos y eliminación | Apps creadas con redirect URI; política de privacidad/eliminación publicada; scopes mínimos; presupuestos/costos aprobados | 8   | P3        | CN-0.1  |
| CN-7.2 | Adaptador **Facebook Pages + Instagram profesional** (solo cuentas autorizadas)                                           | App Review aprobada si aplica; OAuth y permisos; snapshot de perfil/posts autorizados; sin DMs; tests y límites            | 16  | P3        | CN-7.1  |
| CN-7.3 | Adaptador **YouTube Data API** (canal/videos/playlists/comentarios; cuota)                                                | OAuth/API key; cuota monitoreada (10k unidades/día, 100 search/día); snapshot de metadatos; backoff; tests                 | 8   | P3        | CN-7.1  |
| CN-7.4 | Adaptador **X API** (cuenta propia; OAuth 2.0 PKCE; presupuesto pay-per-use)                                              | Control de gasto por conexión; respeto de límites; snapshot de perfil/posts; deshabilitado si no hay presupuesto           | 8   | P3        | CN-7.1  |
| CN-7.5 | Adaptador **TikTok Display API** (cuenta propia autorizada; sin Research API)                                             | Login Kit/Display API aprobado; scopes `user.info.basic`/`video.list`; snapshot de perfil/videos; tests                    | 8   | P3        | CN-7.1  |
| CN-7.6 | Adaptador **LinkedIn Company Page** (solo tras vetting de organización)                                                   | Organización verificada y acceso aprobado; solo páginas autorizadas; snapshot de posts/métricas; tests                     | 8   | P3        | CN-7.1  |
| CN-7.7 | Adaptadores **Google Ads / Meta Ads Manager** (presupuesto, estado, anuncios/URL final)                                   | Acceso aprobado; solo lectura; datos sensibles aislados; sin métricas volátiles; tests                                     | 8   | P3        | CN-7.1  |

## E8 — Precios y reglas de valor (16 puntos)

| ID     | Tarea                                                                 | Criterio de aceptación                                                                                                     | Pts | Prioridad | Depende        |
| ------ | --------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | --- | --------- | -------------- |
| CN-8.1 | Normalización de precios/variantes/stock multi-proveedor y fixtures   | Importes en centavos + moneda; orden estable; casos Shopify/WooCommerce/Sheets/Stripe; cambios de formato no generan ruido | 4   | P1        | CN-4.1–CN-4.5  |
| CN-8.2 | Plantillas/selector de campos de precio, stock y planes en UI/API     | Usuario elige campos permitidos y ve ejemplo de snapshot; validación rechaza campos prohibidos/PII; ayuda visible          | 4   | P1        | CN-2.5, CN-8.1 |
| CN-8.3 | Motor de umbrales/condiciones (`price < X`, `stock = 0`, variación %) | **Condicional por adaptador/regla** (donde la app lo soporte); diseño aprobado por fundador; no global.                    | 8   | P3        | CN-0.1, CN-8.1 |

## E9 — Cliente MCP (16 puntos; aprobado 2026-12-25 como protocolo de acceso, no IA/LLM)

| ID     | Tarea                                                                                                                             | Criterio de aceptación                                                                                         | Pts | Prioridad | Depende        |
| ------ | --------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- | --- | --------- | -------------- |
| CN-9.1 | Decisión explícita y actualización de `AGENTS.md`/`blueprint/MEMORY.md` para permitir MCP como acceso (no IA/LLM)                 | Decisión registrada; alcance y riesgos definidos; aprobación del fundador                                      | 0   | Gate      | CN-0.1         |
| CN-9.2 | Cliente MCP remoto: OAuth 2.1/DCR/CIMD o bearer, allowlist de servidores, solo herramientas de lectura, normalización y seguridad | Solo servidores permitidos; tools read-only; timeout/SSRF; snapshot canónico; tests con servidor fake; sin LLM | 16  | P3        | CN-9.1, E2, E3 |

## E10 — Observabilidad, escala y documentación (12 puntos)

| ID      | Tarea                                                                             | Criterio de aceptación                                                                                                                  | Pts | Prioridad | Depende |
| ------- | --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | --- | --------- | ------- |
| CN-10.1 | `connector_usage_daily`, métricas/logs por proveedor y vista admin agregada       | Llamadas/errores/429/bytes por día; logs sin tokens/contenido; vista admin de solo lectura; tests de agregación                         | 4   | P1        | E2      |
| CN-10.2 | Evaluación de escala/colas y presupuesto (enlaza #12)                             | Medición con monitores conectados simulados; decisión de Workers Paid/Queues solo con ingresos/aprobación; sin costo nuevo por defecto  | 4   | P2        | #12     |
| CN-10.3 | Documentación de ayuda, changelog, landing/precios y guía “conecta tu app propia” | Páginas públicas actualizadas con alcance real, límites, requisitos del conector custom y soporte `sopothlark@gmail.com` cuando aplique | 4   | P1        | E3      |

## Orden recomendado de ejecución (carriles)

```mermaid
flowchart LR
  D[CN-0.1 Decisiones] --> E1[E1 Núcleo 26]
  E1 --> E2[E2 Monitores 32]
  E2 --> E3[E3 Seguridad/legal 18]
  E2 --> P1[CN-4.1 Google 16\nCN-4.2 Shopify 8\nCN-4.3 Woo 8]
  P1 --> P2[CN-4.4 Notion 8\nCN-4.5 Stripe 8]
  P2 --> P3[CN-4.6 HubSpot 8\nCN-4.7 Jira 8\nCN-4.8 M365 16]
  E3 --> C[E5 Custom 20]
  P3 --> E6[E6 Segunda ola 52]
  E3 --> E8[E8 Precios 16]
  E3 --> E7[E7 Redes/Ads 64\ncon revisión de apps]
  E3 --> E9[E9 MCP 16\nsi se aprueba]
  E2 --> E10[E10 Observabilidad 12]
```

### Hitos propuestos

| Hito                            | Contenido                                                                | Puntos acumulados (aprox.) | Criterio de salida                                                                                                                             |
| ------------------------------- | ------------------------------------------------------------------------ | -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| **H1 — Núcleo interno**         | E1 + E2 + E3 base                                                        | 76                         | OAuth fake, vault cifrado, conexión y monitor de prueba con proveedor fake; `/app/connections` funcional; flag off por defecto                 |
| **H2 — Pilotos de precio/docs** | CN-4.1 Google + CN-4.2 Shopify + CN-4.3 WooCommerce + E8.1/8.2           | 116                        | 3 adaptadores verificados en beta con cuentas de prueba; monitor conectado genera baseline, cambio verificado y evidencia; reconexión funciona |
| **H3 — Agencias SMB**           | CN-4.4 Notion + CN-4.5 Stripe + CN-4.6 HubSpot + CN-4.7 Jira + E5 custom | ~160                       | 5–6 adaptadores y conector custom; documentación pública; métricas de uso y costos                                                             |
| **H4 — Cobertura amplia**       | CN-4.8 Microsoft 365 + E6 segunda ola + E10                              | ~250                       | Adaptadores de nicho según demanda; observabilidad y runbooks listos                                                                           |
| **H5 — Condicional**            | E7 redes/ads + E9 MCP + CN-8.3 umbrales                                  | ~336                       | Solo con aprobación explícita, revisión de apps, presupuesto y capacidad operativa                                                             |

## Mapeo a issues existentes (#1–#12)

| Issue existente        | Relación con conectores                                                                 |
| ---------------------- | --------------------------------------------------------------------------------------- |
| #1 Pago real           | No bloquea desarrollo técnico; sí el lanzamiento cobrable y la activación de pagos      |
| #2 Email/outbox        | Necesario para avisos de `needs_reauth` por email y reportes; no bloquea el flujo OAuth |
| #3 Watchdog            | Puede monitorear fallos de conectores y health del Worker                               |
| #4 Filtros/exportación | Útil para listar conexiones/monitores conectados y exportar evidencia                   |
| #5 JSON/JSONPath       | Complementa la extracción de campos del conector custom y JSON de APIs                  |
| #6 Branding/PDF        | Evidence Reports conectados deben respetar marca y PDF futuros                          |
| #7 Noise Guard global  | Reglas reutilizables entre monitores conectados                                         |
| #9 Canales de salida   | Slack/email/Telegram son salida; no confundir con conectores de entrada                 |
| #10 Alertas proactivas | Avisos de conexión expirada/revocada y checks degradados                                |
| #11 Reportes mensuales | Puede incluir cambios de monitores conectados                                           |
| #12 Cola/escala        | Los checks conectados aumentan llamadas externas/escrituras D1; medir antes de escalar  |

## Estimación y riesgos del backlog

- **Total preliminar:** 336 puntos; P0 realista (E0–E3 + pilotos E4) ≈ 100–116 puntos; el resto está condicionado a pilotos, revisiones de apps y decisiones del fundador.
- **Revisiones de apps:** Meta, LinkedIn, Shopify y Google pueden tardar semanas y requerir empresa/dominio; no bloquean el núcleo ni los adaptadores de API key, pero sí E7 y algunos adaptadores E4/E6.
- **Costos variables:** X API pay-per-use, cuotas de YouTube y planes de proveedores pueden romper el $0; se requiere presupuesto aprobado antes de habilitarlos.
- **MCP:** no se inicia E9 sin decisión explícita que actualice `AGENTS.md`/`blueprint/MEMORY.md`; el resto de conectores no depende de MCP.
- **Reestimación:** al aprobar el alcance, convertir cada bloque en issues de GitHub con labels `connectors`, `security`, `documentation` (o los que el fundador elija) y reestimar con el equipo.

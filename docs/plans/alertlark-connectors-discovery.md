# AlertLark — Discovery de conectores de aplicaciones

**Fecha:** 2026-12-25
**Estado:** Discovery con decisiones del fundador registradas el 2026-12-25 (gate CN-0.1 parcialmente resuelto). Implementación WIP en rama `feat/connectors` (C2–C4), sin despliegue ni migración remota `0008`. Sin issues creados.
**Investigación base:** [Apps y webs más usadas por clientes (2026)](../research/alertlark-connectors-apps-2026.md)
**Investigación ampliada:** [Catálogo de opciones de monitoreo](../research/alertlark-monitoring-use-cases-2026.md) · [Precios, redes sociales y APIs](../research/alertlark-connectors-pricing-social-2026.md)
**Diseño y planificación propuestos:** [Especificación técnica](../specs/alertlark-connectors-implementation-spec.md) · [Backlog](../plans/alertlark-connectors-backlog.md)
**Plan vigente:** [Plan de completitud](alertlark-completeness-plan.md)

## 1. Objetivo

Convertir a AlertLark en una capa de **monitoreo verificado también sobre aplicaciones con login**, sin pedir contraseñas ni usar navegador headless, conectándose a los sistemas donde las agencias y sus clientes ya trabajan.

La idea aprobada en conversación es usar dos vías:

1. **SaaS con OAuth/API/MCP:** el cliente autoriza a AlertLark con un clic y AlertLark lee el recurso en su nombre.
2. **App propia del cliente con OAuth/API/MCP:** la app del cliente expone un medio de acceso delegado o una API/MCP para AlertLark.

El flujo de confianza de AlertLark no cambia: el conector solo obtiene el snapshot; el pipeline existente sigue haciendo candidato de cambio, re-chequeo, `verified_change`, Noise Guard, salud y Evidence Reports.

## 2. Por qué ahora

- Los clientes de agencias ya trabajan en Google Workspace, Microsoft 365, WordPress/WooCommerce, Shopify, HubSpot, Notion, Jira/Confluence, Stripe y suites de gestión de proyectos.
- El producto actual solo monitorea URLs públicas con HTML. Deja fuera hojas de precios, wikis, catálogos, tableros, landings en edición y documentos internos que son los activos que más le importan al cliente.
- La lista priorizada y las fuentes están en [alertlark-connectors-apps-2026.md](../research/alertlark-connectors-apps-2026.md).
- El catálogo de qué se puede monitorear (precios/stock, documentos, CRM, proyectos, pagos, firmas, diseño, analítica, publicidad, redes, agenda, app propia y umbrales futuros) está en [alertlark-monitoring-use-cases-2026.md](../research/alertlark-monitoring-use-cases-2026.md).
- La investigación operativa de precios, redes sociales y límites de APIs está en [alertlark-connectors-pricing-social-2026.md](../research/alertlark-connectors-pricing-social-2026.md): solo APIs oficiales y cuentas propias/gestionadas; Meta requiere App Review, X cobra por uso, TikTok Research API no es comercial, YouTube tiene 10,000 unidades/día y 100 búsquedas/día, LinkedIn exige empresa verificada y vetting. No se promete monitoreo de perfiles públicos de competidores ni scraping con login.
- Apps ampliadas en la investigación: Canva, DocuSign/PandaDoc/Dropbox Sign, Dropbox/Box, Pipedrive/Attio, Teamwork, FreshBooks, Google Analytics 4/Search Console, Zoho Desk/Help Scout/Gorgias y FreshBooks; cada una con su entrada técnica y riesgos.
- No es lo mismo que el issue #9: #9 son canales de **salida** (Slack, Discord, Telegram, email). Los conectores de los que hablamos aquí son **fuentes de entrada**.

## 3. Flujo propuesto (sin aprobar)

```mermaid
flowchart LR
  A[Agencia] -->|1. Conectar app| B[AlertLark]
  B -->|2. Redirige con state + PKCE| C[Proveedor OAuth]
  C -->|3. Consentimiento del dueño| C
  C -->|4. Callback con código| B
  B -->|5. Guarda tokens cifrados| D[(D1)]
  B -->|6. Lista recursos| C
  A -->|7. Elige recurso y crea monitor| B
  B -->|8. Snapshot vía API o MCP| C
  B -->|9. Verificación, ruido y evidencia| D
```

## 4. Contrato funcional mínimo del conector (propuesta)

| Operación              | Responsabilidad                                                                                          |
| ---------------------- | -------------------------------------------------------------------------------------------------------- |
| `authorize`            | Iniciar OAuth 2.0 (Authorization Code + PKCE) o guardar API key/MCP; validar `state` y redirect URI      |
| `listResources`        | Listar recursos a los que el usuario dio acceso (hojas, documentos, productos, páginas, bases de datos)  |
| `getSnapshot`          | Leer el recurso seleccionado y devolver contenido normalizado + versión/hash/etag                        |
| `refresh` / `revoke`   | Refrescar tokens; revocar y borrar credenciales al desconectar o eliminar la cuenta                      |
| `subscribe` (opcional) | Registrar webhooks del proveedor cuando existan; si no, polling normal de AlertLark                      |
| `health`               | Mapear token expirado, permiso revocado, cuota o error de API a monitor `degraded` con motivo accionable |

Requisitos transversales propuestos:

- Tokens cifrados con AES-256-GCM y clave en secreto del Worker; nunca en D1 en claro, logs, respuestas API, HTML ni Evidence Reports.
- Scopes mínimos y solo lectura; consentimiento explícito y posibilidad de desconectar desde `/app`.
- Aislamiento por `user_id` y asignación a `client_label`/monitor; auditoría de conexión, refresco, revocación y errores.
- Validación SSRF en todas las llamadas salientes, incluidas URLs de MCP personalizado.
- Límites de uso por plan e intervalo; los checks conectados no deben romper el presupuesto $0 de Workers/D1.
- Si el proveedor no ofrece API para leer el recurso, no se promete esa integración.

## 5. Fases propuestas (borrador para discutir)

| Fase                                     | Alcance                                                                                                                                   | Candidatos                                                                                            |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| **F0. Decisiones**                       | Confirmar prioridad de proveedores, solo lectura, quién autoriza, MCP sí/no, planes donde aplica                                          | Fundador                                                                                              |
| **F1. Núcleo de conexiones**             | Modelo de conexiones OAuth, bóveda de tokens cifrada, callback con state/PKCE, refresh, revocación, auditoría y página `/app/connections` | —                                                                                                     |
| **F2. Framework de monitoreo conectado** | Nuevo origen de monitor (`web_html` vs `connected_app`), selector de recurso, snapshot canónico, mapeo de errores a `degraded`            | —                                                                                                     |
| **F3. Primeros adaptadores**             | Empezar por 2–3 de alto uso y lectura directa                                                                                             | Propuesta: Google Sheets/Docs/Drive, Notion y Shopify; luego HubSpot, Jira/Confluence y Microsoft 365 |
| **F4. Conector personalizado**           | UI y documentación para que un cliente con app propia conecte API REST/GraphQL con OAuth/token, MCP remoto o webhook                      | Requiere definir soporte y verificación                                                               |
| **F5. Cliente MCP**                      | Un solo cliente MCP para proveedores con servidor remoto oficial                                                                          | **Solo si el fundador aprueba MCP** y se actualiza `AGENTS.md`/`MEMORY.md`                            |
| **F6. Más proveedores**                  | Long tail según demanda de pilotos y clientes                                                                                             | Wix, Squarespace, Webflow, los PM restantes, Stripe, Zoho, etc.                                       |

La salida a Slack/Teams/email y a Zapier/Make/n8n sigue en el issue #9 y el webhook actual; no es necesario mezclarla con los adaptadores de entrada.

## 6. Relación con el plan vigente y los issues #1–#12

| Elemento existente                      | Relación                                                                                           |
| --------------------------------------- | -------------------------------------------------------------------------------------------------- |
| #2 Email transaccional y outbox         | No bloquea conectores OAuth; sí es necesario para el canal email y reportes mensuales              |
| #5 Monitores JSON y JSONPath            | Ayuda a normalizar snapshots de APIs; no es requisito para el primer conector                      |
| #9 Canales Slack/Discord/Telegram/email | Es salida; los conectores son una línea nueva de entrada                                           |
| #10 Alertas proactivas de salud y pagos | Puede cubrir avisos de conexión expirada/revocada                                                  |
| #11 Reportes mensuales programados      | Podría consumir datos y cambios de monitores conectados                                            |
| #12 Cola, lotes y guardrails de escala  | Los checks conectados añaden llamadas a APIs externas y escrituras en D1; hay que medir el impacto |

**Issues candidatos si se aprueba la línea (no creados todavía):**

1. Conexiones OAuth, bóveda de tokens cifrada y gestión en `/app/connections`.
2. Origen de monitor `connected_app`, selector de recursos y snapshot canónico.
3. Adaptador Google Workspace (Sheets/Docs/Drive) como primer piloto.
4. Adaptador Notion o Shopify (segundo piloto).
5. Adaptador HubSpot o Microsoft 365.
6. Conector personalizado OAuth/API/MCP y documentación para clientes.
7. Cliente MCP (condicionado a decisión).

El [backlog propuesto](alertlark-connectors-backlog.md) desglosa estos candidatos en 10 epics y tareas `CN-*` con puntos, dependencias y criterios de aceptación (incluye adaptadores prioritarios, segunda ola, redes sociales propias y publicidad). La [especificación técnica](../specs/alertlark-connectors-implementation-spec.md) detalla arquitectura, modelo de datos propuesto (`0008_connectors.sql`), cifrado AES-256-GCM, flujo OAuth/PKCE, contrato de adaptadores, integración con el checker, errores/salud, API/UI, seguridad, cuotas y pruebas. Implementación WIP en rama `feat/connectors`; no desplegada.

## 7. Riesgos y bloqueos

- **Verificación de apps OAuth:** Google, Microsoft, HubSpot, Slack y otros pueden exigir revisión de app, política de privacidad, dominio propio y consentimiento del administrador; los scopes sensibles suelen limitar usuarios mientras la app no está verificada. Verificar requisitos por proveedor antes de comprometer fechas.
- **MCP choca con la exclusión vigente:** `AGENTS.md` y `blueprint/MEMORY.md` dicen “sin MCP” en el MVP. Usarlo como protocolo de acceso requiere cambiar esa decisión, aunque no se use IA/LLM.
- **Privacidad y multi-tenant:** una conexión puede ser de la agencia pero acceder a datos del cliente final; hay que definir consentimiento, titularidad, desconexión y auditoría. Evitar PII innecesaria en logs y reportes.
- **Costo y cuotas:** OAuth y la mayoría de APIs son gratuitos, pero cada snapshot conectado consume checks, escrituras D1 y cuota del proveedor; validar que el tope de planes y el presupuesto $0 sigan siendo sostenibles.
- **Soporte del conector personalizado:** cada app propia es distinta; conviene un contrato simple (OAuth/API key/MCP + webhook) y documentación clara antes de prometer integraciones a medida.
- **Términos de servicio:** cada proveedor regula el acceso por API y el almacenamiento de datos; revisar antes de lanzar cada adaptador.
- **No hay ranking único de uso:** la prioridad final debe combinar datos de esta investigación con entrevistas/pilotos reales.

## 8. Decisiones del fundador (registradas 2026-12-25)

1. Proveedores prioritarios: **Google Sheets/Docs/Drive, Notion, Shopify, HubSpot y Jira/Confluence**.
2. Autorización: **ambos con roles distintos** (agencia y cliente final).
3. **Solo lectura** para todos los conectores.
4. **MCP aprobado** como protocolo de acceso (no IA/LLM); `AGENTS.md` y `MEMORY.md` actualizados.
5. Conector personalizado (app propia del cliente): **desde el inicio** tras el núcleo.
6. Monitores conectados: **incluidos en Starter y Pro** con límites por plan (valores propuestos en el backlog).
7. Redes sociales propias y publicidad: **incluidas**, pero solo con **APIs oficiales y gratuitas**.
8. Presupuesto: **$0**; usar APIs oficiales gratuitas y deshabilitar las que cuestan hasta tener ingresos.
9. Motor de umbrales/condiciones: **condicional por adaptador/regla** (donde la app lo soporte), no global.

Con esas respuestas actualizo el plan de completitud, creo los issues que correspondan y recién después pasamos a especificar e implementar.

# Auditoría de cableado frontend ↔ backend — AlertLark (2026-12-31)

**Para:** fundador (`albrth647-png`). **Fecha de corte:** 2026-12-31. **Presupuesto:** $0.  
**Base auditada:** `HEAD` `761b5f2` (snapshot F7) y árbol de trabajo local actual, que contiene cambios de remediación F5 sin commitear en `src/`/`test/`/`agent-app/` no tocados por esta revisión. Los hallazgos se contrastaron con `HEAD` (`git show`); el código relevante de los WIR-01..08 coincide o los cambios locales no los alteran.  
**Alcance:** contrato y cableado entre las interfaces (web SSR, `agent-app/ui`, `agent-app/mobile`, formularios de `src/modules/web/**`) y las rutas/handlers/schemas de `src/app.ts` y `src/modules/**`, incluidas las rutas `/api/v1/*` documentadas en `blueprint/MODULES.md`.  
**Método:** revisión estática de rutas, plantillas, formularios, JS y handlers; `test/route-contract.test.ts` (Node); pruebas en vivo con Lightpanda contra `wrangler dev` local con D1 local sembrada en `/tmp/opencode/alertlark-live-state`; `curl` para preflight/CORS y un POST de edición; sin escrituras en producción, sin pago real, sin lectura de secretos, sin cambios de flags/migraciones y sin modificar código de producto.  
**Documento relacionado:** [hallazgos F1–F6](audit-findings-2026-12-30.md), [informe ejecutivo F7](audit-executive-report-2026-12-30.md), [plan de remediación](audit-remediation-plan-2026-12-30.md). Los WIR son hallazgos suplementarios de esta revisión; no reemplazan ni cierran AUD-01..52 ni el Gate F7.

## 1. Resultado en una página

El contrato de rutas y la mayor parte del cableado SSR están alineados: las **135 entradas de ruta** de `src/app.ts` coinciden con `blueprint/MODULES.md` (ROUTE-01 en verde), los formularios y enlaces literales revisados apuntan a rutas/métodos existentes salvo los dos enlaces a `/app/monitors` documentados en WIR-07, y Lightpanda pasó la navegación pública y autenticada.

Sin embargo, **el frontend no está completamente cableado al backend** en flujos concretos:

- La **app del agente** (Tauri y Android) no está funcionalmente conectada a las APIs del agente: el único `fetch` existente es inalcanzable porque nunca se asigna `data-approval-id`; no carga jobs/aprobaciones/heartbeat, no invoca la bóveda ni registra el service worker. Además, el Worker no responde CORS/preflight para esas llamadas cross-origin (WIR-01 y WIR-02). Son bloqueos **precondicionales a `AGENT_READER_ENABLED`** (hoy `false`; los endpoints devuelven 404).
- En la **web SSR**, editar un monitor con fuente conectada (`connected_app`) desde el formulario provoca **HTTP 500** y no guarda cambios, porque el formulario no repuebla `source_type`/`connection_id`/`source_config`/`source_label` y el update choca con el trigger de inmutabilidad de la migración `0008` (WIR-03).
- `review_required` **no se puede desactivar** desde el formulario web (WIR-04) y la cola de revisión **`/app/review` no tiene ningún enlace de entrada** en la navegación ni en la ficha del monitor (WIR-05): si se activa la revisión humana, los cambios quedan esperando sin un camino visible para reconocerlos ni descartarlos.
- El flujo **OAuth de conectores no está cableado en la UI** (`/app/connections` solo envía el formulario genérico `POST /app/connections`; nunca se llama a `POST /app/connections/:provider/start`, que existe en el backend) y la página de conexiones no está enlazada desde el dashboard (WIR-06). En la beta cerrada actual solo afecta al fundador y se solapa con la decisión AUD-38 sobre alta manual como `api_key`.
- `/app/exports` (WACZ) es una página huérfana sin enlace de entrada (WIR-08).

**Conteo de esta revisión:** 8 hallazgos WIR: **3 Alto** (WIR-01 y WIR-02 precondicionales al agente; WIR-03 en beta cerrada de conectores), **3 Medio** (WIR-04, WIR-05, WIR-06 precondicional a abrir la beta de conectores/OAuth), **2 Bajo** (WIR-07, WIR-08). **Ninguno está corregido** en este ejercicio.

## 2. Hallazgos

### WIR-01 — Alto (precondicional: `AGENT_READER_ENABLED=false`) — La UI del agente no está cableada a las APIs del agente; la verificación de aprobación es inalcanzable

**Evidencia**

- `agent-app/ui/app.js:6,30-82` y `agent-app/mobile/mobile.js` (idéntico salvo textos) solo realizan un `fetch`: `POST ${API_BASE}/api/v1/agent/approvals/${approvalId}/verify` con `Authorization: Bearer <api_key>` y JSON `{ code }`. El contrato de método, ruta, cabecera y cuerpo coincide con `handleAgentVerifyApprovalApi` (`src/modules/agent/routes.ts:421-434`, worktree) y con las rutas registradas en `src/app.ts:360-365`.
- `agentId` se obtiene de `form.dataset.approvalId` (`agent-app/ui/app.js:45-49`), pero ningún HTML o JS asigna `data-approval-id` a `#approval-form` (`agent-app/ui/index.html:63-100`, `agent-app/mobile/index.html`; `grep data-approval-id` sin resultados). Por tanto el submit siempre muestra “Open the pending approval first.” antes de llegar al `fetch`; el formulario nunca puede verificar una aprobación.
- No hay ninguna llamada a `heartbeat`, `jobs`, `approvals` (crear/listar), `devices`, `vault`, `vault/backup`, `push-subscriptions` ni `ntfy` (`src/app.ts:321-378`). La UI muestra `Offline`, `Last heartbeat: Not yet`, `Vault: Locked`, `Not loaded yet` (`agent-app/ui/index.html:27-61`) y no existe lógica para cargar/actualizar esos datos.
- Los comandos Rust de bóveda registrados en `agent-app/src-tauri/src/lib.rs:74-78` (`create_local_vault`, `unlock_local_vault_with_keychain`, `seal_local_vault_keychain`) no se invocan desde la UI: no hay `invoke` ni uso de `@tauri-apps/api` en `agent-app/ui`/`mobile`; la capability solo declara `core:default` (`agent-app/src-tauri/capabilities/default.json`).
- `agent-app/ui/sw.js` existe (push y `notificationclick`), pero no está registrado (`grep serviceWorker` vacío); no hay suscripción push ni VAPID en la UI. `index.html` solo carga `app.js` (`agent-app/ui/index.html:10`).
- El manejo de errores presenta 403, 404, 409 y 429 como “The code is not valid or has expired. Request a new code.” (`agent-app/ui/app.js:69-76`), ocultando flag apagado, permisos de beta o rate limit; solo 401 tiene mensaje específico.
- El endpoint HTTP solo envía `{ id, userId, code }` (`src/modules/agent/routes.ts:425-434`), sin `device_id`/dirección; esto se solapa con **AUD-34**: el backend ya liga `deviceId`/`direction` en el árbol de trabajo, pero el endpoint HTTP no los envía y la UI no los usa (residual de integración).
- `test/a11y/agent-app.test.ts` solo comprueba presencia estática del formulario/código y textos, no que la UI llame correctamente a la API ni que exista `data-approval-id`.

**Impacto**

Si se activara `AGENT_READER_ENABLED`, el usuario no podría aprobar cambios desde la app: el botón de verificación nunca envía la petición, no se listan trabajos pendientes ni se muestra el origen/campos del cambio, la bóveda local no se puede crear/desbloquear desde la interfaz y las notificaciones push no se registran. Las pruebas E8/E10/E11 existentes validan la presencia de elementos, no el flujo end-to-end. Bloquea la activación del agente lector; hoy el flag está apagado, por lo que no hay exposición en producción.

**Recomendación**

Antes de activar el agente: definir el flujo real de identificación de dispositivo y carga de aprobación pendiente (asignar `data-approval-id` desde una lista de `/api/v1/agent/approvals` o desde la URL/almacenamiento), cablear jobs/heartbeat/registro de dispositivo/bóveda/push/ntfy o recortar la UI a lo realmente soportado; invocar los comandos Tauri con la capability correspondiente; registrar el service worker y la suscripción push; mapear 403/404/429 a mensajes correctos; añadir tests de contrato JS↔API (mock de `fetch`/jsdom) y retestar con flag activado en entorno local.

### WIR-02 — Alto (precondicional: `AGENT_READER_ENABLED=false`) — Sin CORS ni preflight `OPTIONS` para las llamadas cross-origin de `agent-app`; `API_BASE` fijo a producción

**Evidencia**

- `src/app.ts:178-179` solo registra `securityHeaders` y `csrfProtection`; no hay middleware CORS, handler `OPTIONS` ni cabeceras `Access-Control-*` (`grep` en `src/app.ts` y `src/modules/shared/http.ts`; también ausente en `HEAD`).
- `agent-app/ui/app.js:6` y `mobile/mobile.js` fijan `API_BASE = 'https://alertlark.relvidra.workers.dev'`; la CSP de Tauri permite `connect-src` a ese origen (`agent-app/src-tauri/tauri.conf.json`), pero el origen de la ventana Tauri/WebView es distinto (p. ej. `http://tauri.localhost`/`tauri://localhost`), por lo que el `fetch` con `Authorization` + `content-type: application/json` es cross-origin y dispara preflight.
- Prueba en vivo contra `wrangler dev` local:

  ```text
  OPTIONS /api/v1/agent/approvals/appr_test/verify
    Origin: http://tauri.localhost
    Access-Control-Request-Method: POST
    Access-Control-Request-Headers: authorization,content-type
  → HTTP 404, sin Access-Control-Allow-Origin

  POST /api/v1/agent/approvals/appr_test/verify
    Origin: http://tauri.localhost
    Authorization: Bearer al_live_invalid
  → HTTP 401, sin Access-Control-Allow-Origin
  ```

- La ausencia de CORS es correcta para la web SSR y para el proxy de checkout (AUD-18 corrigió el comodín del proxy), pero no existe una allowlist específica para el agente. El preflight no llega a la autenticación (`requireApiKey`): muere en 404 antes de que el navegador/WebView permita enviar la petición.

**Impacto**

Aunque se corrigiera WIR-01, la app de escritorio/móvil no podría leer respuestas de la API desde su WebView si el Worker no responde al preflight y no envía `Access-Control-Allow-Origin` para el origen exacto. Hoy el flag apagado devuelve 404/401 de todos modos, pero esto es un bloqueo técnico adicional a la activación.

**Recomendación**

Añadir en el Worker un manejo CORS **restringido y explícito** solo para las rutas `/api/v1/agent/*` y los orígenes permitidos de la app (p. ej. `http://tauri.localhost`, `tauri://localhost`, según plataforma), con `Access-Control-Allow-Headers: authorization, content-type`, método `OPTIONS` y respuesta 204, sin comodín `*` ni credenciales de cookies; o mover las llamadas a un transporte Tauri/plugin HTTP con allowlist. Hacer configurable `API_BASE` por entorno (no fijar producción en el código) y añadir pruebas de preflight en `test/`. Tener en cuenta que el preflight debe aplicarse antes de `requireApiKey`/`requireAgentReader` sin saltarse la autenticación de la petición real.

### WIR-03 — Alto (beta cerrada de conectores) — Editar un monitor con `connected_app` desde la UI web devuelve 500 y no conserva la fuente

**Evidencia**

- El formulario de edición (`handleMonitorDetail`, `src/modules/web/monitors.ts:875-899`) solo pasa a `renderMonitorForm` los campos `name`, `client_label`, `url`, `selector`, `interval_minutes`, `webhook_url`, `verify_enabled`, `verify_delay_seconds`, `webhook_max_attempts`, `webhook_retry_base_seconds`, `review_required`, `monitor_kind` y `radar_mode`. No pasa `source_type`, `connection_id`, `source_config`, `source_label` ni la lista de conexiones.
- La plantilla (`src/modules/web/monitors.ts:216-245`) renderiza `source_type` con `Public web page` como primera opción sin `selected` para el valor actual, `connection_id` solo con `None` (usa `options.connections ?? []`, no se le pasa `connections`), y `source_config`/`source_label` vacíos. Al guardar, el navegador envía `source_type=web_html`, `connection_id=`, `source_config=`, `source_label=`.
- `updateMonitor` (`src/modules/monitors/service.ts:280-430`) calcula `nextSourceType`/`nextConnectionId` desde el patch, considera `resetBaseline` cuando cambian (`service.ts:368-375`) y ejecuta `UPDATE monitors SET source_type = ?, connection_id = ? ...` (`service.ts:377-425`).
- La migración `migrations/0008_connectors.sql:130-135` define el trigger `monitors_source_immutable_update` que aborta cualquier `UPDATE` que cambie `source_type` o `connection_id` (`monitor source_type and connection_id are immutable`). El error de D1 no es un `DomainError`, así que `handleUpdateMonitor` (`monitors.ts:1061-1092`) lo relanza y el Worker responde 500 “Something went wrong”.
- Prueba en vivo (D1 local, monitor `mon_conn` con `source_type=connected_app`, `connection_id=conn_test`, `source_config` y `source_label=Shop`):

  ```text
  GET  /app/monitors/mon_conn → 200 (formulario sin selección de connected_app, sin conexión, sin config/label)
  POST /app/monitors/mon_conn (campos tal como los envía el formulario)
  → HTTP 500 Internal Server Error
  log: http.unhandled_error path=/app/monitors/mon_conn
  fila D1 tras el POST: sin cambios (source_type sigue connected_app, source_label Shop)
  ```

- Además, si se intenta seleccionar manualmente `connected_app`, el desplegable de conexiones no tiene opciones porque `handleMonitorDetail` no carga conexiones, por lo que el guardado devuelve 400/403 de validación o vuelve a fallar; y el servicio `updateMonitor` permite en código cambiar `source_type`/`connection_id` aunque el esquema los declara inmutables, lo que también produciría un error no mapeado por API.

**Impacto**

En la beta cerrada de conectores, cualquier intento de editar un monitor conectado (aunque solo se quiera cambiar el nombre o el label) falla con 500 y el usuario no entiende el motivo; no puede corregir la etiqueta de fuente ni conservar la configuración. Es un desajuste directo entre el formulario web, el servicio y el trigger de la base de datos.

**Recomendación**

Decidir una de dos vías y aplicarla de forma consistente: (a) tratar `source_type`/`connection_id` como inmutables en la UI, mostrando un resumen de solo lectura y excluyendo esos campos del formulario de edición (permitiendo editar como mucho `source_label` y el resto), o (b) repoblar todos los campos de fuente y conexiones en el formulario y permitir el cambio de forma controlada (actualizando también la lógica del trigger/servicio). En cualquier caso, mapear los errores de constraints/trigger a `DomainError` 400 con mensaje claro en vez de 500. Añadir un test de handler web que edite un monitor `connected_app` (nombre y `source_label`) y compruebe que la fila conserva la fuente.

### WIR-04 — Medio — `review_required` no se puede desactivar desde el formulario web

**Evidencia**

- El checkbox `name="review_required"` solo existe en el HTML con `value="1"` y se envía únicamente si está marcado (`src/modules/web/monitors.ts:182`); al desmarcarlo el campo desaparece del `application/x-www-form-urlencoded`.
- `handleUpdateMonitor` parsea directamente el formulario (`monitors.ts:1054`) con `reviewRequiredUpdate`, que trata `undefined` como “no proporcionado” (`src/modules/monitors/input.ts:84-88,143`). `updateMonitor` conserva el valor existente: `review_required: patch.review_required ?? existing.review_required` (`src/modules/monitors/service.ts:365`).
- Prueba en vivo: monitor `mon_live` con `review_required=1`; POST del formulario de edición sin el checkbox (desmarcado) → `303 See Other` y la fila D1 sigue con `review_required=1`. No hay campo oculto `review_required=0` ni normalización en el handler web.
- El API JSON/PATCH sí puede enviar `review_required: 0`; el problema es específico del cableado del formulario web.

**Impacto**

Una vez activada la revisión humana por error o cambio de política, el usuario no puede desactivarla desde la UI web; tendría que usar la API o soporte. Combinado con WIR-05 (cola de revisión sin enlace), deja el flujo de revisión humana difícil de gestionar.

**Recomendación**

Incluir `<input type="hidden" name="review_required" value="0" />` antes del checkbox (el checkbox `value="1"` sobrescribe el último valor en `URLSearchParams`, comprobar el orden) o normalizar en `handleUpdateMonitor` un `review_required` explícito (`form.review_required === '1' ? 1 : 0`), manteniendo el valor opcional solo para llamadas API. Añadir test de edición web que encienda y apague `review_required`.

### WIR-05 — Medio — `/app/review` (cola de revisión humana) no tiene enlace de entrada en ninguna página

**Evidencia**

- `handleReviewQueuePage` existe (`src/modules/web/monitors.ts:1438`) y las rutas `GET /app/review`, `POST /app/review/:id/acknowledge`, `POST /app/review/:id/dismiss` están registradas (`src/app.ts:206-209`), pero no hay ningún `href="/app/review"` en plantillas de navegación: el dashboard (`src/modules/web/dashboard.ts:262-269`) no la incluye, ni la ficha del monitor (`monitors.ts:622-639`, sección “Pending candidate”, no enlaza a la cola), ni tampoco hay otros `href` en `src/modules/web/**` (grep de `/app/review`: solo aparece en formularios de acciones y redirecciones/errores dentro de `monitors.ts:1449-1522`).
- `handleNewMonitorPage` y el formulario de edición muestran el checkbox “Require human review before alerting” con el texto “wait in the review queue” (`monitors.ts:182-183`) sin enlace a `/app/review`.
- Cuando `review_required=1`, los cambios verificados quedan en la cola; el usuario no recibe email (coherente con el MVP sin email) y la única forma de llegar es escribir la URL a mano.
- Lightpanda autenticado verificó que `/app/review` carga correctamente si se navega directamente, pero no aparece en los enlaces de las 20 páginas rastreadas.

**Impacto**

El flujo de revisión humana (P3) queda inutilizable en la práctica para un usuario normal: activa `review_required`, los cambios esperan y no encuentra cómo reconocerlos/descartarlos; los webhooks no se envían hasta resolverlos. No hay pérdida de datos, pero sí bloqueo funcional del flujo.

**Recomendación**

Añadir `/app/review` a la navegación del dashboard (y si procede contador de pendientes), enlazar la sección “Pending candidate”/“Pending review” de la ficha del monitor a la cola, y mostrar un enlace en la confirmación de creación/edición cuando `review_required` esté activo. Añadir una prueba de navegación que desde el dashboard llegue a `/app/review`.

### WIR-06 — Medio (precondicional: abrir beta de conectores/OAuth) — El inicio de OAuth de conectores no está cableado en la UI; `/app/connections` no está en el dashboard y muestra avisos crudos

**Evidencia**

- El backend registra `POST /app/connections/:provider/start` (`src/app.ts:202`) y `handleStartConnectionWeb` (`src/modules/web/connections.ts:214-...`) espera campos `shop`, `server_url`, `return_to`, `connection_id` y el proveedor en la ruta. Pero la página `/app/connections` solo contiene un formulario `method="post" action="/app/connections"` con `provider`, `display_name`, `access_token` (`connections.ts:139-152`); no existe ningún formulario, botón o enlace que invoque `/app/connections/:provider/start` (grep `/start` en `src/modules/web/*.ts` solo encuentra las construcciones de `redirect_uri` del callback en `connections.ts:289,393`).
- `handleCreateConnectionWeb` fuerza `authType: 'api_key'` para proveedores que no son `custom_api`/`custom_oauth` (ya documentado en **AUD-38**); por tanto, desde la UI los proveedores OAuth (Notion, Stripe, Shopify…) solo se pueden “conectar” pegando un token manual y nunca inician el flujo OAuth real. La etiqueta del campo dice “Access token (optional for OAuth providers)”.
- `/app/connections` no aparece en la navegación del dashboard (`dashboard.ts:262-269`); la propia página solo tiene un `<nav>` con `Dashboard`, `Connections`, `Reports`, `Settings` (`connections.ts:113-124`). Un fundador con sesión no tiene enlace visible para llegar a la página (solo URL directa).
- Los parámetros `?notice=` y `?error=` se muestran directamente escapados como texto (`connections.ts:130-131`), pero los handlers redirigen con códigos como `notice=connected`, `error=connectors_disabled`, `error=provider_disabled`; el usuario ve “connected” o “connectors_disabled” en lugar de un mensaje legible. El campo `access_token` es `type="text"`, no `type="password"` (`connections.ts:149`).
- En la beta cerrada actual (`CONNECTORS_ENABLED=true` solo fundador, allowlist) el flujo `custom_api` funciona mediante el formulario; los proveedores OAuth dependen además de `CONNECTOR_*_CLIENT_ID`/`_SECRET` (pendientes), los OAuth se cerraron en el árbol de trabajo (AUD-21, 23..26, 28 y 29), quedan parciales AUD-22/27 y abierta la decisión AUD-38.

**Impacto**

Al ampliar la beta o configurar credenciales OAuth, los usuarios no podrán iniciar el flujo OAuth desde la web; las conexiones OAuth quedarían limitadas al token manual (decisión pendiente AUD-38), con mensajes de estado poco claros. En el estado actual solo afecta al fundador y no bloquea `custom_api`.

**Recomendación**

Renderizar en `/app/connections` un formulario específico por proveedor OAuth que postee a `/app/connections/:provider/start` con los campos necesarios (`shop` para Shopify, `server_url` para MCP, `return_to`, `connection_id` si aplica) o un botón “Connect with <provider>” con esos campos ocultos; mantener el formulario de token manual solo para proveedores que lo soporten (resolver AUD-38); añadir enlace a Connections en la navegación cuando el usuario esté en la beta/feature habilitado; mapear `notice`/`error` a mensajes humanos y usar `type="password"` para tokens. Probar start/callback en local con credenciales de prueba/mocks.

### WIR-07 — Bajo — Enlaces rotos a `/app/monitors` (404) en Recipes y Clients

**Evidencia**

- `src/modules/web/recipes.ts:191` y `src/modules/web/clients.ts:169` incluyen `<a href="/app/monitors">Monitors</a>`.
- No existe la ruta `GET /app/monitors` en `src/app.ts`: la página de monitores es el dashboard `GET /app` y la creación es `GET /app/monitors/new`; las rutas existentes con prefijo `/app/monitors/` son `new` y `:id` (más POSTs de acciones).
- Prueba en vivo: el crawl de 35 URLs internas de las páginas públicas/autenticadas encontró **solo** `http://127.0.0.1:8787/app/monitors` con 404; Lightpanda confirmó el mismo fallo al seguir enlaces. El test estático de literales `href` también detectó únicamente estas dos coincidencias sin ruta.

**Impacto**

Dos páginas alcanzables desde la navegación (`/app/recipes` y `/app/clients`) muestran un enlace “Monitors” que lleva a una página 404. Es un defecto de UX menor, sin impacto de datos ni de seguridad.

**Recomendación**

Cambiar ambos enlaces a `/app` (dashboard de monitores) o a `/app/monitors/new`, según la intención; añadir un test de enlaces internos que falle ante `href` literales sin ruta GET registrada.

### WIR-08 — Bajo — `/app/exports` (WACZ) es una página huérfana sin enlace de entrada

**Evidencia**

- La ruta `GET /app/exports` y sus POST de creación/revocación están registradas (`src/app.ts:250-254`) y el handler funciona (gating de plan Starter/Pro en `src/modules/web/exports.ts:75-116`); pero no hay ningún enlace a `/app/exports` en el dashboard (`dashboard.ts:262-269`), feeds, settings, monitor detail ni landing: el único `href="/app/exports"` del código está en la propia página de exports (`exports.ts:166`, enlace “Back”).
- Lightpanda no encontró la página navegando desde el dashboard; solo es accesible escribiendo la URL o mediante redirecciones internas posteriores a acciones que no tienen entrada visible.

**Impacto**

La función de exportación WACZ (Starter/Pro) existe en backend y en una página funcional, pero no es descubrible desde la interfaz; los usuarios no encontrarán cómo crear un token de exportación.

**Recomendación**

Añadir un enlace a `/app/exports` en la navegación/dashboard (o en la ficha del monitor y en Feeds) cuando el plan tenga WACZ disponible, con un texto claro (“WACZ exports”); enlazarlo también desde la documentación de la página de reports/feeds si aplica. Añadir una prueba de navegación que verifique que la página es alcanzable desde al menos un enlace.

## 3. Contrato y cableado verificado correctamente

Esta sección registra los controles que sí pasaron; no implica que las APIs no listadas aquí hayan sido probadas end-to-end en vivo, solo que su contrato de rutas/método/campos coincide.

| Área                                  | Evidencia y resultado                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Contrato ruta ↔ documentación         | `npx vitest run --config vitest.a11y.config.ts test/route-contract.test.ts` → **1 archivo, 2 tests en verde** (ROUTE-01 y C17). `src/app.ts` tiene **135 entradas** `app.<method>`; todas coinciden con `blueprint/MODULES.md`.                                                                                                                                                                                                                                                                                                                                                                                                             |
| Rutas de API y gating                 | Las rutas `/api/v1/*` del agente están registradas con `requireApiKey` + `requireAgentReader` (`app.ts:321-378`); el fallo de agente hoy es 404 por `AGENT_READER_ENABLED=false`, coherente con el comportamiento esperado del flag.                                                                                                                                                                                                                                                                                                                                                                                                        |
| Enlaces y formularios SSR             | El escaneo estático de literales `href` y `<form>` en `src/modules/web/*.ts` y `src/modules/auth/*.ts` contra las rutas de `src/app.ts` solo encontró los dos enlaces rotos de WIR-07; los 24 pares únicos método+action de formularios y las acciones dinámicas (monitores, reglas, ignore, packs, mantenimiento, feedback, cluster, review, etc.) tienen ruta y método válidos.                                                                                                                                                                                                                                                           |
| Navegación en vivo                    | Lightpanda contra `wrangler dev` local: `lightpanda-nav-check.sh` **10/10 PASS** público y **15/15 PASS** autenticado (incluye `/app/connections`, `/app/review`, `/app/monitors/mon_live`, `/app/feeds`, `/app/recipes`, `/app/certificates`, `/app/clients`, `/app/exports`); `lightpanda-click-nav.mjs` **8/8 PASS** público y **13/13 PASS** autenticado con `RESULT: OK (0 failure(s))`; el crawl de 35 URLs internas solo dio 404 en `/app/monitors`.                                                                                                                                                                                 |
| Waitlist y landing                    | Campos `email`, `role` (`agency`/`freelancer`/`developer`/`other`), `client_count`, `current_tool`, `main_pain`, `willingness_to_pay`, `consent` (`on`), `source` (hidden) y honeypot `website` coinciden con `waitlistSchema` (`src/modules/shared/validation.ts:34-57`); `handleWaitlist` lee forma/JSON y redirige con `?waitlist=joined                                                                                                                                                                                                                                                                                                 | error#waitlist` (`src/app.ts:181-185`lee`waitlist`y sanea`source`); `[data-sample-cta]`en`assets.ts`actualiza`#waitlist-source`y la obligatoriedad de`client_count`; anclas `#how-it-works`, `#evidence`, `#pricing`, `#faq`, `#waitlist` existen. |
| Monitores (creación y edición normal) | Los campos del formulario coinciden con `monitorCreateSchema`/`monitorUpdateSchema` (`src/modules/monitors/input.ts:106-144`) y con `updateMonitor`; `handleNewMonitorPage` pasa `suggestedRules: playbook?.suggestedRules` y `connections` (`monitors.ts:284-324`); los formularios de reglas (`type`,`pattern`, `formaction` preview), ignore (`text`), packs (`pack_id`), mantenimiento (`starts_at`, `ends_at`, `weekday`, `start_minute`, `end_minute`), feedback (`verdict`), replay/pause/resume/rebaseline/webhook/rotate/delete, y los avisos `test-delivered                                                                      | failed`, `replay-delivered                                                                                                                                                                                                                         | failed`, `rebaseline-ok`, `ignore-ok`, `pack-applied` están cableados. Quedan WIR-03 y WIR-04. |
| Reports, certificados y feeds         | `/app/reports` lee `token` de la query para mostrar el enlace una vez; `handleCreateReport` pasa `client_label` como etiqueta y filtro opcional (`reports.ts:159-175`), coherente con la etiqueta del formulario “Client label (optional filter)” y con `createReport` (`evidence/service.ts:71-86`); si no hay monitor con esa etiqueta, el `DomainError` se captura y se muestra página 400 “Report not created”. Certificados: input `month` (`YYYY-MM`) → `monthBounds` → reporte y redirección a `/app/reports?token=...`. Feeds: `expires_in_days` acepta `30/90/never` y el handler convierte `never` a `null` (`feeds.ts:179-186`). |
| Billing y settings                    | El selector de plan (`starter`/`pro`) coincide con `handleCreateOrder` (`billing.ts:180-183`); la tabla de órdenes muestra “Open checkout” para pedidos pendientes con `checkout_url` (`billing.ts:82-87`); `notice=order-created` se renderiza; el callback existe. Settings enlaza los tres exports (`/app/settings/export`, `monitors.csv`, `events.csv`) y los tres responden 200 en vivo; API key y borrado de cuenta tienen rutas y campos coincidentes.                                                                                                                                                                              |
| Admin y auth                          | `/admin` y `/admin/login` usan campo `token` y cookie de admin; Lightpanda clic-navegó el dashboard de admin con cookie y sin cookie muestra el login; `/auth/github` es la única redirección externa (no se siguió el flujo OAuth).                                                                                                                                                                                                                                                                                                                                                                                                        |
| Agent-app (contrato mínimo)           | El `fetch` de `ui/app.js`/`mobile.js` coincide con `POST /api/v1/agent/approvals/:id/verify` (`routes.ts:421-434`), usa `Authorization: Bearer`, `content-type: application/json`, `{ code }` y `credentials: 'omit'`; la CSP de Tauri permite `connect-src` al Worker. El problema es de cableado/transporte (WIR-01/WIR-02), no de nombre o forma del request.                                                                                                                                                                                                                                                                            |
| CORS/CSRF en web                      | `csrfProtection` (`http.ts:91-113`) bloquea origen cross-site/cross-origin en métodos mutantes de `/app`, `/auth/logout`, `/api/v1/api-keys` y `/admin`; no protege rutas del agente (usan Bearer) y no hay CORS comodín en el Worker, lo cual es correcto para la web. La necesidad de CORS específica se limita a WIR-02.                                                                                                                                                                                                                                                                                                                 |

## 4. Limitaciones de esta revisión y relación con F7

- No se ejecutaron cambios de código, deploy, migraciones, flags, pagos reales ni escrituras en producción.
- Los endpoints del agente no se pueden probar en vivo con respuesta funcional porque `AGENT_READER_ENABLED=false` (devuelven 404); WIR-01/WIR-02 se basan en revisión estática, HTML/JS, contrato de rutas, prueba de preflight HTTP local y tests existentes. Tampoco se compiló/ejecutó Tauri ni Android real en este entorno offline.
- La prueba de edición de monitor conectado se hizo sobre D1 local (`/tmp/opencode/alertlark-live-state`), con datos sembrados (`mon_conn`, `conn_test`), no sobre producción; el comportamiento del formulario y del trigger `0008` es reproducible en `HEAD` `761b5f2` (los archivos de monitores/migración no están modificados por los cambios locales F5).
- No se probaron todos los endpoints `/api/v1/*` individualmente en vivo; el contrato de rutas se verificó con ROUTE-01 y la revisión de handlers; las pruebas F5/F7 existentes cubren los flujos de API/pagos/conectores/agente. No se sustituye el retest de remediación ni la prueba con proveedores OAuth reales.
- Estos WIR son hallazgos suplementarios a la auditoría F7; el **Gate F7 sigue NO aprobado**. Los AUD-19..52 quedan parcialmente remediados el 2026-12-31 (36 corregidos técnicamente/documentalmente y 14 abiertos/parciales; ver [audit-findings §3.10](audit-findings-2026-12-30.md#310-remediación-en-árbol-de-trabajo-2026-12-31)). Se recomienda incorporarlos al registro de riesgos/plan de remediación (como `AUD-53..60` o `WIR-01..08`) y priorizar: **WIR-03** antes de que el fundador use monitores conectados, **WIR-04/WIR-05** para que la revisión humana sea usable, **WIR-07** como corrección rápida, **WIR-06/WIR-08** antes de abrir la beta/activar WACZ, y **WIR-01/WIR-02** antes de activar `AGENT_READER_ENABLED`.

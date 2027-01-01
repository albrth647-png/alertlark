# AlertLark — Especificación técnica: conectores de aplicaciones (propuesta)

> **Nota de estado (2026-12-30):** esta es la especificación de diseño; sus menciones a `CONNECTORS_ENABLED=false`, WIP en `feat/connectors` y “no desplegado” son históricas. Estado vigente: conectores desplegados y activos solo en beta cerrada del fundador desde el 2026-12-29 (`CONNECTORS_ENABLED=true`, `CONNECTORS_BETA_USER_IDS` con su cuenta, allowlist de proveedores piloto, `CONNECTORS_CUSTOM_ENABLED=true`, `CONNECTOR_TOKEN_KEY_VERSION=1`, migración `0008` corregida y aplicada en D1 remota el 2026-12-28). Proveedores OAuth pendientes de client IDs/secretos; `custom_api` operativo hoy con token de usuario; **MCP/WebMCP apagados en la beta actual** y WebMCP sin adaptador real. Ver [docs/ops/status-clarification-2026-12-30.md](../ops/status-clarification-2026-12-30.md).

**Fecha:** 2026-12-25
**Estado:** Propuesta técnica. Implementación WIP en rama `feat/connectors` (C2–C4), migración renombrada a `0008_connectors.sql`; no desplegado ni aplicado en D1 remota. **Nota (2026-12-28):** decisiones de producto aplicables en `blueprint/MEMORY.md` (“Decisiones aprobadas del fundador (2026-12-28)”): Free con 1 monitor activo total; MCP aprobado como protocolo de acceso (2026-12-25) y WebMCP/MCP como fuente funcional pospuestos a esta fase con `CONNECTORS_ENABLED=false`; `0008` se corrige en la rama de integración antes de aplicar (admitir `session_agent` y `webmcp`/`mcp` si se prevén) y se aplica en la secuencia `0008` → `0009`–`0013` → `0023+` con backup previo. Estado remoto no verificado offline.
**Documentos relacionados:** [Discovery](../plans/alertlark-connectors-discovery.md) · [Backlog](../plans/alertlark-connectors-backlog.md) · [Apps 2026](../research/alertlark-connectors-apps-2026.md) · [Opciones de monitoreo](../research/alertlark-monitoring-use-cases-2026.md) · [Precios y redes](../research/alertlark-connectors-pricing-social-2026.md) · [Plan de completitud](../plans/alertlark-completeness-plan.md) · [Prioridades P0–P4](../plans/alertlark-priority-roadmap.md)

> **Cómo usar este documento:** es la fuente de diseño para implementar la línea de conectores si el fundador la aprueba. Cada sección distingue **contrato propuesto** (lo que hay que respetar al implementar) de **decisión pendiente**. Si una decisión no está aprobada, no se implementa: primero se actualiza `blueprint/MEMORY.md`, esta especificación y el backlog.

## 1. Objetivo, alcance y no alcance

### 1.1 Objetivo

Permitir que AlertLark monitoree recursos dentro de **aplicaciones con login** sin pedir contraseñas ni usar navegador headless, en dos vías:

1. **SaaS con OAuth/API/MCP:** el dueño de la cuenta autoriza a AlertLark y AlertLark lee el recurso vía API/MCP de solo lectura.
2. **App propia del cliente:** la app del cliente expone OAuth 2.0, una API con token, un MCP remoto o webhooks para que AlertLark lea un recurso.

El conector solo reemplaza la **fuente del snapshot**. El pipeline de AlertLark sigue siendo el mismo: baseline → candidato → re-chequeo → `verified_change` → Noise Guard → salud → Evidence Report.

### 1.2 Dentro del alcance propuesto

- Conexiones OAuth 2.0 con `state` + PKCE (cuando el proveedor lo soporta) y tokens cifrados.
- API keys/tokens de solo lectura y credenciales de aplicación para proveedores sin OAuth (p. ej. WordPress/WooCommerce).
- Conector personalizado para apps del cliente (OAuth/API token; MCP aprobado como acceso de solo lectura).
- Nuevo origen de monitor `connected_app` conviviendo con `web_html`.
- Adaptadores prioritarios: Google Workspace, Notion, Shopify, HubSpot, Jira/Confluence, Microsoft 365, WordPress/WooCommerce, Stripe; luego Canva, DocuSign/PandaDoc/Dropbox Sign, Dropbox/Box, Google Analytics/Search Console, Pipedrive, GoHighLevel, Teamwork u otros según pilotos.
- Gestión en `/app/connections`, API REST de conexiones y monitores conectados, auditoría, desconexión, reconexión y eliminación.
- Límites alineados a los planes existentes, features flags, observabilidad y pruebas.
- Documentación de proveedores, scopes, límites y términos.

### 1.3 Fuera del alcance (no construir sin nueva decisión)

- Navegador headless, screenshots, renderizado JavaScript, OCR de PDF/imágenes o parseo de binarios Office/PDF.
- Escritura en apps (crear/editar publicar, responder, aprobar, cambiar precios) o acciones tipo MCP tool destructivas.
- Monitoreo de perfiles públicos de competidores en redes sociales, scraping con login o DMs.
- IA/LLM para filtrar o resumir cambios. MCP como protocolo de acceso está **aprobado** (2026-12-25) como acceso de solo lectura; no implica IA/LLM. `AGENTS.md` y `blueprint/MEMORY.md` actualizados.
- Precio de checkout, precios personalizados por usuario/geografía, stock real en tiempo real no expuesto por API.
- Suscripciones recurrentes con tarjeta guardada, marketplace de apps, white-label/equipos (siguen en Fase 5 o sin aprobar).
- Workers Paid, Queues, R2 o cualquier costo de infraestructura sin ingresos y aprobación explícita.
- Webhooks de proveedor como mecanismo obligatorio (pueden agregarse después por adaptador; primero polling).

## 2. Principios de diseño y restricciones

1. **Solo lectura:** todos los adaptadores usan exclusivamente operaciones de lectura y scopes mínimos. Las únicas llamadas no-GET son el intercambio/refresh/revocación de tokens OAuth.
2. **Tokens nunca en claro:** cifrados con AES-256-GCM antes de D1; nunca en logs, HTML, respuestas API, URLs de callback, Evidence Reports ni mensajes de error.
3. **Aislamiento por tenant:** toda consulta de usuario filtra por `user_id`; un monitor solo puede referenciar una conexión del mismo usuario. Un `connection_id` enviado por el cliente no concede acceso a la conexión de otro.
4. **Consentimiento y minimización:** scopes mínimos, recursos elegidos por el usuario, campos seleccionados, sin PII innecesaria.
5. **Determinismo:** el mismo recurso produce el mismo snapshot canónico; sin timestamps volátiles ni orden no determinista; hashes y diff reproducibles.
6. **Fallo visible:** token expirado, revocado, scope faltante, cuota agotada o recurso eliminado ⇒ monitor `degraded` con motivo accionable; nunca fallo silencioso.
7. **Costo $0 hasta ingresos:** sin servicios pagos; los checks conectados respetan límites de plan y presupuesto de llamadas; se mide el consumo por conexión.
8. **Extensible sin reescribir el pipeline:** un registro de proveedores y un contrato común de adaptador; el checker no conoce detalles de cada proveedor.
9. **Flags y reversibilidad:** toda la línea arranca con `CONNECTORS_ENABLED=false`; se habilita por proveedor y por allowlist de beta.
10. **Trazabilidad:** conectar, reconectar, refrescar, revocar, listar recursos, crear/editar monitor conectado y errores quedan auditados sin secretos.

## 3. Arquitectura propuesta

```mermaid
flowchart LR
  subgraph Browser[Usuario / agencia]
    UI[/app/connections y /app/monitors/]
  end

  subgraph Worker[Worker principal AlertLark]
    Web[Web Hono SSR + sesión]
    API[API REST /api/v1]
    Conn[modules/connectors: registry, oauth, service, crypto]
    Vault[Token vault AES-256-GCM]
    Checker[Checker / scheduler]
    Notify[Notifier + Evidence]
  end

  subgraph D1[D1 SQLite]
    Tables[(connections, oauth_connection_states,\nmonitors, connector_usage_daily,\nsnapshots, candidates, events)]
  end

  subgraph Providers[Proveedores externos]
    SaaS[Google, Microsoft, Notion,\nShopify, HubSpot, Jira, Stripe, ...]
    Custom[App propia del cliente:\nOAuth/API/MCP]
    Public[Webs públicas HTML]
  end

  UI --> Web
  Web --> Conn
  API --> Conn
  Conn --> Vault
  Vault --> Tables
  Conn -->|OAuth / API lectura| SaaS
  Conn -->|OAuth / API key / MCP opcional| Custom
  Conn --> Tables
  Checker --> Tables
  Checker -->|snapshot web_html| Public
  Checker -->|snapshot connected_app| Conn
  Conn -->|snapshot canónico| Checker
  Checker --> Notify
  Notify --> Tables
  Cron[Cron Trigger cada minuto] --> Checker
```

### 3.1 Módulos propuestos (sin crear archivos aún)

| Ruta propuesta                                   | Responsabilidad                                                                 |
| ------------------------------------------------ | ------------------------------------------------------------------------------- |
| `src/modules/connectors/registry.ts`             | Registro de proveedores, metadata, allowlist de features flags                  |
| `src/modules/connectors/crypto.ts`               | Cifrado/descifrado AES-256-GCM, formato sellado, rotación de claves, redacción  |
| `src/modules/connectors/oauth.ts`                | Generación/validación de `state`, PKCE, armado de URLs, intercambio y refresh   |
| `src/modules/connectors/service.ts`              | CRUD de conexiones, estados, cifrado, auditoría, desconexión/reconexión, cuotas |
| `src/modules/connectors/input.ts`                | Schemas Zod de configuración de conexión, `source_config` y refs                |
| `src/modules/connectors/providers/<provider>.ts` | Adaptador por proveedor: auth, recursos, snapshot, normalización                |
| `src/modules/connectors/custom.ts`               | Conector personalizado (API token/OAuth; MCP en módulo separado si se aprueba)  |
| `src/modules/connectors/mcp.ts`                  | Cliente MCP condicionado a decisión (no crear sin aprobación)                   |
| `src/modules/checker/sources.ts`                 | Abstracción de origen: `fetchWebSnapshot` vs `fetchConnectedSnapshot`           |
| `src/modules/web/connections.ts`                 | Páginas y acciones de `/app/connections`                                        |
| `src/modules/api/connections.ts`                 | Endpoints REST de conexiones, recursos y creación de monitores conectados       |
| `src/modules/shared/env.ts`                      | Nuevas variables de entorno y flags (aditivo)                                   |

**Regla de dependencias:** `connectors` no importa `web` ni `api`; `checker` usa una interfaz de `connectors` (no al revés); `web`/`api` orquestan y validan sesión/CSRF; `crypto` no depende de D1.

## 4. Modelo de datos propuesto (`migrations/0008_connectors.sql`)

> Migración aditiva y revisada antes de aplicar. Cualquier cambio a `monitors` debe probarse con datos existentes (backup D1 previo, comparación de filas/hashes). No aplicar en remoto sin aprobación y backup.

### 4.1 Tabla `connections`

| Columna               | Tipo    | Restricciones / notas                                                                                                                                                            |
| --------------------- | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                  | TEXT PK | `conn_<uuid>`                                                                                                                                                                    |
| `user_id`             | TEXT    | FK `users(id)`; obligatorio; toda consulta filtra por `user_id`                                                                                                                  |
| `provider`            | TEXT    | ID del registro (`google_workspace`, `microsoft365`, `notion`, `shopify`, `hubspot`, `atlassian`, `wordpress_woocommerce`, `stripe`, `custom_oauth`, `custom_api`, `canva`, ...) |
| `auth_type`           | TEXT    | `oauth`, `api_key`, `custom_oauth`, `custom_api`, `mcp` (MCP solo con aprobación)                                                                                                |
| `external_account_id` | TEXT    | ID de cuenta/workspace/shop/portal/tenant en el proveedor; nullable para custom API; máx. 200                                                                                    |
| `display_name`        | TEXT    | Etiqueta visible (workspace, tienda, sitio, cuenta); máx. 120; sin secretos                                                                                                      |
| `scopes`              | TEXT    | Scopes concedidos separados por espacio o JSON; máx. 2000; se compara con los requeridos                                                                                         |
| `status`              | TEXT    | `active`, `needs_reauth`, `revoked`, `error`; default `active`                                                                                                                   |
| `access_token_enc`    | TEXT    | Token actual cifrado; formato `v<key_version>:<base64url(iv                                                                                                                      | ciphertext | tag)>`; nullable solo si no hay token |
| `refresh_token_enc`   | TEXT    | Refresh token cifrado con el mismo formato; nullable                                                                                                                             |
| `token_key_version`   | INTEGER | Versión de clave usada en `access_token_enc`/`refresh_token_enc`; ≥1                                                                                                             |
| `client_id`           | TEXT    | Solo custom OAuth: client ID de la app del cliente; máx. 200                                                                                                                     |
| `client_secret_enc`   | TEXT    | Solo custom OAuth: client secret cifrado; nunca devuelto                                                                                                                         |
| `config_json`         | TEXT    | JSON validado por proveedor: endpoints custom, header de API key, metadata no secreta; máx. 8 KB                                                                                 |
| `access_expires_at`   | INTEGER | Epoch ms; nullable si el token no expira o es API key estática                                                                                                                   |
| `refresh_expires_at`  | INTEGER | Epoch ms; nullable                                                                                                                                                               |
| `last_refreshed_at`   | INTEGER | Último refresh exitoso                                                                                                                                                           |
| `last_used_at`        | INTEGER | Último uso en check o listado de recursos                                                                                                                                        |
| `last_error_code`     | TEXT    | Último código normalizado (sin mensaje con tokens); nullable                                                                                                                     |
| `last_error_at`       | INTEGER | Fecha del último error                                                                                                                                                           |
| `created_at`          | INTEGER | Obligatorio                                                                                                                                                                      |
| `updated_at`          | INTEGER | Obligatorio                                                                                                                                                                      |
| `revoked_at`          | INTEGER | Fecha de desconexión/revocación; nullable                                                                                                                                        |

Índices y restricciones:

- `CREATE UNIQUE INDEX idx_connections_user_provider_account ON connections (user_id, provider, external_account_id) WHERE revoked_at IS NULL AND external_account_id IS NOT NULL;`
- `CREATE INDEX idx_connections_user_status ON connections (user_id, status);`
- `status='revoked'` requiere `revoked_at`; `status='active'` requiere `revoked_at IS NULL`.
- `auth_type='oauth'`/`custom_oauth` requiere tokens o al menos refresh token según proveedor; `auth_type='api_key'`/`custom_api` requiere `access_token_enc`.
- No se guarda `client_secret` de proveedores integrados en D1: viven en secrets del Worker (`CONNECTOR_<PROVIDER>_CLIENT_ID/SECRET`). Solo el conector custom OAuth guarda credenciales del cliente (cifradas) porque son de su app.
- Retención: mientras la conexión esté activa o `needs_reauth`; al desconectar se borran tokens inmediatamente y se marca `revoked`; metadatos revocados se purgan a los 30 días (auditoría 180 días sin tokens). Al eliminar cuenta se purgan conexiones y tokens en la purga de cuenta (objetivo inmediato, máximo 30 días).

### 4.2 Tabla `oauth_connection_states`

| Columna             | Tipo    | Restricciones / notas                                                            |
| ------------------- | ------- | -------------------------------------------------------------------------------- |
| `state_hash`        | TEXT PK | SHA-256 del parámetro `state` aleatorio de 256 bits; no se guarda el valor plano |
| `user_id`           | TEXT    | FK `users(id)`; obligatorio                                                      |
| `provider`          | TEXT    | Proveedor que inició el flujo                                                    |
| `auth_type`         | TEXT    | `oauth` o `custom_oauth`                                                         |
| `connection_id`     | TEXT    | Nullable; presente en reconexión para actualizar la conexión existente           |
| `pkce_verifier_enc` | TEXT    | Verifier PKCE cifrado; nullable si el proveedor no usa PKCE                      |
| `return_to`         | TEXT    | Ruta interna permitida (`/app/connections` o `/app/monitors/new`); allowlist     |
| `expires_at`        | INTEGER | Ahora + 10 minutos                                                               |
| `used_at`           | INTEGER | Se marca al consumir; un state usado no se vuelve a aceptar                      |
| `created_at`        | INTEGER | Obligatorio                                                                      |

- Purga de estados vencidos en cada inicio de OAuth (como `oauth_states` de login GitHub).
- El callback valida: existencia, no usado, no vencido, `user_id` de la sesión actual y `provider` de la ruta. Un fallo consume o invalida el state y responde error genérico sin filtrar datos.

### 4.3 Cambios a `monitors`

Se mantiene `url TEXT NOT NULL` como **URL canónica/informativa del recurso** (no se hace fetch directo cuando `source_type='connected_app'`), evitando reconstruir la tabla. Columnas nuevas:

| Columna              | Tipo | Restricciones / notas                                                                                         |
| -------------------- | ---- | ------------------------------------------------------------------------------------------------------------- |
| `source_type`        | TEXT | `web_html` (default) o `connected_app`; requerido                                                             |
| `connection_id`      | TEXT | FK `connections(id)`; nullable para `web_html`; obligatorio para `connected_app`                              |
| `source_config`      | TEXT | JSON validado de versión 1 con `resource_ref` y extracción; máx. 8 KB (límite app); nullable para `web_html`  |
| `source_label`       | TEXT | Nombre visible del recurso (p. ej. “Pricing sheet Q1”); máx. 160; se muestra en dashboard, eventos y reportes |
| `source_config_hash` | TEXT | SHA-256 del JSON canónico de `source_config`; permite detectar cambios de configuración                       |

Invariantes (trigger SQL + validación app):

- `source_type='web_html'` ⇒ `connection_id IS NULL`, `source_config IS NULL`, `source_config_hash IS NULL`.
- `source_type='connected_app'` ⇒ `connection_id IS NOT NULL`, `source_config IS NOT NULL`, `json_valid(source_config)=1`, `source_config_hash IS NOT NULL`.
- No se permite cambiar `source_type` ni `connection_id` en updates posteriores (trigger); para cambiar de fuente se crea otro monitor.
- Cambiar el recurso/extracción dentro de `source_config` exige actualización explícita y **rebaseline** con auditoría (`source_config` cambia, `source_config_hash` cambia, se crea snapshot `baseline` con razón `manual_rebaseline` o se exige confirmación). No se puede cambiar silenciosamente en un PATCH de nombre/intervalo.
- `connection_id` usa `ON DELETE RESTRICT`: no se puede borrar una conexión con monitores referenciándola; la UI/API debe desconectar y resolver monitores primero (pausar/eliminar/rebind) o hacer borrado en cascada explícito con confirmación.
- Índices: `idx_monitors_connection (connection_id)`, mantener índices existentes.
- `webhook_url`, `webhook_secret`, `client_label`, intervalo, reglas y retención no cambian.

### 4.4 Tabla `connector_usage_daily`

Para medir costo/cuota y evitar abuso (no reemplaza `monitor_daily_stats`):

| Columna            | Tipo    | Restricciones / notas                             |
| ------------------ | ------- | ------------------------------------------------- |
| `connection_id`    | TEXT    | FK `connections(id)`; parte de la PK              |
| `day_start_at`     | INTEGER | Inicio del día UTC (epoch ms); parte de la PK     |
| `provider`         | TEXT    | Copia denormalizada para agregados por proveedor  |
| `api_calls`        | INTEGER | Llamadas salientes al proveedor (incluye refresh) |
| `api_errors`       | INTEGER | Errores de proveedor/red                          |
| `api_rate_limited` | INTEGER | Respuestas 429                                    |
| `snapshot_bytes`   | INTEGER | Bytes normalizados leídos en el día               |
| `updated_at`       | INTEGER | Última actualización                              |

- Upsert atómico por llamada/check; retención 90 días; purga diaria.
- Sirve para métricas, presupuesto de proveedor y diagnóstico admin agregado; no guarda contenido ni tokens.

### 4.5 Cifrado de tokens (`crypto.ts`)

- **Algoritmo:** AES-256-GCM vía Web Crypto (`crypto.subtle`), clave de 32 bytes.
- **Formato almacenado:** `v<key_version>:<base64url(iv || ciphertext || tag)>`; IV aleatorio de 12 bytes por cifrado; tag de 128 bits.
- **AAD (Additional Authenticated Data):** `alertlark:connector-token:v1:<connection_id>:<provider>:<token_kind>` donde `token_kind` es `access`, `refresh`, `client_secret` o `pkce_verifier`. Evita reutilizar un ciphertext en otra fila/proveedor.
- **Claves (Worker Secrets):**
  - `CONNECTOR_TOKEN_KEY`: clave actual en base64 (32 bytes).
  - `CONNECTOR_TOKEN_KEY_VERSION`: entero ≥1 (default `1`).
  - `CONNECTOR_TOKEN_KEY_PREVIOUS`: opcional, clave anterior durante rotación.
  - `CONNECTOR_TOKEN_KEY_PREVIOUS_VERSION`: versión de la clave anterior.
- **Rotación:** los registros guardan su `token_key_version`. Al descifrar se elige la clave actual o la anterior según versión. Un job administrativo/manual re-cifra los tokens con la clave actual y actualiza `token_key_version`; luego se retira la clave anterior. Si la clave falta o el tag no verifica, el token se trata como inválido (`connection_needs_reauth`), se registra error sin secreto y no se reintenta en bucle.
- **Prohibiciones:** no usar la clave de sesión (`SESSION_SECRET`) ni derivarla de un secreto público; no loggear tokens, `code`, `state`, PKCE verifier, `client_secret` ni headers `Authorization`; no devolverlos por API/HTML; no incluirlos en `audit_logs.metadata`, evidencia ni webhooks.
- **Redacción:** helper central de redacción de logs/errores que reemplace valores de claves sensibles y query params (`code`, `access_token`, `refresh_token`, `state`, `token`, `client_secret`).

## 5. Flujo OAuth, conexión y ciclo de vida

### 5.1 Secuencia de conexión

```mermaid
sequenceDiagram
    participant U as Usuario (sesión web)
    participant W as Worker AlertLark
    participant D as D1
    participant P as Proveedor OAuth

    U->>W: POST /app/connections/:provider/start (sesión + formulario)
    W->>W: Verifica feature flag, proveedor permitido, plan/límites
    W->>D: Crea oauth_connection_states (state_hash, user_id, provider, PKCE cifrado, expira 10 min)
    W-->>U: 302 a authorize_url con client_id, redirect_uri exacta, state, PKCE, scopes de solo lectura
    U->>P: Consentimiento del dueño de la cuenta
    P-->>W: GET /oauth/connectors/:provider/callback?code&state
    W->>W: Valida sesión, state_hash, expiración, provider, PKCE
    W->>D: Marca state usado (atómico, un solo uso)
    W->>P: POST token_url (code + redirect_uri + PKCE verifier + client auth)
    P-->>W: access_token, refresh_token, expires_in, scopes
    W->>W: Valida scopes concedidos ⊇ requeridos; descarta tokens de logs
    W->>D: Cifra tokens y guarda/actualiza connection (estado active)
    W->>D: Audit log connection.connected (sin tokens)
    W-->>U: 302 a /app/connections (o /app/monitors/new?connection=...)
```

### 5.2 Reglas de OAuth

| Regla                     | Implementación propuesta                                                                                                                                             |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `state`                   | 256 bits aleatorios; en D1 solo SHA-256; un solo uso; expira en 10 min; cookie/estado ligado a sesión y provider; rechazo ante mismatch                              |
| PKCE                      | `S256` cuando el proveedor lo soporta (`code_challenge`/`code_verifier`); verifier cifrado en D1 y borrado al usar                                                   |
| Redirect URI              | Exacta y fija por proveedor: `${APP_URL}/oauth/connectors/<provider>/callback`; sin parámetros dinámicos; registrada en el portal del proveedor; HTTPS               |
| Scopes                    | Lista blanca definida en el registro del adaptador; solo lectura; si el proveedor devuelve scopes distintos se rechaza o se pide reconsentimiento                    |
| Intercambio de código     | Server-side; timeout 10 s; sin seguir redirects; validación de respuesta con Zod; tokens nunca en URL ni logs                                                        |
| `return_to`               | Solo rutas internas allowlist (`/app/connections`, `/app/monitors/new`); nunca URL externa                                                                           |
| Reconciliación de cuenta  | `external_account_id` se obtiene de endpoint de identidad del proveedor (no del cliente); para reconectar debe coincidir con la conexión existente                   |
| Refresh                   | Proactivo si `access_expires_at - now < 5 min`; un solo refresh a la vez por conexión; si el proveedor rota refresh token se guarda atómicamente                     |
| Error de refresh          | `invalid_grant`/401 ⇒ `needs_reauth`; monitores dependientes pasan a `degraded` con `connection_needs_reauth`; se emite un evento de salud; no se reintenta en bucle |
| Revocación en proveedor   | Al desconectar, llamar al endpoint de revocación si existe (best-effort, timeout 5 s), luego borrar tokens locales y marcar `revoked`                                |
| Callback duplicado/replay | State usado o inexistente ⇒ error genérico 400/403 sin intercambiar código; no crear conexión                                                                        |
| Multi-cuenta              | Un usuario puede conectar varias cuentas/workspaces del mismo proveedor; la UI debe distinguirlas por `display_name` y `external_account_id`                         |

### 5.3 Estados de la conexión

```mermaid
stateDiagram-v2
    [*] --> active: OAuth/API key validada
    active --> needs_reauth: refresh inválido / token revocado / scope faltante
    active --> revoked: usuario desconecta
    active --> error: error transitorio persistente / configuración inválida
    needs_reauth --> active: reconexión exitosa (mismo external_account_id)
    error --> active: reintento/reconfiguración exitosa
    needs_reauth --> revoked: usuario desconecta
    error --> revoked: usuario desconecta
    revoked --> active: reconexión explícita si se conserva fila (mismo external_account_id)
```

| Estado         | Significado                                             | Efecto en monitores                                                                                            | Acciones UI                                                       |
| -------------- | ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| `active`       | Tokens válidos (se refrescan si hace falta)             | Chequeo normal                                                                                                 | Desconectar, ver recursos, reconectar (si aplica)                 |
| `needs_reauth` | Token expirado/revocado o scope faltante                | Monitores dependientes `degraded` con `connection_needs_reauth`; se emite `monitor.degraded` una vez           | Botón **Reconectar**; **Desconectar**                             |
| `error`        | Error de configuración/API no recuperable temporalmente | Monitores dependientes `degraded` con el código correspondiente                                                | Reintentar test / reconectar / desconectar                        |
| `revoked`      | Usuario desconectó o eliminó tokens                     | Monitores dependientes se pausan (`active=0`) y quedan `degraded` con `connection_revoked`; no se borran datos | Reconectar (si la fila se conserva) o eliminar conexión/monitores |

Reglas de desconexión/borrado:

1. **Desconectar:** confirmar en UI; revocar en proveedor (best-effort); borrar tokens cifrados (`access_token_enc`, `refresh_token_enc`, `client_secret_enc`); `status='revoked'`, `revoked_at=now`; pausar monitores dependientes; auditar `connection.disconnected`.
2. **Reconectar:** el usuario pulsa Reconectar; se inicia OAuth con `connection_id` en el state; si `external_account_id` coincide, se actualizan tokens/scopes y estado `active`; los monitores siguen pausados hasta que el usuario pulse Reanudar (o acción explícita “reanudar monitores de esta conexión”).
3. **Eliminar conexión:** solo si no hay monitores referenciándola; si los hay, la UI exige primero pausar/eliminar/rebind; nunca se deja un `connection_id` colgando (FK restrict). Auditoría `connection.deleted`.
4. **Eliminar cuenta:** purga conexiones/tokens/monitores/datos según retención vigente; el audit_log conserva solo IDs sin PII ni tokens.

### 5.4 Variables de entorno propuestas

| Variable                                    | Tipo          | Ejemplo / regla                                                      |
| ------------------------------------------- | ------------- | -------------------------------------------------------------------- |
| `CONNECTORS_ENABLED`                        | Flag          | `false` por defecto; `true` solo tras aprobación                     |
| `CONNECTORS_PROVIDERS`                      | Allowlist     | Lista separada por comas (vacío = ninguno)                           |
| `CONNECTORS_BETA_USER_IDS`                  | Allowlist     | IDs de usuario habilitados para beta (opcional)                      |
| `CONNECTOR_TOKEN_KEY`                       | Secreto       | Base64 de 32 bytes; `wrangler secret put`; nunca en repo             |
| `CONNECTOR_TOKEN_KEY_VERSION`               | Secreto/texto | Entero ≥1                                                            |
| `CONNECTOR_TOKEN_KEY_PREVIOUS`              | Secreto       | Opcional durante rotación                                            |
| `CONNECTOR_TOKEN_KEY_PREVIOUS_VERSION`      | Texto         | Opcional                                                             |
| `CONNECTOR_GOOGLE_CLIENT_ID` / `_SECRET`    | Secreto/ID    | App OAuth de Google Cloud                                            |
| `CONNECTOR_MICROSOFT_CLIENT_ID` / `_SECRET` | Secreto/ID    | App registration de Microsoft Entra                                  |
| `CONNECTOR_NOTION_CLIENT_ID` / `_SECRET`    | Secreto/ID    | Integración pública/privada de Notion                                |
| `CONNECTOR_SHOPIFY_API_KEY` / `_SECRET`     | Secreto/ID    | App de Shopify Partner                                               |
| `CONNECTOR_HUBSPOT_CLIENT_ID` / `_SECRET`   | Secreto/ID    | App de HubSpot                                                       |
| `CONNECTOR_ATLASSIAN_CLIENT_ID` / `_SECRET` | Secreto/ID    | App de Atlassian Developer                                           |
| `CONNECTOR_STRIPE_CLIENT_ID` / `_SECRET`    | Secreto/ID    | Stripe Connect (o API key restringida para custom)                   |
| `CONNECTORS_CUSTOM_ENABLED`                 | Flag          | `false` por defecto; conector personalizado                          |
| `CONNECTORS_ALLOWED_CUSTOM_HOSTS`           | Allowlist     | Opcional; si está vacío, validar URL pública por SSRF y exigir HTTPS |

`Env` en `src/modules/shared/env.ts` debe declararlas como opcionales; las pruebas usan valores de test. `wrangler.toml` solo lleva flags no secretos (`CONNECTORS_ENABLED="false"`, etc.) cuando se apruebe; los secretos van por `wrangler secret` y GitHub Actions según el flujo actual.

## 6. Contrato de adaptadores

### 6.1 Registro de proveedores

Cada proveedor se registra con metadata estática (sin lógica en la tabla):

| Campo          | Descripción                                                                                                                 |
| -------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `id`           | Identificador estable (`google_workspace`, `notion`, `shopify`, ...); nunca cambia en producción                            |
| `label`        | Nombre visible (marca del proveedor)                                                                                        |
| `category`     | `docs`, `sheets`, `cms`, `ecommerce`, `crm`, `pm`, `billing`, `esign`, `storage`, `design`, `analytics`, `social`, `custom` |
| `authTypes`    | `oauth`, `api_key`, `custom_oauth`, `custom_api`, `mcp` (según proveedor)                                                   |
| `oauth`        | URLs de autorización/token/revocación, soporte PKCE, formato de client auth, scopes read-only                               |
| `capabilities` | `listResources`, `getSnapshot`, `webhooks` (informativo), `fields` (lista blanca de extracción)                             |
| `status`       | `planned`, `beta`, `ga`, `disabled`                                                                                         |
| `featureFlag`  | Flag o allowlist que lo habilita                                                                                            |
| `verification` | Requisitos de revisión del proveedor (Google, Meta, LinkedIn, Shopify app review, etc.)                                     |
| `docsUrl`      | Documentación oficial para implementadores                                                                                  |
| `limits`       | Notas de cuota/intervalo mínimo conocidas y fecha de verificación                                                           |

### 6.2 Interfaz propuesta

```ts
// Borrador de contrato; no es código de producción todavía.
export interface ConnectorDefinition {
  id: string;
  label: string;
  category: string;
  authTypes: AuthType[];
  status: 'planned' | 'beta' | 'ga' | 'disabled';
  capabilities: { listResources: boolean; getSnapshot: boolean; webhooks?: boolean };
  docsUrl: string;
}

export interface OAuthStartInput {
  userId: string;
  connectionId?: string;
  redirectUri: string;
  state: string;
  codeVerifier: string;
}

export interface OAuthTokenSet {
  accessToken: string;
  refreshToken?: string;
  scopes: string[];
  accessExpiresAt?: number;
  refreshExpiresAt?: number;
  externalAccountId?: string;
  displayName?: string;
  config?: Record<string, unknown>;
}

export interface ConnectorResource {
  ref: string; // string opaca, acotada y validada por el adaptador (no URL arbitraria)
  type: string; // 'google_sheet_range' | 'product' | 'page' | ...
  name: string;
  url?: string; // URL canónica informativa si existe
  metadata?: Record<string, string | number | boolean | null>;
}

export interface SnapshotInput {
  connection: ConnectionRecord; // tokens descifrados solo en memoria
  resourceRef: string;
  sourceConfig: SourceConfig; // validado con Zod
  fetchImpl: typeof fetch;
  now: number;
}

export interface ConnectorSnapshot {
  content: string; // canónico, <= 200 KB, determinista
  version?: string | null; // etag/updated_at/versión del proveedor si ayuda a diagnóstico
  metadata?: { resourceName?: string; resourceUrl?: string };
}

export interface ConnectorAdapter {
  definition: ConnectorDefinition;
  // Autenticación (los proveedores con token estático no implementan OAuth)
  buildAuthorizationUrl?(input: OAuthStartInput): Promise<string> | string;
  exchangeCode?(input: {
    code: string;
    redirectUri: string;
    codeVerifier: string;
    connectionId?: string;
  }): Promise<OAuthTokenSet>;
  refreshTokens?(input: { refreshToken: string; connectionId: string }): Promise<OAuthTokenSet>;
  revokeTokens?(input: { connection: ConnectionRecord }): Promise<void>;
  // Datos (solo lectura)
  getExternalAccount?(input: { accessToken: string; config?: Record<string, unknown> }): Promise<{
    externalAccountId: string;
    displayName: string;
  }>;
  listResources(input: {
    connection: ConnectionRecord;
    query?: string;
    cursor?: string;
    fetchImpl: typeof fetch;
  }): Promise<{ items: ConnectorResource[]; nextCursor?: string }>;
  validateResource(input: {
    connection: ConnectionRecord;
    ref: string;
    fetchImpl: typeof fetch;
  }): Promise<ConnectorResource>;
  getSnapshot(input: SnapshotInput): Promise<ConnectorSnapshot>;
  /** Declaración usada por pruebas: lista de campos/operaciones permitidas */
  readonly readOnly: true;
}
```

Reglas del contrato:

- `listResources` y `validateResource` nunca devuelven tokens ni PII innecesaria; paginan y limitan resultados (máx. 100 por página). Los recursos listables se acotan al scope concedido.
- `getSnapshot` **no** acepta URLs arbitrarias del cuerpo HTTP; solo `resourceRef` validado contra el proveedor. Para custom/MCP, URL validada por SSRF/allowlist (sección 9).
- `getSnapshot` no hace POST/PUT/PATCH/DELETE salvo los endpoints de token/refresh/revoke definidos en `oauth`; en pruebas se verifica que el método HTTP de lectura sea GET/consulta declarada y no se llamen endpoints de escritura.
- `content` se produce con la función común de normalización (sección 6.4); si supera 200 KB se lanza `snapshot_too_large` (no truncar en silencio).
- Errores normalizados con códigos saneados; el checker decide salud/retry con la tabla 7.2.
- Cualquier nueva operación de lectura necesita tests de contrato y revisión de scopes/términos.

### 6.3 `source_config` (versión 1)

```json
{
  "version": 1,
  "resource_ref": {
    "provider": "shopify",
    "shop_domain": "cliente.myshopify.com",
    "resource": "product",
    "product_id": "1234567890"
  },
  "extract": {
    "mode": "fields",
    "fields": [
      "title",
      "status",
      "variants.sku",
      "variants.price",
      "variants.compare_at_price",
      "variants.available"
    ],
    "max_chars": 200000
  }
}
```

- `resource_ref` es un objeto JSON con forma distinta por proveedor; se guarda también como string opaca en el contrato de adaptador (serialización canónica) o se mantiene objeto validado por Zod y `source_config_hash` se calcula sobre el JSON canónico. **Decisión de implementación:** guardar `resource_ref` como objeto en `source_config` y derivar una clave de recurso estable para logs (`sha256`/ID) sin exponer parámetros sensibles.
- `extract.mode`: `fields` (lista blanca de campos; recomendado) o `text` (texto completo normalizado de un documento o página, con `max_chars`). Los adaptadores publican la lista de campos permitidos; un campo desconocido se rechaza 400.
- Límites: `source_config` ≤ 8 KB; `resource_ref` ≤ 512 bytes serializado; `fields` ≤ 40 elementos, cada uno ≤ 100 caracteres; `max_chars` ≤ 200000 (default 200000 para modo texto; campos no pueden superarlo).
- **Inmutabilidad:** una vez creado el monitor, `source_config` no puede cambiar sin acción explícita de “cambiar fuente y reiniciar baseline”; el PATCH normal rechaza cambios de `resource_ref`, `extract.mode` o `fields` (o exige endpoint dedicado con confirmación y auditoría). Cambiar solo `name`/`client_label`/`interval`/`webhook_url` no toca el baseline.
- PII: el schema declara `fields` de solo lectura; los adaptadores impiden incluir campos de contacto/contenido sensible por defecto (p. ej. HubSpot contact email, Stripe customer data).

### 6.4 Normalización canónica del snapshot

| Regla                       | Especificación                                                                                                     |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Codificación                | UTF-8, sin BOM, saltos de línea `\n`; sin HTML crudo salvo texto normalizado del recurso                           |
| Orden                       | Claves de campos ordenadas alfabéticamente; variantes/registros ordenados por ID estable del proveedor             |
| Formato                     | Una línea por campo: `clave=valor`; arrays indexados `campo[0].sub=...` o por ID `campo[id].sub=...`               |
| Números                     | Precios en centavos + moneda ISO (`price=4900 USD`); decimales sin ceros superfluos; `null` explícito si aplica    |
| Fechas                      | ISO 8601 UTC; si la fecha es volátil se excluye del snapshot o se normaliza por día según adaptador                |
| Booleanos                   | `true`/`false`                                                                                                     |
| Texto                       | Trim, colapsar espacios repetidos; no eliminar contenido sustantivo; límite de 200 KB                              |
| Metadatos volátiles         | `etag`, `updated_at`, `request_id`, contadores de lectura no entran en el snapshot; pueden ir en `version`         |
| Hash                        | El pipeline calcula SHA-256 de `content` (con reglas Noise Guard aplicadas) y de `raw_content`, igual que web_html |
| Sin truncar silenciosamente | Si excede 200 KB ⇒ error estructural `snapshot_too_large`, monitor `degraded`, baseline no avanza                  |

Ejemplo de snapshot de precio (Shopify):

```text
available=true
compare_at_price=5900 USD
price=4900 USD
product_id=1234567890
sku=ABC-AZUL-M
status=active
title=Camiseta Azul
variant_id=9876543210
```

### 6.5 `resource_ref` y extracción por proveedor (prioritarios)

| Proveedor                 | `resource_ref` (ejemplo)                                                                    | Recursos listables                          | Snapshot mínimo sugerido                                                                           |
| ------------------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| **Google Workspace**      | `{ spreadsheet_id, sheet_name, range }`, `{ document_id }`, `{ file_id }`                   | Hojas de Sheets, Docs, archivos de Drive    | Valores de rango como filas `col=valor`; texto de Docs; metadatos de archivo (nombre/tipo/versión) |
| **Microsoft 365**         | `{ drive_id, item_id, worksheet?, range? }`, `{ site_id, list_id, item_id? }`               | OneDrive/SharePoint, libros/tablas/rangos   | Rango de Excel/lista de SharePoint como filas de campos; metadatos de archivo                      |
| **Notion**                | `{ page_id }` o `{ database_id, filter_id? }`                                               | Páginas/bases de datos compartidas al bot   | Título + propiedades seleccionadas + texto de bloques; filas de base ordenadas por ID              |
| **Shopify**               | `{ shop_domain, product_id, variant_ids? }` o `{ collection_id }`                           | Productos, variantes, colecciones           | Producto/variante con precio, precio comparativo, moneda, stock/disponible, estado, título, SKU    |
| **HubSpot**               | `{ portal_id, object, record_id, properties[] }` o `{ content_id, type }`                   | Formularios, landing pages, deals/records   | Propiedades elegidas de un registro; campos de formulario/landing (sin PII de contactos)           |
| **Atlassian**             | `{ cloud_id, issue_key }` o `{ cloud_id, jql }`; `{ cloud_id, page_id }`                    | Issues (JQL acotado), páginas de Confluence | Campos de issue (estado, resumen, prioridad, fechas, etiquetas); título/versión/texto de página    |
| **WordPress/WooCommerce** | `{ site_url, product_id }`, `{ site_url, post_id }`                                         | Productos, posts/páginas                    | Producto (precio, oferta, stock, estado, SKU) o campos de post/página                              |
| **Stripe**                | `{ account_id, product_id }`, `{ account_id, price_id }`, `{ account_id, payment_link_id }` | Productos, precios/planes, payment links    | Precio, moneda, intervalo, activo, importe de payment link; nunca datos de tarjeta/customer        |
| **Google Analytics/SEO**  | `{ property_id, report_id }`, `{ site_url, report }`                                        | Propiedades/recursos autorizados            | Métricas de periodo cerrado (tráfico, conversiones, cobertura)                                     |
| **Custom**                | `{ endpoint, method: 'GET', json_path?, fields? }` (endpoint validado HTTPS/público)        | Recursos declarados por el cliente          | JSONPath o campos seleccionados; texto canónico; sin credenciales en URL                           |

### 6.6 Fichas técnicas por proveedor prioritario

> Los endpoints y scopes exactos deben confirmarse en la documentación oficial el día de implementar; los valores son guía de diseño. Cualquier cambio se registra en la ficha del adaptador y en `provider_registry`.

#### Google Workspace (Sheets, Docs, Drive)

- **Auth:** OAuth 2.0 Authorization Code + PKCE; authorize `https://accounts.google.com/o/oauth2/v2/auth`; token `https://oauth2.googleapis.com/token`; revoke `https://oauth2.googleapis.com/revoke`.
- **Scopes propuestos:** `openid email` (identidad mínima), `https://www.googleapis.com/auth/spreadsheets.readonly`, `https://www.googleapis.com/auth/documents.readonly`. Para Drive: preferir **Google Picker con `drive.file`** para acceso por archivo o evaluar `drive.metadata.readonly`/`drive.readonly` (restringido, requiere verificación/security assessment). Documentar claramente el alcance.
- **Recursos:** hojas/rangos de Sheets (`spreadsheets.values.get`), documentos (`documents.get`), archivos de Drive (`files.get`/`files.list` según scope).
- **Snapshot:** valores del rango en orden de fila; para Docs, texto de párrafos/tablas; para Drive, metadatos estables.
- **Requisitos:** Google OAuth app verification para scopes sensibles; durante beta usar test users; política de privacidad y dominio; cuotas de API (Sheets 300 req/min por proyecto/por usuario; Drive 12k req/min; verificar antes de escalar).
- **Riesgos:** scopes amplios; archivos compartidos con el bot; datos personales en hojas; evitar listar todo el Drive en cada check.

#### Microsoft 365 (OneDrive, SharePoint, Excel, Teams)

- **Auth:** OAuth 2.0 Authorization Code + PKCE; `https://login.microsoftonline.com/common/oauth2/v2.0/authorize` y `/token`; cuenta trabajo/escuela o personal según recurso; `offline_access` para refresh.
- **Scopes propuestos:** `User.Read`, `Files.Read.All`, `Sites.Read.All` (revisar consentimiento admin); Teams/Outlook solo si se aprueba el caso (`Team.ReadBasic.All`, `ChannelMessage.Read.All`, `Mail.Read` son sensibles y no iniciales).
- **Recursos:** drive items, sitios/listas de SharePoint, worksheets/ranges de Excel vía Graph (`/me/drive/items/{id}`, `/sites/{site-id}/drive/...`, workbook API).
- **Requisitos:** registro de app Entra ID, redirect URI, permisos de aplicación/delegados; consentimiento de administrador para `*.Read.All` en muchos tenants; política de privacidad; algunos recursos no funcionan con cuentas personales.
- **Riesgos:** tokens y permisos amplios; Excel API puede fallar en libros complejos; límites de Graph; tenant restrictions.

#### Notion

- **Auth:** OAuth 2.0; authorize `https://api.notion.com/v1/oauth/authorize`; token `https://api.notion.com/v1/oauth/token`; autenticación del token endpoint con `Basic client_id:client_secret`; sin parámetro `scope` (los permisos se eligen en la pantalla de consentimiento y el usuario comparte páginas/bases).
- **Recursos:** `POST /v1/search` (páginas/bases compartidas), `GET /v1/pages/:id`, `GET /v1/blocks/:id/children`, `POST /v1/databases/:id/query`.
- **Snapshot:** título + propiedades seleccionadas; texto de bloques en orden; filas de base ordenadas por ID; `has_more`/paginación con tope.
- **Requisitos:** integración pública/privada en Notion; `Notion-Version` fijado; access token de larga duración (no refresh); rate limit promedio ~3 req/s (respetar 429/`Retry-After`); no leer todo el workspace si el usuario no lo autorizó.
- **MCP:** `https://mcp.notion.com/mcp` oficial, solo si se aprueba MCP; el flujo OAuth MCP deberá validarse aparte.

#### Shopify

- **Auth:** OAuth 2.0 por tienda: authorize `https://{shop}.myshopify.com/admin/oauth/authorize`, token `https://{shop}.myshopify.com/admin/oauth/access_token`; validar `hmac`, `state`, `shop` y `host`; scopes propuestos `read_products`, `read_inventory`, `read_content` (evitar `read_orders`/customer PII).
- **Recursos:** productos, variantes, colecciones, páginas/blog, inventarios; Admin GraphQL API con versión fijada (p. ej. `2026-10`, confirmar al implementar); webhooks opcionales (`products/update`) a futuro.
- **Requisitos:** app de Shopify Partner para OAuth pública (revisión de app si se distribuye) o custom app token para tiendas propias si se decide soportar; validar dominios `myshopify.com` (y custom domains con verificación); policy de privacidad; límites de Admin API (costos por bucket, respetar `Retry-After`).
- **Snapshot:** producto/variante seleccionado con campos de precio/stock; no listar todo el catálogo.

#### HubSpot

- **Auth:** OAuth 2.0; authorize `https://app.hubspot.com/oauth/authorize`; token `https://api.hubapi.com/oauth/v1/token`; scopes de lectura por objeto (p. ej. `crm.objects.deals.read`, `content`/páginas según portal de apps; **verificar nombres exactos**).
- **Recursos:** formularios, landing pages, listas, propiedades y objetos CRM (solo campos seleccionados); IDs de portal como `external_account_id`.
- **Requisitos:** app pública en HubSpot (revisión si se lista en marketplace); access token de vida corta (~30 min) con refresh; respetar límites de API (por segundo/diarios según plan del cliente).
- **PII:** no solicitar scopes de contactos salvo campos explícitos; no volcar listas de contactos ni emails.

#### Atlassian (Jira + Confluence)

- **Auth:** OAuth 2.0 Authorization Code + PKCE; authorize `https://auth.atlassian.com/authorize` con `audience=api.atlassian.com`, `prompt=consent`; token `https://auth.atlassian.com/oauth/token`; recursos accesibles `GET https://api.atlassian.com/oauth/token/accessible-resources` para `cloud_id`.
- **Scopes propuestos:** `read:jira-work`, `read:jira-user` (mínimo), `read:confluence-content.all`, `offline_access`; validar según API.
- **Recursos:** Jira issues por clave o JQL acotado (`/ex/jira/{cloudid}/rest/api/3/search` o endpoint vigente), campos seleccionados; Confluence páginas por ID (`/ex/confluence/{cloudid}/wiki/rest/api/content/{id}?expand=body.storage,version`).
- **Requisitos:** app en Atlassian Developer; distribución/revisión si es pública; tokens 1 h + refresh; límites de JQL y paginación; JQL debe limitar proyecto/IDs (no consultas abiertas masivas).
- **Riesgos:** datos de empleados/proyectos; JQL mal acotada puede consumir cuota; HTML de Confluence normalizado a texto.

#### WordPress + WooCommerce

- **Auth:** sin OAuth nativo en WordPress autoalojado; **Application Passwords** de WordPress (HTTPS) y **WooCommerce REST consumer key/secret** de solo lectura (permisos `read`). Para WordPress.com usar OAuth 2.0 si se soporta; documentar diferencia.
- **Recursos:** productos WooCommerce (`products/{id}`), posts/páginas (`wp/v2/posts/{id}`, `pages/{id}`), medios solo metadatos si se aprueba; validar `site_url` con SSRF y exigir REST API detectable.
- **Requisitos:** el usuario genera credenciales en su sitio; validar `site_url` público HTTPS; no permitir HTTP localhost/IP privada; credential cifrada; revocación borrando la app password/key.
- **Snapshot:** producto (precio, precio regular/oferta, stock, estado, SKU) o post/página (título, estado, extracto/contenido).

#### Stripe

- **Auth:** Stripe OAuth Connect (`https://connect.stripe.com/oauth/authorize` y `/oauth/token`, scope `read_only`, o restricted API key de solo lectura para casos custom); `stripe_user_id` como `external_account_id`. Alternativa: conector custom API key con permisos de lectura de productos/precios.
- **Recursos:** productos, precios/planes, payment links; webhooks opcionales de producto/precio.
- **Prohibido:** leer o almacenar customers, payment methods, charges con datos de tarjeta; si se consulta un objeto, usar campos mínimos.
- **Requisitos:** cuenta Stripe Connect si se usa OAuth para terceros; revisar términos; MCP oficial solo si se aprueba MCP; límites de API.

#### Conector personalizado (app propia del cliente)

| Modo                   | Requisitos                                                                                    | Flujo                                                                                    | Validación                                                                                                     |
| ---------------------- | --------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| **Custom API token**   | Endpoint HTTPS público GET; token bearer o header configurable (`Authorization`, `X-API-Key`) | Usuario pega token una vez; se cifra; nunca se devuelve                                  | URL pública (SSRF), HTTPS, timeout 10 s, máx. 1 MB respuesta, sin redirects, método GET; JSON/JSONPath/campos  |
| **Custom OAuth 2.0**   | App del cliente con Authorization Code + PKCE; endpoints authorize/token; scopes de lectura   | Cliente registra `client_id/secret`, endpoints y scopes; AlertLark usa redirect URI fija | URLs HTTPS públicas; state+PKCE; client_secret cifrado; validación de scopes                                   |
| **Webhook de entrada** | El cliente envía eventos firmados HMAC a un endpoint de AlertLark                             | Fase 2 del conector custom; deduplicar por id; recheck por API                           | Validar firma/timestamp/replay; no confiar en el body para alertar sin snapshot                                |
| **MCP remoto**         | Servidor MCP con OAuth 2.1/DCR/CIMD o bearer; herramienta de lectura                          | **Solo si el fundador aprueba MCP**; actualizar `AGENTS.md`/`MEMORY.md`                  | Allowlist de servidores, solo herramientas read-only, timeouts/SSRF, salida normalizada; prohibido write tools |

- **Contrato público del conector custom:** documentar en `/docs/connectors` (o página pública) los requisitos anteriores, con ejemplo de respuesta JSON y cómo se aplican `fields`/`json_path`. El cliente debe poder probar la conexión desde `/app/connections`.
- **Soporte:** el conector custom no promete integraciones a medida; los bugs del lado del cliente quedan fuera del SLA. Registro de errores accionable en UI (`invalid_token`, `endpoint_unreachable`, `invalid_response`, `too_large`).
- **MCP condicionado:** no crear tablas/código MCP hasta decisión; el diseño deja `auth_type='mcp'` y el módulo previsto, pero el flag `CONNECTORS_MCP_ENABLED` no existirá hasta aprobación explícita.

#### Otros proveedores (segunda ola)

| Proveedor                              | Auth / recurso                                                                                                                              | Notas de diseño                                                                                   |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| **Canva**                              | OAuth 2.0 + Connect API; diseños, carpetas, brand kits                                                                                      | Verificar scopes de lectura y disponibilidad de brand kit; no renderizar diseños; revisión de app |
| **DocuSign / PandaDoc / Dropbox Sign** | OAuth 2.0 + APIs de e-signature; plantillas/envelopes                                                                                       | Solo metadatos y estado; no descargar contratos completos ni firmantes; datos legales sensibles   |
| **Dropbox / Box**                      | OAuth 2.0 + APIs de archivos; listado/metadatos/versiones                                                                                   | Scopes de lectura amplios; no descargar binarios; webhooks opcionales                             |
| **Pipedrive / Attio**                  | OAuth/API key + API CRM; deals/personas/actividades (campos seleccionados)                                                                  | Pipedrive tiene MCP nativo (condicionado a aprobación); evitar PII de contactos                   |
| **GoHighLevel**                        | OAuth 2.0 + API; funnels, forms, calendars, pipelines                                                                                       | Verificar scopes por agencia/subcuenta; útil para agencias de marketing                           |
| **FreshBooks / QuickBooks / Xero**     | OAuth 2.0 + APIs contables; facturas, presupuestos, listas de precios                                                                       | Datos financieros sensibles; fase posterior; solo lectura                                         |
| **Teamwork**                           | OAuth 2.0/API; proyectos, tareas                                                                                                            | Nicho agencias; campos estables y ruido acotado                                                   |
| **Google Analytics / Search Console**  | OAuth 2.0; reportes de analítica/SEO                                                                                                        | Periodos cerrados; latencia de datos; cuotas; no alertar métricas minuto a minuto                 |
| **Redes sociales propias**             | OAuth según plataforma (Meta, X, TikTok, LinkedIn, YouTube); ver [Precios y redes](../research/alertlark-connectors-pricing-social-2026.md) | Solo cuentas autorizadas; revisión de app; costos/cuotas; no competidores ni scraping             |

## 7. Integración con el pipeline existente

### 7.1 Chequeo de un monitor conectado

```mermaid
sequenceDiagram
    participant Cron as Cron / scheduler
    participant Chk as Checker
    participant Src as sources.ts
    participant Conn as Connector adapter
    participant P as Proveedor API
    participant D as D1
    participant Notify as Notifier / Evidence

    Cron->>Chk: monitores due (web_html y connected_app)
    Chk->>D: SELECT monitor + connection
    alt connection no activa o token inválido
        Chk->>D: monitor degraded (connection_needs_reauth/revoked)
        Chk->>Notify: evento monitor.degraded (una transición)
    else connection activa
        Chk->>Src: fetchSnapshot(monitor, connection)
        Src->>Conn: descifra token en memoria / refresh si expira
        Conn->>P: GET/POST lectura del recurso
        P-->>Conn: datos
        Conn-->>Src: snapshot canónico
        Src-->>Chk: content + rawContent + version
        Chk->>Chk: normaliza, aplica Noise Guard, hashes, diff
        alt sin baseline
            Chk->>D: snapshot baseline + healthy
        else hash igual al baseline
            Chk->>D: actualiza timestamps/daily stats (sin snapshot)
        else cambio válido
            Chk->>D: change_candidate pending + verify_after
        end
    end
```

- **Selección de origen:** `source_type='web_html'` usa el fetcher actual; `connected_app` usa el registro de conectores. El resto del algoritmo (baseline, candidatos, verificación, reglas, eventos, retención) se comparte.
- **Verificación:** el re-chequeo de un candidato conectado vuelve a llamar al proveedor con la misma `source_config` y conexión. Si el contenido coincide con el candidato ⇒ confirmar; si coincide con baseline ⇒ `transient`; si es otro valor válido ⇒ `superseded` y nuevo candidato.
- **Errores durante verificación:** si falla por auth/permiso (`connection_needs_reauth`, `insufficient_scope`, `resource_not_found`), el monitor pasa a `degraded` inmediatamente, el candidato **no se descarta** y no se incrementa `verify_attempts` por errores estructurales de conexión; se reintenta cuando la conexión se recupere o el scheduler lo reevalúe. Errores transitorios de red/5xx sí cuentan para `verify_attempts` y salud como en web_html.
- **Baseline y salud:** las mismas invariantes de `blueprint/SCHEMA.md`: fallo estructural no avanza baseline ni crea candidatos; `degraded` emite evento una vez; `recovered` al primer chequeo válido; `rebaseline` manual no alerta. El fallo de conexión (`401/403/scope/recurso eliminado`) se considera estructural para el monitor.
- **Refresh de tokens:** antes de cada fetch, si `access_expires_at` está a ≤5 min o es `null` con refresh disponible, se refresca. Un solo refresh concurrente por conexión (claim atómico en D1 o ejecución secuencial del scheduler); si otro check ya refrescó (`last_refreshed_at` reciente), se relee la conexión. Si el proveedor rota refresh token, se guarda el nuevo cifrado; si falla, se marca `needs_reauth` y se degradan monitores dependientes.
- **Doble llamada por cambio:** presupuestar que un cambio candidato consume 2 llamadas (check + verificación) y hasta 4 si hay reintentos. Los monitores conectados de alto costo (p. ej. YouTube search o X) requieren intervalos mínimos más largos o no se ofrecen en planes bajos.
- **Webhooks de proveedor:** no son requisito del primer release. Si se agregan, solo disparan un check adelantado; la verificación y el snapshot siguen siendo por API. Validar firma, timestamp y deduplicación.

### 7.2 Mapeo de errores y salud

| Condición / código normalizado                | ¿Reintentable?                 | Efecto en conexión                            | Efecto en monitor                                                   | Motivo visible (`health_reason`)   |
| --------------------------------------------- | ------------------------------ | --------------------------------------------- | ------------------------------------------------------------------- | ---------------------------------- |
| `connection_needs_reauth`                     | No                             | `needs_reauth` (si refresh inválido/revocado) | `degraded` inmediato; emite `monitor.degraded` una vez              | `connection_needs_reauth`          |
| `connection_revoked`                          | No                             | `revoked`                                     | `active=0`; `degraded` con `connection_revoked`; sin checks         | `connection_revoked`               |
| `insufficient_scope`                          | No                             | `needs_reauth`                                | `degraded` inmediato; pide reconectar                               | `insufficient_scope`               |
| `resource_not_found` / `invalid_resource_ref` | No                             | `active` (puede seguir para otros monitores)  | `degraded` inmediato; el baseline no se toca                        | `resource_not_found`               |
| `snapshot_too_large` / `snapshot_invalid`     | No                             | `active`                                      | `degraded` inmediato; no truncar ni avanzar baseline                | `snapshot_invalid`                 |
| `provider_429` / `rate_limited`               | Sí (con `Retry-After` acotado) | `active`                                      | Cuenta como fallo transitorio; 2 consecutivos ⇒ `degraded`; backoff | `rate_limited`                     |
| `provider_5xx` / `network_error` / `timeout`  | Sí                             | `active`                                      | Cuenta como fallo transitorio; 2 consecutivos ⇒ `degraded`          | `provider_error` / `network_error` |
| `provider_4xx` (400/404 inesperado)           | No                             | `error` si es de configuración                | `degraded` estructural                                              | `provider_error`                   |
| `internal_error`                              | Según caso                     | `active`                                      | Fallo del check; 2 consecutivos ⇒ `degraded`; log con request_id    | `internal_error`                   |

- Los códigos exactos se documentan en la tabla 7.2; los mensajes de proveedor se sanean (sin tokens, sin cuerpos completos) y se guardan como máximo 300 caracteres.
- Al recuperarse un monitor (`primer check válido`), se emite `monitor.recovered` y se reanuda el baseline congelado; no se borra el candidato pendiente salvo que el pipeline lo resuelva.

### 7.3 Contrato de eventos, API y evidencia

- **API de monitores:** los endpoints `/api/v1/monitors` aceptan campos aditivos para crear/leer monitores conectados:
  - `source_type`: `web_html` (default) o `connected_app`.
  - `connection_id`, `source_label`, `source_config` (objeto, solo en creación; en lecturas se devuelve `source_config` sin secretos; `resource_ref` puede devolverse enmascarado si contiene datos sensibles, pero el dueño puede ver IDs de su recurso).
  - `url` sigue presente; en conectados es la URL canónica/informativa del recurso (validada como HTTPS pública o URL del proveedor; el checker no la usa para fetch directo).
  - Respuesta incluye `source_type`, `connection` resumida (`id`, `provider`, `display_name`, `status`) sin tokens ni configs internas.
  - Validación: si `source_type='connected_app'` requiere `connection_id` y `source_config`; rechaza si la conexión no es del usuario, no está `active` o el proveedor no está permitido; el límite de monitores y el intervalo se validan contra el plan vigente.
- **Webhook al cliente:** el envelope actual se mantiene compatible; se agregan campos aditivos en `monitor`:
  ```json
  {
    "id": "mon_...",
    "name": "...",
    "url": "https://store.myshopify.com/products/...",
    "client_label": "...",
    "source_type": "connected_app",
    "source": { "provider": "shopify", "label": "Camiseta Azul" }
  }
  ```
  `url` sigue siendo string; para `connected_app` es informativa. Los receptores existentes que ignoran campos extra no se rompen. No se incluyen tokens, scopes ni secretos.
- **Eventos de salud:** `monitor.degraded`/`monitor.recovered` con `details.reason` y `details.error_code`; para conectores incluir `details.source_type` y `details.provider` (aditivo). El `event_id` y la firma no cambian.
- **Evidence Report:** el payload congelado incluye `source_type`, `provider` y `source_label` en cada monitor conectado; los diffs son los snapshots canónicos; no incluye tokens, client secrets, IDs internos de usuario ni PII. Se puede mantener `schema_version` aditivo (opcional) y renderizar “Fuente: Shopify · Producto X” en lugar de URL cuando aplique. La cuota, expiración y revocación no cambian.

## 8. API y UI propuestas

### 8.1 Rutas web (sesión requerida, POST con protección CSRF/same-site)

| Método | Ruta                                                     | Propósito                                                                               |
| ------ | -------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| GET    | `/app/connections`                                       | Lista conexiones, estado, último uso, monitores asociados, botones conectar/desconectar |
| GET    | `/app/connections/new`                                   | Catálogo de proveedores disponibles según flags/allowlist y guía de cada uno            |
| POST   | `/app/connections/:provider/start`                       | Inicia OAuth o muestra formulario de credenciales (WordPress/WooCommerce, custom API)   |
| GET    | `/oauth/connectors/:provider/callback`                   | Callback OAuth: valida state/sesión, intercambia código, guarda tokens, redirige        |
| POST   | `/app/connections/:id/reconnect`                         | Inicia reconexión de una conexión `needs_reauth`/`revoked`                              |
| POST   | `/app/connections/:id/disconnect`                        | Revoca tokens, pausa monitores, marca `revoked`; confirmación explícita                 |
| POST   | `/app/connections/:id/delete`                            | Elimina conexión (solo sin monitores referenciando); auditoría                          |
| GET    | `/app/connections/:id/resources`                         | Selector de recursos de la conexión (paginado/buscable) para crear monitor              |
| POST   | `/app/connections/custom`                                | Crea conexión custom (API token/OAuth); token aceptado una vez y cifrado                |
| POST   | `/app/monitors/connected` (o reutilizar `/app/monitors`) | Crea monitor conectado; valida recurso, extracción, límites y baseline inicial          |

- La creación de monitor conectado puede reutilizar `/app/monitors/new` con `?connection=...` y el formulario existente; el handler debe validar el origen y no permitir inyectar `url`/`connection_id` arbitrarios.
- Formularios con etiquetas accesibles, mensajes de error asociados, confirmación para desconectar/eliminar y foco gestionado; sin tokens en campos ocultos ni en HTML después de guardar.

### 8.2 Rutas API REST (`/api/v1`, API key del usuario)

| Método | Ruta                                | Propósito                                                                                         |
| ------ | ----------------------------------- | ------------------------------------------------------------------------------------------------- |
| GET    | `/api/v1/connections`               | Lista conexiones del usuario (sin tokens)                                                         |
| POST   | `/api/v1/connections`               | Crea conexión custom (api_key/custom_oauth); OAuth interactivo solo por web                       |
| GET    | `/api/v1/connections/:id`           | Detalle de conexión (estado, scopes, último error saneado, monitores asociados)                   |
| POST   | `/api/v1/connections/:id/revoke`    | Desconecta/revoca tokens y pausa monitores dependientes                                           |
| DELETE | `/api/v1/connections/:id`           | Elimina conexión sin monitores dependientes                                                       |
| GET    | `/api/v1/connections/:id/resources` | Lista recursos paginados (`query`, `type`, `cursor`), solo dueño                                  |
| GET    | `/api/v1/connections/:id/usage`     | Consumo agregado (llamadas/errores) del plan/allowlist, sin contenido                             |
| POST   | `/api/v1/monitors`                  | Extendido con `source_type`, `connection_id`, `source_config`, `source_label`                     |
| PATCH  | `/api/v1/monitors/:id`              | Extendido pero **no** permite cambiar `source_type`/`connection_id`/config sin endpoint explícito |

- Las rutas de conexiones usan `requireApiKey` y filtran por `user_id`; nunca aceptan `user_id` del cliente. Errores consistentes con el resto de la API; no devolver stack traces.
- El detalle de conexión no devuelve `access_token_enc`, `refresh_token_enc`, `client_secret_enc`, `config_json` completo si contiene secretos; devuelve solo metadata segura (`provider`, `display_name`, `scopes`, `status`, fechas, `external_account_id` si no es sensible).
- Rate limiting básico por usuario/IP en start/callback/custom (si el entorno lo permite; al menos límites de intentos y tamaño de body).

### 8.3 Validaciones de entrada

| Campo / caso                       | Regla                                                                                                                                           |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `provider`                         | Debe existir en el registro y estar habilitado por flag/allowlist; no aceptar strings libres                                                    |
| `connection_id`                    | Formato `conn_<uuid>`; pertenece al usuario; estado permitido para crear monitor (`active`)                                                     |
| `source_label`                     | 1–160 caracteres, sin HTML; se escapa al renderizar                                                                                             |
| `source_config`                    | Zod `.strict()`; ≤8 KB; `version=1`; `resource_ref` validado por adaptador; campos en lista blanca                                              |
| `url` en monitor conectado         | HTTPS pública o URL canónica del proveedor; se valida con `validatePublicUrl` cuando sea posible; no se usa para fetch directo en connected_app |
| `resource_ref` custom              | URL HTTPS pública (SSRF), sin credenciales en URL, sin IP privada; método GET; `json_path` ≤200 chars                                           |
| `interval_minutes`                 | Mínimo del plan y mínimo del proveedor si aplica; máximo razonable (p. ej. 7 días; validar con producto)                                        |
| `client_id`/endpoints custom OAuth | URL HTTPS pública; scopes limitados; `client_secret` obligatorio y cifrado; redirect URI fija                                                   |
| Tokens API key custom              | Longitud máxima 4096; se acepta una vez; no se devuelve; se cifra; se rechaza si viene vacío                                                    |
| Límite de conexiones               | Decisión pendiente; mientras tanto, al menos limitar por plan (ver sección 10) y evitar conexiones huérfanas                                    |

## 9. Seguridad, privacidad y cumplimiento

### 9.1 Amenazas y mitigaciones

| Superficie / amenaza                  | Impacto                                                       | Mitigación propuesta                                                                                                                                                     |
| ------------------------------------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Robo de tokens desde D1 o backups     | Acceso a cuentas de clientes                                  | AES-256-GCM con clave en Worker Secret; AAD por conexión/proveedor/tipo; nunca tokens en claro; backups con retención                                                    |
| Fuga de token en logs, errores o HTML | Compromiso de cuenta                                          | Redacción central; prohibido loggear headers/body OAuth; tests con grep de tokens; no renderizar tokens ni configs                                                       |
| CSRF / login CSRF en OAuth            | Vincular una cuenta atacante a la sesión víctima o viceversa  | `state` aleatorio de un solo uso ligado a sesión/user/provider; PKCE; cookie `SameSite=Lax`; POST para iniciar; redirect URI exacta                                      |
| OAuth mix-up / redirect abierto       | Código enviado al atacante o sesión redirigida a dominio malo | Redirect URI registrada y fija; validar `return_to` contra allowlist; no aceptar URLs de retorno externas                                                                |
| IDOR en conexiones/monitores/recursos | Leer o operar conexiones de otro usuario                      | Todas las consultas por `user_id`; tests de aislamiento con dos usuarios; `connection_id` verificado contra dueño                                                        |
| SSRF vía conector custom/MCP/webhook  | Acceso a red interna/metadata                                 | `validatePublicUrl` en todas las URLs; HTTPS; sin redirects automáticos; bloqueo de IP privadas/link-local/loopback; timeout 10 s; max 1 MB; allowlist opcional de hosts |
| Permisos excesivos o write actions    | Modificar datos del cliente o incumplir términos              | Scopes read-only; contratos de adaptador sin métodos de escritura; revisión de PRs; lista blanca de endpoints                                                            |
| Respuesta maliciosa/XSS en snapshot   | Robo de sesión o ejecución en dashboard/reporte               | Escape por defecto; sin `innerHTML` con contenido; CSP; límites de tamaño y saneamiento                                                                                  |
| PII en snapshots/eventos/reportes     | Incumplimiento de privacidad                                  | Campos seleccionados; prohibición de contactos/conversaciones/datos de tarjeta; revisión por adaptador; Evidence sin PII                                                 |
| Cuota agotada o abuso de API          | Costos/errores en cascada                                     | Límites por plan, `connector_usage_daily`, backoff, cache/ETag, allowlist beta, corte por presupuesto                                                                    |
| Revocación no efectiva                | Acceso residual                                               | Borrar tokens al desconectar; revocar en proveedor best-effort; reintentos administrativos; auditoría                                                                    |
| Dependencia de proveedor/ToS          | Bloqueo de app o cuenta                                       | Solo APIs oficiales; revisión de términos por adaptador; feature flags por proveedor; no scraping                                                                        |
| Filtración de secretos de apps OAuth  | Suplantación de AlertLark                                     | Secrets en Cloudflare/GitHub; rotación; no commit; mínimo privilegio en redirect/scopes                                                                                  |

### 9.2 Aislamiento multi-tenant y autoría

- **Quién puede conectar:** en el MVP de conectores, el usuario autenticado (dueño de la cuenta AlertLark) conecta sus propias cuentas o las de sus clientes cuando tiene permisos de administrador en ellas. El consentimiento ocurre en el proveedor (pantalla OAuth o credenciales de app). Si la agencia conecta la cuenta de un cliente, debe tener autorización del cliente; AlertLark documenta esto en términos y en la UI.
- **Titularidad:** los monitores, conexiones y snapshots pertenecen al usuario de AlertLark que los creó; el `client_label` es solo una etiqueta organizativa, no un control de acceso. Roles/equipos quedan fuera de alcance (Fase 5).
- **Desconexión:** el usuario puede desconectar y revocar; no hay acceso de admin a tokens (admin solo ve agregados de estado/costos, sin secretos).
- **Eliminación:** al eliminar cuenta se revocan tokens y se purgan conexiones/monitores; la evidencia se rige por la retención existente. Documentar en la política de privacidad la lista de proveedores y el tipo de datos tratados.

### 9.3 Privacidad y cumplimiento

- Actualizar política de privacidad y términos antes de habilitar conectores: finalidad, proveedores, datos tratados, retención, subencargados, derechos ARCO/GDPR, contacto de soporte (`sopothlark@gmail.com` cuando se aplique en código/config), revocación y eliminación.
- No usar datos de conectores para entrenar modelos ni venderlos (coherente con `SECURITY.md`).
- Evitar PII innecesaria: no leer contactos, conversaciones, respuestas de formularios, clientes de pagos ni documentos completos si alcanza metadatos/campos.
- Cumplir términos de API de cada proveedor (p. ej. restricciones de datos, almacenamiento, atribución) y **no implementar** perfiles públicos de redes/scraping sin aprobación legal explícita.
- Documentar por proveedor: scopes, datos leídos, retención, subencargados, y si requiere aprobación de negocio/revisión de app.

### 9.4 Auditoría y operaciones de seguridad

- Acciones auditadas (sin secretos): `connection.connected`, `connection.reconnected`, `connection.refreshed`, `connection.refresh_failed`, `connection.disconnected`, `connection.deleted`, `connection.revoked`, `monitor.connected_created`, `monitor.source_changed`, `monitor.rebaselined` (ya existe), `custom_connection.created` (sin token).
- Admin de solo lectura: agregados por proveedor/estado (conexiones activas, `needs_reauth`, tasa de 429, llamadas del día), sin exponer tokens ni recursos de clientes.
- Runbook de incidentes de conectores: 1) `CONNECTORS_ENABLED=false`/quitar proveedor de allowlist; 2) desconectar/revocar conexiones afectadas; 3) rotar `CONNECTOR_TOKEN_KEY` si se sospecha fuga de clave; 4) revocar apps OAuth/client secrets en el proveedor; 5) revisar logs con `request_id` (sin tokens); 6) notificar si corresponde; 7) registrar en `blueprint/MEMORY.md`.
- Rotación de claves: procedimiento documentado en runbook de Fase 4; pruebas de cifrado/descifrado con clave anterior.

## 10. Cuotas, costo y observabilidad

### 10.1 Límites de planes (propuesta sujeta a decisión)

- Los monitores conectados **cuentan contra `maxMonitors`** del plan y respetan `minIntervalMinutes` (Free 1 monitor activo total/60 min — el límite de 1 monitor se actualizó el 2026-12-28, antes 2 monitores; los intervalos se actualizaron el 2027-01-01: Starter 15/30 min; Pro 60/15 min, con Pro 10 min diferido) — no crear un sistema paralelo de cuotas salvo decisión. El tope `maxConnectedChecksPerDay = 48` por conexión/día se mantiene sin cambios y limita de facto los conectores a ~30 min por monitor conectado (Pro 15 min serían 96 checks/día si no aplicara el tope; Pro 10 min serían 144/día).
- El intervalo efectivo es `max(intervalo elegido, mínimo del plan, mínimo del proveedor)`. Cada adaptador declara su mínimo recomendado por cuota/costo (p. ej. YouTube search o X con límites más estrictos; si no se puede cumplir, el proveedor no se ofrece en ese plan).
- Límite de conexiones propuesto: `maxConnections = max(1, maxMonitors del plan)` por defecto, configurable; Free puede conectar (para probar el wedge) o solo Starter/Pro (decisión pendiente).
- `connector_usage_daily` permite cortar o degradar checks si una conexión/proveedor supera un presupuesto diario configurable (`CONNECTOR_DAILY_CALL_BUDGET` opcional); por defecto sin tope adicional hasta medir.
- No se requiere Workers Paid/Queues para los conectores en sí; si la carga supera el límite del plan gratuito, se pausa la habilitación y se pide decisión de presupuesto (enlaza con #12). La escalera vigente (Free 1 h / Starter 30 min / Pro 15 min) no tiene Workers Paid como prerrequisito; Pro 10 min queda diferido hasta contar con Workers Paid ($5/mes) y subir `CHECK_BATCH_LIMIT` con margen (2027-01-01).

### 10.2 Fórmula de presupuesto de llamadas

```text
llamadas/mes ≈ monitores_activos × (43,200 / intervalo_minutos)
              × (1 + tasa_cambios × verificaciones_promedio)
              + listados_de_recursos + refreshes_de_token
```

- Ejemplo: 15 monitores Starter a 30 min = 15 × 1,440 = 21,600 checks/mes; si 10% cambia y verifica 2 veces, ~25,920 llamadas/mes al proveedor, más refreshes (sujeto al tope manteniendo `maxConnectedChecksPerDay = 48` por conexión/día).
- El costo real es en cuota del proveedor y CPU/D1 de Cloudflare; medir con `connector_usage_daily` antes de habilitar planes altos.
- Cachear respuestas de listado de recursos por sesión (no persistir contenido); usar `ETag`/`If-None-Match`/delta cuando el proveedor lo permita (fase posterior).

### 10.3 Features flags y despliegue progresivo

1. `CONNECTORS_ENABLED=false` por defecto; código y migración desplegados sin efecto.
2. Activar en local/tests con proveedores fake y claves de test.
3. Beta con `CONNECTORS_PROVIDERS=google_workspace,...` y `CONNECTORS_BETA_USER_IDS` (o allowlist de beta existente).
4. Habilitar proveedor por proveedor tras cumplir checklist de la sección 12.
5. Si algo falla: quitar proveedor de la allowlist o apagar el flag; los monitores conectados quedan `degraded`/pausados, no se corrompe baseline.

### 10.4 Observabilidad

- **Logs JSON** (helper existente): `event` (`connector.check`, `connector.oauth`, `connector.refresh`, `connector.resource_list`, `connector.error`), `request_id`, `user_id`/`connection_id` (IDs, no tokens), `provider`, `outcome`, `duration_ms`, `status_code`, `error_code`; nunca contenido, tokens, scopes completos con datos raros ni queries con secretos.
- **Métricas/agregados:** `connector_usage_daily` (llamadas, errores, 429, bytes); endpoint admin de solo lectura con totales por proveedor/día; alertas de salud del Worker existentes.
- **Alertas operativas:** tasa de error 401/403/429 por proveedor, conexiones `needs_reauth` acumuladas, refresh failures, checks conectados degradados > N; revisar en dashboard admin o GitHub Actions watchdog (cuando exista #3).
- **Trazabilidad:** cada check registra `connection_id`/monitor en logs; `request_id` permite seguir una ejecución; no se registra el snapshot completo en logs.

## 11. Estrategia de pruebas y criterios de aceptación

### 11.1 Pruebas unitarias y de integración (Vitest + Workers/D1)

| Área                    | Pruebas mínimas                                                                                                                                                                                                                                                              |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cifrado                 | Roundtrip AES-256-GCM; IV aleatorio; AAD distinto falla; ciphertext manipulado falla; rotación de clave (actual/anterior); falta de clave ⇒ error controlado; nunca loggear token                                                                                            |
| OAuth                   | State válido/vencido/usado/mismatch de usuario/provider; PKCE correcto/incorrecto; scopes faltantes; callback duplicado; redirect URI exacta; intercambio fallido no crea conexión                                                                                           |
| Conexiones CRUD         | Alta OAuth/API key/custom; listar sin tokens; desconectar borra tokens y pausa monitores; reconectar actualiza misma conexión; eliminar bloqueado con monitores; aislamiento entre dos usuarios                                                                              |
| Adaptadores (contrato)  | Para cada adaptador: `listResources` pagina y no filtra datos ajenos; `validateResource` rechaza refs inválidas; `getSnapshot` determinista (misma entrada ⇒ mismo content/hash); campos desconocidos rechazados; no se llaman endpoints de escritura; límite 200 KB ⇒ error |
| Fixtures de proveedores | Respuestas reales sanitizadas (sin tokens/PII) para Google/Shopify/Notion/etc.; casos de paginación, 429, 401, recurso eliminado, cambios de esquema                                                                                                                         |
| Pipeline conectado      | Baseline inicial; cambio candidato; re-chequeo confirma/transient/superseded/expired; auth falla ⇒ degraded sin avanzar baseline; recuperación ⇒ recovered; Noise Guard sobre snapshot; evidencia sin tokens/PII                                                             |
| Migración               | Aplicar `0006` sobre copia con datos de fases 0–3; comparar filas/hashes; triggers de invariantes; rollback/backup documentado                                                                                                                                               |
| Seguridad               | SSRF en custom API/MCP/webhook (localhost, IP privada, redirect, esquema no HTTPS); XSS en snapshot/reporte; open redirect en `return_to`; redacción en logs/errores; rate limit de start/callback                                                                           |
| Frontend/UX             | Página conexiones accesible (axe en navegador real pendiente de Fase 0/2), estados y errores, confirmación de desconexión, sin tokens en HTML                                                                                                                                |
| Performance             | 100 monitores conectados simulados no exceden CPU/latencia del plan; D1 writes acotados; E2E con fetch mock                                                                                                                                                                  |

- **Sin llamadas reales en CI:** todos los proveedores usan `fetch` inyectado/fixtures. Las pruebas live (si se hacen) son manuales en beta con cuentas de prueba y credenciales fuera del repo.
- **Cobertura de adaptador:** cada nuevo adaptador debe pasar la suite común de contrato + tests propios; sin tests no se habilita el proveedor.
- **Criterio de aceptación de fase:**
  - `connectors` núcleo: OAuth + vault + `/app/connections` + auditoría + tests de seguridad; `CONNECTORS_ENABLED=false` sigue siendo el default.
  - Primer adaptador: lectura de un recurso real en beta, snapshot determinista, monitor conectado crea baseline, cambio real verificado genera evento/Evidence según plan, token revocado degrada el monitor y reconectar recupera.
  - Cada adaptador: checklist de proveedor (sección 12.2) firmada en el PR/issue.

## 12. Despliegue, migración y checklist de proveedor

### 12.1 Orden de implementación (propuesto)

```mermaid
flowchart LR
  D0[F0 Decisiones del fundador] --> C1[CN-1 Núcleo conexiones + vault + UI]
  C1 --> C2[CN-2 Monitor connected_app + checker + eventos + API]
  C2 --> A1[CN-3 Adaptadores piloto:\nSheets/Shopify/Notion/WooCommerce]
  A1 --> A2[CN-4 HubSpot / Jira / Microsoft 365 / Stripe]
  A2 --> A3[CN-5 Custom connector OAuth/API]
  A3 --> A4[CN-6 Segunda ola:\nCanva, DocuSign, Dropbox/Box,\nAnalytics, Pipedrive, etc.]
  A2 --> S1[CN-7 Redes propias + Ads\nsolo con revisión de app y presupuesto]
  A3 --> M1[CN-8 Cliente MCP\nsolo si se aprueba]
```

### 12.2 Checklist antes de habilitar un proveedor en producción

1. Documentación oficial revisada y enlazada en la ficha del adaptador; scopes exactos confirmados.
2. Redirect URI registrada y probada en el portal del proveedor; política de privacidad/términos publicados y URL de eliminación de datos si aplica.
3. App OAuth verificada/revisada según proveedor o modo beta con test users documentado; límites de usuarios/plan entendidos.
4. Scopes de solo lectura confirmados; ninguna operación de escritura ni endpoint de PII innecesaria.
5. Cuota/límites y mínimo de intervalo definidos; presupuesto de llamadas calculado.
6. Tests unitarios/de contrato/fixtures verdes; prueba manual en beta con cuenta de prueba; error auth/revocación verificado.
7. Términos de API y restricciones de datos revisados; impacto en privacidad documentado.
8. Flag/allowlist configurada; runbook de incidentes y rollback listos; auditoría verifica conexión/desconexión sin secretos.
9. Evidencia de que no se filtran tokens en logs/HTML/errores; revisión de redacción.
10. Soporte actualizado: ayuda de conexión, errores comunes y correo de soporte vigente (`sopothlark@gmail.com` cuando se aplique).

### 12.3 Migración y rollback

- Antes de aplicar `0008_connectors.sql` en D1 remota: backup export (`wrangler d1 export`), prueba local con migraciones aplicadas, revisión de triggers/índices, verificación de row counts de `monitors`, `snapshots`, `events`.
- La migración es aditiva sobre tablas (`connections`, `oauth_connection_states`, `connector_usage_daily`) y columnas nuevas en `monitors`; no modifica datos existentes. Los triggers de invariantes se aplican después de añadir columnas y antes de habilitar el flag.
- Rollback de código: `CONNECTORS_ENABLED=false` y deploy de versión anterior; las columnas extra no rompen el código viejo si las consultas seleccionan columnas explícitas (revisar `SELECT *`). No hacer `DROP` de columnas/tablas en producción sin aprobación y backup; los datos conectados quedan inertes.
- Después de habilitar un proveedor y si hay incidente: quitar de `CONNECTORS_PROVIDERS`, desconectar conexiones afectadas, rotar secretos del proveedor si aplica; monitorear logs/DB.

## 13. Decisiones pendientes y riesgos

> **Nota (2026-12-28):** las decisiones de producto ya aprobadas para conectores están en `blueprint/MEMORY.md` (MCP como protocolo de acceso aprobado el 2026-12-25; línea de conectores, proveedores prioritarios y solo lectura aprobados en Gate 0 el 2026-12-27; Free con 1 monitor activo total y secuencia de migraciones aprobadas el 2026-12-28). Varias filas de esta tabla son detalle de implementación/piloto o quedan sujetas a P10/P11, no preguntas de producto abiertas de las 12 decisiones; el estado remoto de `0008` no se pudo verificar offline.

| #   | Decisión / riesgo                                                                       | Bloquea                                                             | Dueño                    |
| --- | --------------------------------------------------------------------------------------- | ------------------------------------------------------------------- | ------------------------ |
| 1   | ¿Se aprueba la línea de conectores y cuáles 3–5 proveedores primero?                    | Todo el desarrollo; issue/backlog                                   | Fundador                 |
| 2   | ¿La agencia conecta sus cuentas, el cliente autoriza las suyas o ambos?                 | Modelo de consentimiento, UI, términos                              | Fundador                 |
| 3   | ¿Solo lectura confirmada para todos los conectores?                                     | Scopes, contrato de adaptadores, revisión de términos               | Fundador                 |
| 4   | ¿MCP aprobado como protocolo de acceso?                                                 | Actualizar `AGENTS.md`/`MEMORY.md`; módulo MCP; conector custom MCP | Fundador                 |
| 5   | ¿Conector custom desde el inicio o tras pilotos?                                        | Alcance Fase 1/2 y esfuerzo                                         | Fundador                 |
| 6   | ¿Conectores en Free o solo Starter/Pro? ¿Límites de conexiones/monitores?               | `plans.ts`, copy, validaciones, costos                              | Fundador                 |
| 7   | ¿Redes sociales solo cuentas propias? ¿Qué plataformas y presupuesto para revisión/API? | Fase social, App Review, costos (X)                                 | Fundador                 |
| 8   | ¿Umbrales/condiciones (precio < X) entran al roadmap?                                   | Motor de reglas, planes, tests                                      | Fundador                 |
| 9   | Verificación de apps OAuth (Google/Microsoft/Meta/LinkedIn/Shopify/HubSpot)             | Tiempos y restricciones de beta; puede requerir dominio/empresa     | Fundador + implementador |
| 10  | Presupuesto si se supera el plan gratis de Workers/D1 (`#12`)                           | Escala de checks conectados                                         | Fundador                 |
| 11  | Datos legales/sensibles (e-signature, finanzas, CRM) y política de privacidad           | Adaptadores de segunda ola; revisión legal                          | Fundador                 |
| 12  | Términos de proveedores y límites de almacenamiento de datos de API                     | Cada adaptador y la política de privacidad                          | Fundador + implementador |

## 14. Referencias

- [`blueprint/PRD.md`](../../blueprint/PRD.md), [`blueprint/SCHEMA.md`](../../blueprint/SCHEMA.md), [`blueprint/SECURITY.md`](../../blueprint/SECURITY.md), [`blueprint/ARCHITECTURE.md`](../../blueprint/ARCHITECTURE.md), [`blueprint/MEMORY.md`](../../blueprint/MEMORY.md)
- [Investigación de apps 2026](../research/alertlark-connectors-apps-2026.md)
- [Catálogo de opciones de monitoreo](../research/alertlark-monitoring-use-cases-2026.md)
- [Precios, redes sociales y APIs](../research/alertlark-connectors-pricing-social-2026.md)
- [Discovery de conectores](../plans/alertlark-connectors-discovery.md) · [Backlog de conectores](../plans/alertlark-connectors-backlog.md)
- Documentación oficial de proveedores: [Google Identity/OAuth](https://developers.google.com/identity/protocols/oauth2), [Google Sheets API](https://developers.google.com/sheets/api), [Microsoft Graph](https://learn.microsoft.com/graph/), [Notion API](https://developers.notion.com/), [Shopify Admin API](https://shopify.dev/docs/api/admin), [HubSpot API](https://developers.hubspot.com/), [Atlassian OAuth 2.0](https://developer.atlassian.com/cloud/jira/platform/oauth-2-3lo-apps/), [WooCommerce REST](https://woocommerce.github.io/woocommerce-rest-api-docs/), [Stripe API](https://docs.stripe.com/api)

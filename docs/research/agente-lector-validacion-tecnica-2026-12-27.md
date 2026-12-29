# Agente lector AlertLark — validación técnica de diseño

Fecha: 2026-12-27. Actualizado: 2026-12-28 (correcciones de coherencia documental, 12 decisiones de diseño aprobadas por el fundador y segunda ronda de arquitectura del agente lector: Tauri 2, Web Bot Auth Opción A, number matching adaptativo y riesgo de Android aceptado; sin cambios de alcance). Objetivo: cerrar los 10 puntos de diseño pendientes y fijar cómo se maneja cada impedimento real, sin prometer lo que no se puede. Antes de escribir se verificaron: soporte Android de Camoucat, Web Push en Workers y automatización de Chrome en Android.

## Hallazgos de la verificación

- **Camoucat no es para Android.** Es un build de Firefox de escritorio (Linux, macOS, Windows). Su propio aviso dice: "Camoucat is built for desktops and only draws desktop identities", e `is_mobile` no produce un teléfono creíble. Existe un repo comunitario `camoufox-termux-native` (Termux, aarch64, headless, sin root) pero es un experimento. Un ejecutor en Android no puede usar Camoucat tal cual.
- **Playwright en Android es experimental:** maneja Chrome for Android y WebView por ADB (requiere depuración USB y "enable command line on non-rooted devices"). Appium hace algo similar. Nada de eso es anti-detect.
- **Web Push desde Cloudflare Workers sí es posible y gratis:** sin cuenta de proveedor, con VAPID (RFC 8292) y `aes128gcm` (RFC 8291). Hay librerías sin dependencias que usan WebCrypto (`@mmmike/web-push`, `send-push`, `@sdxc/web-push`, `@portable/web-push`), o `web-push` con `nodejs_compat`. El navegador elige su servicio de push; el servidor solo firma con VAPID.
- **iOS:** Web Push exige PWA instalada (Android Chrome funciona sin instalar).

## A. Diseño que falta detallar

### A1. Contrato agente ↔ Worker

**Modelo:** el Worker nunca navega. Crea órdenes (`agent_jobs`) y el agente las reclama, ejecuta y devuelve el resultado. Todo por HTTPS.

**Enrolamiento**

1. El usuario logueado crea un código de un solo uso en el dashboard (TTL 10 min, alta entropía, rate limit por usuario/IP; el Worker guarda solo `code_hash` en `agent_enrollment_codes` y lo consume atómicamente).
2. El agente llama a `POST /api/v1/agent/enroll` con el código y datos del dispositivo (nombre, plataforma).
3. El Worker crea `agent_devices` y devuelve un token de dispositivo una sola vez. Se guarda su hash en D1; el token plano vive solo en el keychain del dispositivo. El nombre de la app/dispositivo aparece en la aprobación de enrolamiento; el código no se reutiliza.
4. Auth de cada llamada: `Authorization: Bearer <token>` por HTTPS. Token rotativo y revocable (`revoked_at` se comprueba en cada endpoint; un dispositivo revocado no puede reclamar jobs ni aprobaciones).

**Endpoints (versión 1)**

| Método y ruta                        | Qué hace                                                                                                                            |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| `POST /api/v1/agent/enroll`          | Canjea el código de un solo uso por un token de dispositivo                                                                         |
| `POST /api/v1/agent/heartbeat`       | El agente informa que está vivo (cada 60 s), versión y plataforma                                                                   |
| `POST /api/v1/agent/poll`            | Recomendado: heartbeat + claim combinados en 1 petición; devuelve `next_poll_seconds`, `min_agent_version` y job/lease si hay orden |
| `POST /api/v1/agent/jobs/claim`      | Reclama la siguiente orden `queued` del usuario (atómico: lease)                                                                    |
| `POST /api/v1/agent/jobs/:id/lease`  | Renueva el lease mientras la orden corre                                                                                            |
| `POST /api/v1/agent/jobs/:id/result` | Devuelve el snapshot o el error (idempotente por `job_id`)                                                                          |
| `POST /api/v1/agent/approvals`       | Crea una solicitud de aprobación (login o CAPTCHA)                                                                                  |
| `GET /api/v1/agent/approvals/:id`    | El agente consulta si el humano aprobó/denegó (polling 2 s)                                                                         |

**Ciclo de vida de la orden:** `queued → leased → running → succeeded | failed | expired`.

- El Cron del Worker, para monitores `session_agent`, crea la orden cuando `next_check_at <= now`.
- `lease` por defecto 120 s; el agente puede renovar hasta el `deadline` (5 min).
- Si el lease vence sin resultado: se reintenta hasta 2 veces; luego `failed`. Si nadie la reclama antes del deadline: `expired`.
- `job_id` único: un resultado repetido no duplica snapshot ni evento.
- `kind = check | verify`: el re-chequeo es otra orden verificada (A5).
- Tamaño máximo del resultado: 200 KB. Lo que exceda se recorta o se rechaza con error `snapshot_too_large`.
- El Worker procesa el resultado con el mismo pipeline del checker: normaliza, aplica reglas, compara, crea candidato o confirma.
- **Heartbeat y polling (aprobados el 2026-12-28):** heartbeat cada 60 s ±5 s; en reposo usar `POST /api/v1/agent/poll` como máximo cada 60 s con jitter (`next_poll_seconds` lo fija el Worker), y reclamar cada 10–15 s solo mientras hay un lease activo o tras despertar. No hace falta websocket. Presupuesto objetivo: **≤2,880 requests/día/dispositivo en reposo** (~1.440 con poll de 60 s; margen para dashboard/checks); medir 1/10/100 dispositivos antes de la beta y verificar el límite gratuito de Workers (~100.000 requests/día) en la tabla de costes; si no cabe, financiar Workers Paid ($5/mes, previsto en Fase 4) con ingresos.
- **Escritura de `last_seen_at`:** se escribe en D1 solo si pasaron ≥5 min desde la última escritura (~288 escrituras/día/dispositivo); offline si `last_seen_at` tiene >10 min (aprobado el 2026-12-28; el hueco 6 original decía >3 min, incompatible con el throttle; ver huecos #5 y #6).

### A2. Migración aditiva 0023+ y modelo de datos final

Aditiva: solo `CREATE TABLE`, `ALTER TABLE ADD COLUMN` e índices. Nada destructivo. Se aplica a mano con backup previo; CI no migra.

> **Numeración y coordinación (actualizado 2026-12-28):** las migraciones `0009`–`0013` ya están ocupadas por C1–C5 y aplicadas en D1 remota el 2026-12-28 (`0009_phase4_review_queue`, `0010_phase4_noise_ledger`, `0011_phase4_clustering`, `0012_phase4_noise_packs`, `0013_phase4_maintenance_windows`); el agente lector usa **`0023+`**.
>
> **Conflicto con `0008_connectors.sql`:** `0008` (corregida y aplicada en D1 remota el 2026-12-28 con el `CHECK` ampliado a `session_agent`, `webmcp` y `mcp`) añade `monitors.source_type` con `CHECK (source_type IN ('web_html','connected_app'))` y triggers que exigen `connection_id` para `connected_app` y prohíben `source_config` para `web_html`. Un `ALTER TABLE ADD COLUMN` **no puede ampliar un CHECK** en SQLite. Secuencia obligatoria: si se fusionan conectores, **ampliar `0008` antes de aplicarlo** para admitir `session_agent` (y `webmcp`/`mcp` si se implementan) y actualizar sus triggers; si `0008` ya estuviera aplicado en algún entorno, planificar una migración de reconstrucción de `monitors` (12 pasos SQLite, backup D1 previo). La migración del agente no debe añadir columnas duplicadas que rompan `0008`.

**Tablas nuevas**

| Tabla                    | Campos clave                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `agent_devices`          | `id`, `user_id`, `name`, `platform` (`windows`,`macos`,`linux`,`android`), `token_hash` UNIQUE, `app_version`, `last_seen_at`, `created_at`, `revoked_at`; `last_seen_at` se escribe como máximo cada 5 min y se usa para detectar offline >10 min (aprobado el 2026-12-28)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `agent_enrollment_codes` | `id`, `user_id`, `code_hash` UNIQUE, `expires_at`, `consumed_at`, `attempts`, `created_at`; código de un solo uso, TTL 10 min, alta entropía, rate limit y auditoría; nunca se guarda el código plano                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `agent_jobs`             | `id`, `monitor_id`, `user_id`, `kind` (`check`,`verify`), `status` (`queued`,`leased`,`running`,`succeeded`,`failed`,`expired`), `lease_token_hash`, `leased_by_device_id`, `lease_expires_at`, `deadline_at`, `attempts` (0–2), `scheduled_for`, `result_ref` (puntero opcional a B2), `auth_method` (`web_bot_auth`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | `camoucat`), `result_error_code`, `result_error_reason`, `created_at`, `started_at`, `finished_at`; índice por (`status`,`lease_expires_at`) y por (`monitor_id`,`scheduled_for`) |
| `agent_approvals`        | `id`, `user_id`, `device_id`, `job_id`, `kind` (`login`,`captcha`), `origin` (esquema+host+puerto), `url`, `fields_hint` (JSON: nombres de campos, sin valores), `status` (`pending`,`approved`,`denied`,`expired`,`consumed`), `expires_at`, `decided_at`, `created_at`; el paso `approved`→`consumed` es atómico (un solo uso por job). **Añadir en `0023+` (decisión 2026-12-28, segunda ronda):** desafío de number matching (código aleatorio ≥6 dígitos, guardado solo hasheado, ligado a la aprobación/job, un solo uso, TTL 5 min, intentos fallidos y rate limit de envíos push)                                                                                                                                                                                                                                                                                                                                           |
| `push_subscriptions`     | `id`, `user_id`, `endpoint` UNIQUE, `p256dh`, `auth`, `user_agent`, `created_at`, `revoked_at`; el Worker valida que `endpoint` sea HTTPS de un servicio de push conocido (allowlist, sin IPs privadas) antes de enviar                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `agent_keys`             | `id`, `device_id`, `user_id`, `key_id` UNIQUE, `public_key`, `algorithm` (`Ed25519`), `status` (`active`,`revoked`), `created_at`, `revoked_at`; Web Bot Auth se implementa con la beta del agente y el esquema mínimo de `agent_keys` se define en `0023+` antes de C13/C14; el directorio público de claves lo expone el Worker. **(Decisión 2026-12-28, segunda ronda — Opción A:)** la clave privada Ed25519 es del operador y vive en el Worker/servidor de AlertLark, nunca en dispositivos de clientes ni en D1; `agent_keys` debe modelar claves del operador (rotación/revocación/auditoría), no claves privadas por dispositivo; el diseño técnico fino se cierra antes de C13/E12 y el directorio exige dominio propio (`workers.dev` no sirve). **Nota 2026-12-28:** el fundador no tiene dominio propio ni presupuesto para comprarlo; C13/E12 queda diferido hasta que exista dominio financiado y no bloquea E1–E11. |

**Cambios en tablas existentes (aditivos)**

- `monitors.source_type` admite `session_agent` con la `0008` aplicada el 2026-12-28 (CHECK ampliado); `webmcp`/`mcp` quedan pospuestos como fuente funcional a la fase de conectores (`CONNECTORS_ENABLED=false`), pero se incluyen en el `CHECK` de `0008` corregida si se prevén. `source_config` y `source_config_hash` ya existen por `0008`; sus triggers deben validar `session_agent` (sin `connection_id`, `source_config` JSON con `device_id`, `profile_ref`, `recipe_id`, `recipe_version`, `recipe_hash`, `recipe_key_id`, `recipe_signature`, `site_key`, `fields`, y hash SHA-256).
- `snapshots.structured_json TEXT` (opcional) para el snapshot de productos **inline si ≤32 KB**; si supera 32 KB se guarda en B2 con `snapshots.structured_ref TEXT` (clave `snapshots/<id>.json`), sin superar 200 KB. `snapshots.content` y `snapshots.raw_content` **siguen siendo NOT NULL** en D1: el texto normalizado se conserva para diff, re-chequeo, Noise Guard y retención por plan (no se sustituye por metadatos).
- `change_candidates` mantiene `candidate_content`/`candidate_raw_content`/`diff` en D1 mientras el candidato está pendiente (necesarios para re-chequeo y resolución).
- `evidence_reports.payload` **sigue en D1** (JSON congelado, vista `/r/:token` p95 <300 ms). B2 solo almacena `structured_json` >32 KB vía `structured_ref` y backups cifrados de la bóveda; `payload_ref` se difiere a una migración futura si hiciera falta.

**`source_config` del monitor `session_agent` (JSON):** `device_id`, `profile_ref`, `recipe_id`, `recipe_version`, `recipe_hash`, `recipe_key_id`, `recipe_signature`, `site_key`, `fields`.

**Aislamiento:** una orden solo la reclama un dispositivo del mismo `user_id`. `source_config.device_id` fija qué dispositivo tiene el perfil. El lock por `profile_ref` serializa órdenes del mismo perfil; perfiles distintos pueden correr en paralelo.

**Retención:** `agent_jobs` terminados 7 días; `agent_approvals` 24 h tras decisión/expiración; `agent_devices` hasta revocar o borrar cuenta; `push_subscriptions` mientras activas; `agent_enrollment_codes` 24 h tras expirar/consumir; `agent_keys` hasta revocar/borrar cuenta; `snapshots.structured_json`/`structured_ref` siguen la retención del plan (7/90/365 días) y el job nocturno borra objetos B2 huérfanos o vencidos.

### A3. Esquema del snapshot de productos y reglas de umbral

**JSON canónico (snapshot estructurado):**

```json
{
  "schema_version": 1,
  "kind": "list",
  "site_key": "tienda.example",
  "recipe_id": "tienda.example.productos",
  "recipe_version": "2026-12-27.1",
  "url": "https://tienda.example/panel/productos",
  "items": [
    {
      "id": "SKU-001",
      "name": "Producto A",
      "price": "19.99",
      "currency": "USD",
      "availability": "in_stock",
      "url": "https://tienda.example/p/1"
    }
  ]
}
```

- **`id` estable obligatorio:** SKU/ASIN primero; si no hay, la ruta de la URL; último recurso hash de nombre+url.
- **`price`:** cadena decimal normalizada (punto, sin separadores de miles) o `null`.
- **`availability`:** `in_stock | out_of_stock | preorder | unknown`.
- **Hash:** se ordenan los items por `id`, se ordenan las claves, se excluyen campos volátiles (hora, posición, anuncios, vistas) y se hace SHA-256. Se genera además una línea de texto por item (`[SKU] nombre | price=19.99 | avail=in_stock`) para reutilizar el diff y el Noise Guard actuales.
- **Límites:** máximo 1,000 items, 5 páginas, 200 KB. Si se supera cualquier límite, el job termina `failed` con `snapshot_too_large` (no se trunca silenciosamente). `schema_version` desconocida o >1 se rechaza con `recipe_broken`/`snapshot_too_large` según validación y se registra; el Worker no interpreta versiones futuras.
- **Tipo valor:** `{ "kind": "value", "value": "...", "unit": "..." }`.

**Diff por item:** `changes` (campo, antes, después), `added`, `removed`.

**Reglas de umbral (por receta o por monitor):**

- `price_min_abs` (por defecto 0.01) y `price_min_pct` (por defecto 0): ignorar variaciones menores.
- `track_added` / `track_removed` (por defecto true).
- `ignore_fields`: lista de campos volátiles.
- Normalizar moneda y espacios; ignorar el orden de la lista.
- Las reglas de Noise Guard existentes siguen aplicando sobre las líneas de texto.

### A4. Grabador de recetas (iframe, paginación)

- Corre en la app, en una sesión de grabación aparte (no en el perfil de vigilancia).
- Captura: navegación, clic, campos, esperas. **Nunca guarda valores secretos:** los campos de contraseña/TOTP quedan como `credential: password` / `credential: totp`; el valor va a la bóveda.
- **Selectores robustos** en este orden: `data-testid` → `id` estable (no autogenerado) → `name` → `role`/`aria-label` → ruta CSS estructural. Guarda 2–3 selectores de respaldo.
- **Iframes:** el grabador detecta el frame y guarda la cadena: `frame: "iframe#checkout" >> css=input[name=email]`. Playwright accede a iframes del mismo y de otro origen; los sandbox bloqueados fallan ruidosamente.
- **Shadow DOM:** Playwright atraviesa shadow root abierto; se anota si es necesario.
- **Paginación:** el operador pulsa "siguiente"; se guarda `next` y `max_pages`; el bucle se detiene si no hay siguiente o si la página se repite.
- **Prueba (dry-run):** al terminar se hace una lectura real y se muestra una tabla de items; el operador confirma.
- **Versión y firma:** `recipe_id` + `recipe_version`; cualquier cambio sube la versión; `recipe_hash` (SHA-256) se guarda en `source_config`. El operador firma el archivo de receta con Ed25519 usando la clave privada del keychain (`recipe_key_id` + `recipe_signature` en `source_config`); la app verifica firma y hash antes de ejecutar; si falla, la receta se rechaza, el job falla y se avisa. Rotación de clave: `key_id` en la receta y dos claves activas durante la transición; revocación inmediata de la clave comprometida.
- **Plantillas por plataforma:** se envían con la app (Shopify, WooCommerce, etc.); el operador solo ajusta los campos.

**Ejemplo YAML (login + lectura):**

```yaml
id: tienda.example.productos
version: '2026-12-27.1'
sitio: tienda.example
login:
  - ir: https://tienda.example/login
  - rellenar: { selector: 'input[name=email]', credential: email }
  - rellenar: { selector: 'input[name=password]', credential: password }
  - clic: 'button[type=submit]'
  - esperar: '.account-menu'
leer:
  - ir: https://tienda.example/panel/productos
  - esperar: 'table.productos tbody tr'
  - por_cada:
      contenedor: 'table.productos tbody tr'
      item:
        id: '[data-sku]'
        nombre: 'td.nombre'
        precio: 'td.precio'
        stock: 'td.stock'
  - paginar: { siguiente: 'a.pagina-siguiente', max_paginas: 5 }
```

### A5. Re-chequeo con sesión

- Igual que el flujo actual de candidatos: cambio válido → `change_candidate` `pending` con `verify_after`.
- Al vencer `verify_after`, el Worker crea una orden `kind=verify` para el mismo monitor y perfil.
- El agente hace una **lectura nueva** (no reutiliza caché) y devuelve el snapshot.
- Comparación: igual al candidato → `confirmed` (baseline nuevo, evento); igual al baseline → `transient`; tercer valor → `superseded` + nuevo candidato; error → `verify_attempts++` hasta 3 → `expired` sin evento.
- Si el agente está offline, el candidato sigue `pending` hasta el deadline; los intentos solo cuentan ejecuciones reales.
- El re-chequeo cuenta en el cupo diario por sitio y en las métricas (`verification_checks`).

### A6. PWA push (VAPID) y aprobación móvil

- **PWA:** `manifest.webmanifest`, service worker, iconos; instalable. En iOS, push solo con PWA instalada.
- **VAPID:** par de claves como secretos del Worker (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, subject `mailto:`). Sin cuenta de proveedor. Rotación soportada con clave anterior opcional.
- **Envío desde el Worker:** librería WebCrypto sin dependencias (`@mmmike/web-push`, `send-push` o `@sdxc/web-push`), o `web-push` con `nodejs_compat`. Respuesta 404/410 → borrar suscripción; 429 → backoff y reintento.
- **Suscripción:** la PWA pide permiso, se suscribe con la clave pública y envía endpoint + `p256dh` + `auth` al Worker (`push_subscriptions`). El Worker valida el endpoint antes de guardarlo y antes de cada envío: HTTPS, host de la allowlist de servicios de push (FCM, Mozilla, Apple, WNS), sin IPs privadas/loopback ni userinfo; rechazo 400. Un endpoint arbitrario no puede usarse como SSRF.
- **Flujo de aprobación (actualizado con la decisión 2026-12-28, segunda ronda):**
  1. El agente verifica origen y formulario y crea la aprobación en el Worker (`fields_hint`, sin valores; TTL 5 min) junto con un desafío de número aleatorio de ≥6 dígitos, un solo uso, guardado solo hasheado.
  2. El Worker manda push al móvil: "¿Aprobar login en tienda.example? Se rellenan: email, password" y muestra el código en el dispositivo donde esté el usuario en ese momento. La dirección del number matching se adapta: si está en el escritorio, el código se muestra en la app de escritorio y se confirma en la PWA móvil; si está en el móvil, se muestra en la PWA y se confirma en el escritorio. Sin botón simple "Aprobar/Denegar".
  3. La PWA/escritorio muestra URL, campos y el código; el usuario confirma el número en el otro canal (sesión + CSRF), con límite de intentos fallidos y de envíos push. Correo no se usa como autenticador out-of-band.
  4. El agente consulta el estado cada 2 s (backoff si hay error; máximo hasta `expires_at`); aprobado → transacción atómica `approved`→`consumed` y blackout + relleno; denegado/vencido/consumido por otro → aborta sin rellenar.
- **Nota 2026-12-28 (NIST SP 800-63B-4, E10):** el “aprobar/denegar” sin comparar secreto ya no es aceptable como autenticador out-of-band por fatiga de push; el flujo debe exigir transferencia de secreto o number matching (código aleatorio ≥6 dígitos), un solo uso, ≤10 min y límite de tasa de pushes; el correo no puede ser autenticador OOB. El TTL de 5 min cumple el máximo. **Decisión 2026-12-28 (segunda ronda):** se implementa number matching con dirección adaptativa según dónde esté el usuario y sin botón simple de aprobar; el detalle de pantallas y el caso de canal no disponible se definen en la spec de E10. Fuente: <https://pages.nist.gov/800-63-4/sp800-63b/authenticators/>
- **Sin secretos en el push.** El payload solo lleva origen, sitio y nombres de campos; el código de number matching pertenece solo al flujo de aprobación de AlertLark y nunca se incluye un código de sesión ni credencial del sitio.
- **Respaldo si falla el push:** ntfy.sh (gratis) es **opt-in y está apagado por defecto**, con topic aleatorio de alta entropía por usuario/dispositivo (no adivinable, sin PII ni secretos en el mensaje; aviso claro de que el canal no está cifrado E2E). El fallback automático solo se activa con consentimiento explícito; también hay aprobación en el escritorio o en la terminal.
- **Alertas:** el mismo canal puede mandar avisos de cambio verificado (opcional, además del webhook).

### A7. Bóveda local, keychain, TOTP, OTP por correo

- **Jerarquía de claves (aprobada el 2026-12-28):** una DEK aleatoria de 256 bits cifra la bóveda con AES-256-GCM; `KEK_keychain` envuelve la DEK para uso diario y `KEK_recovery` (derivada con Argon2id de un recovery code de 160 bits + passphrase) envuelve la misma DEK. El recovery code se muestra una sola vez; sin recovery code + passphrase no hay recuperación. Los parámetros exactos de Argon2id se calibran en hardware lento objetivo antes de E8.
  - **DEK (clave de datos):** aleatoria de 256 bits; cifra las entradas de la bóveda con AES-256-GCM, nonce aleatorio por secreto y AAD = sitio + cuenta + campo. Contiene contraseñas, semilla TOTP y, si se usa, la contraseña de aplicación IMAP.
  - **KEK_keychain (desbloqueo diario):** clave aleatoria de 256 bits guardada en el keychain del SO (Windows Credential Manager, macOS Keychain, Linux secret-service con fallback de passphrase/recovery si D-Bus no está disponible, Android Keystore vía plugin de Tauri 2); envuelve la DEK. Con el keychain disponible, la bóveda se abre sin pedir passphrase.
  - **KEK_recovery (recuperación y portabilidad):** la DEK también se envuelve con una clave derivada por Argon2id del **recovery code de 160 bits** (hueco 9) + **passphrase** del usuario; parámetros KDF y sobres cifrados viven en el manifest de la bóveda. El recovery code se muestra una sola vez.
  - **Restauración en otro equipo:** restaurar el archivo de bóveda (backup local o backup cifrado en B2), introducir recovery code + passphrase, desenvolver la DEK, generar una nueva `KEK_keychain` del equipo y re-envolver. Sin recovery code + passphrase (o sin el archivo de bóveda) no hay recuperación; se documenta como política aceptada.
  - **Nota 2026-12-28 (keychain y calibración):** Linux Secret Service depende de D-Bus y puede no existir en escritorios mínimos/headless; si el keychain no está disponible, ofrecer desbloqueo con passphrase/recovery en vez de bloquear la app. Hacer drill de backup/restore con recovery code + passphrase antes de beta. RFC 9106 da dos opciones uniformes (`t=1, m=2 GiB, p=4`; `t=3, m=64 MiB, p=4`) solo como metodología de referencia: los parámetros de AlertLark se calibran en hardware lento objetivo, no se copian sin medir.
- **Bóveda:** archivo cifrado con manifest de integridad, escritura atómica y permisos 600; nonce aleatorio por secreto; AAD = sitio + cuenta + campo.
- **TOTP:** RFC 6238; HMAC-SHA1/256/512 según el sitio; 6–8 dígitos; periodo 30 s; ventana ±1 paso. Se genera local, sin red.
- **OTP por correo (opcional):** IMAP con contraseña de aplicación guardada en la bóveda. Parser estricto: remitente exacto + asunto por regex + código por regex + correo más reciente dentro de N minutos + no leído. Si hay duda o varios códigos → falla y pide al humano. Recomendado: buzón/alias dedicado. Si el proveedor no permite IMAP, clave manual en la aprobación.
- **Blackout:** durante el relleno se usan `fill()` (instantáneo) y se corta la observación (DOM, capturas, logs). La contraseña nunca se escribe como texto humano.
- **Rotación:** rotar la DEK y re-cifrar la bóveda es posible (nueva DEK, nuevos sobres); al borrar cuenta se borra la bóveda local y, en su siguiente heartbeat/arranque, el agente elimina también el perfil cifrado del navegador y los backups locales; el Worker borra los backups cifrados en B2. Si el dispositivo está offline, el borrado local es best-effort y se registra como pendiente hasta que el dispositivo reaparezca.

### A8. Android en primer plano

- **Realidad técnica:** Camoucat no tiene build Android oficial (solo escritorio). En Android, el ejecutor usaría Chrome/WebView por ADB (Playwright experimental) o Appium: funciona, pero **no tiene el fingerprint falso de Camoucat** y es más detectable.
- **App Android:** servicio en primer plano con notificación fija ("AlertLark vigilando N sitios"), permiso de batería (Doze) y, en Android 14+, tipo de servicio declarado (`dataSync`/`specialUse`). Sin eso, el sistema mata el proceso.
- **Decisión aprobada (2026-12-27):** PC = ejecutor principal (Camoucat, humanización). Android = ejecutor **experimental** con Chrome (más detección y más CAPTCHA) + aprobar/alertar; vigilancia ligera en sitios sin anti-bot fuerte. Etiqueta experimental hasta medir por sitio.
- **Nota 2026-12-28 (Android):** en Android 15+, `dataSync`/`mediaProcessing` acumulan 6 h por 24 h en segundo plano y el temporizador solo se reinicia al llevar la app a primer plano (`shortService` es más restrictivo); implementar `Service.onTimeout` si aplica y no prometer vigilancia continua 24/7. La verificación de desarrollador de Android ya aplica desde 2026-09-30 en tiendas participantes de Brasil, Indonesia, Singapur y Tailandia (Android 8+), con expansión global en 2027; sideload sin verificar usa flujo avanzado (espera 24 h + biometría/PIN + ventana de 7 días o indefinida), ADB está exento, cuenta limitada hasta 50 dispositivos sin ID/cuota y completa US$25. Fuentes: <https://developer.android.com/develop/background-work/services/fgs/timeout> · <https://developer.android.com/developer-verification/guides/faq> **Decisión 2026-12-28 (segunda ronda):** el fundador acepta explícitamente estos riesgos y la fricción de distribución con Android experimental, manteniendo la etiqueta experimental, la divulgación de límites y sin prometer vigilancia continua 24/7.

### A9. Telemetría de Camoucat apagada; versión fijada

- Arrancar con `telemetry=False`; además `CAMOUCAT_TELEMETRY=0` y `DO_NOT_TRACK=1` en el entorno de la app. **Nota 2026-12-28:** el README dice que la telemetría de Mozilla se elimina en compilación, pero la telemetría propia de proxy (`camoucat.defaults.json`) trae `default: true`; fijar las tres opciones explícitamente y verificar en canario. Fuente: <https://raw.githubusercontent.com/CamouBrowser/camoucore/main/python/camoucat/src/camoucat.defaults.json>
- Fijar versión exacta de `camoucat` (paquete nuevo; `camoufox` es alias con aviso) y su `browser-pin.json`; fijar `myuri` (Camoucat lo fija a una versión). `package-lock`/lockfile y revisión en cada subida.
- Canario después de cada actualización; no subir versiones en automático.

### A10. Screenshots apagados por defecto y redacción

- **Sin screenshots en los primeros slices.** La evidencia es: snapshot (texto/JSON) + hash + URL + selectores + hora + versión de receta.
- **Si se habilita en Fase 4+ (decisión aprobada 2026-12-28):** solo opt-in por monitor, área de contenido, nunca pantallas de login; se enmascaran por selector los campos marcados `sensitive: true` (email, nombre, dirección, teléfono, tarjeta); almacenamiento local/solo hash, nunca en D1 ni en Evidence Report en el MVP; plan de retención y consentimiento explícito. Se implementa en D10 cuando P9/legal lo permitan.
- **Redacción:** el campo `sensitive` se sustituye por `[redacted]` antes del snapshot y del diff; logs sin PII; reportes sin PII (regla ya existente).
- **Retención:** la actual por plan.

## B. Impedimentos reales y cómo se manejan

| Impedimento                                    | Manejo concreto                                                                                                                                                                                                                                                                                                                                                                                                                     | Queda como límite                                             |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| Términos de servicio de cada plataforma        | Opt-in por plataforma con aviso; solo lectura, baja frecuencia, cuenta propia del cliente; API oficial primero; no ofrecer las que prohíben expresamente; revisar textos legales. Amazon con sesión queda fuera de la beta pública hasta el go/no-go escrito de P10 y el opt-in explícito; incluir la matriz ToS por plataforma en P10 y registrarla en `MEMORY.md` antes de anunciar; si P10 rechaza Amazon, retirarla del alcance | Sí, es decisión legal/comercial por plataforma; P10 pendiente |
| Anti-bot duro (DataDome) y CAPTCHA persistente | IP de casa, perfil persistente, humanización, cadencia baja con jitter, menos páginas; si sigue, pausar, avisar y marcar `blocked`                                                                                                                                                                                                                                                                                                  | Sí, no se garantiza                                           |
| SSO/passkey obligatorio; banco con app         | Login manual asistido una vez (handoff) y sesión persistente; banco: API/export o fuera de alcance                                                                                                                                                                                                                                                                                                                                  | Sí, esos sitios no son automáticos                            |
| Android en segundo plano                       | Servicio en primer plano + permiso de batería; aceptar menos fiabilidad                                                                                                                                                                                                                                                                                                                                                             | Sí, PC es más fiable                                          |
| Mantenimiento de recetas                       | Receta = datos; grabador; selectores de respaldo; aviso cuando se rompe; versión y hash                                                                                                                                                                                                                                                                                                                                             | Sí, cada sitio que cambia rompe la receta                     |
| Expectativa de éxito                           | No prometer 94–100%; medir por sitio con canario; etiqueta experimental                                                                                                                                                                                                                                                                                                                                                             | Sí, el benchmark es del fabricante                            |

## C. Puntos resueltos (aprobados 2026-12-27 y cerrados el 2026-12-28; ver “Decisiones finales”)

1. Android como ejecutor experimental con Chrome + aprobar/alertar; PC como ejecutor principal.
2. Recetas guardadas en el dispositivo (recomendado), con la librería de plataformas incluida en la app.
3. Push por PWA (WebCrypto) con respaldo `ntfy.sh`.
4. Screenshots apagados por defecto (MVP sin imágenes).
5. Bóveda: archivo AES-256-GCM con clave maestra en keychain del SO. **(Superado el 2026-12-28 por A7 y la decisión final 5: jerarquía DEK aleatoria de 256 bits + `KEK_keychain` + `KEK_recovery` vía Argon2id; no usar una única clave maestra).**
6. Snapshots de productos en JSON canónico + texto normalizado; una nueva columna `structured_json`.

## Fuentes de la verificación

- Camoucat README (renombre, paquetes, build): https://github.com/daijro/camoucat
- CamouBrowser — Introduction (plataformas de build; Camoucat escritorio): https://camoubrowser.com/introduction
- Camoucat warnings (`is_mobile`, solo escritorio): https://github.com/CamouBrowser/camoucore/blob/main/python/camoucat/src/warnings.yml
- camoufox-termux-native (experimento Android): https://github.com/Thr45hx/camoufox-termux-native
- Playwright Android (experimental, Chrome/WebView por ADB): https://playwright.dev/docs/api/class-android
- Web Push desde Cloudflare Workers: https://xndr.io/blog/web-push-cloudflare-workers
- Web Push sin dependencias: https://github.com/MMMikeM/web-push · https://www.npmjs.com/package/send-push

## Decisiones finales (OK del fundador + agente, 2026-12-27; cerradas el 2026-12-28)

Los 6 puntos de la sección C quedan aprobados con la opción recomendada:

1. Android: ejecutor experimental con Chrome (más detección y más CAPTCHA) + aprobar/alertar; PC = ejecutor principal (Camoucat + humanización). Etiqueta experimental hasta medir por sitio.
2. Recetas guardadas en el dispositivo, con la biblioteca de plataformas incluida en la app.
3. Push por PWA (WebCrypto, VAPID) con respaldo ntfy.sh opt-in (apagado por defecto, topic aleatorio de alta entropía, sin PII/secretos, aviso de que no es E2E; fallback automático solo con consentimiento explícito).
4. Sin screenshots en los primeros slices; si se habilitan en Fase 4+, solo opt-in por monitor, área de contenido, nunca login, redacción por selector, almacenamiento local/solo hash, nunca en D1 ni en Evidence Report en el MVP, retención y consentimiento explícito (A10; D10 cuando P9/legal lo permitan).
5. Bóveda: archivo AES-256-GCM con jerarquía DEK/KEK (DEK aleatoria de 256 bits; `KEK_keychain` de 256 bits en el keychain del SO; `KEK_recovery` vía Argon2id de recovery code 160 bits + passphrase, mostrado una vez; parámetros de Argon2id calibrados en hardware lento objetivo antes de E8; ver A7 y hueco 9).
6. Snapshots de productos en JSON canónico + texto normalizado; `structured_json` (≤32 KB inline) o `structured_ref` en B2 (si >32 KB) en `snapshots`; `content`/`raw_content` siguen en D1.

Decisiones generales confirmadas:

- Solo lectura (nunca compra, publica, modifica ni envía mensajes), API/OAuth primero y opt-in por plataforma. Amazon con sesión queda fuera de la beta pública hasta el go/no-go escrito de P10 y el opt-in explícito; si P10 la rechaza, se retira del alcance del agente.
- Plan gratis: 1 monitor activo total (web o agente, no ambos); retención de snapshots estructurados 7 días Free / 90 Starter / 365 Pro; mismos intervalos (Free 6 h, Starter 1 h, Pro 15 min); cuota diaria de jobs del agente como calibración operativa.
- P9 (validación humana de Fase 0) diferida por decisión del fundador (2026-12-27); se reanuda cuando el prototipo de agente/conectores y C6–C18 estén mínimamente listos, y siempre antes del registro público o de escalar planes (coordinada con P11).
- Recetas por sitio/plataforma, creadas grabando acciones (macro, no video); sin IA.
- Web Bot Auth (Ed25519 + directorio de claves + `agent_keys`) con la beta del agente en `0023+`; WebMCP/MCP como fuente funcional pospuestos a conectores (`CONNECTORS_ENABLED=false`), admitidos en el `CHECK` de `0008` aplicada el 2026-12-28. Distribución de apps sin firma/autofirma y checksum SHA-256 público durante prototipo/beta cerrada. **(Decisión 2026-12-28, segunda ronda: Web Bot Auth Opción A — clave privada Ed25519 en el Worker/servidor del operador, nunca en dispositivos de clientes, con dominio propio para el directorio y `agent_keys` para claves del operador; el diseño técnico fino de firma/proxy y el esquema de `agent_keys` se cierran antes de C13/E12 y `0023+`.)**
- **Decisiones de arquitectura (2026-12-28, segunda ronda):** app de escritorio **Tauri 2** (CSP explícito, updater firmado con clave propia, keychain con fallback de passphrase/recovery en Linux); Android experimental con riesgo de límites FGS/verificación de desarrollador **aceptado explícitamente** (sin prometer vigilancia continua); aprobación push por **number matching adaptativo según dónde esté el usuario** (código ≥6 dígitos, un solo uso, TTL 5 min, rate limit, sin botón simple). Detalle en “Decisiones de arquitectura del agente lector (2026-12-28, segunda ronda)” de `blueprint/MEMORY.md`.
- Actualizar formalmente MEMORY.md, AGENTS.md, ARCHITECTURE.md, PRD.md, textos legales y landing; feature flag `AGENT_READER_ENABLED=false` (pendiente de implementación); migración `0023+` en la secuencia `0008` corregida y aplicada → `0009`–`0013` aplicadas → `0023+` con backup D1 previo (ver A2).

## Hallazgos de investigación (2026-12-28)

Revisión con fuentes actuales sin cambiar decisiones ni alcance. **Guardrails verificados:** solo lectura, sin IA/LLM, sin screenshots en los primeros slices, $0 de infraestructura, `CONNECTORS_ENABLED=false`, `AGENT_READER_ENABLED=false`; P10–P13, parámetros de Argon2id, cuota diaria de jobs, medición de 1/10/100 dispositivos y verificación remota siguen pendientes; estado remoto no verificable offline.

- **Web Bot Auth (A2, C13/E12) — resuelto con la Opción A (2026-12-28, segunda ronda):** Cloudflare exige la clave privada Ed25519 en servidores del operador, nunca en software de dispositivos de clientes; directorio en `/.well-known/http-message-signatures-directory` de un dominio propio (hosting compartido tipo `workers.dev` no cuenta); una clave no puede pertenecer a más de un bot (rotación añadiendo la nueva y quitando la vieja); alta hasta 1 día; `expires` corto (~1 min) recomendado porque no valida `nonce` ni guarda replays; `Signature-Agent` HTTPS entrecomillado y no en forma diccionario. **Decisión del fundador:** Opción A — la clave reside en el Worker/servidor del operador, que firma o hace de proxy con autorización por job, revocación y auditoría; nunca se guarda la clave privada del bot en PC/móvil. Queda pendiente el diseño técnico fino (cookies/contraseñas del sitio fuera del Worker, firma de cabeceras vs proxy, límites de CPU/subrequests), el registro de un dominio propio y redefinir `agent_keys` para claves del operador antes de C13/E12 y `0023+`. Fuente: <https://developers.cloudflare.com/bots/reference/bot-verification/web-bot-auth/>
- **Aprobación push (A6, E10) — NIST SP 800-63B-4:** compare-and-approve/“aprobar” sin secreto ya no es aceptable por fatiga de push; usar transferencia de secreto o number matching, código aleatorio ≥6 dígitos, un solo uso, ≤10 min y rate limit de pushes; el TTL de 5 min cumple. **Decisión del fundador (2026-12-28, segunda ronda):** number matching con dirección adaptativa según dónde esté el usuario en ese momento (escritorio ↔ PWA móvil), sin botón simple “Aprobar”; el correo no puede usarse como autenticador OOB (el OTP IMAP de A7 es solo lectura de códigos del sitio, no autenticador de AlertLark). Fuente: <https://pages.nist.gov/800-63-4/sp800-63b/authenticators/>
- **Android (A8, E11):** Android 15+ limita `dataSync`/`mediaProcessing` a 6 h/24 h (se reinicia solo al pasar la app a primer plano; `shortService` más restrictivo; implementar `Service.onTimeout` si aplica); no prometer vigilancia continua en Android. Verificación de desarrollador: exige registro desde 2026-09-30 en tiendas participantes de Brasil, Indonesia, Singapur y Tailandia (Android 8+), global en 2027; sideload de no verificados: flujo avanzado con espera 24 h, biometría/PIN, ventana de 7 días o indefinida; ADB exento; cuenta limitada hasta 50 dispositivos sin ID/cuota; completa US$25. **Decisión del fundador (2026-12-28, segunda ronda):** acepta explícitamente el riesgo y la fricción, mantiene Android experimental con divulgación de límites y sin prometer vigilancia continua 24/7. Fuentes: <https://developer.android.com/develop/background-work/services/fgs/timeout> · <https://developer.android.com/developer-verification/guides/faq>
- **Bóveda (A7, E8):** Linux Secret Service depende de D-Bus y puede no existir en escritorios mínimos/headless; mantener `KEK_recovery` (passphrase + recovery code) como camino de desbloqueo y hacer drill de backup/restore antes de beta. RFC 9106 ofrece dos opciones uniformes (`t=1, m=2 GiB, p=4`; `t=3, m=64 MiB, p=4`) solo como metodología de referencia: los parámetros de AlertLark se calibran en hardware lento objetivo. Fuentes: <https://www.rfc-editor.org/rfc/rfc9106.html> · <https://specifications.freedesktop.org/secret-service-spec/latest/>
- **B2 y D1 (A2, E3/E7):** usar application key estándar de B2 con alcance a un bucket, capacidades mínimas, prefijo y expiración si aplica; nunca la master application key; guardar en Worker secrets. D1 aplica FK por defecto y `ON DELETE CASCADE` sigue activo aunque se difieran checks; probar rebuilds de tablas sobre copia. Fuentes: <https://www.backblaze.com/docs/cloud-storage-application-keys> · <https://developers.cloudflare.com/d1/sql-api/foreign-keys/>
- **Camoucat (A9):** el README dice que la telemetría de Mozilla se elimina en compilación, pero la telemetría propia de proxy (`camoucat.defaults.json`) tiene `default: true`; fijar `telemetry=false`, `CAMOUCAT_TELEMETRY=0` y `DO_NOT_TRACK=1` y verificar en canario. Fuente: <https://raw.githubusercontent.com/CamouBrowser/camoucore/main/python/camoucat/src/camoucat.defaults.json>
- **App de escritorio (Tauri 2) y ntfy:** **decisión del fundador (2026-12-28, segunda ronda): Tauri 2** para la app de escritorio; definir CSP explícito (la protección CSP solo se activa si se configura) y asumir que el updater tiene clave de firma propia obligatoria; Linux keyring requiere Secret Service/D-Bus y fallback de passphrase/recovery. ntfy.sh usa TLS pero no E2E por defecto, cachea mensajes 12 h y procesa nombres de topic; mantener opt-in, topic aleatorio, sin PII/secretos y aviso no E2E. Fuentes: <https://v2.tauri.app/security/csp/> · <https://v2.tauri.app/plugin/updater/> · <https://ntfy.sh/docs/privacy/>

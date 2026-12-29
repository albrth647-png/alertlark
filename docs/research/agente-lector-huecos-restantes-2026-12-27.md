# Agente lector AlertLark — cierre de huecos restantes (16 de 16)

Fecha: 2026-12-27. Actualizado: 2026-12-28 (correcciones de coherencia documental, 12 decisiones de diseño aprobadas por el fundador y segunda ronda de decisiones de arquitectura del agente lector: Tauri 2, Web Bot Auth Opción A, number matching adaptativo y riesgo de Android aceptado; sin cambios de alcance). Decisión del fundador: cerrar los 16 huecos con las opciones recomendadas. El hueco 5 (costo D1 a escala) se cerró con la opción híbrida D1 + Backblaze B2 (sin tarjeta, 10 GB gratis) y se documenta en la sección 5.

Fuente de las decisiones: investigación en fuentes públicas de 2026 (Cloudflare D1, Web Bot Auth, Eased.ai, Browser Use, Observer, Cronitor, Svault, OWASP, etc.). Cada hueco se cierra con la opción elegida por el fundador.

## 1. Web Bot Auth vs Camoucat — Opción C (híbrido)

**Decisión:** probar Web Bot Auth (RFC 9421) primero; si falla o el sitio no lo soporta, usar Camoucat.

- Orden de intento por monitor: (1) Web Bot Auth si el sitio está en la lista de soporte; (2) Camoucat si no.
- El agente registra `auth_method` (`web_bot_auth` | `camoucat`) en cada job y en el snapshot.
- Web Bot Auth requiere que el sitio acepte firmas HTTP; el agente firma con su clave Ed25519 y publica su directorio de claves. Se implementa con la beta del agente y tablas `agent_keys` en `0023+` (esquema mínimo definido antes de C13/C14). **Nota 2026-12-28:** Cloudflare exige la clave privada en servidores del operador (nunca en el dispositivo del cliente) y el directorio en `/.well-known/http-message-signatures-directory` de un dominio propio (`workers.dev` no cuenta); una clave no puede pertenecer a más de un bot (rotación añadiendo la nueva y quitando la vieja), alta hasta 1 día, `expires` ~1 min recomendado sin validación de `nonce`, `Signature-Agent` HTTPS entrecomillado. **Decisión 2026-12-28 (segunda ronda): Opción A** — la clave privada Ed25519 permanece en el Worker/servidor del operador, que firma o hace de proxy con autorización por job, revocación y auditoría; nunca en dispositivos de clientes. `agent_keys` debe modelar claves del operador, no claves privadas por dispositivo. Quedan como prerequisitos antes de C13/E12 y de cerrar `0023+`: dominio propio y diseño técnico fino (cookies/contraseñas/sesión del sitio fuera del Worker, firma de cabeceras vs proxy, límites de CPU/subrequests). **Nota 2026-12-28:** el fundador no tiene dominio propio ni presupuesto para comprarlo; C13/E12 queda diferido hasta que exista dominio financiado y no bloquea E1–E11. Fuente: <https://developers.cloudflare.com/bots/reference/bot-verification/web-bot-auth/>
- Camoucat sigue siendo el fallback para sitios sin soporte. WebMCP/MCP como fuente funcional quedan pospuestos a la fase de conectores (`CONNECTORS_ENABLED=false`).
- Etiqueta experimental por sitio hasta medir tasa de éxito.

## 2. OAuth conector como fallback del agente — Opción A (API primero)

**Decisión:** API/OAuth primero siempre; agente solo si no hay API.

- Si el sitio ofrece API con OAuth, el monitor usa el conector OAuth (rama `feat/connectors`) y no abre navegador.
- Si no hay API, el usuario elige si crea un monitor `session_agent` (agente) o descarta el sitio.
- El agente es el último recurso, no el primero.

## 3. Rate limits de endpoints del agente — Opción A

**Decisión:** 300/min por dispositivo + límite diario de filas D1 por usuario.

- Patrón tomado de plumblog (#197): `rate_counts` con clave `agent:device:<id>` o `agent:user:<id>`.
- 300 solicitudes por minuto por dispositivo.
- Límite diario de filas escritas por usuario (configurable por plan).
- Antes de cada escritura: rate limit binding + upsert en D1; si se supera, devolver 429 con `Retry-After`.
- Una denegación escribe 0 filas.

## 4. Serialización de órdenes por monitor — Opción C

**Decisión:** permitir paralelo con perfiles separados.

- Cada perfil (`profile_ref`) tiene su propio lock; dos monitores con perfiles distintos corren en paralelo.
- Dos órdenes sobre el mismo perfil se serializan con un lock por `profile_ref`.
- El lock se toma al reclamar la orden y se libera al devolver el resultado o al vencer el lease.

## 5. Costo D1 a escala — Opción A (híbrido D1 + Backblaze B2)

**Decisión (aprobada el 2026-12-28):** D1 sigue siendo la fuente de verdad del estado relacional y conserva `content`, `raw_content`, candidatos pendientes y `evidence_reports.payload`; Backblaze B2 (sin tarjeta, 10 GB gratis) guarda solo `structured_json` >32 KB vía `structured_ref` y backups cifrados de la bóveda. `payload_ref` se difiere a una migración futura si hiciera falta. Heartbeat cada 60 s ±5 s con throttle de escritura de `last_seen_at` cada ≥5 min; offline si `last_seen_at` >10 min; poll en reposo ≤60 s y 10–15 s solo con lease activo.

**Proveedor elegido:** Backblaze B2. Motivo: 10 GB gratis, sin tarjeta, API S3-compatible y nativa, Class A/B/C gratis. Cloudflare R2 tiene mejor latencia pero exige método de pago; Tigris/Filebase solo 5 GB. Para el fundador (sin tarjeta), Backblaze B2 es la opción viable de 10 GB.

**Reparto (reconciliado con el esquema real el 2026-12-28):**

- **D1 (fuente de verdad del estado):** `agent_devices`, `agent_jobs`, `agent_approvals`, `agent_enrollment_codes`, `push_subscriptions`, `agent_keys` (si se implementa Web Bot Auth), `monitors`, `snapshots` (**no solo metadatos**: `content` y `raw_content` son `NOT NULL` y siguen guardando el texto normalizado/filtrado en D1; `structured_json` inline solo si ≤32 KB), `change_candidates` (conserva `candidate_content`/`candidate_raw_content`/`diff` mientras el candidato está pendiente), `events`, `monitor_daily_stats`, `evidence_reports` (`payload` congelado sigue en D1 para `/r/:token`), `rate_counts`.
- **Backblaze B2 (payloads pesados + backups):** solo el payload estructurado de snapshot cuando supera 32 KB (`snapshots.structured_ref`, clave `snapshots/<id>.json`) y backups cifrados de la bóveda del agente. `payload_ref` para exportaciones grandes de Evidence Report queda diferido a una migración futura si hiciera falta. B2 no sustituye las columnas `NOT NULL` de `snapshots`, `change_candidates` ni `evidence_reports.payload` en D1.
- **Límite de tamaño:** el resultado del agente es de máximo 200 KB; por encima del límite se recorta o se rechaza con `snapshot_too_large`.

**Reducción de escrituras en D1 (el cuello de botella es el heartbeat):**

- **Throttle de `last_seen_at` (no intervalo de heartbeat):** el agente hace heartbeat cada 60 s ±5 s; `last_seen_at` se escribe en D1 solo si pasaron ≥5 min desde la última escritura. Reduce ~1.440 → ~288 escrituras/día por dispositivo. La detección de offline usa `last_seen_at` con umbral >10 min (aprobado el 2026-12-28; ver sección 6).
- Snapshot en dos pasos: subir payload a B2 primero (cuando aplique); si OK, escribir metadatos en D1. Si falla, el job queda `failed` con `snapshot_upload_failed`.
- `agent_jobs.result_ref` guarda solo el puntero opcional al objeto en B2 (y metadatos mínimos en D1); el resultado estructurado pesado no va en D1. Los snapshots conservan `content`/`raw_content` NOT NULL en D1 y solo `structured_json` >32 KB va a B2 como `structured_ref`. Ver el modelo de datos final en `docs/research/agente-lector-validacion-tecnica-2026-12-27.md` (A2).

**Consistencia:** objeto primero, D1 después. Si D1 falla, queda un objeto huérfano que un job nocturno limpia. Aceptable para payloads; el estado del job (lease, status) sigue siendo atómico en D1.

**Retención:** job nocturno borra objetos de B2 cuando su snapshot expira según el plan (7/90/365 días) o cuando quedan huérfanos. `snapshots.structured_json`/`structured_ref` siguen la retención del plan. Borrado en cascada al eliminar cuenta.

**Costos:** Class A (upload) y B/C (download/list) gratis. Sin notificaciones de eventos (Class D) → sin cargos. Egress gratis hasta 3x el promedio mensual de almacenamiento. Con 10 GB almacenados, egress gratis hasta 30 GB/mes; si se supera, $0.01/GB. Para el MVP con pocos usuarios, no se supera.

**Implementación (pendiente de código, no implementado):** API S3-compatible de B2 o API nativa con application key. Sin binding nativo en el Worker: se firman peticiones con SigV4 (evaluar `aws4fetch` en implementación). Secreto de la application key en Worker secrets. Sin tarjeta. Añadir caché en el edge de Cloudflare (Cache API) para lecturas frecuentes de Evidence Reports y reducir lecturas a B2. **Nota 2026-12-28:** usar una application key estándar de B2 con alcance a un bucket, capacidades mínimas, prefijo/expiración si aplica y nunca la master application key; los authorization tokens derivados duran 24 h. Fuente: <https://www.backblaze.com/docs/cloud-storage-application-keys>

**No es solo cache:** D1 sigue siendo la fuente de verdad del estado; Backblaze B2 es almacenamiento de payloads pesados, no base de datos consultable.

## 6. Observabilidad y SLO del agente — Opción A

**Decisión (aprobada el 2026-12-28):** heartbeat 60 s ±5 s + detección de dispositivo offline + métricas por sitio. El umbral de silencio original de 3 min es incompatible con el throttle de escritura de `last_seen_at` de 5 min (sección 5): umbral aprobado `last_seen_at` >10 min; poll en reposo ≤60 s y 10–15 s solo con lease activo; medir 1/10/100 dispositivos antes de la beta y financiar Workers Paid con ingresos si hace falta.

- Heartbeat cada 60 s con jitter de ±5 s (evita thundering herd).
- `last_seen_at` se escribe en D1 como máximo cada 5 min (~288 escrituras/día/dispositivo).
- Polling en reposo: `POST /api/v1/agent/poll` como máximo cada 60 s con jitter (`next_poll_seconds` lo fija el Worker); reclamar cada 10–15 s solo con lease activo. Presupuesto aprobado ≤2.880 requests/día/dispositivo en reposo (~1.440 con poll de 60 s); medir 1/10/100 dispositivos antes de la beta; ver `docs/research/agente-lector-validacion-tecnica-2026-12-27.md` (A1).
- Si `last_seen_at` supera el umbral aprobado (>10 min), se marca el dispositivo como `offline` y los monitores afectados como `degraded` con razón `agent_offline`.
- Alerta al usuario (webhook + push opcional) cuando un dispositivo queda offline.
- Métricas por sitio: tasa de éxito, tiempo medio por check, número de CAPTCHA/bloqueos.
- Recuperación: al volver el heartbeat, los monitores salen de `degraded` automáticamente.

## 7. Actualización forzada y deprecación — Opción A

**Decisión:** la app verifica la versión mínima al arrancar; si es menor, bloquea y pide actualizar.

- El Worker define `min_agent_version` en la respuesta de `/api/v1/agent/heartbeat`.
- Si `app_version < min_agent_version`, el agente se detiene y muestra un mensaje con enlace de descarga.
- No se permite seguir con versión antigua.
- Se avisa con 30 días de antelación antes de subir `min_agent_version`.

## 8. Borrado en cascada al borrar cuenta — Opción A

**Decisión:** `ON DELETE CASCADE` en FK + job de limpieza al borrar cuenta.

- Todas las tablas del agente (`agent_devices`, `agent_jobs`, `agent_approvals`, `agent_enrollment_codes`, `push_subscriptions`, `agent_keys`) tienen FK a `users.id` con `ON DELETE CASCADE`. **Nota 2026-12-28:** D1 aplica FK por defecto; `ON DELETE CASCADE` sigue activo aunque se use `PRAGMA defer_foreign_keys`, y los rebuilds de tablas pueden borrar filas hijas: probar sobre copia antes de aplicar. Fuente: <https://developers.cloudflare.com/d1/sql-api/foreign-keys/>
- Al borrar la cuenta, un job de limpieza borra además el perfil del navegador cifrado en disco y la bóveda local (el agente lo hace en su siguiente heartbeat o al arrancar; si el dispositivo está offline, el borrado local es best-effort y queda registrado como pendiente hasta que reaparezca). El Worker borra los backups cifrados en B2.
- Los datos del agente se borran en el mismo flujo que los monitores y snapshots.

## 9. Recuperación de la bóveda — Opción A

**Decisión:** recovery code de 160 bits (Svault) + passphrase Argon2id, mostrado una sola vez.

- Al crear la bóveda, se genera un recovery code de 160 bits de entropía.
- El recovery code se muestra una sola vez; el usuario lo guarda en papel o gestor de contraseñas.
- **Jerarquía aprobada el 2026-12-28:** una DEK aleatoria de 256 bits cifra la bóveda con AES-256-GCM; `KEK_keychain` (256 bits, keychain del SO) envuelve la DEK para uso diario; `KEK_recovery` derivada con Argon2id del recovery code de 160 bits + passphrase envuelve la misma DEK. El recovery code se muestra una sola vez.
- Si se pierde la passphrase, `svault recover` desenvuelve la DEK con el recovery code + passphrase y la vuelve a envolver con la nueva passphrase.
- No hay recuperación si se pierden ambos (passphrase y recovery code). Se documenta como política aceptada.
- **Calibración operativa pendiente:** los parámetros exactos de Argon2id se calibran en hardware lento objetivo antes de E8 (no se inventan valores). Detalle en `agente-lector-validacion-tecnica-2026-12-27.md` (A7). **Nota 2026-12-28:** RFC 9106 ofrece dos perfiles uniformes de referencia (`t=1, m=2 GiB, p=4`; `t=3, m=64 MiB, p=4`) solo como metodología; no copiarlos sin medir. Linux Secret Service depende de D-Bus y puede faltar: mantener desbloqueo por passphrase/recovery y drill de backup/restore. Fuentes: <https://www.rfc-editor.org/rfc/rfc9106.html> · <https://specifications.freedesktop.org/secret-service-spec/latest/>

## 10. Firma de recetas — Opción A

**Decisión:** Ed25519 (firma del operador, clave en keychain) + hash en `source_config`.

- El operador firma la receta con su clave privada Ed25519 al guardarla.
- La clave privada vive en el keychain del SO (igual que la clave maestra de la bóveda). **(Nota 2026-12-28: la bóveda ya no usa una única clave maestra; ver A7: DEK + `KEK_keychain`/`KEK_recovery`. La clave Ed25519 de recetas es distinta, también en keychain, con rotación/revocación propias).**
- El agente verifica la firma antes de ejecutar la receta; si falla, la receta se rechaza.
- `recipe_hash` (SHA-256 del contenido) se guarda en `source_config` para detectar cambios.
- Un sitio malicioso que cambie el DOM no puede alterar la receta firmada.

## 11. Consentimiento opt-in por plataforma (ToS) — Opción A

**Decisión:** checkbox explícito por plataforma + registro en audit log con timestamp y versión del texto.

- Al crear un monitor `session_agent`, el usuario marca un checkbox por plataforma: "He leído y acepto los términos de <plataforma> y uso solo lectura con mi propia cuenta".
- Se registra en `audit_log`: `user_id`, `platform`, `consent_version`, `timestamp`, `ip_hash`.
- Si la plataforma cambia sus términos, se pide re-consentimiento en el siguiente check.
- Solo lectura: el agente nunca compra, publica, modifica ni envía mensajes.

## 12. 2FA por notificación push del sitio — Opción A

**Decisión:** pausar y pedir al humano que apruebe en su teléfono; no automatizar.

- Si el sitio envía una notificación push a la app del sitio (no a AlertLark), el agente pausa y avisa al usuario.
- El usuario aprueba manualmente en su teléfono.
- El agente no intenta interceptar ni automatizar push de terceros.
- Sitios con push obligatorio se marcan como "requiere aprobación manual" en la receta.

## 13. Backoff ante bloqueo de cuenta — Opción A

**Decisión:** backoff exponencial (1s, 2s, 4s, 8s) + pausa tras 3 fallos + alerta al usuario.

- Tras un fallo de login: reintentar con backoff exponencial (1s, 2s, 4s, 8s).
- Tras 3 fallos consecutivos: pausar el monitor y marcarlo como `degraded` con razón `login_failed`.
- Enviar alerta al usuario (webhook + push) con el motivo.
- El monitor no se reactiva solo; el usuario debe revisar y reactivar.

## 14. Taxonomía de códigos de error — Opción A

**Decisión:** enum cerrado documentado en SCHEMA.

**Códigos de error de job (`agent_jobs.result_error_code`):**

- `recipe_broken`: la receta no encuentra los selectores.
- `blocked`: anti-bot o CAPTCHA persistente.
- `snapshot_too_large`: el resultado supera 200 KB.
- `snapshot_upload_failed`: falló la subida del payload a B2 en el paso previo a escribir en D1.
- `lease_expired`: el lease venció sin resultado.
- `login_failed`: fallo de login tras 3 intentos.
- `session_expired`: la sesión del sitio expiró.
- `push_denied`: el usuario denegó la aprobación.
- `push_expired`: la aprobación venció (TTL 5 min).
- `origin_mismatch`: el origen del formulario no coincide.
- `profile_corrupt`: el perfil del navegador está corrupto.

**Razones de monitor degradado (`monitors.health_reason`):** `agent_offline` (el dispositivo no envía heartbeat dentro del umbral acordado; no es un resultado de job) y `login_failed` (se propaga del job al monitor tras 3 fallos), además de las razones estructurales ya existentes del checker (`selector_not_found`, `content_empty`, `content_shrunk`, red/HTTP). Los códigos de job se guardan en `agent_jobs.result_error_code`; las razones de monitor en `monitors.health_reason` y en el evento `monitor.degraded`. Ambos se registran en el audit log.

## 15. Perfil corrupto y auto-update de Chrome — Opción A

**Decisión:** pin de versión de Chrome/Playwright + detección de perfil corrupto + recrear perfil + re-login.

- Fijar la versión de Chrome/Chromium y de Playwright en el lockfile; no auto-actualizar.
- Al arrancar, el agente verifica la integridad del perfil (cookies, localStorage); si está corrupto, recrea el perfil y pide re-login.
- Se avisa al usuario con 30 días de antelación antes de subir la versión fijada.
- Canario después de cada actualización.

## 16. Accesibilidad de la app del agente — Opción A

**Decisión:** seguir WCAG 2.2 AA para la app (Tauri 2 desde la segunda ronda del 2026-12-28) + pruebas con screen reader.

- La app del agente (Tauri 2 desde la segunda ronda del 2026-12-28) cumple WCAG 2.2 AA: navegación por teclado, contraste, lectores de pantalla, foco visible. **(Decisión 2026-12-28: Tauri 2; definir CSP explícito y restringido (la protección CSP solo se activa si se configura), generar y respaldar la clave de firma propia del updater fuera del repositorio; en Linux el keyring depende de Secret Service/D-Bus y debe existir fallback de passphrase/recovery).** Fuentes: <https://v2.tauri.app/security/csp/> · <https://v2.tauri.app/plugin/updater/>
- Se prueban flujos clave (enrolamiento, aprobación, configuración) con screen reader.
- Se documenta en el mismo estándar que la web (NFR-4).

## Excluido de este documento

- Ninguno. Los 16 huecos quedan cerrados en este documento.

## Estado

- 16 de 16 huecos cerrados y documentados.
- Hueco 5 cerrado con la opción híbrida D1 + Backblaze B2 (sin tarjeta, 10 GB gratis).
- P9 (validación humana de Fase 0) sigue diferida por decisión del fundador (2026-12-27); se reanuda cuando el prototipo de agente/conectores y C6–C18 estén mínimamente listos, y siempre antes del registro público o de escalar planes (coordinada con P11). Sin evidencia real todavía.
- Las 12 decisiones de diseño se aprobaron el 2026-12-28: ver “Decisiones aprobadas del fundador (2026-12-28)” en `blueprint/MEMORY.md`. Quedan como calibración operativa los parámetros de Argon2id, la cuota diaria de jobs del agente y la medición de 1/10/100 dispositivos; P10–P13 y la verificación remota de despliegue/migraciones siguen pendientes. La secuencia de migraciones aprobada es `0008` corregida → `0009`–`0013` → `0023+` con backup D1 previo.
- **Segunda ronda (2026-12-28):** Tauri 2 para la app de escritorio; Web Bot Auth Opción A (clave privada Ed25519 en el Worker/servidor del operador, nunca en dispositivos de clientes, dominio propio para el directorio; `agent_keys` para claves del operador); aprobación push por number matching/transferencia de secreto adaptativa según dónde esté el usuario (sin botón simple Aprobar; ≥6 dígitos, un solo uso, TTL 5 min, rate limit); Android experimental con riesgo de límites FGS y verificación de desarrollador aceptado explícitamente, sin prometer vigilancia continua. Ver “Decisiones de arquitectura del agente lector (2026-12-28, segunda ronda)” en `blueprint/MEMORY.md`. Quedan como prerequisitos técnicos el dominio propio y el diseño de firma/proxy Web Bot Auth en Worker (antes de C13/E12 y `0023+`) y la spec de pantallas/API del number matching (antes de E10).
- No se implementó código ni migraciones.

## Hallazgos de investigación (2026-12-28)

Revisión con fuentes actuales sin cambiar decisiones ni alcance. **Guardrails verificados:** solo lectura, sin IA/LLM, sin screenshots en los primeros slices, $0 de infraestructura, `CONNECTORS_ENABLED=false`, `AGENT_READER_ENABLED=false`; P10–P13, parámetros de Argon2id, cuota diaria de jobs, medición 1/10/100 dispositivos y verificación remota siguen pendientes; estado remoto no verificable offline.

**Nota de la segunda ronda (2026-12-28):** las decisiones del fundador resolvieron los bloqueos de custodia Web Bot Auth, UX de aprobación push y riesgo de Android (ver arriba); los requisitos técnicos y prerequisitos pendientes se conservan.

- **Hueco 1 — Web Bot Auth:** el diseño de custodia de clave en dispositivo y el directorio en `workers.dev` no cumplen la guía de Cloudflare. **Resuelto en segunda ronda (Opción A):** la clave privada Ed25519 reside en el Worker/servidor del operador, que firma o hace de proxy con autorización por job, revocación y auditoría; nunca en dispositivos de clientes. Quedan como prerequisitos antes de C13/E12 y de fijar `agent_keys` en `0023+`: dominio propio, diseño fino de firma/proxy (cookies/contraseñas/sesión del sitio fuera del Worker, firma de cabeceras vs proxy, límites de CPU/subrequests) y esquema de claves del operador. Fuente: <https://developers.cloudflare.com/bots/reference/bot-verification/web-bot-auth/>
- **Aprobación push (hueco 12 y E10):** NIST SP 800-63B-4 ya no acepta aprobar sin comparar secreto por fatiga de push: exigir number matching/transferencia de secreto, ≥6 dígitos, un solo uso, ≤10 min y rate limit; el TTL de 5 min cumple. El correo no puede ser autenticador OOB. **Resuelto en segunda ronda:** number matching con dirección adaptativa según dónde esté el usuario en ese momento (escritorio ↔ PWA móvil), sin botón simple “Aprobar/Denegar”; pantallas/API y límites se definen en la spec de E10. Fuente: <https://pages.nist.gov/800-63-4/sp800-63b/authenticators/>
- **Android (hueco 15 y E11):** Android 15+ limita `dataSync`/`mediaProcessing` a 6 h/24 h (se reinicia solo en primer plano; `shortService` más restrictivo); verificación de desarrollador desde 2026-09-30 en tiendas participantes de Brasil, Indonesia, Singapur y Tailandia (global 2027), sideload con flujo avanzado (espera 24 h + biometría/PIN + 7 días/indefinido), ADB exento, cuenta limitada hasta 50 dispositivos y completa US$25. **Resuelto en segunda ronda:** el fundador acepta explícitamente el riesgo y la fricción; se mantiene Android experimental, la divulgación de límites y la distribución sin firma/checksum, sin prometer vigilancia continua 24/7. Fuentes: <https://developer.android.com/develop/background-work/services/fgs/timeout> · <https://developer.android.com/developer-verification/guides/faq>
- **Hueco 5/6 — B2 y D1:** application key estándar limitada a bucket/capacidades (nunca master) y confirmar FK/cascada de D1 en copia. Fuentes: <https://www.backblaze.com/docs/cloud-storage-application-keys> · <https://developers.cloudflare.com/d1/sql-api/foreign-keys/>
- **Hueco 9 — Bóveda:** calibrar Argon2id en hardware lento (RFC 9106 como metodología), mantener fallback de passphrase/recovery si falta Secret Service en Linux y hacer drill de restore. **Segunda ronda:** app de escritorio Tauri 2 con CSP explícito y clave de firma propia del updater (obligatoria, respaldada fuera del repositorio). Fuentes: <https://www.rfc-editor.org/rfc/rfc9106.html> · <https://specifications.freedesktop.org/secret-service-spec/latest/> · <https://v2.tauri.app/security/csp/> · <https://v2.tauri.app/plugin/updater/>
- **ntfy y Workers:** ntfy.sh es TLS sin E2E por defecto, con caché de 12 h y topics procesados por el servidor (mantener opt-in, topic aleatorio, sin PII/secretos y aviso no E2E); límites Free de Workers (100.000 req/día, 10 ms CPU, 50 subrequests) sirven para calibrar cuota/polling sin inventar valores. Fuentes: <https://ntfy.sh/docs/privacy/> · <https://developers.cloudflare.com/workers/platform/limits/>

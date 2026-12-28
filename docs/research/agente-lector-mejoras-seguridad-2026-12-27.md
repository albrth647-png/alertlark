# Agente lector AlertLark — mejoras y seguridad (investigación profunda)

Fecha: 2026-12-27. Comparación de `docs/research/agentes-login-seguro-determinista-2026-12-27.md` y `docs/research/agente-lector-validacion-tecnica-2026-12-27.md` contra fuentes públicas de 2026. Objetivo: fortalecer el sistema y hacerlo más seguro, sin cambiar el alcance (solo lectura, sin IA).

## Fuentes consultadas

- Camoucat/camoufox: repositorio `daijro/camoucat`, changelog `pim97/anti-detect-browser-tools-tech-comparison`, blog CamouBrowser, undetectedlabs, issue #1299 (camouwolf.exe, bloqueo de cuenta admin en Windows), issue #1260 (actualización a Firefox 160+ por seguridad).
- Benchmark anti-detect 2026: Ian L. Paterson (31 objetivos, 3 pasadas, 651 veredictos) y undetectedlabs.
- 1Password for Agents (modelo de seguridad): blackout, origen exacto, aprobación acotada, consentimiento transparente, no auto-aprobación, auditoría append-only.
- Credential brokers (OWASP, Infisical, Oxyne, CB4A draft): 5 comprobaciones (identidad, destino, operación, limpieza, adjuntar sin redirecciones).
- Web Push desde Cloudflare Workers: xndr.io, `@mmmike/web-push`, `send-push`, `@portable/web-push`, `@block65/webcrypto-web-push`.
- RFC 8628 (Device Authorization Grant) y OWASP OAuth2 Cheat Sheet (phishing remoto, entropía del código, rate limit).
- OWASP Secrets Management Cheat Sheet; SQLCipher; Safeguard local vault; Apple Keychain TN3137.
- Playwright Android (documentación oficial, experimental).

## Hallazgos clave

### 1. Camoucat no es tan invisible como el documento sugiere

- El benchmark del fabricante (94–100%) es marketing. El benchmark independiente de 2026 da Camoufox ~81–86% (headed) y ~70% (headless). DataDome y Cloudflare Turnstile bloquean. El documento ya lo aclara, pero conviene fijar la expectativa por sitio y no vender “invisibilidad”.
- Camoucat tiene un incidente de seguridad reportado (issue #1299): `camouwolf.exe` intenta autenticación de administrador local a alta frecuencia y bloquea la cuenta. Es un riesgo de cadena de suministro: el binario firmado no es garantía. Mitigación: fijar versión + hash, verificar firma, canario tras cada actualización, no auto-actualizar.
- Telemetría encendida por defecto: cuenta intentos por proveedor (Cloudflare, DataDome, Akamai) y envía totales cada 10 min. El documento ya pide apagarla; conviene además bloquearla a nivel de red (firewall local) y verificar con captura de tráfico en el canario. **Nota 2026-12-28:** el README dice que la telemetría de Mozilla se elimina en compilación, pero la telemetría propia de proxy (`camoucat.defaults.json`) tiene `default: true`; fijar `telemetry=false`, `CAMOUCAT_TELEMETRY=0` y `DO_NOT_TRACK=1` y verificar en canario. Fuente: <https://raw.githubusercontent.com/CamouBrowser/camoucore/main/python/camoucat/src/camoucat.defaults.json>
- Firefox base 159.0 (diciembre 2026) tiene issues de seguridad abiertos pidiendo actualización a Firefox 160+. Pin a la versión que corrija CVEs y re-evaluar cada mes.
- Mozilla forzó el renombre (cease & desist). Riesgo de dependencia: el upstream puede cambiar de nuevo. Mitigación: pin + mirror del binario + plan de migración a Patchright/CloakBrowser si se rompe.

### 2. El modelo 1Password es más estricto de lo que documentamos

- La aprobación es trabajo criptográfico que requiere la clave de la bóveda; solo la app del humano la tiene. Un token comprometido no puede crear aprobaciones. Ya documentado parcialmente.
- El agente nunca ve la página durante el relleno: sin DOM, sin capturas, sin comandos CDP hasta que `fill()` retorna. Ya documentado (blackout). Añadir: desactivar extensiones, portapapeles y observadores durante el blackout.
- Tokens en el navegador: solo en memoria, un token por sesión, una persona por navegador. Ya documentado parcialmente.
- El consentimiento transparente: la app muestra URL y campos; la petición del agente se trata como no confiable (plaintext). Ya documentado.

### 3. El credential broker necesita 5 comprobaciones explícitas

Según OWASP/Infisical/Oxyne, el broker debe comprobar en este orden y rechazar con 403 + log si falla alguna:

1. **Identidad:** qué agente y sesión llama. Un token compartido hace inútil el log.
2. **Destino:** HTTPS, host exacto (no sufijo), puerto 443, sin userinfo, sin `..`, `%`, `//` en la ruta. Un sufijo suelto acepta `notexample.com`.
3. **Operación:** método + prefijo de ruta permitidos. “Puede llamar a la API” es demasiado amplio.
4. **Limpieza:** quitar cualquier cabecera `Authorization`/`Cookie`/`X-Api-Key` que el agente aporte, para que no la cuele.
5. **Adjuntar sin redirecciones:** si el broker sigue un redirect, puede llevar la credencial a otro servidor. Bloquear redirects.

El documento menciona “origen exacto” y “blackout”, pero no lista estas 5 comprobaciones ni la protección contra redirects y path tricks. Conviene añadirlas al contrato.

### 4. La bóveda local puede ser más robusta

- AES-256-GCM con nonce aleatorio por secreto y AAD = sitio+cuenta+campo: bien. Añadir: manifest de integridad que cubra cada item, versión y nonce; si alguien edita/borra/intercambia items a mano, la bóveda se niega a abrir.
- Escritura atómica: fichero temporal + flush + rename bajo lock, para que un crash deje la versión anterior o la nueva, nunca a medias.
- Permisos: modo 600 en Linux/macOS; en Windows, DPAPI por usuario. Ya parcialmente.
- Clave maestra en keychain: bien. Añadir: no guardar la clave en variables de entorno; usar ACL de aplicación cuando el SO lo permita (macOS Keychain ACL, Windows Credential Manager por usuario). En Linux (GNOME Keyring) no hay ACL por app: cualquier proceso de la sesión puede pedir; mitigar con sandbox (Flatpak/AppImage con permisos) o passphrase. **Nota 2026-12-28:** la decisión aprobada sustituye la “clave maestra” por DEK aleatoria de 256 bits envuelta con `KEK_keychain` y `KEK_recovery` (Argon2id de recovery code 160 bits + passphrase); Linux Secret Service depende de D-Bus y puede no existir en escritorios mínimos/headless, así que la passphrase/recovery debe seguir siendo un camino de desbloqueo.
- Sin copia de seguridad de la clave: si se pierde, la bóveda es irrecuperable. Documentar la política de recuperación (passphrase de respaldo con Argon2id, o aceptar pérdida). OWASP pide backup cifrado + drill de restauración. **Nota 2026-12-28:** RFC 9106 da dos perfiles uniformes (`t=1, m=2 GiB, p=4`; `t=3, m=64 MiB, p=4`) solo como metodología; los parámetros de AlertLark se calibran en hardware lento objetivo antes de E8. Fuentes: <https://www.rfc-editor.org/rfc/rfc9106.html> · <https://specifications.freedesktop.org/secret-service-spec/latest/>
- Rotación de clave (`rotate-key`) y re-cifrado de todos los items.
- El perfil del navegador (cookies/sesión) también es secreto: cifrar `user_data_dir` o depender del cifrado de disco del SO. Documentar.

### 5. Web Push: viable, pero con detalles operativos

- Viable desde Cloudflare Workers con WebCrypto (ES256 VAPID + aes128gcm). Varias librerías sin dependencias: `@mmmike/web-push`, `send-push`, `@portable/web-push`, `@block65/webcrypto-web-push`, `@betternotify/webpush`. Todas compatibles con suscripciones y claves VAPID existentes.
- Límite de payload ~4 KB. No enviar secretos ni PII. Solo origen y nombres de campos (ya documentado).
- Códigos de estado: 404/410 → borrar suscripción; 429 → respetar `Retry-After`; otros → reintentar con backoff. Documentar la limpieza para no acumular suscripciones muertas.
- iOS exige PWA instalada; Android Chrome funciona sin instalar. Ya documentado.
- Generar claves VAPID una sola vez y guardarlas como secretos del Worker (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, subject `mailto:`). Ya documentado.
- **Nota 2026-12-28 (NIST SP 800-63B-4):** para aprobación out-of-band, “aprobar/denegar” sin comparar secreto ya no es aceptable por fatiga de push; usar number matching/transferencia de secreto, código aleatorio ≥6 dígitos, un solo uso, ≤10 min y límite de tasa de pushes; correo no es autenticador OOB. El TTL de 5 min cumple; el UX de aprobación de E10 debe exigir confirmación activa. **Decisión 2026-12-28 (segunda ronda):** number matching con dirección adaptativa según dónde esté el usuario en ese momento (app de escritorio ↔ PWA móvil), sin botón simple “Aprobar/Denegar”; el detalle de pantallas y el caso sin otro canal se definen en la spec de E10. Fuente: <https://pages.nist.gov/800-63-4/sp800-63b/authenticators/>

### 6. El enrolamiento con código de un solo uso tiene riesgo de phishing

- RFC 8628 (Device Authorization Grant) tiene un riesgo conocido: phishing remoto. Un atacante inicia el flujo, obtiene un código y lo envía a la víctima; si la víctima aprueba, el atacante recibe los tokens.
- Defensas: código de usuario con entropía alta (ej. 8 caracteres del conjunto base-20 `BCDFGHJKLMNPQRSTVWXZ`), vida corta (10 min), rate limit por IP y por cuenta, un solo uso, y mostrar en la página de aprobación el nombre de la app y los campos que se rellenarán.
- El CLI/agente debe imprimir el código solo si el usuario inició el flujo, y decir “entra este código solo si tú empezaste este inicio de sesión”. Verificar que la URL de verificación esté en el dominio del servidor (no seguir links externos).
- El código de dispositivo (`device_code`) nunca se muestra al usuario; solo lo usa el agente para sondear. Ya documentado parcialmente.
- `slow_down` aumenta el intervalo en 5 s; reintentar solo si falló; un `device_code` reutilizado revoca los tokens emitidos.
- OWASP recomienda desactivar el device flow donde no se necesite y restringirlo a clientes concretos y scopes estrechos.

### 7. Android es experimental y no anti-detect

- Playwright Android es experimental: requiere ADB, Chrome 105+, flag “Enable command line on non-rooted devices”, dispositivo despierto para capturas. No es anti-detect.
- No hay build de Camoucat para Android. El ejecutor Android usa Chrome/WebView directo → más detectable → más CAPTCHA.
- Conclusión: PC = ejecutor principal; Android = aprobar/alertar + vigilancia ligera experimental. Ya documentado. Añadir: no prometer éxito en sitios con anti-bot fuerte; etiqueta “experimental” por plataforma. **Nota 2026-12-28:** Android 15+ limita `dataSync`/`mediaProcessing` a 6 h/24 h en segundo plano (se reinicia solo con la app en primer plano; `shortService` más restrictivo); la verificación de desarrollador aplica desde 2026-09-30 en tiendas participantes de Brasil, Indonesia, Singapur y Tailandia (global en 2027), con flujo avanzado de sideload (espera 24 h + biometría/PIN + 7 días/indefinido), ADB exento, cuenta limitada hasta 50 dispositivos y completa US$25. **Decisión 2026-12-28 (segunda ronda):** el fundador acepta explícitamente el riesgo y la fricción de distribución con Android experimental, manteniendo la etiqueta experimental, la divulgación de límites y sin prometer vigilancia continua. Fuentes: <https://developer.android.com/develop/background-work/services/fgs/timeout> · <https://developer.android.com/developer-verification/guides/faq>

### 8. Recetas: riesgos de inyección y manipulación

- El YAML de la receta es datos, no código, pero el parser debe usar carga segura (sin eval). Validar selectores, iframes y paginación.
- Un sitio malicioso puede cambiar el DOM para engañar selectores o inyectar contenido en el snapshot. Mitigación: sanitizar texto (sin HTML/ejecutable), límites de tamaño (200 KB, 1000 items, 5 páginas), y tratar el snapshot como dato no confiable.
- La receta incluye `recipe_hash` en `source_config`; conviene firmar la receta (firma del operador) para detectar manipulación local.
- Selectores de respaldo (2–3) ya documentados; añadir: validar que el selector no contenga expresiones peligrosas y que la extracción no incluya scripts.

### 9. Amenazas y mitigaciones (resumen)

| Amenaza                                              | Mitigación recomendada                                                                                                                                 |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Telemetría de Camoucat filtra datos de uso           | Apagar + bloquear red + verificar en canario                                                                                                           |
| Binario comprometido (supply chain)                  | Pin de versión + hash + firma + canario + mirror                                                                                                       |
| Credenciales en memoria del agente                   | Broker con 5 comprobaciones, blackout, solo en memoria                                                                                                 |
| Phishing del enrolamiento (código)                   | Entropía alta, vida corta, rate limit, un solo uso, nombre de app en aprobación, verificar dominio                                                     |
| Redirect del broker lleva credencial a otro servidor | Bloquear redirects, host exacto, path seguro                                                                                                           |
| Perfil del navegador (cookies) en disco sin cifrar   | Cifrar `user_data_dir` o depender del cifrado de disco del SO                                                                                          |
| Pérdida de la clave maestra                          | Passphrase de respaldo (Argon2id) o aceptar pérdida; documentar; **nota 2026-12-28:** jerarquía DEK + `KEK_keychain`/`KEK_recovery` y drill de restore |
| Receta manipulada                                    | Firma de receta + hash en `source_config` + carga segura                                                                                               |
| Snapshot con contenido malicioso                     | Sanitizar, límites de tamaño, tratar como dato                                                                                                         |
| Agente offline → monitor degradado                   | Cola con vencimiento + `degraded` (`agent_offline`)                                                                                                    |
| Reintento duplica snapshot/evento                    | Idempotencia por `job_id`                                                                                                                              |
| Lease vencido sin resultado                          | Reintento hasta 2; luego `failed`; `expired` si nadie reclama                                                                                          |
| Web Push a suscripción muerta                        | Borrar en 404/410; backoff en 429                                                                                                                      |
| PII en logs/reportes                                 | Redacción de campos `sensitive`, sin secretos, sin PII                                                                                                 |
| Auditoría incompleta                                 | Append-only con correlation_id, sin valores secretos                                                                                                   |

### 10. Mejoras recomendadas (priorizadas)

**P0 (antes de implementar):**

- Fijar y verificar la versión de Camoucat (pin + hash + firma) y plan de migración si el upstream cambia de nuevo.
- Apagar telemetría y bloquearla a nivel de red; verificar en canario.
- Implementar el broker con las 5 comprobaciones (identidad, destino, operación, limpieza, adjuntar sin redirects).
- Bóveda con manifest de integridad, escritura atómica, permisos 600, rotación de clave y política de recuperación.
- Cifrar el perfil del navegador en disco.

**P1 (al implementar):**

- Enrolamiento con código de alta entropía, vida corta, rate limit, un solo uso, nombre de app en aprobación, verificación de dominio.
- Recetas firmadas y con carga segura; sanitizar snapshot.
- Blackout completo (sin DOM, capturas, CDP, portapapeles, extensiones).
- Web Push con limpieza de suscripciones (404/410) y backoff.
- Android: etiqueta experimental, no prometer éxito en sitios con anti-bot.

**P2 (después):**

- Drill de backup/restauración de la bóveda (OWASP).
- Monitoreo de tasa de éxito por sitio (canario).
- Revisión legal (P10) para Amazon con sesión y plataformas con ToS restrictivos.

## Conclusión

Los dos documentos ya cubren bien el diseño y las decisiones. Las mejoras principales son de robustez y seguridad operativa: cadena de suministro de Camoucat, broker con 5 comprobaciones, bóveda con integridad y recuperación, enrolamiento resistente a phishing, y saneamiento del snapshot. Ninguna cambia el alcance (solo lectura, sin IA, costo $0 de infraestructura).

## Hallazgos de investigación (2026-12-28)

Revisión con fuentes actuales sin cambiar decisiones ni alcance. **Guardrails verificados:** solo lectura, sin IA/LLM, sin screenshots en los primeros slices, $0 de infraestructura, `CONNECTORS_ENABLED=false`, `AGENT_READER_ENABLED=false`; P10–P13, parámetros de Argon2id, cuota diaria de jobs, medición 1/10/100 dispositivos y verificación remota siguen pendientes; estado remoto no verificable offline.

- **Web Bot Auth (C13/E12) — resuelto con Opción A (2026-12-28, segunda ronda):** Cloudflare exige la clave privada Ed25519 en servidores del operador y que el software de dispositivos de clientes nunca la contenga; el directorio debe estar en `/.well-known/http-message-signatures-directory` de un dominio propio (`workers.dev` no cuenta); una clave no puede pertenecer a más de un bot (rotación añadiendo la nueva y quitando la vieja); alta hasta 1 día; `expires` corto (~1 min) recomendado sin validación de `nonce`; `Signature-Agent` HTTPS entrecomillado. **Decisión del fundador:** Opción A — clave privada en el Worker/servidor del operador, que firma o hace de proxy con autorización por job, revocación y auditoría; nunca en dispositivos de clientes. Pendiente antes de C13/E12: diseño técnico fino (cookies/contraseñas del sitio fuera del Worker, firma de cabeceras vs proxy, límites de Worker), dominio propio y `agent_keys` para claves del operador. **Nota 2026-12-28:** el fundador no tiene dominio propio ni presupuesto para comprarlo; C13/E12 queda diferido hasta que exista dominio financiado y no bloquea E1–E11. Fuente: <https://developers.cloudflare.com/bots/reference/bot-verification/web-bot-auth/>
- **Aprobación push (NIST SP 800-63B-4):** ver notas en §5 y en la decisión de la segunda ronda (number matching adaptativo según dónde esté el usuario, sin botón simple, ≥6 dígitos, un solo uso, TTL 5 min y rate limit). Fuente: <https://pages.nist.gov/800-63-4/sp800-63b/authenticators/>
- **Bóveda y app (Tauri 2):** Linux Secret Service/D-Bus puede faltar; mantener fallback de passphrase/recovery y drill de backup. **Decisión 2026-12-28 (segunda ronda): Tauri 2 para la app de escritorio**; definir CSP explícito (la protección CSP solo se activa si se configura), generar y respaldar la clave de firma propia del updater (obligatoria, no desactivable) y calibrar Argon2id antes de E8. Fuentes: <https://v2.tauri.app/security/csp/> · <https://v2.tauri.app/plugin/updater/> · <https://specifications.freedesktop.org/secret-service-spec/latest/>
- **B2 y D1:** usar application key estándar de B2 limitada a bucket/capacidades (nunca la master application key) en Worker secrets; D1 aplica FK por defecto y `ON DELETE CASCADE` sigue activo aunque se difieran checks. Fuentes: <https://www.backblaze.com/docs/cloud-storage-application-keys> · <https://developers.cloudflare.com/d1/sql-api/foreign-keys/>
- **ntfy:** TLS sin E2E por defecto, caché de mensajes 12 h y nombres de topic procesados por el servidor; mantener opt-in, topic aleatorio, sin PII/secretos y aviso no E2E. Fuente: <https://ntfy.sh/docs/privacy/>
- **Android:** ver nota en §7 (límite FGS de 6 h/24 h en Android 15+ y verificación de desarrollador con impacto en distribución); **riesgo aceptado explícitamente por el fundador el 2026-12-28 (segunda ronda)**, manteniendo Android experimental, divulgación de límites y sin prometer vigilancia continua 24/7.

# Login seguro para agentes sin IA — boceto determinista

Fecha: 2026-12-27. Fuente: análisis compartido por el usuario (otra IA), con fuentes verificadas por ella.

## Fuentes verificadas por el análisis

1. OpenAI (cloud browser de ChatGPT) ofrece 1Password como método de login alternativo al formulario seguro. OpenAI delega el relleno de credenciales en un broker externo.
2. Claude (changelog del 18-dic-2026): contraseñas guardadas bloqueadas por passkey por defecto; existe modo "Always allow" donde Anthropic guarda la clave de cifrado y puede abrir la contraseña. Algunos logins no se pueden guardar (bancos, SSO).
3. 1Password for Agents: el agente no ve la página de login durante el relleno, no puede auto-aprobarse ni acceder a la bóveda, y la aprobación vale hasta 30 días. Compatible con ChatGPT Work/dots, Claude Duet, Grok Bot, Instinct, Muse y Town.
4. Anti-phishing de OpenAI: usa un modelo extra, pero muestra al usuario la URL y una vista previa del formulario antes de continuar. El humano sigue siendo la última línea de defensa.

## Patrón común: 4 capas, solo 2 son IA

| Capa                      | Función                          | ¿Es IA?                                             |
| ------------------------- | -------------------------------- | --------------------------------------------------- |
| 1. Cerebro                | decide a dónde ir y qué clic     | Sí en los grandes; recetas deterministas en el tuyo |
| 2. Ejecutor               | navegador remoto o local         | No, en ninguno                                      |
| 3. Broker de credenciales | bóveda, políticas, relleno       | No, en ninguno                                      |
| 4. Consentimiento         | aprobación humana fuera de banda | No, en ninguno                                      |

Las únicas piezas que usan IA son la navegación generalizada y la revisión anti-phishing. Ambas son reemplazables: recetas por sitio y credenciales atadas a un origen exacto.

## Tesis

El login seguro para agentes no es un problema de IA. Es un problema de ingeniería determinista que la industria envolvió alrededor de agentes de IA, porque los suyos son de propósito general y necesitan "entender" páginas arbitrarias. La IA está para generalizar la navegación, no para proteger credenciales.

Consecuencias para un sistema sin IA:

- Se obtiene la seguridad casi gratis: bóveda cifrada, relleno aislado, aprobación humana y OTP son mecanismos deterministas. No se necesita un modelo.
- Se elimina el ataque #1 de los agentes con IA: el prompt injection. Una página maliciosa no puede "convencer" al agente; solo ejecuta recetas. Es una ventaja de seguridad real.

El costo que sí se hereda no es seguridad, es robustez de automatización: recetas que se rompen cuando el sitio cambia su interfaz, además de anti-bot y CAPTCHAs.

## Reglas de diseño que copiar del modelo 1Password

1. Blackout: el agente no observa la página (ni capturas, ni DOM, ni logs) mientras hay secretos en pantalla.
2. Origen exacto: cada credencial solo se rellena en el origen registrado (esquema + host + puerto) y el formulario debe coincidir con su fingerprint (action, method, campos).
3. Aprobación acotada: por entrada y con caducidad; nunca permanente por defecto. (1Password usa hasta 30 días como patrón de referencia; AlertLark usa TTL de 5 min por aprobación, ver `agente-lector-validacion-tecnica-2026-12-27.md` A6.)
4. Consentimiento transparente: antes de aprobar, el humano ve la URL y qué se va a rellenar.
5. El agente no puede auto-aprobarse: la aprobación vive fuera de su alcance.
6. Auditoría append-only: qué se rellenó, dónde y cuándo — sin valores secretos.

## Marco: scraping autorizado con aprobación del usuario

- El proyecto pide primero la **aprobación del usuario** (dueño de la cuenta). El usuario decide qué sitio, qué cuenta y qué datos se leen.
- El usuario entrega lo necesario para acceder: credenciales que van a la bóveda local, o inicia sesión una vez. Si el login necesita aprobación paso a paso, él lo aprueba.
- Con eso, el agente lee las páginas como lo haría el usuario, y **solo lectura**. Eso es **scraping autorizado**: lectura con permiso del dueño de la cuenta.
- La aprobación no borra los límites técnicos ni legales: un sitio puede bloquear la automatización (anti-bot, CAPTCHA) o prohibir el scraping en sus términos. Ahí el agente pausa o avisa.

## Boceto del sistema (gratis, sin tarjeta, determinista)

- Bóveda local (diseño aprobado 2026-12-28: AES-256-GCM con DEK de 256 bits; `KEK_keychain` en el keychain del SO para uso diario y `KEK_recovery` vía Argon2id de recovery code 160 bits + passphrase; ver `agente-lector-validacion-tecnica-2026-12-27.md` A7); secretos TOTP guardados como RFC 6238.
- Broker local (Node o Deno) con API en 127.0.0.1 y token de un solo uso; máquina de estados: navegando → login detectado → esperando aprobación → rellenando → auditoría.
- Playwright Chromium con perfil persistente por sitio: las sesiones duran semanas y se reducen los logins al mínimo (patrón "la sesión sigue activa" de OpenAI).
- Recetas deterministas por sitio o por plataforma (YAML: selectores, esperas, puntos de login). Muchos sitios comparten plantilla (Shopify, WooCommerce, WordPress, etc.): una receta sirve para todos los que usen la misma. Si algo no cuadra, falla ruidosamente y avisa — nunca improvisa.
- Aprobación desde el móvil con push PWA y, como respaldo opt-in, ntfy.sh (gratis, sin tarjeta; apagado por defecto, topic aleatorio de alta entropía, sin PII/secretos y aviso de que no es cifrado E2E) o desde la terminal.
- OTP: TOTP local o IMAP con un parser determinista (remitente y asunto conocidos).
- Anti-phishing determinista: origen exacto, detección de homoglifos (IDNA), certificado válido y fingerprint del formulario. Para una bóveda personal esto es más fuerte que un modelo genérico, porque la lista de sitios permitidos es propia.
- Nunca en GitHub Actions de repo público: si algún flujo necesita CI, un self-hosted runner en el PC (gratis) mantiene los secretos dentro de la máquina.

## Dónde corre: híbrido (PC y móvil)

Muchos usuarios no tienen PC. Por eso el diseño se reparte por planos:

| Plano                                                       | Dónde vive                                                          | Por qué                                                                                              |
| ----------------------------------------------------------- | ------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Control (monitores, dashboard, recetas, evidencia, billing) | AlertLark + capa PWA (manifest + Web Push)                          | Ya existe; el push cuesta poco y mantiene el presupuesto $0                                          |
| Ejecución (bóveda + login aprobado + navegador humanizado)  | App de PC (Tauri 2, decisión 2026-12-28) o app Android experimental | El Worker y la PWA no pueden ejecutar un navegador ni abrir el keychain                              |
| Aprobaciones y alertas                                      | PWA con push en el móvil; luego app Android                         | El móvil como canal de aprobación es perfecto; como ejecutor de navegador es más frágil y detectable |

- App de PC: IP residencial de la agencia, keychain, consentimiento local. Es la opción más robusta.
- App Android: cubre a los usuarios sin PC. El navegador en el móvil es más frágil y más detectable; usa el mismo esquema determinista (recetas + perfil persistente + aprobación).
- Las credenciales nunca salen del dispositivo donde se aprobaron.

## Decisiones (2026-12-27) — costo $0, sin impedimentos

Decisiones del fundador para el diseño:

1. Comportamiento humano sin IA:
   - Motor: Camoucat (ex Camoufox) + humanize (myuri). El benchmark del fabricante (28-nov-2026) dio 94–100%; pruebas independientes ~83% headed y ~75% headless.
   - Humanización determinista: PRNG con semilla (Mulberry32), trayectorias humanas grabadas (cursory), tipeo Markov + tiempos ajustados, scroll, overshoot y micro-pausas. La semilla queda en auditoría.
   - Fingerprint constante por sitio (perfil persistente).
   - Regla de oro: humanizar la navegación, nunca el relleno de credenciales.
2. Dónde corre: híbrido y para todos.
   - Control: AlertLark + PWA (manifest + Web Push).
   - Ejecución: app de PC o app Android (cubre a usuarios sin PC).
   - Aprobaciones: PWA push en el móvil.
3. Camino elegido:
   1. Conectores OAuth/API ya especificados.
   2. PWA + Web Push.
   3. App del agente (PC y Android): bóveda local + navegador humanizado + 2–3 recetas.
4. Presupuesto: $0. Sin impedimentos.
5. Alcance: solo lectura, para todas las webs y, solo tras P10 + opt-in, Amazon. El agente nunca compra, no publica, no modifica ni envía mensajes; solo lee. API/OAuth primero; el agente es último recurso y cada plataforma requiere opt-in. **Decisión 2026-12-28:** Amazon con sesión queda fuera de la beta pública hasta que la revisión legal P10 dé un go/no-go escrito y exista opt-in explícito de plataforma; si P10 la rechaza, se retira del alcance.
6. Sitios: todas las webs y Amazon, solo lectura, con opt-in por plataforma y revisión legal P10 (matriz ToS por plataforma registrada en `MEMORY.md` antes de anunciar) para Amazon y plataformas con ToS restrictivos.
7. Aprobación formal: sí. Actualizar `MEMORY.md`, `AGENTS.md`, `ARCHITECTURE.md`, `PRD.md`, textos legales y landing; feature flag `AGENT_READER_ENABLED=false` hasta prototipo.
8. Planes: Free con 1 monitor activo total (web o agente, no ambos); retención de snapshots estructurados 7 días Free / 90 Starter / 365 Pro; mismos intervalos (6 h/1 h/15 min); suscripciones por niveles en orden (Starter, Pro).
9. P9 (validación humana): diferida por decisión del fundador (2026-12-27); se reanuda cuando el prototipo de agente/conectores y C6–C18 estén mínimamente listos, y siempre antes del registro público o de escalar planes (coordinada con P11).

## Límites honestos

- Mantenimiento: cada sitio que cambia su interfaz rompe su receta. Es el precio de la especialización.
- CAPTCHAs y anti-bot: sin IA no se resuelven — y los grandes tampoco los resuelven; por eso pausan y te pasan el login a ti.
- OTP por correo: el parseo determinista necesita patrones conocidos; un formato nuevo falla hasta que ajustas la regla.
- Generalidad limitada: es un agente especializado, exactamente como se pidió.

## Preguntas abiertas

Resueltas el 2026-12-27 y cerradas el 2026-12-28:

1. Sitios: todas las webs y Amazon, solo lectura, con opt-in por plataforma. Amazon con sesión queda fuera de la beta pública hasta el go/no-go escrito de P10 y el opt-in explícito (sus ToS prohíben scraping con sesión); la aprobación del usuario no anula los ToS. Si P10 la rechaza, se retira del alcance.
2. Amazon: solo lectura (seller o retail); habilitación condicionada a P10 y opt-in explícito.

## Manejo de sesión rota

Regla acordada el 2026-12-27:

- Si el sitio cambia su interfaz (receta rota): borrar la sesión y pedir al usuario que vuelva a entrar.
- Si es un fallo temporal (red, CAPTCHA): reintentar antes de borrar.
- La sesión caduca sola con el tiempo. El re-login periódico es normal.
- Fallar ruidoso, nunca improvisar. Si la receta no cuadra, avisar al usuario.

## Mantenimiento de recetas y CAPTCHA

- Receta = archivo de configuración YAML por sitio (selectores, esperas, pasos). No es código.
- Creación de receta: un grabador de acciones en el navegador del agente guarda los clics y campos elegidos (selectores) en el YAML. No es video de pantalla; es una macro. Se graba una vez por sitio o plataforma; no guarda contraseñas.
- Si el sitio cambia un selector (campo, botón): se edita la receta. No hay cambio de código.
- Si el sitio cambia el flujo (nuevo paso, iframe, ventana nueva): hay que añadir un tipo de paso al ejecutor. Es raro.
- Mejora opcional sin IA: la receta puede listar selectores de respaldo; si el primero falla, prueba el siguiente.
- CAPTCHA: el agente lo detecta, no lo rompe. Pausa, guarda la sesión y avisa al operador (móvil o panel). El humano resuelve el CAPTCHA y pulsa continuar. El agente sigue la receta.
- El estado "si hay CAPTCHA → pausar → avisar → esperar" ya vive en el ejecutor: no pide código.

| Situación                            | ¿Cambio de código? | Qué se hace                           |
| ------------------------------------ | ------------------ | ------------------------------------- |
| Cambia un selector (campo, botón)    | No                 | Editar la receta (YAML)               |
| Cambia el flujo (nuevo paso, iframe) | Sí, rara vez       | Añadir un paso al ejecutor            |
| Aparece un CAPTCHA                   | No                 | Pausar, avisar, el humano lo resuelve |

## Después del login: vigilancia de productos y recursos

El login es solo la puerta. Una vez hay sesión, el agente ejecuta una **receta de lectura** y vigila lo que el cliente autoriza.

**Regla: solo lectura.** Aplica a Amazon y a todas las webs. El agente nunca compra, no publica, no modifica nada ni envía mensajes. No usa botones de acción (comprar, pagar, borrar, editar, enviar). La receta de lectura solo navega, espera y extrae. Los únicos inputs son el login (credenciales aprobadas) y la aprobación del humano. Si un sitio pide una acción de escritura para ver el dato, el agente para y avisa; no la hace.

### 1. Qué se vigila

Dos tipos de recurso, con el mismo pipeline:

- **Lista de productos:** catálogo, precios, stock/disponibilidad, productos nuevos, productos retirados, título, variantes. Cada producto identificado por una clave estable (SKU, ASIN, URL o id interno).
- **Valor único:** un dato de una página (stock de un SKU, métrica, estado de un pedido).
- Se puede ampliar a otros recursos siempre que la receta sepa leerlos (pedidos, facturas, mensajes). El límite lo pone la receta y los términos de la plataforma.

### 2. Receta de lectura (separada de la de login)

- Una receta por sitio o por plataforma. La misma receta sirve para todas las cuentas que tengan la misma plantilla. Se hace una vez y se reutiliza; solo se actualiza si el sitio cambia.
- **Receta de login:** lleva de la granadina a la sesión iniciada (usuario, contraseña, TOTP, paso intermedio).
- **Receta de lectura:** con la sesión ya viva, navega al recurso, aplica filtros/orden, recorre páginas, extrae campos y normaliza.
- Pueden vivir en el mismo YAML o en dos. La de lectura no toca credenciales.

```yaml
sitio: tienda.example
leer:
  - ir: https://tienda.example/panel/productos?activos=1
  - esperar: 'table.productos tbody tr'
  - por_cada:
      contenedor: 'table.productos tbody tr'
      item:
        id: '[data-sku]'
        nombre: 'td.nombre'
        precio: 'td.precio'
        stock: 'td.stock'
  - paginar:
      siguiente: 'a.pagina-siguiente'
      max_paginas: 5
```

### 3. Snapshot canónico

- Se normaliza a un JSON estable:

```json
{
  "source": "session_agent",
  "recipe_version": "tienda.example@2026-12-27.1",
  "captured_at": 1798348800000,
  "items": [{ "id": "SKU-001", "name": "Producto A", "price": "19.99", "stock": "in_stock" }]
}
```

- El **hash** se calcula sobre este JSON ordenado, sin campos volátiles (hora, contadores, anuncios).
- Los ceros síncronos del baseline se guardan como cualquier otro snapshot (mismo `snapshots`, retención por plan).

### 4. Diff y Noise Guard para productos

- El diff es **por item**, no por texto plano:
  - precio subió/bajó,
  - stock cambió (disponible/agotado),
  - item nuevo,
  - item retirado,
  - cambio de título/variante.
- Ruido a ignorar: formato de moneda distinto, redondeo, anuncios/banners, posición en la lista, texto de envío.
- Reglas reutilizables: umbral opcional por receta (ej. ignorar cambios de precio < 1%), igual que el Noise Guard actual.
- El resto del pipeline se reutiliza tal cual: candidato → re-chequeo → verificado → evento → Evidence Report.

### 5. Orden de trabajo: Worker → agente

El Worker no ejecuta el navegador. Programa la orden y el agente la ejecuta.

- **Cola de órdenes** por monitor: `queued → leased → running → succeeded / failed / expired`.
- El Worker crea la orden en el Cron y la entrega al agente. Dos formas: el agente consulta (polling) o recibe aviso por la PWA/Web Push.
- Cada orden lleva: `monitor_id`, `recipe`, `job_id`, `deadline`, `lease`. El agente la reclama con `lease` y responde con el snapshot o el error.
- **Idempotencia:** el `job_id` permite reintentar sin duplicar.
- **Agente offline:** la orden queda en cola hasta su vencimiento. Si se acumulan fallos, el monitor pasa a `degraded` con motivo `agent_offline`.
- **Re-chequeo:** el Worker pide una segunda lectura al agente (mismo flujo de candidatos, `verify_delay_seconds`) antes de confirmar el cambio.
- **Cadencia y respeto:** intervalo por monitor, margen aleatorio (jitter), un máximo de lecturas por sitio y por día, y backoff ante error. Una sola sesión/login por cuenta a la vez. Protege la cuenta del cliente.

### 6. Sesión y salud (mapa de errores)

El agente comprueba la sesión al empezar:

| Resultado                    | Qué hace                         | Salud                        |
| ---------------------------- | -------------------------------- | ---------------------------- |
| Sesión viva                  | Lee directo                      | `healthy`                    |
| Sesión caducada              | Pausa y pide login aprobado      | `healthy`/espera             |
| CAPTCHA                      | Pausa, avisa, resuelve el humano | `healthy`/espera             |
| Receta rota                  | Avisa; se edita la receta        | `degraded` (`recipe_broken`) |
| Bloqueo anti-bot (`blocked`) | Avisa y backoff                  | `degraded` (`blocked`)       |
| Red/timeout                  | Reintenta                        | `degraded` tras 2 fallos     |
| Vacío/encogido               | No avanza baseline               | `degraded`                   |

Se mantiene la regla actual: fallo estructural o dos fallos consecutivos de red pasan el monitor a `degraded`; el primer chequeo válido emite `monitor.recovered`.

### 7. Evidencia y privacidad

- Se guarda lo mismo que hoy: snapshot canónico + hash, `raw_content` para recalcular reglas, y el diff del cambio verificado.
- **Nunca salen de la máquina:** contraseñas, TOTP, cookies, secretos. Solo viaja el snapshot normalizado y su hash.
- **Sin PII** en logs, eventos y Evidence Reports. Redactar campos sensibles si una receta los trae.
- **Screenshots:** sin capturas en los primeros slices. Si se habilitan en Fase 4+, solo opt-in por monitor, área de contenido, nunca pantallas de login, redacción por selector, almacenamiento local/solo hash (no D1 ni Evidence Report en el MVP), plan de retención y consentimiento explícito (D10 cuando P9/legal lo permitan). El Evidence Report se construye con texto + selectores + hash sin captura.
- **Auditoría append-only:** qué receta y versión, qué perfil (referencia, no contenido), qué se rellenó y cuándo, sin valores secretos.

### 8. Aislamiento y concurrencia

- Un **perfil persistente por sitio y por cuenta** (`user_data_dir` + fingerprint guardado). No se mezclan clientes.
- El perfil de un cliente no se usa para otro. Las lecturas se filtran por `user_id`.
- Máximo de lecturas paralelas por agente; las demás esperan en cola.
- El agente pertenece a una agencia o usuario. Se registra como dispositivo y se puede revocar.

### 9. Seguridad del canal agente ↔ Worker

- **Enrolamiento:** el usuario genera un código de un solo uso en el dashboard; el agente lo canjea por un token de dispositivo (guardado como hash en D1).
- El token va en cada petición por HTTPS. Opcional: firma HMAC y timestamp, con id de mensaje para evitar repetición.
- El Worker valida: orden del usuario, monitor activo, plan y límites.
- El token se revoca al desconectar el agente, al eliminar la cuenta o al bajar de plan.

### 10. Android y PC

- **PC:** más fiable para vigilar. Queda encendido y la sesión dura semanas.
- **Android:** el sistema mata apps en segundo plano (Doze). Para vigilar hace falta un **servicio en primer plano** con notificación y permiso de batería. Es menos fiable y más detectable. **Nota 2026-12-28:** en Android 15+ los tipos `dataSync`/`mediaProcessing` tienen un límite acumulado de 6 h por 24 h (el temporizador se reinicia solo al volver la app a primer plano); ver hallazgos al final.
- Recomendación: PC para la vigilancia principal; Android para aprobar logins y alertas, y para vigilancia ligera si no hay PC.

### 11. Modelo de datos (aditivo)

- Añadir al monitor un `source_type` nuevo, `session_agent`, con `source_config` JSON: `recipe_id`, `recipe_version`, `site`, `account_ref`, `profile_ref`, `fields`.
- Tablas nuevas mínimas: `agent_devices` (token hash, dueño, plataforma, último visto), `agent_jobs` (monitor, estado, lease, deadline, job_id), `recipes` (id, versión, YAML, hash) si se guardan en el Worker; si no, viven en el dispositivo.
- Reutilizar `snapshots`, `change_candidates`, `events`, `monitor_daily_stats`, `evidence_reports`, `audit_logs`.
- Migración aditiva con backup previo y aplicación manual (como `0001`–`0008`).

### 12. Pruebas y aceptación

- **Prueba de receta:** lectura de prueba, comparar con baseline, ver snapshot de muestra.
- **Medir por sitio:** anotar tasa de éxito real; etiqueta "experimental" por plataforma.
- **Aceptación mínima:** sesión viva lee; cambio de precio se detecta y se verifica; agente offline → `degraded`; receta rota → aviso; ningún secreto en logs ni reportes.
- **Canario:** un monitor de prueba por sitio antes de ofrecerlo a clientes.

### 13. Coste

- $0: Worker y D1 gratis; el navegador corre en el PC o móvil del operador; no hay navegador en la nube ni servicio pago.
- Escrituras D1 controladas como hoy: snapshot solo en baseline o cambio verificado. Las lecturas caras las hace el dispositivo, no el Worker.

### 14. Vacíos que cubre esta sección

| Antes faltaba            | Ahora                                         |
| ------------------------ | --------------------------------------------- |
| Qué se lee tras el login | Receta de lectura + lista/valor               |
| Formato del snapshot     | JSON canónico con items e id estable          |
| Diff de productos        | Por item (precio, stock, alta, baja)          |
| Cómo llega la orden      | Cola de órdenes Worker ↔ agente               |
| Agente offline           | Cola con vencimiento + `degraded`             |
| Errores y salud          | Mapa de error → salud                         |
| Evidencia y PII          | Reglas de redacción y sin secretos            |
| Aislamiento              | Un perfil por sitio y cuenta                  |
| Seguridad del canal      | Enrolamiento y token de dispositivo           |
| Android                  | Servicio en primer plano + límites            |
| Modelo de datos          | `source_type=session_agent` + tablas aditivas |
| Aceptación               | Prueba de receta, canario, criterios          |

## Cómo se resuelve lo que falta

| Pendiente                                      | Solución                                                                                                                                                                                                                                | Si no se puede                                                                |
| ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Login solo con Google/Apple/Microsoft (SSO)    | Login manual asistido una vez: el usuario inicia sesión en la ventana del agente y la sesión queda en el perfil persistente                                                                                                             | Si el sitio obliga a re-login con passkey muy a menudo: manual o experimental |
| Passkey / llave de hardware                    | Igual: el humano lo hace una vez y la sesión dura                                                                                                                                                                                       | Si siempre lo exige: no automático                                            |
| Banco o app que exige su app móvil             | Fuera de alcance; usar API o export oficial; o carga manual                                                                                                                                                                             | No automatizar bancos                                                         |
| DataDome / anti-bot fuerte / CAPTCHA constante | IP residencial, perfil persistente, humanización, frecuencia baja con jitter y menos páginas                                                                                                                                            | Si sigue bloqueado: pausar y avisar, marcar `blocked`; no pelear              |
| Código por SMS sin parser                      | El humano lo escribe en la aprobación. Si hay TOTP, usarlo                                                                                                                                                                              | —                                                                             |
| Términos que prohíben scraping                 | No se resuelve con código: opt-in por plataforma con aviso; solo lectura, baja frecuencia, cuenta propia del cliente; o usar API oficial                                                                                                | No ofrecer plataformas que lo prohíben expresamente                           |
| Cada sitio necesita su receta                  | Plantilla + editor + prueba (dry-run); 2–3 sitios por piloto; selectores de respaldo; biblioteca versionada                                                                                                                             | —                                                                             |
| Decisión de producto (repo dice "sin login")   | Aprobado: actualizar `MEMORY.md` y `AGENTS.md`; feature flag `AGENT_READER_ENABLED=false`; lanzar experimental por plataforma, opt-in                                                                                                   | —                                                                             |
| Qué sitios concretos                           | Todas las webs y Amazon, solo lectura y con opt-in por plataforma; Amazon fuera de la beta pública hasta go/no-go escrito de P10 + opt-in explícito; Free con 1 monitor activo total (web o agente); suscripciones por niveles en orden | —                                                                             |

Orden: 1) elegir 2–3 sitios piloto; 2) escribir recetas y probarlas; 3) medir la tasa de éxito real; 4) decidir y documentar (flag y `MEMORY.md`); 5) cerrar lo demás (login manual para SSO, código humano para SMS, pausa para anti-bot).

## Estado y pendientes

Diseño (research) solamente. Nada implementado ni probado.

### Decisiones tomadas (2026-12-27 y cerradas el 2026-12-28)

- Sitios: todas las webs y Amazon, solo lectura, opt-in por plataforma; Amazon fuera de la beta pública hasta go/no-go escrito de P10 y opt-in explícito (si P10 la rechaza, se retira del alcance).
- Aprobación formal: sí. Actualizar `MEMORY.md`, `AGENTS.md`, `ARCHITECTURE.md`, `PRD.md`, textos legales y landing; feature flag `AGENT_READER_ENABLED=false`.
- Planes: Free con 1 monitor activo total (web o agente); retención de snapshots estructurados 7/90/365 días; mismos intervalos (6 h/1 h/15 min); suscripciones por niveles en orden (Starter, Pro). Cuota diaria de jobs como calibración operativa.
- P9 (validación humana): se reanuda cuando el prototipo de agente/conectores y C6–C18 estén mínimamente listos, y siempre antes del registro público o de escalar planes (coordinada con P11).

### Diseño que falta implementar (detalle documentado; sin decisiones de producto abiertas)

- Contrato agente ↔ Worker (endpoints, token de dispositivo, job, lease, reintentos, idempotencia) y modelo de datos final en `0023+`; secuencia aprobada `0008` corregida → `0009`–`0013` → `0023+` con backup D1 previo (las `0009`–`0013` están ocupadas por C1–C5 en la rama local).
- Esquema canónico del snapshot de productos y reglas de umbral; D1 conserva `content`/`raw_content`/candidatos/`payload` y B2 solo `structured_json` >32 KB/backups de bóveda.
- Grabador de recetas (selectores, iframes, paginación).
- Re-chequeo con sesión y cola de trabajos; heartbeat 60 s ±5 s, `last_seen_at` cada ≥5 min, offline >10 min, poll ≤60 s en reposo y 10–15 s solo con lease activo.
- PWA push (VAPID) y aprobación desde el móvil con **number matching/transferencia de secreto adaptativa según dónde esté el usuario** (sin botón simple Aprobar; decisión 2026-12-28, segunda ronda); ntfy opt-in (apagado por defecto, sin PII/secretos, aviso no E2E).
- Bóveda local AES-256-GCM con DEK/KEK (keychain + Argon2id/recovery code 160 bits), TOTP y OTP por correo; calibrar parámetros de Argon2id en hardware lento objetivo antes de E8. En Tauri 2, CSP explícito y clave de firma propia del updater; fallback passphrase/recovery si Linux Secret Service/D-Bus no está disponible.
- Android en primer plano (servicio + Doze); distribución sin firma/autofirma con checksum SHA-256 público durante prototipo/beta cerrada. **Nota 2026-12-28:** revisar el límite de servicio en primer plano de Android 15+, la verificación de desarrollador de Android y la clave de firma del updater de Tauri; ver hallazgos al final. **Decisión 2026-12-28 (segunda ronda):** el fundador acepta explícitamente el riesgo de estas limitaciones y la fricción de distribución, manteniendo Android experimental y sin prometer vigilancia continua 24/7.
- Telemetría de Camoucat apagada; versión fijada.
- Web Bot Auth (Ed25519 + `agent_keys` en `0023+`) con la beta del agente; **decisión 2026-12-28 (segunda ronda): Opción A — clave privada en el Worker/servidor del operador, nunca en dispositivos de clientes, con dominio propio para el directorio y `agent_keys` para claves del operador**; WebMCP/MCP pospuestos a conectores; screenshots sin capturas en los primeros slices y solo opt-in en Fase 4+ (D10 cuando P9/legal lo permitan).

### Impedimentos reales (no se arreglan con código)

- Términos de servicio por plataforma.
- Anti-bot duro (DataDome) y CAPTCHA persistente.
- SSO/passkey obligatorio y banco con app móvil.
- Android en segundo plano (menos fiable).
- Mantenimiento de recetas.
- Expectativa: el 94–100% es del fabricante; ~83/75 en independientes; medir por sitio.

## Nota de alcance

Este es un boceto de análisis. No implementa nada. La implementación queda para la IA local del usuario. Además, el mecanismo de login (IA o recetas) no resuelve por sí solo si la automatización viola los términos de servicio de la plataforma objetivo.

---

## Idea completa (2026-12-27)

"AlertLark lee lo que el cliente autoriza — aunque esté detrás de un login".

Extiende "Know. Verify. Prove." a cualquier cosa que el cliente autorice, incluso detrás de un login, con un agente determinista sin IA que nunca ve los secretos, se mueve como un humano y deja evidencia verificable.

### Los 4 bloques

1. **Control** — AlertLark + PWA con Web Push ($0).
2. **Cerebro sin IA** — recetas deterministas YAML por sitio. Si algo no cuadra, falla ruidosa y avisa. Mata el prompt injection.
3. **Ejecución humana** — app de PC (Tauri 2) en la agencia: Camoucat (anti-detect), perfil persistente, IP residencial, humanizador con PRNG semilla, bóveda local cifrada + keychain + TOTP. Las contraseñas nunca salen de esa máquina.
4. **Consentimiento y auditoría** — 6 reglas de 1Password: blackout, origen exacto, aprobación acotada (en AlertLark TTL 5 min por aprobación; 30 días es el patrón de referencia de 1Password), consentimiento transparente, el agente no se auto-aprueba, auditoría append-only.

### Flujo de una lectura

1. La agencia conecta la plataforma en AlertLark (consentimiento + aviso de ToS).
2. El Worker programa y envía la orden al agente (app de PC).
3. El agente abre el navegador con el perfil persistente. Si la sesión sigue viva, lee directo.
4. Si hay que loguear: la receta detecta el formulario, verifica origen exacto contra la bóveda, pausa y pide aprobación.
5. El humano confirma la aprobación con number matching (código ≥6 dígitos, un solo uso, TTL 5 min, dirección adaptativa según dónde esté), blackout, relleno instantáneo (contraseña + TOTP), el agente continúa navegando como humano.
6. Extrae el snapshot + evidencia y lo manda al Worker.
7. El Worker corre el pipeline intacto: candidato → re-chequeo → verificado → Noise Guard → Evidence Report.

### Lo que NO es

- No es generalista: sin receta para un sitio, falla y avisa.
- No vence CAPTCHAs solo con comportamiento: pausa y pasa el control al humano.
- No es evasión agresiva de ToS: la motivación es proteger la cuenta del cliente y leer con su consentimiento.
- No sustituye a los conectores OAuth/API; el agente es para nichos sin API.
- Credenciales de terceros = responsabilidad superior.

### Decisión consciente adoptada (2026-12-27)

El discovery del 25-dic excluyó esta vía por escrito. Reabrirla se aprobó como decisión de producto el 2026-12-27: actualizar `MEMORY.md`/`AGENTS.md`/`ARCHITECTURE.md`/`PRD.md`/legales/landing, lanzarla con feature flag `AGENT_READER_ENABLED=false` hasta prototipo, por plataforma con opt-in y revisión legal P10 para Amazon y plataformas con ToS restrictivos.

### Orden de ejecución

1. Conectores OAuth/API ya especificados (rama `feat/connectors`, `CONNECTORS_ENABLED=false`).
2. PWA + Web Push.
3. Prototipo del agente en el PC del operador con flag `AGENT_READER_ENABLED=false`: bóveda + Camoucat + 2–3 recetas.
4. Empaquetado, más recetas y activación por plataforma con opt-in (Amazon solo tras P10).
5. Android experimental y expansión solo si la demanda lo pide.
6. P9 (validación humana de Fase 0) se reanuda cuando el prototipo de agente/conectores y C6–C18 estén mínimamente listos, y siempre antes del registro público o de escalar planes (coordinada con P11); sigue diferida y no bloquea los pasos 1–5.

### ADN compartido con ReelVidra

Determinista sin IA, $0, Workers + PayGate, nichos de sellers/agencias, hardware propio (GH Actions para vídeo, PC local para el agente).

## Decisiones finales aprobadas (2026-12-27; cerradas el 2026-12-28)

Los 6 puntos de OK quedan aprobados con la opción recomendada (detalle en `agente-lector-validacion-tecnica-2026-12-27.md`):

1. Android: ejecutor experimental con Chrome + aprobar/alertar; PC = ejecutor principal.
2. Recetas guardadas en el dispositivo (recomendado), con biblioteca de plataformas en la app.
3. Push por PWA (WebCrypto, VAPID) con respaldo ntfy.sh opt-in (apagado por defecto, topic aleatorio de alta entropía, sin PII/secretos, aviso de que no es cifrado E2E; fallback automático solo con consentimiento explícito).
4. Sin screenshots en los primeros slices; si se habilitan en Fase 4+, solo opt-in por monitor, área de contenido, nunca login, redacción por selector, almacenamiento local/solo hash (no D1 ni Evidence Report en el MVP), retención y consentimiento explícito (D10 cuando P9/legal lo permitan).
5. Bóveda: archivo AES-256-GCM con DEK de 256 bits; `KEK_keychain` de 256 bits en keychain del SO para uso diario y `KEK_recovery` vía Argon2id de recovery code 160 bits + passphrase (mostrado una vez); parámetros de Argon2id calibrados en hardware lento objetivo antes de E8.
6. Snapshots de productos en JSON canónico + texto normalizado; `structured_json` ≤32 KB inline o `structured_ref` en B2 si >32 KB; `content`/`raw_content` siguen en D1.

Decisiones generales confirmadas: solo lectura, API/OAuth primero y opt-in por plataforma; Amazon con sesión fuera de la beta pública hasta go/no-go escrito de P10 y opt-in explícito (matriz ToS en P10; si se rechaza, retirar Amazon); Free con 1 monitor activo total (web o agente) y retención de snapshots estructurados 7/90/365 días; mismos intervalos (6 h/1 h/15 min); cuota diaria de jobs del agente como calibración operativa; suscripciones por niveles (Starter, Pro); P9 diferida hasta su trigger aprobado (prototipo de agente/conectores + C6–C18 mínimamente listos, y siempre antes del registro público/escalado; coordinada con P11); recetas por sitio/plataforma grabando acciones; sin IA; Web Bot Auth con `agent_keys` en `0023+` con la beta del agente y WebMCP/MCP pospuestos a conectores (`CONNECTORS_ENABLED=false`); distribución de apps sin firma/autofirma con checksum SHA-256 público durante prototipo/beta cerrada. Actualizados MEMORY.md, AGENTS.md, ARCHITECTURE.md y PRD.md; flag `AGENT_READER_ENABLED=false` pendiente de implementación. Migración del agente lector: `0023+` en la secuencia aprobada `0008` corregida → `0009`–`0013` → `0023+` con backup previo (ver validación técnica A2).

**Decisiones de arquitectura (2026-12-28, segunda ronda):** app de escritorio **Tauri 2**; Web Bot Auth **Opción A** (clave privada Ed25519 custodiada en el Worker/servidor del operador, nunca en dispositivos de clientes, con dominio propio para el directorio y `agent_keys` para claves del operador; el diseño técnico fino de firma/proxy se cierra antes de C13/E12); aprobación push por **number matching/transferencia de secreto con dirección adaptativa según dónde esté el usuario** (sin botón simple Aprobar; ≥6 dígitos, un solo uso, TTL 5 min, rate limit); Android experimental con riesgo de límites FGS y verificación de desarrollador **aceptado explícitamente**, manteniendo la etiqueta experimental, la divulgación de límites y sin prometer vigilancia continua 24/7. Detalle en “Decisiones de arquitectura del agente lector (2026-12-28, segunda ronda)” de `blueprint/MEMORY.md`.

## Hallazgos de investigación (2026-12-28)

Revisión con fuentes actuales sin cambiar las decisiones aprobadas. **Guardrails verificados:** solo lectura, sin IA/LLM, sin screenshots en los primeros slices, $0 de infraestructura, `CONNECTORS_ENABLED=false`, `AGENT_READER_ENABLED=false`; P10–P13, parámetros de Argon2id, cuota diaria de jobs, medición de 1/10/100 dispositivos y verificación remota siguen pendientes; el estado remoto no se puede verificar offline.

- **Web Bot Auth — custodia de clave y dominio propio (resuelto con Opción A el 2026-12-28, segunda ronda):** Cloudflare exige que la clave privada Ed25519 permanezca en servidores controlados por el operador y que el software que corre en dispositivos de clientes nunca la contenga; además el directorio debe publicarse en `/.well-known/http-message-signatures-directory` de un dominio propio (los dominios de hosting compartido como `workers.dev` no cuentan). **Decisión del fundador:** Opción A — la clave privada reside en el Worker/servidor del operador, que firma o hace de proxy con autorización por job, revocación y auditoría; nunca en PC/móvil. Pendiente antes de C13/E12: diseño técnico fino (cookies/contraseñas del sitio fuera del Worker, firma de cabeceras vs proxy, límites de CPU/subrequests), registro de dominio propio y esquema de `agent_keys` para claves del operador. Otras restricciones verificadas: una clave no puede pertenecer a más de un bot (rotación añadiendo la nueva y quitando la vieja); el alta de la clave puede tardar hasta 1 día en surtir efecto; `expires` corto (~1 min) recomendado porque Cloudflare no valida `nonce` ni mantiene base de replays; `Signature-Agent` debe ser URL HTTPS entrecomillada; se rechaza la forma diccionario de borradores posteriores. Fuente: Cloudflare Web Bot Auth (actualizado 2026-12-18): <https://developers.cloudflare.com/bots/reference/bot-verification/web-bot-auth/>. **Nota 2026-12-28:** el fundador no tiene dominio propio ni presupuesto para comprarlo; C13/E12 queda diferido hasta que exista un dominio propio financiado y no bloquea E1–E11; la app sigue en `workers.dev`.
- **Aprobación push (NIST SP 800-63B-4):** el flujo de “aprobar/denegar” sin secreto ya no es aceptable como autenticador out-of-band por fatiga de push; se exige transferencia de secreto o number matching, secreto aleatorio de ≥6 dígitos, un solo uso, validez ≤10 min y límite de tasa de pushes; el correo no puede ser autenticador OOB. El TTL de 5 min de AlertLark cumple el máximo. **Decisión del fundador (2026-12-28, segunda ronda):** number matching con dirección adaptativa según dónde esté el usuario en ese momento (escritorio ↔ PWA móvil) y sin botón simple “Aprobar/Denegar”; detalles de pantallas y del caso sin otro canal en la spec de E10. Fuente: NIST SP 800-63B-4 §3.1.3.1: <https://pages.nist.gov/800-63-4/sp800-63b/authenticators/>
- **Android (revisa §10, §13 y E11):** en Android 15+ `dataSync`/`mediaProcessing` acumulan 6 h por 24 h (se reinicia solo con la app en primer plano; `shortService` es más restrictivo), así que el ejecutor Android experimental no puede prometer vigilancia continua 24/7. Verificación de desarrollador: desde 2026-09-30 en tiendas participantes de Brasil, Indonesia, Singapur y Tailandia (Android 8+), expansión global en 2027; sideload sin verificar exige flujo avanzado (espera de 24 h, biometría/PIN, 7 días o indefinido), ADB queda exento, cuenta de distribución limitada hasta 50 dispositivos sin ID/cuota y cuenta completa US$25. **Decisión del fundador (2026-12-28, segunda ronda):** riesgo aceptado explícitamente; se mantiene la etiqueta experimental, la divulgación de límites y la promesa de no vigilancia continua. Fuentes: <https://developer.android.com/develop/background-work/services/fgs/timeout> · <https://developer.android.com/developer-verification/guides/faq>
- **Distribución de la app:** “sin firma/autofirma + SHA-256 público” sigue aprobado para prototipo/beta cerrada, pero Android impone verificación de desarrollador y Tauri exige clave propia de firma del updater (no desactivable). **Decisión 2026-12-28 (segunda ronda): Tauri 2 para escritorio.** GitHub artifact attestations es un complemento opcional de procedencia para repos públicos (Free/Pro/Team); en privados exige GitHub Enterprise Cloud. Fuentes: <https://v2.tauri.app/plugin/updater/> · <https://docs.github.com/en/actions/how-tos/secure-your-work/use-artifact-attestations/use-artifact-attestations>
- **Bóveda y app de escritorio:** el keychain de Linux depende de Secret Service por D-Bus; si no hay servicio disponible debe usarse la passphrase/recovery como fallback. Los dos perfiles uniformes de RFC 9106 (`t=1, m=2 GiB, p=4` y `t=3, m=64 MiB, p=4`) sirven de metodología; los valores de AlertLark se calibran en hardware lento antes de E8. En Tauri 2 (decisión 2026-12-28, segunda ronda) la protección CSP solo se activa si se define explícitamente; configurarla restringida. Fuentes: <https://www.rfc-editor.org/rfc/rfc9106.html> · <https://specifications.freedesktop.org/secret-service-spec/latest/> · <https://v2.tauri.app/security/csp/>
- **ntfy opt-in:** TLS/HTTPS en ntfy.sh, sin cifrado E2E salvo self-host; mensajes en caché 12 h por defecto y nombres de topic procesados por el servidor; mantener sin PII/secretos, topic aleatorio y aviso no E2E. Fuente: <https://ntfy.sh/docs/privacy/>
- **Camoucat:** el README indica que la telemetría de Mozilla se elimina en compilación, pero la telemetría propia de proxy (`camoucat.defaults.json`) trae `default: true`; fijar explícitamente `telemetry=false`, `CAMOUCAT_TELEMETRY=0` y `DO_NOT_TRACK=1` y verificar en canario. Fuente: <https://raw.githubusercontent.com/CamouBrowser/camoucore/main/python/camoucat/src/camoucat.defaults.json>

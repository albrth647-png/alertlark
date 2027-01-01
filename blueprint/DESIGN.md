# Design — AlertLark

## Recorrido principal

1. El visitante llega a la landing y reconoce el dolor antes que la feature: **“El monitor que no estaba mirando”**, **“42 alertas. 3 importaban”** y **“El cliente pregunta qué pagó este mes”**.
2. Entiende la promesa **Know. Verify. Prove.** y ve un ejemplo realista de Evidence Report (cobertura, cambios verificados, ruido descartado, salud e incidentes).
3. Compara los planes de [PRD](PRD.md#planes-y-precios), entiende que no hay créditos y que los reportes están incluidos desde Starter, y elige “Start free” o solicita un Evidence Report de muestra en la waitlist.
4. Inicia sesión con GitHub OAuth y entra al dashboard.
5. Crea su primer monitor: nombre, etiqueta de cliente opcional, URL, selector CSS opcional, intervalo, webhook, verificación (activada por defecto, 60 s) o parte de un playbook (Pricing Page, Terms/Policy, Client Critical Pages, Docs/Changelog).
6. AlertLark guarda el baseline en el primer chequeo y muestra “Baseline saved” y el próximo chequeo.
7. Si la página cambia de forma válida, el dashboard muestra “Change detected. Verifying…” sin enviar webhook; tras el re-chequeo aparece `Verified` con diff y el webhook firmado sale al receptor.
8. Si el cambio fue pasajero, el candidato queda `Transient` y **no** se envía alerta; si la extracción falla, el monitor pasa a `Degraded` y se avisa una vez, sin sobrescribir el baseline.
9. El usuario revisa el diff, marca el evento como útil o ruido, pulsa “Ignore this change” para crear una regla de Noise Guard con preview y ajusta el baseline sin generar una falsa alerta.
10. Cuando necesita demostrar valor, crea un Evidence Report, copia el link read-only (expira a los 30 días por defecto) y lo envía a su cliente, incluso si no hubo cambios en el periodo.
11. Si necesita más límites, va a Billing, elige Starter o Pro, paga en el checkout hospedado y el plan se activa o extiende automáticamente en cuanto PayGate confirma el pago (sin revisión manual).

## Pantallas

| Pantalla | Propósito | Componentes clave | Requisitos |
| --- | --- | --- | --- |
| Landing `/` | Hacer sentir el dolor, mostrar la promesa y captar waitlist calificada. | Hero “Know before your client asks.”, tres pain cards, ejemplo de Evidence Report, cómo funciona (baseline → candidate → verify → proof), tabla de planes/precios, FAQ honesta, formulario de waitlist con rol/clientes/herramienta/dolor/disposición a pagar y consentimiento, CTA GitHub OAuth. | FR-10 |
| Dashboard `/app` | Ver estado general, salud y trabajo pendiente. | Aviso de monitores `degraded` o `overdue`, tarjetas de monitores con salud, último chequeo exitoso, candidato pendiente, último diff verificado, uso del plan (monitores y reportes), botón “New monitor”, acceso a Reports. | FR-6, FR-8, FR-16 |
| Nuevo monitor `/app/monitors/new` | Crear un monitor rápido y sin jerga innecesaria. | Selector de playbooks, nombre, `client_label`, URL, selector CSS opcional, intervalo permitido por plan, webhook URL, `verify_enabled`, `verify_delay_seconds` (30–3600 s, default 60), aviso de firma y límites. | FR-2, FR-3, FR-15, FR-19 |
| Detalle `/app/monitors/:id` | Revisar, verificar y operar un monitor. | Badge de salud y motivo, último diff verificado, candidatos pendientes/transitorios, historial de eventos con feedback `Useful / Noise`, botón “Ignore this change”, lista de reglas Noise Guard con preview, secreto de webhook y rotación, botón “Send test”, log de entregas con “Replay”, botones rebaseline/pausar/reanudar/eliminar, ejemplo de verificación de firma. | FR-2, FR-5, FR-6, FR-15, FR-16, FR-17 |
| Reports `/app/reports` | Crear, listar y revocar Evidence Reports. | Selector de periodo y monitores o `client_label`, título, cuota usada del mes, lista de reportes con estado (active/expired/revoked), botón “Create report”, link mostrado una sola vez con botón copiar, botón revocar/regenerar link. | FR-18 |
| Evidence Report público `/r/:token` | Entregable read-only para el cliente de la agencia. | Cabecera “Prepared for [client_label]”, periodo, cobertura de chequeos, cambios verificados con fechas/hashes/diffs, incidentes de salud, ruido suprimido/feedback, latencia de webhooks, mensaje de valor si 0 cambios, botón Imprimir/PDF del navegador; sin login ni navegación de la app. | FR-18 |
| Billing `/app/billing` | Mostrar plan actual y opciones de pago. | Plan actual, fecha de expiración, cuota de monitores/reportes, planes disponibles, botón de pago, estado de orden pendiente y explicación de activación automática, períodos de 30 días y ausencia de cobro recurrente con tarjeta guardada. | FR-8, FR-9 |
| Ajustes `/app/settings` | Gestionar API keys y cuenta. | Lista de API keys con prefijo y fecha, crear/revocar key, info de cuenta GitHub, eliminar cuenta. | FR-7, NFR-5 |
| Admin `/admin` | Diagnosticar operación y revisar pagos (solo lectura). | Login con token admin, tabla de órdenes con prueba de callback verificado y enlace a Polygonscan (sin activación manual); monitores `degraded`/vencidos; candidatos atascados; eventos `failed`; reportes activos; purga reciente. | FR-9, NFR-6 |

## Estados

| Estado | Comportamiento y copy |
| --- | --- |
| Vacío | Dashboard sin monitores: “No monitors yet. Pick a playbook or add your first page — it takes about two minutes.” Botón primario “New monitor”. |
| Cargando | Skeleton simple en listas y botones deshabilitados con texto “Saving…” o “Checking…”; sin spinners infinitos. |
| Error | Mensaje específico y accionable: URL inválida, límite de plan alcanzado, selector no encontrado, timeout del sitio, webhook rechazado, regex inválida. Mantener los datos del formulario. |
| Éxito | Confirmación breve: “Monitor created. First check will run within a few minutes.” o “Payment confirmed — your plan is active or extended for 30 days.” |
| Sin cambios aún | Monitor activo con baseline guardado: “Baseline saved. We’ll verify any change before notifying you.” |
| Candidato pendiente | “Change detected. Verifying…” con hora del re-chequeo; no mostrar “alert sent” todavía. Si se confirma: “Verified change — alert delivered.” |
| Cambio transitorio | “Transient change discarded. No alert was sent.” Visible en el detalle del monitor y contado en el reporte; no genera webhook. |
| Monitor degradado | Badge ámbar/rojo `Degraded` con motivo legible (“Selector no longer matches”, “Extracted text was empty”, “Content shrank by 60%”, “Site returned 503 twice”). Copy: “Baseline kept. Fix the selector or accept a new baseline.” Botones “Edit selector”, “Rebaseline”, “Send test”. |
| Monitor recuperado | “Monitor recovered. Checks are succeeding again.” y evento `monitor.recovered` visible en el timeline. |
| Monitor vencido | Aviso “Overdue — last successful check was X ago” cuando pasó >2× intervalo + 5 min; explicar que puede ser un fallo del scheduler o del sitio. |
| Regla de ruido aplicada | Preview antes de guardar: “With this rule, this line will be ignored. The baseline will be adjusted; no change alert will be sent.” |
| Webhook fallido | Detalle del monitor muestra estado `failed`, intentos, código/error y botón “Replay”; log por intento visible con fecha y duración. |
| Secreto rotado | “New secret active. Old secret accepted for 24 hours via X-AlertLark-Signature-Previous.” |
| Reporte sin cambios | El reporte muestra cobertura (“96 checks ran, 100% coverage”), “0 verified changes”, ruido descartado y salud; copy: “No verified changes in this period. Monitoring ran as scheduled.” |
| Link de reporte expirado/revocado | Página pública genérica: “This report link is no longer available.” Sin datos del reporte ni del usuario. |
| Pago pendiente | Billing muestra orden pendiente, plan elegido, monto y botón para reabrir checkout; la activación es automática cuando PayGate confirma el pago, sin prometer instantaneidad si el callback tarda. |
| Plan expirado | Aviso en dashboard: “Your plan expired. Extra monitors are paused, share links are revoked, and data is kept for X days.” CTA a Billing. |

## Navegación

- **Modelo de navegación:** barra superior con logo, enlaces Dashboard, Reports, Billing y Settings, y menú de cuenta con logout; en móvil se colapsa en menú simple. La ruta pública `/r/:token` no muestra navegación de la app ni enlaces de cuenta.
- **Responsive:** layout de una columna en pantallas <768 px; tablas se convierten en tarjetas; formularios a ancho completo; diffs con scroll horizontal y fuente monoespaciada.
- **Accesibilidad:** skip link al contenido, foco visible, etiquetas `label` asociadas, mensajes de error anunciados con `aria-live`, contraste AA, navegación completa por teclado, respeto a `prefers-reduced-motion` y estilos de impresión legibles para el Evidence Report.

## Dirección visual y de contenido

- **Sistema de diseño:** seguir [design-system/alertlark/MASTER.md](../design-system/alertlark/MASTER.md): estética técnica oscura (“code dark”), superficies `#020617`/`#0E1223`/`#1A1E2F`, texto `#F8FAFC`, muted `#94A3B8`, borde `#334155`, acento verde `#22C55E` para acciones primarias y estados positivos, ámbar para pendiente/degradado y rojo `#EF4444` para error. Los títulos y datos usan JetBrains Mono y el cuerpo IBM Plex Sans, con fallbacks del sistema; si no se self-hostean las fuentes, usar fallback del sistema para no depender de CDNs de terceros ni romper CSP.
- **Estilo:** herramienta técnica para agencias/devs, clara y densa; sin ilustraciones decorativas, sin gradientes llamativos, sin emojis como iconos (usar SVG de un set consistente). Los hashes, URLs y diffs van en monoespaciada; los estados usan color + texto + icono, nunca solo color.
- **Voz y tono:** inglés para el producto y la landing; directo, específico, sin hype ni miedo exagerado. No prometer “AI-powered”, “unlimited” ni cobertura de páginas con login/JS. Ejemplos: “Know before your client asks.”, “We verify before we ping.”, “No credits. No surprises.”, “$19/month. Cancel anytime.”
- **Contenido de confianza:** explicar límites del MVP (páginas HTML públicas/SSR y JSON simple en Fase 5; sin JavaScript renderizado, sin screenshots, sin PDFs), mostrar ejemplo real de payload de webhook y documentar cómo verificar firma, timestamp e idempotencia. Explicar que el link de Evidence Report es una credencial transferible que expira y se puede revocar.

## Mensajería de landing

### Hero

> **Know before your client asks.**
> AlertLark watches the pages that matter, filters the noise, verifies the change, and gives you a shareable record you can send to your client. If a monitor stops working, you’ll know that too.

CTAs: **“Get a free sample Evidence Report”** (waitlist calificada) y **“Start with GitHub — 2 minutes”**.

### Pain cards

> **The monitor that wasn’t watching.**
> Your selector broke 11 days ago. Your dashboard still says healthy. Ours doesn’t.

> **42 alerts. 3 mattered.**
> Cookie banners, timestamps and rotating testimonials drown the price change that mattered. AlertLark verifies before it pings.

> **The client asks what the retainer paid for.**
> Silence is normal. Show coverage, verified changes and proof—even in a quiet month.

### Bloque de honestidad

> **What AlertLark is (and isn’t) today.**
> Text-first monitoring for public, server-rendered pages. No screenshots of logged-in portals, no JavaScript-only rendering, no AI credits in the MVP. Just verified changes, monitor health, signed webhooks and evidence you can share.

### Microcopy de estados clave

- Baseline: “Baseline saved. We’ll verify any change before notifying you.”
- Candidato: “Change detected. Verifying…” → “Verified change.”
- Transitorio: “Transient change discarded. No alert was sent.”
- Salud: “Monitor degraded — baseline kept. Fix the selector or accept a new baseline.”
- Ruido: “Ignore this change” → preview → “Rule saved. Baseline adjusted without an alert.”
- Evidencia: “Create a frozen report your client can open without a login. The link expires and can be revoked.”
- Precio: “No credits. No per-check surprises. Pick monitors and a check interval.”

No usar testimonios, métricas de clientes ni logos inventados. Cualquier cifra de mercado debe ir acompañada de fuente y fecha o no publicarse.

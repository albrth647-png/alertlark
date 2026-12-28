# AlertLark — Guía paso a paso para la Fase 0

> Guía para empezar **desde cero**, sin experiencia previa en outreach ni entrevistas. Sigue los pasos en orden, dedica bloques cortos de tiempo y marca lo que completas.
>
> Los mensajes a prospectos van en **inglés** (el mercado inicial es inglés). Las instrucciones y tu registro interno van en **español**. El resto de documentos operativos están enlazados al final.

## Cómo usar esta guía

1. Lee la sección **Mentalidad** una vez.
2. Haz el **Paso 0** (preparación, 30–45 minutos).
3. Avanza del **Paso 1 al Paso 8** en orden. No necesitas terminarlos todos el mismo día.
4. Cada día, dedica 1–2 horas: una parte para contactar personas nuevas y otra para responder y registrar.
5. Al cerrar cada semana, usa la tabla de **Revisión semanal**.

No esperes a tener dominio propio, página de empresa en LinkedIn, logos ni herramientas de pago. La landing ya está publicada y el canal principal de Fase 0 es el **contacto directo 1:1**.

---

## Mapa de la Fase 0

| Etapa                 | Meta mínima                                                                                 | Dónde se registra                       |
| --------------------- | ------------------------------------------------------------------------------------------- | --------------------------------------- |
| Prospectos            | 50 dirigidos: 30 agencias + 10 developers/freelancers + 10 reserva                          | `outreach-tracker.csv`                  |
| Contactos calificados | ≥40 registrados (30 agencias + 10 developers)                                               | `outreach-tracker.csv`                  |
| Outreach              | 50 contactados, máximo 1 seguimiento                                                        | `outreach-tracker.csv`                  |
| Waitlist calificada   | Landing guardando leads en D1                                                               | D1 `waitlist` + tracker                 |
| Samples               | ≥10 solicitudes; entregar hasta 10 manuales                                                 | `sample-report-process.md` + tracker    |
| Entrevistas           | ≥5 de 20–30 min documentadas                                                                | `interviews.md` + tracker               |
| Pilotos/pre-ventas    | ≥3 compromisos por escrito (idealmente pagados)                                             | tracker + `interviews.md`               |
| Sample compartido     | ≥1 agencia lo comparte o confirma que lo usaría                                             | notas + tracker                         |
| Pago de prueba        | ≥1 pago real de $5–$10 vía PayGate.to a USDC Polygon, o decisión documentada de cripto-only | nota + tx hash en `blueprint/MEMORY.md` |
| Decisión              | Avanzar, ajustar o abandonar por escrito                                                    | `blueprint/MEMORY.md`                   |

---

## Mentalidad y reglas que no debes romper

- **Estás validando, no vendiendo todavía.** Tu objetivo es aprender cómo monitorean hoy, qué les duele y si pagarían. Haz más preguntas que afirmaciones.
- **Honestidad siempre.** AlertLark está en Fase 0: el dashboard no está abierto, el sample es manual y no hay IA, screenshots, navegador real ni soporte de páginas solo-JavaScript.
- **Nada de spam.** Mensajes 1:1 personalizados, desde tu correo o tu LinkedIn. No uses bots, listas compradas ni envíos masivos. Máximo **un** seguimiento y respeta cualquier opt-out.
- **No inventes pruebas sociales.** Nada de logos, testimonios, clientes ni métricas inventadas. Si hablas de precios, di que son los planes previstos para la beta.
- **Privacidad.** No pidas ni guardes datos de tarjeta, teléfono ni dirección. No anotes datos confidenciales de clientes finales; usa etiquetas genéricas. Los samples solo son de páginas públicas con permiso y se borran al terminar o a los 30 días.
- **No prometas fechas que no controlas.** Si aún no sabes cuándo abre el dashboard, dilo con claridad.

---

## Paso 0 — Preparación (30–45 minutos)

Antes de contactar a nadie, deja listas estas cosas:

- [ ] Abre y revisa la landing: <https://alertlark.relvidra.workers.dev> y el sample: <https://alertlark.relvidra.workers.dev/sample-report>. Abre la consola del navegador (F12) y confirma que no hay errores.
- [ ] Ten a mano tu **email profesional** y tu **perfil de LinkedIn personal**. No necesitas cuentas de marca ni un dominio nuevo para empezar.
- [ ] Abre `outreach-tracker.csv` en una hoja de cálculo (Google Sheets, LibreOffice o Excel). Trabaja sobre una copia privada si el repositorio puede hacerse público; el CSV contiene datos de contacto personales.
- [ ] Lee `outreach-messages.md`, `interviews.md` y `sample-report-process.md`.
- [ ] Decide un bloque horario fijo: por ejemplo, 1 hora al día o 2 horas tres días por semana.
- [ ] Anota en un borrador lo que ofrecerás si alguien pregunta por un piloto. No tiene que ser perfecto, pero debes ser honesto:

```text
Oferta de piloto fundador (borrador para decidir antes de las entrevistas)
- Plan y precio: [Starter $19/mes / Pro $49/mes / otro por definir]
- Qué recibe hoy durante Fase 0: sample manual + entrevista de feedback
- Qué recibirá cuando abra el MVP: [acceso al plan, monitores, evidence reports]
- Fecha objetivo de apertura: [fecha o "por confirmar"]
- Condiciones de pago/cancelación: [definir; no cobrar sin términos claros]
- Cupos: 3 design partners como máximo
```

> No necesitas un contrato ni una estructura legal para empezar las entrevistas. Si más adelante decides cobrar, los términos y la política de reembolso deben quedar claros antes de recibir dinero.

---

## Paso 1 — Encontrar y registrar 50 prospectos

### 1.1 Quién califica

**Agencias (30 filas, IDs A01–A30):**

- Agencias pequeñas, idealmente de 2–20 personas y **5–25 clientes**.
- Servicios de SEO, marketing, ecommerce, desarrollo web o contenido.
- Señales de que monitorean páginas de clientes o competidores: mencionan Visualping, Distill, DiffHook, PageCrawl, monitoreo de precios, alertas de cambios, reportes mensuales o "competitor monitoring".
- Puedes estimar el tamaño y número de clientes; anótalo en `notes` como estimado si no es público.

**Developers/freelancers (10 filas, IDs D01–D10):**

- Freelancers o developers que atienden a varios clientes y necesitan alertas fiables o webhooks.
- Señales: construyen scrapers/monitores, usan APIs/webhooks, trabajan con agencias o ecommerce.

**Reserva (10 filas, IDs R01–R10):** prospectos que también cumplen el perfil y sirven para reemplazar bajas, opt-outs o contactos que no responden.

Evita agencias grandes, agencias sin relación con monitoreo de páginas o contactos personales sin contexto profesional.

### 1.2 Dónde buscarlos

Búsquedas manuales en fuentes públicas:

- **LinkedIn:** busca cargos como `founder`, `owner`, `head of SEO`, `account director` en agencias pequeñas. Revisa su web y publicaciones recientes.
- **Google:** busca agencias por servicio y ciudad o país de habla inglesa.
- **Directorios de agencias:** Clutch, GoodFirms, Sortlist, directorios locales.
- **Comunidades:** grupos de SEO, marketing, indie hackers y web dev. Léelos primero y respeta sus reglas.
- **Referidos:** al final de cada entrevista, pide el nombre de otra agencia que podría interesarle.

Ejemplos de búsquedas útiles (cópialas en Google o LinkedIn):

```text
site:linkedin.com/company "SEO agency" "monitoring"
"Visualping" agency "our clients"
"competitor price monitoring" agency site:linkedin.com
"we monitor" "client pages" agency SEO
"DiffHook" OR "Distill" agency SEO
```

Reglas prácticas:

- Usa solo información pública y profesional. No compres listas ni uses scraping automatizado.
- Busca una persona concreta (fundador/a, responsable de SEO o de cuentas) antes que un `info@` genérico.
- No contactes a la misma persona por dos canales a la vez.

### 1.3 Cómo llenar `outreach-tracker.csv`

| Columna            | Qué escribir                                                                                                                                                                                 |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`               | Ya está asignado: A01–A30, D01–D10, R01–R10.                                                                                                                                                 |
| `segment`          | `agency`, `developer`, `freelancer` o `reserve` (las filas R usan `reserve`, como en el tracker).                                                                                            |
| `priority`         | `1` alta, `2` media, `3` baja.                                                                                                                                                               |
| `company`          | Nombre de la agencia o del negocio.                                                                                                                                                          |
| `contact_name`     | Nombre de la persona; si no tienes, escribe `[por buscar]`.                                                                                                                                  |
| `contact_role`     | Cargo: founder, owner, head of SEO, etc.                                                                                                                                                     |
| `website`          | URL pública de la agencia.                                                                                                                                                                   |
| `source_channel`   | Dónde la encontraste: `linkedin`, `google`, `clutch`, `community`, `referral`, etc.                                                                                                          |
| `specific_hook`    | La observación concreta para personalizar el primer mensaje. Ej.: "Publican sobre monitoreo de precios de competidores".                                                                     |
| `outreach_status`  | Estado: `new`, `contacted`, `followup_sent`, `replied`, `sample_requested`, `sample_sent`, `interview_scheduled`, `interview_done`, `pilot_committed`, `declined`, `no_response`, `opt_out`. |
| `first_contact_at` | Fecha del primer contacto (UTC, `AAAA-MM-DD`).                                                                                                                                               |
| `last_contact_at`  | Fecha del último contacto.                                                                                                                                                                   |
| `followup_sent`    | `yes` cuando envíes el único seguimiento.                                                                                                                                                    |
| `sample_requested` | `yes` si pidió sample; anota fechas/URL en `notes`.                                                                                                                                          |
| `interview_status` | `scheduled`, `done`, `no_show`, `declined` o vacío.                                                                                                                                          |
| `pilot_commitment` | `yes` si hay compromiso escrito; anota precio/fecha en `notes`.                                                                                                                              |
| `opt_out`          | `yes` si pidió no ser contactado; no volver a escribir.                                                                                                                                      |
| `notes`            | Contexto breve, enlaces, fechas de entrega/borrado. Sin datos confidenciales de clientes finales.                                                                                            |

**Rutina para armar la lista:** trabaja en lotes de 10–15 prospectos por día. Para cada uno dedica 3–5 minutos: revisa su web, identifica una señal, encuentra un contacto y escribe el `specific_hook`. Al terminar el lote, revisa que las 30 agencias y los 10 developers estén representados.

Para arrancar más rápido, usa como borrador [prospectos-iniciales.md](prospectos-iniciales.md) y [prospectos-iniciales.csv](prospectos-iniciales.csv): son 16 candidatos reales investigados el 2026-12-24, **no contactados y fuera del tracker**. Verifica cada fila en tu navegador, corrige lo que haga falta y copia al tracker solo los que apruebes. Si un sitio pide no recibir cold emails, descártalo y respeta su decisión.

---

## Paso 2 — Enviar el primer contacto (outreach)

### 2.1 Elige un canal por persona

- **Email:** ideal si encuentras el correo de una persona concreta.
- **LinkedIn DM:** ideal si el perfil está activo. Usa la versión corta del mensaje.
- No envíes el mismo día por email y LinkedIn. Si no responde tras el seguimiento, no insistas por otro canal.

### 2.2 Personaliza antes de enviar

El mensaje base está en `outreach-messages.md`. Copia la plantilla, pero cambia siempre:

- `[Name]` por el nombre real.
- `[specific page/service]` por el gancho que anotaste en el tracker.
- `[Founder name]` por tu nombre.

El gancho debe demostrar que viste su web o su contenido. Ejemplos:

- "I saw your post about monitoring competitor pricing pages for ecommerce clients."
- "I noticed [agency] offers ongoing SEO audits and monthly client reports."
- "I saw you build custom scrapers and webhook alerts for agencies."

Incluye el enlace a la landing con el canal marcado:

- Email: `https://alertlark.relvidra.workers.dev/?source=outreach_email`
- LinkedIn: `https://alertlark.relvidra.workers.dev/?source=linkedin_dm`

> Si la persona entra y pulsa un CTA de sample, el formulario guarda `source=landing_sample`. Por eso es importante que tú también anotes el canal en `source_channel` del tracker. Si quieres, pregúntale al final cómo nos encontró.

### 2.3 Cómo enviar sin que parezca spam

- Envía **5–10 mensajes personalizados al día**, uno por uno, desde tu correo personal o profesional actual.
- Usa texto plano, sin imágenes ni adjuntos, con un solo enlace.
- No uses herramientas de envío masivo ni campañas automáticas al principio.
- No escribas en mayúsculas ni uses lenguaje de venta agresivo.
- Si un correo rebota, anota `declined`/`no_response` y sustitúyelo por un prospecto de reserva.

### 2.4 Rutina diaria (30–60 minutos)

1. **Antes de enviar:** elige 5–10 contactos con `outreach_status=new` y revisa su gancho.
2. **Envía** el mensaje personalizado y actualiza de inmediato `outreach_status=contacted`, `first_contact_at` y `last_contact_at`.
3. **Revisa respuestas** de días anteriores y clasifícalas.
4. **Seguimiento único:** si pasaron 4–5 días hábiles sin respuesta y `followup_sent` no está marcado, envía el recordatorio de `outreach-messages.md`, marca `followup_sent=yes` y actualiza `last_contact_at`.
5. **Si no responde al seguimiento:** marca `no_response` y no vuelvas a escribir.

No envíes el seguimiento el mismo día ni más de una vez. Si alguien dice "not now" o "unsubscribe", agradece y marca `declined` u `opt_out=yes`.

> **Ayuda imprimible:** [checklist-diario.md](checklist-diario.md) resume esta rutina en una hoja; [checklist-diario.html](checklist-diario.html) está maquetado para imprimir en A4 (una página) desde el navegador.

---

## Paso 3 — Cuando alguien responde

Clasifica la respuesta y actúa según esta tabla:

| Respuesta                            | Qué hacer                                                                                                                                                                                                                                         | Estado en tracker     |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- |
| "Send me the sample"                 | Pide URL pública (1–2), etiqueta de cliente/periodo y permiso por escrito. Luego revisa que la página califique (Paso 4).                                                                                                                         | `sample_requested`    |
| "Let's talk" / "Happy to chat"       | Propón dos horarios o un enlace de calendario para 20–25 minutos. Confirma zona horaria.                                                                                                                                                          | `interview_scheduled` |
| "How much is it?"                    | Responde con honestidad: planes previstos Free/$19/$49, sin créditos; el dashboard aún no está abierto; estás validando con agencies y samples manuales. Si hay interés, invita a entrevista o piloto fundador.                                   | `replied`             |
| "What is AlertLark exactly?"         | Explica en 2–3 frases: monitorea cambios, verifica antes de alertar, detecta monitores degradados y produce un Evidence Report compartible. Aclara que el dashboard está en beta y que el sample es manual. Enlaza la landing y `/sample-report`. | `replied`             |
| "We already use Visualping/DiffHook" | No ataques al competidor. Pregunta qué les gusta y qué les falta; ofrece el sample si quieren comparar el formato de evidencia.                                                                                                                   | `replied`             |
| "Not now" / "Not interested"         | Agradece, cierra el ciclo y no insistas.                                                                                                                                                                                                          | `declined`            |
| "Please remove me"                   | Discúlpate, confirma que no volverás a escribir y marca `opt_out=yes`.                                                                                                                                                                            | `opt_out`             |
| "Talk to my colleague"               | Pide el nombre/email o que te presenten; actualiza el contacto.                                                                                                                                                                                   | `replied`             |
| "I filled your waitlist"             | Busca su registro en D1 (Paso 4), agradece y responde por email.                                                                                                                                                                                  | `replied`             |

**Tiempo de respuesta:** intenta responder en 1–2 días hábiles. Si prometiste un sample en 48 horas hábiles, cúmplelo o avisa antes.

Plantillas cortas en inglés (puedes copiarlas y adaptar):

**Si pide sample:**

> Thanks — send me the public page URL (1–2 pages max) and the client label/period you'd like shown. I'll prepare it manually within 48 business hours and send it as a read-only HTML/PDF. I'll only use public data and delete the material when the sample is done (or after 30 days if we don't continue). Are you OK with that?

**Si pregunta el precio:**

> Good question. Planned plans are Free, $19/month Starter and $49/month Pro, with no per-check credits. The dashboard isn't open yet — I'm validating the workflow with a small group of agencies and preparing manual sample reports first. If a small founder pilot would be useful, I can share the exact scope and terms before anything is charged.

**Si pregunta qué es:**

> AlertLark watches public pages, verifies that a change is real before alerting, flags monitors that stop working, and produces a shareable Evidence Report you can send to clients. The dashboard is still in beta, so today I'm offering a manual sample report for one public page. You can see the format at [landing URL]/sample-report.

**Si necesita reprogramar:**

> No problem — would [slot 1] or [slot 2] work instead? The call is 20 minutes and there's no pitch; I mostly want to understand how you monitor client pages and report to clients today.

**Si dice que no:**

> Thanks for getting back to me — I'll close the loop and won't follow up again. If monitoring ever becomes a priority, you're welcome to join the waitlist. Best, [Founder name]

---

## Paso 4 — Revisar la waitlist y entregar samples

### 4.1 Revisar la waitlist en D1

No hay panel de administración ni aviso automático por email. Revisa la tabla `waitlist` periódicamente (por ejemplo, cada dos días). La consulta es:

```bash
npx wrangler d1 execute DB --remote --command "SELECT id, email, role, client_count, current_tool, main_pain, willingness_to_pay, source, created_at FROM waitlist ORDER BY created_at DESC;"
```

- Si lo prefieres, pídele al agente que consulte la waitlist por ti.
- No pegues emails ni datos personales en chats públicos, issues ni commits.
- Si alguien pidió sample o dejó una URL en `main_pain`, respóndele por email y agrégalo al tracker como contacto entrante.

### 4.2 Aceptar o rechazar el sample

Acepta solo si:

- [ ] La página es pública y HTML/SSR (se ve sin iniciar sesión).
- [ ] El contenido importante está en el HTML y no depende de JavaScript.
- [ ] No es un PDF, un portal privado, un CAPTCHA ni una página con datos personales sensibles.
- [ ] El prospecto tiene derecho a compartirla y da permiso por escrito.
- [ ] Puedes entregarlo en 48 horas hábiles o avisar antes si necesitas más tiempo.

Si no califica, sé honesto y recházalo con amabilidad:

> Thanks for sending the page. I checked it and it relies on [login/JavaScript/PDF], which AlertLark's current text-first approach doesn't cover yet. I'd rather be upfront than send a sample that doesn't reflect how the product works. If you have another public HTML page, I'm happy to prepare a sample for that one.

### 4.3 Preparar y entregar el sample

Sigue el proceso detallado de `sample-report-process.md`. En resumen:

1. Pide y confirma por email: URL(s) pública(s), `client_label`, periodo y permiso.
2. Revisa la página sin sesión y comprueba que el contenido relevante esté en el HTML. Puedes usar una ventana de incógnito o `curl -sL "URL" > page.html`.
3. Redacta el reporte con la estructura de `/sample-report`: cobertura, cambios verificados, ruido descartado, salud, webhooks y límites.
4. Si no hay historial real, **no inventes cambios presentados como reales**: indica claramente que es una ilustración del formato o muestra solo observaciones reales con fecha/hora.
5. Marca el reporte como **sample manual de Fase 0**. Sin PII ni datos de clientes finales.
6. Entrega en HTML o PDF dentro de 48 horas hábiles y envía la invitación a entrevista de 20 minutos usando la plantilla de `sample-report-process.md`.
7. Registra `sample_requested=yes`, fecha de entrega y resultado en el tracker.
8. Borra las copias temporales del contenido al terminar la relación o a los 30 días si no continúa; anota la fecha de borrado en `notes`.

> Si no te sientes cómodo generando el HTML/PDF, puedes pedirle al agente que lo arme con la URL pública, el `client_label` y el periodo que confirme el prospecto. Tú revisas el resultado, la privacidad y lo envías desde tu correo.

### 4.4 Después de entregar el sample

A los 2–3 días hábiles puedes hacer un seguimiento corto:

> Quick follow-up — were you able to look at the sample? If it's useful, feel free to share it with a client or colleague. I'd also value knowing whether you'd use something like this in a quiet month. If not, no worries — a one-line "not useful" helps me too.

Anota si lo compartió, con quién (etiqueta genérica) o si confirmó que lo usaría. Pide permiso antes de mencionarlo como design partner o citarlo.

---

## Paso 5 — Hacer las entrevistas (meta: ≥5)

### 5.1 Antes de la entrevista

- Confirma fecha, hora y zona horaria; envía un recordatorio el día anterior.
- Revisa el tracker: rol, tamaño aproximado de la agencia, número de clientes y herramienta actual.
- Lee el guion de `interviews.md` (20–30 minutos).
- Pide permiso para tomar notas y, por separado, para citar de forma anonimizada. Graba solo si te dan consentimiento explícito.
- No pidas datos confidenciales de clientes finales: usa etiquetas como "cliente de pricing" o "cliente ecommerce".

### 5.2 Durante la entrevista

- Empieza presentándote y explicando que no es un pitch, sino una conversación de aprendizaje.
- Sigue el guion de `interviews.md`: contexto, stack actual, último incidente de ruido, último fallo silencioso, prueba/reporte al cliente, precio, límites técnicos y cierre.
- **No vendas durante los primeros 20 minutos.** Escucha y pregunta "cuéntame más" ante respuestas vagas.
- Al cierre: agradece, ofrece el sample si no lo pediste antes, pregunta si estaría abierto a un piloto fundador y pide un referido a otra agencia.

### 5.3 Después de la entrevista (dentro de 24 horas)

1. Completa el bloque de registro en `interviews.md` con respuestas clave y citas anonimizadas (solo con permiso).
2. Actualiza `interviews.md` → tabla resumen y `outreach-tracker.csv` (`interview_status=done`, notas).
3. Marca qué hipótesis tocó: H1 ruido, H2 evidencia, H3 precio, H4 HTML/SSR, H5 retraso de 60 s.
4. Envía un email corto de agradecimiento y, si corresponde, el siguiente paso (sample, piloto o mantener informado):

> Thanks for the conversation today — I really appreciated the detail on [specific point]. As promised, here's the sample/next step: [link or next action]. I'll keep you posted when the beta opens. If you know another agency dealing with [pain], I'd be grateful for an intro — no pressure.

---

## Paso 6 — Pedir compromisos de piloto/pre-venta y confirmar uso del sample

### 6.1 Qué cuenta como compromiso

Un **compromiso de piloto/pre-venta por escrito** es un email (o mensaje guardado) donde la persona acepta probar o reservar un piloto bajo condiciones concretas. Lo ideal es que sea pagado; si no, que al menos quede claro el plan, precio y disposición.

Antes de pedirlo, decide y anota:

- Plan y precio: por ejemplo, Starter $19/mes o Pro $49/mes.
- Qué incluye ahora (sample manual) y qué incluirá cuando abra el MVP.
- Límite de cupos (3 design partners) y duración del piloto.
- Qué pasa con el pago si el MVP se retrasa: no cobres sin términos claros.

### 6.2 Cómo pedirlo

Hazlo al final de la entrevista o en el seguimiento posterior al sample, cuando ya haya interés real:

> If this looks useful, I'm looking for 3 design partners for the beta. Founder pricing is $19/month Starter (15 monitors, hourly checks, Evidence Reports included) or $49/month Pro (60 monitors, 15-minute checks, 365-day history), no credits. A written "I'd try this for a month" by email is enough for now — if you want to reserve a seat with a small test payment, I can send a hosted checkout link.

Guarda el email de confirmación en tu correo (sin datos de tarjeta), actualiza `pilot_commitment=yes` y escribe en `notes` el plan, precio, fecha y condiciones. Si hay pago, guarda solo `order_id`/tx hash y nunca números de tarjeta.

### 6.3 Confirmar que un sample se compartió

Pregunta de forma directa pero sin presión:

> Did you get a chance to share the sample with a client or colleague? Even a quick "yes, they found it useful" or "not yet" helps me understand if the report solves a real problem. If you'd rather I don't mention it, just let me know.

Registra la respuesta y si dio permiso para citarlo o mencionarlo. Con que **1 agencia** confirme que lo compartió o que lo usaría, se cumple ese criterio.

---

## Paso 7 — Prueba real de pago con PayGate.to ($5–$10)

Esta prueba es independiente del MVP: aún no hay billing implementado y `PAYMENTS_ENABLED` sigue en `false`. Sirve para confirmar que el flujo USD → USDC en Polygon funciona.

> **Nota histórica (2026-12-28):** este paso se escribió antes de implementar billing en Fase 2. El billing automático PayGate.to ya está implementado y `PAYMENTS_ENABLED=true` fue activado en producción por decisión explícita del fundador el 2026-12-25; la revisión legal/fiscal (P10) y el runbook/pago real de prueba (P11) siguen pendientes. El texto original de este paso se conserva como procedimiento histórico de la prueba manual de $5–$10; el estado vigente está en `blueprint/MEMORY.md`.

1. Genera un link de pago de **$5–$10** desde PayGate.to (su panel o su API con las credenciales que están en `.env`).
2. Págalo con una tarjeta real usando el checkout hospedado. **Nunca** escribas los datos de tarjeta en archivos del repositorio.
3. Verifica que los USDC lleguen a tu wallet de Polygon y anota monto, fecha y **tx hash** en una nota privada y en `blueprint/MEMORY.md`.
4. Si no puedes hacer la prueba por país, tarjeta u otra razón, documenta la decisión de pasar a **cripto-only** antes de continuar.
5. No cambies `PAYMENTS_ENABLED` a `true`: el cobro automático pertenece a Fase 2.

---

## Paso 8 — Revisión semanal y decisión final

### 8.1 Revisión semanal (20 minutos)

Cada semana, completa esta tabla con tus números reales:

| Métrica                                       | Meta     | Semana 1 | Semana 2 | Semana 3 |
| --------------------------------------------- | -------- | -------- | -------- | -------- |
| Prospectos registrados                        | 50       |          |          |          |
| Contactos calificados (30 agencias + 10 devs) | ≥40      |          |          |          |
| Mensajes enviados                             | 50       |          |          |          |
| Seguimientos enviados                         | ≤50      |          |          |          |
| Respuestas recibidas                          | —        |          |          |          |
| Solicitudes de sample                         | ≥10      |          |          |          |
| Samples entregados                            | hasta 10 |          |          |          |
| Entrevistas completadas                       | ≥5       |          |          |          |
| Compromisos de piloto/pre-venta               | ≥3       |          |          |          |
| Agencias que compartieron o usarían el sample | ≥1       |          |          |          |
| Pago de prueba o decisión cripto-only         | ≥1       |          |          |          |
| Opt-outs                                      | —        |          |          |          |

Revisa también que el tracker no tenga estados viejos sin actualizar y que no haya samples con material pendiente de borrar.

### 8.2 Criterios de salida (resumen)

- Landing responde 200, guarda waitlist calificada y no tiene errores de consola ni claims no verificables.
- ≥40 contactos calificados registrados (30 agencias + 10 developers/freelancers).
- ≥10 solicitudes de sample de Evidence Report.
- ≥5 entrevistas profundas documentadas con citas anonimizadas.
- ≥3 compromisos de piloto/pre-venta por escrito (idealmente pagados).
- ≥1 agencia comparte un sample con cliente/stakeholder (con permiso) o confirma que lo usaría.
- ≥1 pago real de prueba verificable en la wallet **o** decisión documentada de pasar a cripto-only.
- Decisión escrita en `blueprint/MEMORY.md`.

### 8.3 Criterios de abandono o pivote

- Menos de 2 agencias con interés real tras 40 contactos calificados → revisar mensaje/nicho antes de construir.
- Más del 30% de las páginas propuestas requieren JavaScript o login → revisar alcance/precio o buscar un nicho más técnico.
- Nadie acepta pagar $19, $49 ni un piloto pagado tras 10 entrevistas → reconsiderar el wedge o el precio.

### 8.4 Escribir la decisión

Cuando tengas los datos, escribe en `blueprint/MEMORY.md` (o pídele al agente que te ayude a redactarlo):

- Fecha y estado de Fase 0.
- Números alcanzados frente a cada criterio de salida.
- Evidencia cualitativa: patrones de entrevistas y citas anonimizadas.
- Resultado de las hipótesis H1–H5.
- Decisión: **avanzar a Fase 1**, **ajustar oferta/nicho/precio** o **abandonar**.
- Siguiente paso concreto y responsable.

La decisión final es tuya como fundador. Si decides avanzar, el agente implementa Fase 1 solo cuando se lo pidas.

---

## Errores comunes de principiante (y cómo evitarlos)

| Error                                                           | Qué hacer en su lugar                                                                                                          |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Esperar a tener dominio, logo y redes de marca antes de invitar | Usa la landing actual de `workers.dev`, tu email y LinkedIn personal. El dominio y las redes de marca pueden esperar a Fase 4. |
| Enviar el mismo mensaje copiado a 50 personas                   | Personaliza al menos la primera línea con un dato real de su web o contenido.                                                  |
| Enviar muchos mensajes el primer día                            | 5–10 mensajes personalizados al día; prioriza calidad y seguimiento.                                                           |
| Hablar solo de AlertLark y no preguntar                         | Haz preguntas sobre su stack, su último falso positivo y cómo reportan a clientes.                                             |
| Prometer dashboard, IA o screenshots que no existen             | Di siempre que estás en validación y que el sample es manual.                                                                  |
| Inventar cambios en un sample                                   | Marca la ilustración como tal o usa solo observaciones reales con fecha/hora.                                                  |
| No registrar nada en el tracker                                 | Actualiza el estado el mismo día que contactas o recibes una respuesta.                                                        |
| Insistir después de un "no"                                     | Un solo seguimiento. Si piden opt-out, nunca más escribir.                                                                     |
| Contar contactos no calificados para llegar a 40                | Reemplaza con prospectos de reserva que cumplan el perfil.                                                                     |
| Cobrar sin términos claros                                      | Define alcance, precio, fecha y condiciones antes de recibir dinero.                                                           |

## Si te trabas

- **No recibes respuestas:** revisa que el gancho sea específico y que el mensaje sea corto. Prueba otro lote de prospectos y, si puedes, pide un referido.
- **No llegan solicitudes de sample:** en el seguimiento pregunta directamente: "Would a free sample for one public page be useful?"
- **La página del prospecto no califica:** recházala con honestidad y anota el motivo; sirve para validar H4.
- **No sabes preparar el sample:** pide ayuda al agente con la URL pública y los datos confirmados; tú revisas privacidad y entregas.
- **Te da miedo la entrevista:** usa el guion de `interviews.md` tal cual; no necesitas vender, solo escuchar y tomar notas.
- **No sabes cuándo parar:** si tras 40 contactos calificados menos de 2 agencias muestran interés real, revisa el mensaje/nicho antes de seguir invirtiendo tiempo.

## Lo que NO necesitas para empezar

- Cuentas de marca en todas las redes sociales (basta tu LinkedIn personal o tu email).
- Dominio propio ni email de marca (la landing ya funciona en `workers.dev`).
- Herramientas pagas de CRM, email marketing o automatización.
- Un dashboard, login o producto funcionando.
- Un guion perfecto: empieza con los mensajes de `outreach-messages.md`.

---

## Archivos operativos relacionados

- [checklist-diario.md](checklist-diario.md) · [checklist-diario.html](checklist-diario.html) — checklist diario imprimible de una página.
- [prospectos-iniciales.md](prospectos-iniciales.md) · [prospectos-iniciales.csv](prospectos-iniciales.csv) — 16 candidatos reales para verificar antes de pasar al tracker.
- [outreach-tracker.csv](outreach-tracker.csv) — tracker de los 50 prospectos.
- [outreach-messages.md](outreach-messages.md) — mensajes de contacto, seguimiento único y reglas de opt-out.
- [interviews.md](interviews.md) — guion de 20–30 min y ficha de registro anonimizado.
- [sample-report-process.md](sample-report-process.md) — cómo aceptar, producir, entregar y borrar samples manuales.
- [README.md](README.md) — estado y checklist de Fase 0.
- [blueprint/GTM.md](../blueprint/GTM.md) — estrategia, hipótesis H1–H5 y objeciones.
- [blueprint/PHASES.md](../blueprint/PHASES.md) — criterios de salida y de abandono de Fase 0.

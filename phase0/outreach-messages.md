# Outreach — mensajes y reglas (Fase 0)

> Basado en [blueprint/GTM.md](../blueprint/GTM.md). Personalizar cada mensaje; no enviar más de un seguimiento; registrar opt-out en el tracker.

## Reglas operativas

- **Meta:** 50 prospectos dirigidos — 30 agencias de 5–25 clientes, 10 developers/freelancers y 10 de reserva para compensar bajas.
- **Búsqueda:** agencias de SEO/marketing/ecommerce/web pequeñas con referencias a Visualping, Distill, DiffHook, monitoreo de competencia/páginas de clientes o reportes mensuales.
- **Un objetivo por mensaje:** conseguir respuesta, sample de Evidence Report o entrevista de 15–20 min; no vender un producto que aún no está abierto.
- **Seguimiento único:** si no hay respuesta en 4–5 días hábiles, un solo recordatorio. Si no responde o pide no ser contactado, marcar `opt_out=yes` y no volver a escribir.
- **Registro:** actualizar `outreach-tracker.csv` el mismo día (estado, fechas, source, respuestas). No guardar datos confidenciales de clientes finales.
- **Honestidad:** decir que AlertLark está en validación y que el sample es manual; no prometer dashboard en vivo, IA, screenshots ni JS.

## 1) Email inicial (inglés)

**Asunto:** `Quick question about monitoring client pages`

> Hi [Name] — I saw [specific page/service]. Quick question: when you monitor client or competitor pages for changes, how do you show the client what was watched in a quiet month?
>
> I'm building AlertLark: it verifies that a change is real before alerting, flags when a monitor stops working, and creates a shareable evidence report you can send to clients. I'm offering a free sample report for one public page to a few agencies to see if this is useful.
>
> Worth a 15-minute look, or should I send a sample instead? No pitch deck — just trying to learn how agencies handle this today.
>
> — [Founder name]

**Versión corta para LinkedIn DM (≤400 caracteres):**

> Hi [Name] — quick question for [agency]: when you monitor client pages, how do you show the client what was watched in a quiet month? I'm building AlertLark (verified change alerts + shareable evidence report) and offering a free sample report for one public page. Worth a 15-min look, or should I send a sample?

## 2) Seguimiento único (4–5 días hábiles después)

**Asunto:** `Re: Quick question about monitoring client pages`

> Hi [Name] — one follow-up and then I'll leave it. The free sample is a read-only Evidence Report for one public page (coverage, verified changes, noise discarded, monitor health). No signup needed. If you'd like one, reply with the public page or say "not now" and I'll close the loop.

Si responde "not now": agradecer, marcar `declined` y no insistir.

## 3) Respuesta cuando piden sample

> Thanks — send me the public page URL (1–2 pages max) and the client label/period you'd like shown. I'll prepare it manually within 48 business hours and send it as a read-only HTML/PDF. I'll only use public data and delete the material when the sample is done (or after 30 days if we don't continue). Are you OK with that?

**Checklist antes de aceptar:**

- [ ] La página es pública y HTML/SSR (no login, no JS-only crítico, no PDF, sin datos personales sensibles).
- [ ] El prospecto confirma permiso para monitorear esa URL.
- [ ] Registrar `sample_requested=yes` y `source` en el tracker.
- [ ] Confirmar fecha de entrega (48 h hábiles) o avisar antes si no se puede cumplir.

## 4) Invitación a entrevista (20–30 min)

> I'm talking to a handful of agencies to understand how monitoring and client reporting work today. Would you be open to 20 minutes this week? No pitch — I'll ask about your current stack, the last false alert or silent failure, and how you report to clients. In exchange I can prepare a free sample Evidence Report for one of your public pages.

## 5) Oferta de piloto / pre-venta (después de entrevista o sample)

> If this looks useful, I'm looking for 3 design partners for the beta. Founder pricing is $19/month Starter (15 monitors, hourly checks, Evidence Reports included) or $49/month Pro (60 monitors, 15-minute checks, 365-day history), no credits. A written "I'd try this for a month" by email is enough for now — if you want to reserve a seat with a small test payment, I can send a hosted checkout link.

Registrar el compromiso por escrito (email basta) y si hay pago, guardar `order_id`/tx; no almacenar datos de tarjeta.

## 6) Fuentes de prospección

- LinkedIn / X: buscar agencias que publiquen sobre monitoreo de competencia, precios, SEO técnico o reportes mensuales.
- Comunidades: Slacks/Discords de agencias, SEO, indie hackers y web dev (respetar reglas de cada comunidad; aportar valor antes de enlazar).
- Partners: freelancers SEO/web que atienden varios clientes.
- Referidos: pedir a cada entrevistado una agencia conocida al cierre.

## 7) Métricas a registrar

- Contactos enviados por segmento (`outreach_status=contacted`).
- Respuestas y entrevistas agendadas/completadas.
- Samples solicitados y entregados.
- Compromisos de piloto/pre-venta y pagos.
- Opt-outs.

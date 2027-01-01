# Go-To-Market — AlertLark

> Documento operativo de Fase 0 y lanzamiento temprano. La investigación que sostiene estas decisiones está en [MARKET.md](MARKET.md). Los requisitos de producto están en [PRD.md](PRD.md) y el orden de ejecución en [PHASES.md](PHASES.md).

## Resumen

- **Posicionamiento:** **Know. Verify. Prove.**
- **Hero:** **Know before your client asks.**
- **ICP primario:** agencias de SEO, marketing, ecommerce o desarrollo de 2–20 personas que monitorean entre 5 y 25 clientes.
- **ICP secundario:** freelancers y developers que quieren monitores con API/webhooks predecibles y salud visible.
- **Trabajo a resolver:** reducir el ruido antes de alertar, detectar monitores que dejaron de vigilar y producir una prueba compartible del trabajo hecho, incluso en meses sin cambios.
- **Oferta de entrada:** sample gratuito de **Evidence Report** para una página pública + waitlist calificada; el producto completo no se construye hasta validar demanda en Fase 0.
- **Promesa comercial:** monitores e intervalo, **sin créditos ni cargos por check**; Evidence Reports incluidos desde Starter ($19/mes); Pro ($49/mes) para agencias con más páginas y necesidad de 15 minutos de frecuencia (10 minutos quedan diferidos hasta contar con presupuesto para Workers Paid).
- **Mercado inicial:** inglés. Documentación interna y soporte pueden ser en inglés y español.

## Hipótesis a validar en Fase 0

| # | Hipótesis | Señal de éxito | Señal de fallo |
| --- | --- | --- | --- |
| H1 | Las agencias pequeñas sufren suficiente ruido de alertas como para cambiar de herramienta o probar una nueva. | ≥5 de 10 entrevistadas describen falsos positivos recientes y piden probar el flujo de verificación/Noise Guard. | La mayoría dice que el ruido ya está resuelto o no le cuesta tiempo. |
| H2 | La falta de prueba para el cliente es un dolor de negocio, no solo estético. | ≥3 agencias piden el sample de Evidence Report y al menos 1 lo comparte con un cliente/stakeholder. | Solo piden monitoreo más barato; el reporte no se usa. |
| H3 | $19 Starter / $49 Pro se acepta como precio de agencia pequeña frente a Business de $78–$140. | ≥3 compromisos de piloto/pre-venta (idealmente pagados) y ≥1 pago real de prueba en la wallet. | Todos esperan pagar ≤$10 o solo usan free. |
| H4 | Las páginas objetivo son mayoritariamente HTML/SSR o JSON simple, no JavaScript puro. | ≥70% de las páginas propuestas se pueden extraer con `fetch` + HTMLRewriter. | >30% requiere navegador real y el alcance MVP no sirve. |
| H5 | El retraso de verificación (60 s por defecto) es aceptable. | Las agencias aceptan el trade-off por menos falsas alertas o lo desactivan en casos urgentes. | El caso de uso principal exige alerta instantánea y la verificación se percibe como defecto. |

Si H1–H4 fallan de forma conjunta, no construir el MVP completo: revisar mensaje, nicho o precio según el criterio de abandono de [PHASES.md](PHASES.md).

## Narrativa

### Por qué ahora

En diciembre de 2026, la detección de cambios web ya es una categoría madura: IA, MCP, REST API, webhooks, screenshots y navegador real son table stakes. AlertLark no compite por tener más casillas ni por ser el monitor más barato. Compite por **confianza para agencias pequeñas**:

1. **Know:** saber qué cambió en las páginas de tus clientes sin ahogarte en ruido.
2. **Verify:** confirmar con un re-chequeo que el cambio sigue ahí antes de alertar.
3. **Prove:** compartir un reporte congelado con cobertura, cambios verificados, ruido descartado y salud del monitoreo, incluso si no hubo cambios.

### Historia de dolor (para landing y outreach)

> Monitoring is invisible until it fails.
>
> Your selector broke 11 days ago. Your dashboard still says healthy. The page changes, or it doesn’t, and you can’t tell the difference. Meanwhile the client asks what the retainer paid for this month — and “nothing changed” isn’t proof.
>
> AlertLark watches the pages that matter, filters the noise, verifies the change, and gives you a shareable record you can send to your client. If a monitor stops working, you’ll know that too.
>
> **Know. Verify. Prove.**
> **Know before your client asks.**

### Tres pain cards

1. **The monitor that wasn’t watching.**
   Your selector broke 11 days ago. Your dashboard still says healthy. Ours doesn’t.
2. **42 alerts. 3 mattered.**
   Cookie banners, timestamps and rotating testimonials drown the price change that mattered. AlertLark verifies before it pings.
3. **The client asks what the retainer paid for.**
   Silence is normal. Show coverage, verified changes and proof — even in a quiet month.

### Bloque de honestidad

> **What AlertLark is (and isn’t) today.**
> Text-first monitoring for public, server-rendered pages. No screenshots of logged-in portals, no JavaScript-only rendering, no AI credits in the MVP. Just verified changes, monitor health, signed webhooks and evidence you can share.

No usar testimonios, logos de clientes ni métricas inventadas. Cualquier cifra de mercado debe llevar fuente y fecha; preferir las cifras propias de Visualping/unitQ citadas en [MARKET.md](MARKET.md#dolores-validados) con enlace, o evitar cifras en la landing.

## Oferta de Fase 0: sample de Evidence Report

**CTA principal:** “Get a free sample Evidence Report”.
**CTA secundario:** “Join the waitlist” / “Start with GitHub — 2 minutes” (deshabilitado o con aviso de beta hasta que exista el dashboard).

**Qué recibe el prospecto:** un reporte read-only de una página pública de su elección (o de una página de ejemplo si prefiere), preparado manualmente durante Fase 0.

**Contenido mínimo del sample:**

- Cliente/etiqueta y periodo.
- Monitor(es) y URL(s) pública(s).
- Cobertura del periodo: chequeos ejecutados, exitosos y fallidos.
- Cambios verificados con fecha, snippet antes/después y hash.
- Ruido descartado o cambios transitorios (si los hubo).
- Incidentes de salud (selector roto, extracción vacía, bloqueo) y cómo se habrían evitado alertas falsas.
- Qué incluiría el Evidence Report real y sus límites (link read-only, expiración, sin login).
- Nota honesta de que es un sample preparado durante la validación, no un panel en vivo.

**Reglas de operación del lead magnet:**

- Producirlo solo para páginas públicas; rechazar páginas con login, datos personales sensibles o clientes que el prospecto no pueda compartir.
- No almacenar contenido confidencial más allá de lo necesario; borrar el material al terminar el sample o a los 30 días si no hay relación.
- Tiempo objetivo de entrega: 48 horas hábiles; si no se puede cumplir, avisar antes de aceptar.
- Usar un formato HTML/PDF simple con la estética de [DESIGN.md](DESIGN.md) y sin marca de un cliente real.
- Pedir permiso explícito antes de mencionar el caso como “design partner” o publicar un testimonio.

**Flujo de conversión:**

1. Visitante ve landing con dolor, sample de ejemplo y planes.
2. Completa waitlist calificada: email, rol, nº de clientes, herramienta actual, dolor principal, disposición a pagar y consentimiento.
3. Si pide sample, se le responde por email para confirmar 1–2 páginas públicas y el cliente/periodo.
4. Se entrega el sample y se agenda una entrevista de 20–30 minutos.
5. Se ofrece piloto/pre-venta con precio fundador si corresponde; registrar compromiso por escrito (email basta) y, si hay pago, emitir link PayGate.to de prueba.

## Waitlist calificada

Campos alineados con [PRD.md](PRD.md) (FR-10) y [SCHEMA.md](SCHEMA.md) (`waitlist`):

| Campo | Tipo | Obligatorio | Uso |
| --- | --- | --- | --- |
| `email` | email | Sí | Contacto; normalizado, único, máx. 254. |
| `role` | `agency` / `freelancer` / `developer` / `other` | Sí | Segmentar ICP primario/secundario. |
| `client_count` | entero ≥0 | Sí para agencia/freelancer | Calificar 5–25 clientes. |
| `current_tool` | texto ≤500 | No | Comparar stack actual (Visualping, DiffHook, manual, etc.). |
| `main_pain` | texto ≤500 | Sí | Ruido, fallos silenciosos, prueba, precio u otro. |
| `willingness_to_pay` | texto ≤500 o rango | Sí | Validar $19/$49 sin compromiso. |
| `source` | texto ≤100 | No | Canal de adquisición (LinkedIn, comunidad, outreach, etc.). |
| `consent_at` | epoch ms | Sí | Consentimiento para contactar; no guardar datos innecesarios. |

Reglas: no pedir teléfono, dirección ni tarjeta; permitir solicitud de borrado; no usar el email para listas de terceros. La waitlist no crea cuenta ni monitor.

## Canales de adquisición

| Canal | Táctica | Métrica de Fase 0 |
| --- | --- | --- |
| Outreach directo 1:1 | 50 contactos calificados: agencias de 5–25 clientes (30) y developers/freelancers (10) + 10 de reserva. Buscar agencias con servicios de SEO/monitoreo de competencia y referencias a Visualping/Distill en su web o contenido. | Contactos enviados, respuestas, entrevistas, samples solicitados. |
| LinkedIn / X | Publicar el dolor con ejemplos concretos (“selector broke, dashboard said healthy”) y el sample de reporte; participar en hilos de monitoreo de competencia/precios sin spam. | Impresiones acotadas, clics a landing, solicitudes de sample con `source`. |
| Comunidades | Slacks/Discords de agencias, SEO, indie hackers y web dev; responder preguntas sobre monitoreo con utilidad real antes de enlazar. Respetar reglas de cada comunidad. | Conversaciones y muestras solicitadas. |
| Contenido comparativo | Artículos honestos: “Visualping vs AlertLark for small agencies”, “How to prove monitoring work when nothing changed”, “Why your selector broke and your monitor stayed green”. Sin claims no verificables. | Tráfico orgánico y conversiones a waitlist. |
| Partners | Freelancers SEO/web que atienden varios clientes; ofrecerles el sample y posible comisión solo si hay acuerdo explícito. | Samples y pilotos referidos. |

**Secuencia de outreach (inglés, adaptable):**

Asunto: `Quick question about monitoring client pages`

> Hi [Name] — I saw [specific page/service]. Quick question: when you monitor client or competitor pages for changes, how do you show the client what was watched in a quiet month?
>
> I’m building AlertLark: it verifies that a change is real before alerting, flags when a monitor stops working, and creates a shareable evidence report you can send to clients. I’m offering a free sample report for one public page to a few agencies to see if this is useful.
>
> Worth a 15-minute look, or should I send a sample instead? No pitch deck — just trying to learn how agencies handle this today.

No enviar más de un seguimiento; personalizar cada mensaje; registrar opt-out.

## Guion de entrevista (20–30 min)

1. **Contexto:** ¿Qué tipo de clientes atienden y cuántos? ¿Qué páginas monitorean y con qué frecuencia?
2. **Stack actual:** ¿Qué usan hoy (Visualping, DiffHook, Distill, PageCrawl, scripts, manual)? ¿Cuánto pagan? ¿Qué les falta?
3. **Último incidente de ruido:** “Cuéntame la última vez que una alerta fue falsa o irrelevante.” ¿Qué hicieron? ¿Cuánto tiempo perdieron? ¿Silenciaron algo?
4. **Último fallo silencioso:** ¿Alguna vez descubrieron que un monitor no estaba chequeando o que un selector estaba roto? ¿Cómo se dieron cuenta? ¿Qué pasó con el cliente?
5. **Prueba y retainer:** ¿Cómo reportan el trabajo de monitoreo? ¿Qué muestran en un mes sin cambios? ¿Cuánto tiempo toma hacer el reporte? ¿Qué haría un reporte “suficientemente bueno”?
6. **Precio y compra:** ¿Quién decide? ¿Pagarían $19/$49/$99 al mes? ¿Qué tendría que incluir? ¿Qué les haría cancelar?
7. **Límites técnicos:** ¿Qué porcentaje de páginas requiere JavaScript, login o PDFs? ¿Qué pasa si una alerta llega 60 segundos más tarde?
8. **Cierre:** Ofrecer sample de Evidence Report y, si hay interés, piloto/pre-venta con precio fundador; pedir referido a otra agencia.

Registrar notas sin datos confidenciales del cliente final; usar etiquetas genéricas. Preguntar permiso antes de citar.

## Objeciones y respuestas

| Objeción | Respuesta | Evidencia / prueba |
| --- | --- | --- |
| “Ya uso Visualping / DiffHook / Distill.” | “Si ya te funciona para volumen, está bien. AlertLark apunta a agencias que quieren verificar el cambio antes de alertar, detectar monitores degradados y compartir un Evidence Report con el cliente sin pagar un plan Business.” | Sample de reporte y comparación de precios en [MARKET.md](MARKET.md). |
| “DiffHook es más barato y tiene más monitores.” | “Sí, para volumen y webhooks puros es buena opción. AlertLark se paga por la confianza: menos ruido, salud visible y prueba para tu cliente desde $19.” | No atacar al competidor; mostrar el flujo Verify + Prove. |
| “¿No tiene IA/MCP/screenshots?” | “Hoy es text-first a propósito: HTML público o SSR y, más adelante, JSON simple. No vendemos IA ni screenshots; si eso es indispensable, AlertLark no es la herramienta correcta todavía.” | Bloque de honestidad en landing. |
| “El reporte de agencia ya existe en mi plan Business.” | “Si ya pagas $78–$140/mes y lo usas, quizá no necesitas cambiar. Si solo quieres un link con cobertura, cambios verificados y salud para tus clientes, está incluido desde Starter.” | Precios y matriz de [MARKET.md](MARKET.md). |
| “¿Por qué esperar 60 segundos para alertar?” | “Para confirmar que el cambio persiste y no despertar a tu cliente por un banner o un A/B test. Puedes bajar el retraso o desactivar la verificación por monitor si el caso es urgente.” | FR-15 y configuración por monitor. |
| “¿Es seguro compartir un link con el cliente?” | “Es un link read-only con token de alta entropía, expira a los 30 días por defecto, se puede revocar y no muestra datos de tu cuenta. Aun así es una credencial transferible: compártelo solo con quien debe verlo.” | FR-18 y [SECURITY.md](SECURITY.md). |
| “No quiero otro contador de créditos.” | “No hay créditos. Los planes se definen por cantidad de monitores e intervalo mínimo; los re-chequeos de verificación son parte del producto.” | [PRD.md](PRD.md#planes-y-precios). |
| “Necesito Slack/email, no webhooks.” | “En el MVP cubrimos Slack/Discord con webhook firmado y plantillas; email y canales nativos quedan para Fase 5. Si necesitas email hoy, no prometemos algo que no existe.” | Alcance y [MARKET.md](MARKET.md). |

## Plan de Fase 0 (operativo)

### Antes de construir el MVP completo

> Material operativo de Fase 0 (tracker de outreach, mensajes, guion de entrevistas y proceso de samples): [`phase0/`](../phase0/README.md).

1. Publicar landing en `workers.dev` con hero, pain cards, sample ilustrativo, planes, FAQ honesta, formulario de waitlist calificado y CTA de sample. Sin anunciar features no disponibles.
2. Configurar waitlist en D1 y responder manualmente a cada solicitud de sample.
3. Contactar 50 prospectos dirigidos: 30 agencias de 5–25 clientes, 10 developers/freelancers y 10 de reserva para compensar bajas.
4. Producir hasta 10 samples de Evidence Report y agendar 5 entrevistas profundas.
5. Buscar 3 compromisos de piloto/pre-venta por escrito (idealmente con pago) y realizar 1 pago real de prueba de $5–$10 con PayGate.to a la wallet USDC Polygon.
6. Decidir con el fundador: avanzar, ajustar oferta/nicho o abandonar antes de construir todo.

### Criterios de salida de Fase 0

- Landing responde 200, guarda waitlist calificada y no muestra errores de consola ni claims no verificables.
- ≥40 contactos calificados registrados (30 agencias + 10 developers/freelancers) y al menos 10 solicitudes de sample de Evidence Report.
- ≥5 entrevistas profundas documentadas con citas anonimizadas.
- ≥3 compromisos de piloto/pre-venta; ≥1 pago real de prueba verificable o decisión documentada de pasar a cripto-only.
- Al menos 1 agencia comparte un sample con un cliente o stakeholder (con permiso) o confirma que lo usaría.
- Decisión escrita en [MEMORY.md](MEMORY.md) sobre avanzar a Fase 1.

### Criterio de abandono o pivote

- Menos de 2 agencias con interés real tras 40 contactos calificados → revisar mensaje/nicho; no construir.
- >30% de las páginas propuestas requieren JavaScript o login → revisar alcance/precio o considerar un nicho más técnico.
- Nadie acepta pagar ni $19 ni $49 ni un piloto pagado tras 10 entrevistas → reconsiderar el wedge o el precio antes de invertir semanas.

## Lanzamiento y crecimiento (después de Fase 2–4)

- **Mensaje:** mantener “Know. Verify. Prove.” y “Know before your client asks.”; no volver a “AI-powered” ni “unlimited”.
- **Prueba social:** solo testimonios reales con permiso, casos con métricas propias del cliente (checks, alertas verificadas, tiempo ahorrado) y sin inventar logos.
- **Contenido:** comparativas honestas, guías por caso de uso (precios de competidores, términos/legales, páginas críticas de clientes, docs/changelogs), changelog público.
- **Onboarding:** playbooks de arranque (FR-19), emails opcionales en Fase 5, guía “first monitor in 2 minutes”.
- **Retención:** activar el hábito del reporte mensual con Evidence Reports; recordar valor en meses sin cambios; vigilar uso de links compartidos y feedback `useful/noise`.
- **Precios:** mantener $19/$49 como ancla; revisar Agency $99 solo en Fase 5 con equipos, white-label y comparación de capacidad frente a DiffHook Business ($79) y ChangeTower Business ($78).
- **Métricas de embudo:** visitas → waitlist → sample → entrevista → piloto → pago; activación (primer monitor <24 h); primer Evidence Report compartido; conversión Free→pago ≥5%; churn ≤5% tras 10 clientes pagando.

## Fuentes y enlaces

- Investigación, matriz competitiva y fuentes verificadas al 2026-12-24: [MARKET.md](MARKET.md).
- Requisitos de landing y waitlist: [PRD.md](PRD.md) FR-10.
- Copy, estados y diseño: [DESIGN.md](DESIGN.md).
- Fases y criterios de salida: [PHASES.md](PHASES.md).
- Seguridad y privacidad de samples/evidence: [SECURITY.md](SECURITY.md).

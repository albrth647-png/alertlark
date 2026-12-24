# Entrevistas — guion y registro (Fase 0)

> Objetivo: ≥5 entrevistas profundas de 20–30 min con agencias pequeñas (5–25 clientes) y, si aplica, developers/freelancers. Documentar citas anonimizadas y permiso. Guion basado en [blueprint/GTM.md](../blueprint/GTM.md).

## Antes de la entrevista

- Registrar fecha, rol, tamaño de agencia, nº aproximado de clientes y herramienta actual en el tracker.
- Pedir permiso para tomar notas y, por separado, para citar de forma anonimizada.
- No pedir datos confidenciales de clientes finales; usar etiquetas genéricas ("cliente de pricing", "cliente ecommerce").
- Grabar solo con consentimiento explícito; si no, tomar notas.

## Guion (20–30 min)

1. **Contexto (3 min):** ¿Qué tipo de clientes atienden y cuántos? ¿Qué páginas monitorean y con qué frecuencia?
2. **Stack actual (3 min):** ¿Qué usan hoy (Visualping, DiffHook, Distill, PageCrawl, scripts, manual)? ¿Cuánto pagan? ¿Qué les falta?
3. **Último incidente de ruido (4 min):** "Cuéntame la última vez que una alerta fue falsa o irrelevante." ¿Qué hicieron? ¿Cuánto tiempo perdieron? ¿Silenciaron algo?
4. **Último fallo silencioso (4 min):** ¿Alguna vez descubrieron que un monitor no estaba chequeando o que un selector estaba roto? ¿Cómo se dieron cuenta? ¿Qué pasó con el cliente?
5. **Prueba y retainer (4 min):** ¿Cómo reportan el trabajo de monitoreo? ¿Qué muestran en un mes sin cambios? ¿Cuánto tiempo toma hacer el reporte? ¿Qué haría un reporte "suficientemente bueno"?
6. **Precio y compra (3 min):** ¿Quién decide? ¿Pagarían $19/$49/$99 al mes? ¿Qué tendría que incluir? ¿Qué les haría cancelar?
7. **Límites técnicos (3 min):** ¿Qué porcentaje de páginas requiere JavaScript, login o PDFs? ¿Qué pasa si una alerta llega 60 segundos más tarde?
8. **Cierre (2 min):** Ofrecer sample de Evidence Report y, si hay interés, piloto/pre-venta con precio fundador; pedir referido a otra agencia.

## Registro por entrevista (copiar bloque)

```md
## Entrevista N — [fecha UTC]

- **Perfil:** [agencia/freelancer/developer] · [tamaño] personas · [n] clientes
- **Stack actual:** [herramientas] · [$/mes aproximado]
- **Canales de adquisición:** [cómo llegó] · source: [source]
- **Duración:** [min] · **Consentimiento de cita anónima:** sí/no
- **Hipótesis que toca:** H1 ruido / H2 evidencia / H3 precio / H4 HTML-SSR / H5 delay 60s

### Respuestas clave

- Ruido / último falso positivo:
- Fallo silencioso:
- Reporte al cliente / mes sin cambios:
- Precio y disposición a pagar:
- Páginas JS/login/PDF (estimado %):
- Reacción al delay de verificación:

### Citas anonimizadas (con permiso)

> "[cita]" — agencia de [n] clientes, [sector]

### Oferta siguiente

- [ ] Sample solicitado
- [ ] Entrevista de seguimiento
- [ ] Compromiso de piloto/pre-venta por escrito (fecha/email)
- [ ] Pago de prueba
- [ ] Referido: [nombre/contacto]

### Notas internas

- Señal para avanzar/ajustar/abandonar:
```

## Tabla resumen (mantener al día)

| #   | Fecha | Perfil | Nº clientes | Stack | Dolor principal | Pago aceptable | Sample | Piloto/pre-venta | Cita anonimizada |
| --- | ----- | ------ | ----------- | ----- | --------------- | -------------- | ------ | ---------------- | ---------------- |
| 1   |       |        |             |       |                 |                |        |                  |                  |
| 2   |       |        |             |       |                 |                |        |                  |                  |
| 3   |       |        |             |       |                 |                |        |                  |                  |
| 4   |       |        |             |       |                 |                |        |                  |                  |
| 5   |       |        |             |       |                 |                |        |                  |                  |

## Señales de decisión (GTM)

- **H1 ruido:** ≥5 de 10 describen falsos positivos recientes y piden probar verificación/Noise Guard. Fallo: la mayoría dice que el ruido ya está resuelto o no le cuesta tiempo.
- **H2 evidencia:** ≥3 agencias piden sample y ≥1 lo comparte con cliente/stakeholder. Fallo: solo piden monitoreo más barato; el reporte no se usa.
- **H3 precio:** ≥3 compromisos de piloto/pre-venta y ≥1 pago real de prueba. Fallo: todos esperan pagar ≤$10 o solo usan free.
- **H4 HTML/SSR:** ≥70% de páginas propuestas se pueden extraer con fetch + HTMLRewriter. Fallo: >30% requiere navegador real.
- **H5 delay 60 s:** las agencias aceptan el trade-off o lo desactivan en casos urgentes. Fallo: el caso principal exige alerta instantánea.

Si H1–H4 fallan de forma conjunta, no construir el MVP completo: revisar mensaje, nicho o precio.

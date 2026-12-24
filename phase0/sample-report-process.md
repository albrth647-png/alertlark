# Sample de Evidence Report — proceso manual (Fase 0)

> Oferta de entrada de Fase 0: un sample gratuito, read-only, de una página pública para un prospecto calificado. Se prepara **manualmente** (no hay dashboard en vivo todavía). Formato y contenido alineados con [blueprint/GTM.md](../blueprint/GTM.md), [blueprint/PRD.md](../blueprint/PRD.md) (FR-18) y [blueprint/DESIGN.md](../blueprint/DESIGN.md).

## Reglas de aceptación

- Solo páginas **públicas** HTML/SSR o contenido visible sin login; sin CAPTCHA, sin PDFs, sin portales privados.
- Rechazar páginas con datos personales sensibles o material que el prospecto no tenga derecho a compartir.
- Confirmar por escrito (email) que el prospecto autoriza monitorear esa URL y recibir el sample.
- Rechazar si la página depende de JavaScript para mostrar el contenido que le importa (ser honesto: el MVP no cubre JS).
- Confirmar tiempo de entrega: **48 horas hábiles**; si no se puede cumplir, avisar antes de aceptar.
- Registrar en el tracker: `sample_requested=yes`, fecha de solicitud, URL(s), estado, fecha de entrega.

## Insumos del prospecto

1. URL pública (1–2 páginas máximo).
2. Etiqueta de cliente/periodo a mostrar (puede ser genérica: "Sample Client · Pricing page").
3. Periodo deseado (por defecto, últimos 30 días; si no hay histórico real, indicar explícitamente que es una simulación/ilustración del formato).
4. Permiso de uso y preferencia de entrega (link estático HTML o PDF).

## Contenido mínimo del sample

- **Cabecera:** "Prepared for [client_label]", periodo UTC, fecha de generación, badge **Illustrative sample / manual Phase 0 sample**.
- **Cobertura:** monitores y URLs, intervalo configurado, chequeos programados/ejecutados/exitosos/fallidos y % de cobertura.
- **Cambios verificados:** fecha de detección y de re-chequeo, snippet antes/después, hashes SHA-256 truncados, si fue entregado por webhook.
- **Ruido descartado:** cambios transitorios devueltos al baseline, líneas filtradas por reglas, feedback útil/ruido (si existe).
- **Incidentes de salud:** selector roto, extracción vacía/encogida, fallos de red; estado degraded/recovered y cómo se conservó el baseline.
- **Webhooks:** eventos entregados/fallidos, latencia mediana/máxima si se registró.
- **Límites y honestidad:** qué incluiría el Evidence Report real (link read-only `/r/:token` sin login, expiración 30 días por defecto/máx. 90, revocable, sin PII) y que este sample es preparado manualmente durante validación.
- **Sin PII:** no incluir email, `github_login`, IDs internos ni datos de otros clientes.

## Cómo producirlo (operación manual)

1. **Verificar alcance:** abrir la URL sin sesión; probar `curl -sL` y confirmar que el contenido relevante está en el HTML (no requiere JS). Registrar fecha/hora UTC.
2. **Definir baseline y observaciones:** guardar una copia temporal del texto extraído (selector CSS sugerido o body visible excluyendo `script`, `style`, `noscript`, `template`). Normalizar espacios y líneas.
3. **Detectar cambios del periodo:** si el prospecto tiene páginas de archivo/Wayback o cambios conocidos, usarlos con fuente y fecha; si no, usar la página actual y explicar que el periodo se ilustra con datos de ejemplo claramente marcados. **No inventar cambios presentados como reales.**
4. **Aplicar criterios de verificación y ruido:** clasificar cambios como verificados/transitorios/filtrados; calcular hashes SHA-256 del texto normalizado; documentar regla de ruido si aplica.
5. **Redactar el reporte:** usar el layout de `/sample-report` (o exportarlo a PDF desde el navegador) con la estética de `design-system/alertlark/MASTER.md`; sustituir datos ilustrativos por los del prospecto y borrar cualquier resto de "Sample Client" si confunde.
6. **Revisar privacidad:** buscar email/login/IDs; confirmar que solo aparecen URLs públicas y el `client_label` acordado; revisar que los límites estén explicados.
7. **Entregar:** enviar por email el HTML/PDF y la invitación a entrevista de 20–30 min. Registrar fecha de entrega y respuesta.
8. **Borrar material:** al terminar la relación o máximo 30 días después si no hay relación, eliminar copias locales/archivos del contenido capturado. Registrar la fecha de borrado en el tracker/notas.

## Checklist de entrega

- [ ] Página pública verificada sin login y sin JS crítico.
- [ ] Permiso de monitoreo por escrito.
- [ ] Periodo y `client_label` claros.
- [ ] Badge de sample manual visible; sin presentar datos de ejemplo como reales.
- [ ] Cobertura, cambios verificados, ruido, salud, webhooks y límites incluidos.
- [ ] Sin email, GitHub login, IDs internos ni PII.
- [ ] Entrega en ≤48 h hábiles (o aviso previo).
- [ ] Material borrado al terminar / a los 30 días.
- [ ] Respuesta y siguiente paso registrados en `outreach-tracker.csv`.

## Plantilla de email de entrega

**Asunto:** `Your sample Evidence Report — [client label]`

> Hi [Name] — attached is the sample Evidence Report for [public URL], covering [period]. It's a manual sample prepared during AlertLark's validation phase, so the format is what the product will generate, not a live dashboard.
>
> The report shows what was covered, the verified change(s), what noise was discarded, monitor health, and the planned limits (read-only link, no login, expires by default in 30 days, revocable, no account PII).
>
> Would a 20-minute call this week be useful to hear whether this would help with your client reporting? No pitch — just feedback.

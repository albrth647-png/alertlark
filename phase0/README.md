# AlertLark — Fase 0 (validación de dolor y evidencia)

> Iniciada el **2026-12-24** por orden del fundador. Esta carpeta contiene el material operativo de la Fase 0 definida en [blueprint/PHASES.md](../blueprint/PHASES.md) y [blueprint/GTM.md](../blueprint/GTM.md).
>
> **Estado (2026-12-28):** las fases 1–3 y la remediación P1–P8 están implementadas y desplegadas; la validación humana de Fase 0 (outreach, samples, entrevistas, compromisos, pago de prueba y decisión) está **diferida por decisión del fundador (2026-12-27)**, con trigger aprobado el 2026-12-28: se reanuda cuando el prototipo de agente/conectores y C6–C18 estén mínimamente listos, y siempre antes del registro público o de escalar planes (coordinada con P11). Los materiales de `phase0/` se conservan y P9 no bloquea la implementación hasta ese trigger.
>
> **Empieza aquí si es tu primera vez:** [guia-paso-a-paso.md](guia-paso-a-paso.md) — guía práctica desde cero, con preparación, búsqueda de prospectos, mensajes, entrevistas, samples, pago de prueba y decisión final.
>
> **Para ejecutar cada día:** [checklist-diario.md](checklist-diario.md) (o su versión imprimible A4: [checklist-diario.html](checklist-diario.html)). **Para arrancar la prospección:** [prospectos-iniciales.md](prospectos-iniciales.md) y [prospectos-iniciales.csv](prospectos-iniciales.csv) — 16 candidatos pendientes de verificar; no están contactados ni cargados en el tracker.

## Objetivo

Validar con agencias pequeñas (5–25 clientes) y developers que valoran **verificación + salud + evidencia**, y que el pago USD → USDC funciona, **antes** de construir el MVP completo (Fases 1–2).

- Posicionamiento: **Know. Verify. Prove.** — Hero: _Know before your client asks._
- Oferta de entrada: **sample gratuito de Evidence Report** para una página pública + waitlist calificada.
- Precios planeados: Free / $19 Starter / $49 Pro (sin créditos; Evidence Reports incluidos desde Starter).

## Qué está hecho (código y landing)

- Landing pública `/` desplegada en https://alertlark.relvidra.workers.dev con narrativa de dolor, tres pain cards, bloque de honestidad, cómo funciona (baseline → candidate → verify → proof), preview del Evidence Report, planes Free/$19/$49 (límites y retención vigentes), FAQ honesta, CTA de sample y waitlist calificada.
- Sample ilustrativo completo en `/sample-report` (cobertura, cambios verificados, ruido descartado, salud, webhooks y límites), imprimible a PDF desde el navegador.
- Formulario y endpoint `POST /waitlist` con validación Zod: email normalizado y único, `role`, `client_count`, `current_tool`, `main_pain`, `willingness_to_pay`, `source`, `consent_at`, honeypot y límite de tamaño. Upsert por email, errores estables y sin PII en logs.
- Migraciones `migrations/0001_init.sql`–`0007_webhook_retry_settings.sql` aplicadas en D1 remota: `0001` crea la waitlist calificada y el esquema se completó con `0002_oauth_states.sql`, `0003_phase1_schema.sql`, `0004_phase3_integrity.sql`, `0005_automatic_billing.sql`, `0006_rate_limits.sql` y `0007_webhook_retry_settings.sql`.
- `GET /health` verifica Worker + D1.
- Suite actual (2026-12-28): **31 archivos, 301 tests en verde** (29 archivos/291 en Workers con `@cloudflare/vitest-plugin@^1.13.2` limitado a `test/**/*.test.ts` excepto `test/a11y/` y `test/route-contract.test.ts`, más 2 archivos/10 en Node con `vitest.a11y.config.ts`: 9 de accesibilidad axe y 1 de contrato ruta↔docs); incluye C1–C5 desplegados en producción el 2026-12-28 (migraciones `0008`–`0013` aplicadas). `test/landing.test.ts` (13 tests) cubre landing, sample report, assets, waitlist, health y correo de soporte.
- Assets propios (`/assets/app.css`, `/assets/app.js`, `/favicon.svg`); sin CDNs, sin cookies ni trackers; CSP restrictiva y cabeceras de seguridad.

## Qué falta (requiere fundador / cuentas / tiempo)

La validación humana de Fase 0 (P9 del plan de remediación) está **diferida por decisión del fundador (2026-12-27)**, con trigger aprobado el 2026-12-28 (prototipo de agente/conectores + C6–C18 mínimamente listos y siempre antes del registro público/escalado, coordinada con P11); no hay evidencia registrada: el tracker no tiene contactos registrados, no hay entrevistas ni samples manuales documentados, no hay compromisos de piloto/pre-venta ni pago real de prueba, y no existe decisión escrita de avanzar/ajustar/abandonar. No se marca como completada sin evidencia real.

| Entregable                                                              | Estado    | Notas                                                                                                                                                                                                                                          |
| ----------------------------------------------------------------------- | --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Deploy de landing en `workers.dev` + aplicar migración D1 remota        | Hecho     | Worker principal desplegado en https://alertlark.relvidra.workers.dev y proxy en https://alertlark-paygate.relvidra.workers.dev; D1 `alertlark-db` (`dc3357b8-1e00-414e-9260-14cae9446f18`) con migraciones `0001`–`0007` aplicadas en remoto. |
| Verificar landing en producción (200, waitlist, sin errores de consola) | Hecho     | Verificado HTTP 200 en `/`, `/health`, `/sample-report`, assets y favicon; waitlist form+JSON guardada en D1 y fila de smoke eliminada. Falta revisión visual en navegador real si se desea.                                                   |
| Outreach a 50 prospectos (30 agencias + 10 developers + 10 reserva)     | Pendiente | Verificar [prospectos-iniciales.md](prospectos-iniciales.md) y pasar los aprobados a [outreach-tracker.csv](outreach-tracker.csv); usar [outreach-messages.md](outreach-messages.md) y [checklist-diario.md](checklist-diario.md).             |
| ≥10 solicitudes de sample de Evidence Report                            | Pendiente | Llegan por el formulario (`source=landing_sample`) y outreach.                                                                                                                                                                                 |
| Producir hasta 10 samples manuales                                      | Pendiente | Seguir [sample-report-process.md](sample-report-process.md).                                                                                                                                                                                   |
| ≥5 entrevistas profundas documentadas                                   | Pendiente | Guion y registro en [interviews.md](interviews.md).                                                                                                                                                                                            |
| ≥3 compromisos de piloto/pre-venta por escrito                          | Pendiente | Registrar en el tracker y en [interviews.md](interviews.md).                                                                                                                                                                                   |
| 1 pago real de prueba de $5–$10 con PayGate.to a wallet USDC Polygon    | Pendiente | Wallet y endpoint están en `.env`; confirmar disponibilidad de tarjeta y ejecutar pago pequeño; guardar tx hash.                                                                                                                               |
| Decisión escrita avanzar/ajustar/abandonar en `blueprint/MEMORY.md`     | Pendiente | Al cerrar criterios de salida.                                                                                                                                                                                                                 |

## Criterios de salida (resumen de PHASES/GTM)

- Landing 200, guarda waitlist calificada, sin errores de consola ni claims no verificables.
- ≥40 contactos calificados registrados (30 agencias + 10 developers/freelancers).
- ≥10 solicitudes de sample de Evidence Report.
- ≥5 entrevistas profundas documentadas con citas anonimizadas.
- ≥3 compromisos de piloto/pre-venta por escrito (idealmente pagados).
- ≥1 agencia comparte un sample con cliente/stakeholder (con permiso) o confirma que lo usaría.
- ≥1 pago real de prueba verificable en la wallet **o** decisión documentada de cambiar a cripto-only.
- Decisión escrita en `blueprint/MEMORY.md` sobre avanzar, ajustar o abandonar.

## Criterio de abandono / pivote

- Menos de 2 agencias con interés real tras 40 contactos calificados → revisar mensaje/nicho; no construir.
- > 30% de páginas propuestas requieren JavaScript o login → revisar alcance/precio o nicho.
- Nadie acepta pagar ni $19 ni $49 ni un piloto pagado tras 10 entrevistas → reconsiderar wedge/precio.

## Archivos operativos

- [guia-paso-a-paso.md](guia-paso-a-paso.md) — guía para principiantes: cómo empezar, qué decir, cómo registrar cada paso y cómo cerrar la Fase 0.
- [checklist-diario.md](checklist-diario.md) · [checklist-diario.html](checklist-diario.html) — checklist diario de una página (markdown + versión imprimible A4 con `@media print`).
- [prospectos-iniciales.md](prospectos-iniciales.md) · [prospectos-iniciales.csv](prospectos-iniciales.csv) — 16 candidatos reales investigados el 2026-12-24, sin contactar ni cargar en el tracker; mismo esquema de columnas que el tracker.
- [outreach-tracker.csv](outreach-tracker.csv) — tracker de 50 prospectos (A01–A30 agencias, D01–D10 developers/freelancers, R01–R10 reserva).
- [outreach-messages.md](outreach-messages.md) — mensajes de contacto, seguimiento único y reglas de opt-out.
- [interviews.md](interviews.md) — guion de 20–30 min y ficha de registro anonimizado.
- [sample-report-process.md](sample-report-process.md) — cómo producir y borrar samples manuales de Evidence Report.

## Reglas de privacidad de la Fase 0

- No guardar en el tracker datos confidenciales de clientes finales; usar etiquetas genéricas.
- Samples solo de páginas públicas; rechazar páginas con login, datos personales sensibles o material que el prospecto no pueda compartir.
- Borrar el material del sample al terminar o a los 30 días si no hay relación.
- Pedir permiso explícito antes de citar a alguien o mencionarlo como design partner.
- No commitear `.env`, tokens, wallets ni exports de D1.

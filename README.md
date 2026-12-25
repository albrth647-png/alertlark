# AlertLark

**Know. Verify. Prove.** — Monitoreo de cambios en páginas web para agencias pequeñas y developers: verifica que un cambio es real antes de alertar, detecta monitores degradados y produce evidencia compartible para el cliente.

- **Estado:** Fase 0 en ejecución desde el 2026-12-24: landing pública desplegada en https://alertlark.relvidra.workers.dev, waitlist calificada en D1 (`0001_init.sql` aplicada en remoto), sample ilustrativo de Evidence Report, 12 tests y material operativo en [phase0/README.md](phase0/README.md). Fases 1–3 implementadas y desplegadas: Worker principal en https://alertlark.relvidra.workers.dev y proxy de checkout en https://alertlark-paygate.relvidra.workers.dev, con migraciones `0001`–`0005` aplicadas en D1 remota; **194 tests en verde en 16 archivos**, incluyendo billing automático PayGate.to con callback firmado. `PAYMENTS_ENABLED=false` hasta completar pago real de prueba y revisión legal. P1/P2 de la remediación implementados y desplegados el 2026-12-25 (commit `6bdf114`; correo `sopothlark@gmail.com` verificado en producción en landing, sample report y páginas legales; FR-17 recalcula baseline desde candidato pendiente al ignorar); pendiente confirmación de recepción del Gmail. Outreach, entrevistas, samples manuales, pago real y decisión de Fase 0 pendientes. Detalle en [phase2/README.md](phase2/README.md) y [phase3/README.md](phase3/README.md).
- **Posicionamiento:** “Know before your client asks.” Agencias de 2–20 personas con 5–25 clientes como ICP primario; developers/freelancers como secundario.
- **Modelo:** Free / $19 Starter / $49 Pro; límites por monitores e intervalo, sin créditos; Evidence Reports incluidos desde Starter; pago USD por tarjeta con liquidación USDC en Polygon.
- **Profundidad del blueprint:** Full (auth, pagos, datos personales y multi-tenant).
- **Documentos de entrada:** [blueprint/README.md](blueprint/README.md)
- **Producto:** [blueprint/PRD.md](blueprint/PRD.md)
- **Mercado y GTM:** [blueprint/MARKET.md](blueprint/MARKET.md) · [blueprint/GTM.md](blueprint/GTM.md)
- **Decisiones, supuestos y preguntas abiertas:** [blueprint/MEMORY.md](blueprint/MEMORY.md)
- **Fases:** [blueprint/PHASES.md](blueprint/PHASES.md)

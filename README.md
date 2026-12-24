# AlertLark

**Know. Verify. Prove.** — Monitoreo de cambios en páginas web para agencias pequeñas y developers: verifica que un cambio es real antes de alertar, detecta monitores degradados y produce evidencia compartible para el cliente.

- **Estado:** Fase 0 en ejecución desde el 2026-12-24: landing pública desplegada en https://alertlark.relvidra.workers.dev, waitlist calificada en D1 (`0001_init.sql` aplicada en remoto), sample ilustrativo de Evidence Report, 12 tests y material operativo en [phase0/README.md](phase0/README.md). Fase 1 completada y desplegada el 2026-12-24 (94 tests, migraciones `0002`/`0003` en D1 remota, Worker en producción). Outreach, entrevistas, samples manuales, pago de prueba y decisión pendientes.
- **Fase 1 (local, sin deploy):** completa en local con 94 tests en verde: auth con GitHub OAuth, monitores, API REST v1 con API keys, checker con verificación, salud, diff legible y extracción sin `script`/`style`/`noscript`/`template`, Webhook DX completo (test, replay, rotación con gracia de 24 h, log visible y payload del contrato), rebaseline manual, dashboard con candidatos/overdue/eventos/entregas y CI con deploy a Cloudflare. Pendiente operativo: aplicar migraciones `0002` y `0003` en D1 remota y configurar secrets. Detalle en [phase1/README.md](phase1/README.md). Fases 2–5 no iniciadas.
- **Posicionamiento:** “Know before your client asks.” Agencias de 2–20 personas con 5–25 clientes como ICP primario; developers/freelancers como secundario.
- **Modelo:** Free / $19 Starter / $49 Pro; límites por monitores e intervalo, sin créditos; Evidence Reports incluidos desde Starter; pago USD por tarjeta con liquidación USDC en Polygon.
- **Profundidad del blueprint:** Full (auth, pagos, datos personales y multi-tenant).
- **Documentos de entrada:** [blueprint/README.md](blueprint/README.md)
- **Producto:** [blueprint/PRD.md](blueprint/PRD.md)
- **Mercado y GTM:** [blueprint/MARKET.md](blueprint/MARKET.md) · [blueprint/GTM.md](blueprint/GTM.md)
- **Decisiones, supuestos y preguntas abiertas:** [blueprint/MEMORY.md](blueprint/MEMORY.md)
- **Fases:** [blueprint/PHASES.md](blueprint/PHASES.md)

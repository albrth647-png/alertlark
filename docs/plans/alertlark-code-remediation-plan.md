# Plan de corrección de código — AlertLark

> Creado el 2026-12-25. Complementa al [plan de remediación](alertlark-remediation-plan.md): cubre solo lo que se puede resolver en código, sin revisión humana, sin pago real y sin tareas de negocio (P9–P11, onboarding beta, OAuth real, revisión legal, FR-11–FR-14 y conectores quedan fuera).

## Estado

- **Fase 1 — QA automático:** completada el 2026-12-25.
- **Fases 2 y 3:** pendientes de aprobación/ejecución.

## Fase 1 — Cerrar el QA automático (completada)

1. **Tests axe automáticos (NFR-4).** `test/a11y/pages.test.ts` ejecuta `axe-core` sobre DOM simulado con `jsdom` en un proyecto Vitest de Node (`vitest.a11y.config.ts`). Cubre landing, sample report, dashboard, reporte público, términos, privacidad, política de reembolsos y página de auth. Falla con violaciones `critical`/`serious`. Un test de control (`image-alt`) demuestra que el harness detecta violaciones reales. La regla `color-contrast` se desactiva porque `jsdom` no tiene motor de layout; el contraste y el teclado en navegador real siguen en P12.
2. **Smoke E2E HTTP.** `test/e2e-flows.test.ts`: `E2E-01` recorre páginas públicas y redirecciones de rutas protegidas; `E2E-02` recorre por HTTP alta de monitor, baseline, cambio verificado, alerta con webhook, creación de Evidence Report, vista pública sin PII y revocación.
3. **Navegador real / staging (PR-3B).** No se incluido: requiere decidir si cabe en el presupuesto $0 y un entorno aislado; queda fuera de esta fase.
4. **Cambios de apoyo.** `npm test` ejecuta las dos suites (`test:workers` y `test:a11y`); `legal.ts` y `reports.ts` exportan renderers puros (`renderLegalPage`, `renderTermsPage`, `renderPrivacyPage`, `renderRefundPolicyPage`, `renderPublicReport`) sin cambiar el HTML; `test/performance.test.ts` fija timeouts de 30 s para evitar falsos fallos por carga paralela sin tocar los umbrales de latencia.
5. **Verificación.** `npm test`: 18 archivos, 220 tests en verde (17 archivos/211 en Workers + 1 archivo/9 de axe en Node); `npm run typecheck`, `npm run lint`, `npm run format:check` y dry-runs de ambos Workers en verde.

### Dependencias añadidas (solo desarrollo)

- `axe-core`: motor de reglas de accesibilidad WCAG.
- `jsdom` y `@types/jsdom`: DOM simulado en Node para ejecutar axe fuera de Workers (`happy-dom` se probó y falla en el runtime de Workers).

## Fase 2 — Robustez y seguridad de código (pendiente)

1. **Rate limiting distribuido (PR-3C).** Contador atómico en D1 por IP/usuario y ventana; respuestas `429` con `Retry-After`; limpieza en el cron; aplicar en waitlist, login, creación de orden/checkout y API v1; migración aditiva y tests de abuso.
2. **Keyring de PayGate (PR-3D).** Aceptar varios `key_id` (clave vigente y anterior) desde env; `fail-closed` ante `kid` desconocido; tests de firma válida, rotada y desconocida.
3. **Reintentos de webhook configurables (PR-3A).** Backoff exponencial con jitter y topes por cuenta/monitor; compatibilidad con los eventos actuales; tests de reintentos y estado final.

## Fase 3 — Calidad y operación como código (pendiente)

1. **Test de contrato ruta↔documentación.** Comparar las rutas registradas en `src/app.ts` con `blueprint/MODULES.md` y fallar si hay drift.
2. **Script de drill de restore D1 (PR-3E).** Restaurar un export de `backups/` en D1 local, comparar conteos y hashes críticos e imprimir tiempos; sin tocar producción.
3. **Endurecer CI.** Añadir los checks nuevos y `npm audit --omit=dev --audit-level=high` como gate.

## Fuera de alcance

P9 (validación de Fase 0), P10 (legal/fiscal), P11 (pago real de prueba), onboarding de 5 beta, login OAuth real, revisión de teclado/impresión, FR-11–FR-14 y conectores.

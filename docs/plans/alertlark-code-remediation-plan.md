# Plan de corrección de código — AlertLark

> **Nota histórica (2026-12-28):** este plan está fechado el 2026-12-25; los conteos de 21 archivos/242 tests (y los intermedios de 209) corresponden a ese cierre. La suite actual es **31 archivos/301 tests** (29/291 Workers + 2/10 Node), con C1–C5 desplegados en producción el 2026-12-28 (migraciones `0008`–`0013` aplicadas en D1 remota). P9 está diferida desde el 2026-12-27; P10–P13 siguen pendientes. Ver `blueprint/MEMORY.md`.

> Creado el 2026-12-25. Complementa al [plan de remediación](alertlark-remediation-plan.md): cubre solo lo que se puede resolver en código, sin revisión humana, sin pago real y sin tareas de negocio (P9–P11, onboarding beta, OAuth real, revisión legal, FR-11–FR-14 y conectores quedan fuera).

## Estado

- **Fase 1 — QA automático:** completada el 2026-12-25.
- **Fase 2 — Robustez y seguridad de código:** completada, migrada en D1 remota y desplegada el 2026-12-25.
- **Fase 3 — Calidad y operación como código:** completada, verificada y desplegada el 2026-12-25.

## Fase 1 — Cerrar el QA automático (completada)

1. **Tests axe automáticos (NFR-4).** `test/a11y/pages.test.ts` ejecuta `axe-core` sobre DOM simulado con `jsdom` en un proyecto Vitest de Node (`vitest.a11y.config.ts`). Cubre landing, sample report, dashboard, reporte público, términos, privacidad, política de reembolsos y página de auth. Falla con violaciones `critical`/`serious`. Un test de control (`image-alt`) demuestra que el harness detecta violaciones reales. La regla `color-contrast` se desactiva porque `jsdom` no tiene motor de layout; el contraste y el teclado en navegador real siguen en P12.
2. **Smoke E2E HTTP.** `test/e2e-flows.test.ts`: `E2E-01` recorre páginas públicas y redirecciones de rutas protegidas; `E2E-02` recorre por HTTP alta de monitor, baseline, cambio verificado, alerta con webhook, creación de Evidence Report, vista pública sin PII y revocación.
3. **Navegador real / staging (PR-3B).** No se incluido: requiere decidir si cabe en el presupuesto $0 y un entorno aislado; queda fuera de esta fase.
4. **Cambios de apoyo.** `npm test` ejecuta las dos suites (`test:workers` y `test:a11y`); `legal.ts` y `reports.ts` exportan renderers puros (`renderLegalPage`, `renderTermsPage`, `renderPrivacyPage`, `renderRefundPolicyPage`, `renderPublicReport`) sin cambiar el HTML; `test/performance.test.ts` fija timeouts de 30 s para evitar falsos fallos por carga paralela sin tocar los umbrales de latencia.
5. **Verificación (actualizada tras la rectificación de fases 1–2):** `npm test`: 21 archivos, 242 tests en verde (19 archivos/232 en Workers + 2 archivos/10 en Node: axe y contrato); `npm run typecheck`, `npm run lint`, `npm run format:check` y dry-runs de ambos Workers en verde. Huecos cerrados en `test/e2e-flows.test.ts` (`E2E-03..08`) y `test/rate-limit.test.ts` (`RL-07`).

### Dependencias añadidas (solo desarrollo)

- `axe-core`: motor de reglas de accesibilidad WCAG.
- `jsdom` y `@types/jsdom`: DOM simulado en Node para ejecutar axe fuera de Workers (`happy-dom` se probó y falla en el runtime de Workers).

## Fase 2 — Robustez y seguridad de código (completada)

1. **Rate limiting distribuido (PR-3C).** `migrations/0006_rate_limits.sql` + `src/modules/shared/rate-limit.ts`: contador atómico en D1 por ventana fija y clave `scope:` + SHA-256 (nunca IP ni user id en claro); límites waitlist 10/10 min por IP, login 20/10 min por IP, órdenes 8/10 min por usuario y API v1 60/min por usuario; respuestas `429` con `Retry-After` y headers `RateLimit-*`; limpieza de buckets vencidos en cada tick (`cleanupRateLimits`); tests `RL-01..07` en `test/rate-limit.test.ts` (incluye `RL-07` de usuarios legítimos añadido en la rectificación). El limitador del login admin sigue en memoria. Commit `9d3a60a`.
2. **Keyring de PayGate (PR-3D).** `verifyPayGateSignatureWithKeyring` acepta la clave vigente (`PAYGATE_PUBLIC_KEY`, `PAYGATE_PUBLIC_KEY_ID`) y la anterior opcional (`PAYGATE_PUBLIC_KEY_PREVIOUS`, `PAYGATE_PUBLIC_KEY_ID_PREVIOUS`); configuración incompleta, duplicada o malformada falla cerrado (503) y `kid` desconocido devuelve 403; tests `PGKEY-01..03` en `test/billing.test.ts`. Commit `8d697a4`.
3. **Reintentos de webhook configurables (PR-3A).** `migrations/0007_webhook_retry_settings.sql` añade `monitors.webhook_max_attempts` (1–3, default 3) y `monitors.webhook_retry_base_seconds` (10–3600 s, default 60); `webhookRetryDelayMs` aplica `base × 2^(intento-1)` con jitter determinista [0.5, 1.0] derivado del `event_id` y tope de 6 h; formulario web, API y validación actualizados; tests `RT-01..05` en `test/webhook-retry.test.ts`. Commit `5206616`.
4. **Verificación y despliegue.** `npm test`: 21 archivos, 242 tests en verde (19 archivos/232 en Workers + 2 archivos/10 en Node: axe y contrato); typecheck, lint, format:check y dry-runs de ambos Workers en verde. Migraciones `0006`/`0007` aplicadas en D1 remota tras backup `backups/alertlark-pre-0006-20261225T133331Z.sql`; push y deploy en `master` el 2026-12-25.

## Fase 3 — Calidad y operación como código (completada)

1. **Test de contrato ruta↔documentación (ROUTE-01).** `blueprint/MODULES.md` incluye la sección “Contrato de rutas HTTP” con las 77 rutas exactas (`Método | Ruta | Módulo`); `test/route-contract.test.ts` importa `createApp()` y compara `app.routes` (sin middleware `ALL`) contra esa tabla en ambos sentidos. Corre en la suite Node (`vitest.a11y.config.ts`) y falla si se añade, elimina o renombra una ruta sin actualizar la documentación.
2. **Script de drill de restore D1 (PR-3E).** `scripts/d1-restore-drill.sh` toma el export más reciente de `backups/` (o el indicado), lo restaura en un D1 local temporal con `wrangler d1 execute --local --persist-to`, compara 17 conteos de tabla y 6 hashes SHA-256 (`users`, `monitors`, `orders`, `snapshots`, `evidence_reports`, `waitlist`) contra el export cargado en SQLite en memoria, e imprime tiempos. Rechaza `--remote` y no contacta Cloudflare. Ejecutado con `backups/alertlark-pre-0006-20261225T133331Z.sql`: `RESULT: OK (17 tables and 6 critical hashes match)`, restore ~10,5 s, total ~16,9 s.
3. **Script de rollback de Worker.** `scripts/worker-rollback.sh` lista deployments y comprueba `/health` en modo lectura (verificado: `/health` 200). El rollback real solo se ejecuta con `--rollback <version-id>` explícito y queda como decisión del fundador; `--config paygate-worker/wrangler.toml` cubre el proxy.
4. **Endurecer CI.** `.github/workflows/ci.yml` añade el gate explícito `npm audit --omit=dev --audit-level=high` y la validación de sintaxis de los scripts (`bash -n` y `node --check`) además de lint, format, typecheck, `npm test` (Workers + axe + contrato) y dry-runs de ambos Workers.
5. **Navegación con Lightpanda 1.0.8.** `scripts/lightpanda-nav-check.sh` verifica con `lightpanda fetch --json --dump html --fail-on-http-error` 10/10 rutas públicas en producción (`/`, `/sample-report`, `/terms`, `/privacy`, `/refund-policy`, `/admin`, `/health`, `/assets/app.css`, `/assets/app.js`, `/favicon.svg`) y 9/9 rutas autenticadas locales (dashboard, nuevo monitor, detalle de monitor, reportes, billing, playbooks, settings, admin y reporte público). `scripts/lightpanda-click-nav.mjs` usa el servidor CDP de Lightpanda (`lightpanda serve`) y `Target.attachToTarget` para pulsar enlaces y el formulario de logout con clics reales: 8 pasos públicos en producción y 13 pasos autenticados en local, con 0 fallos. Se comprobó además `/auth/github` → 302 a `github.com/login/oauth/authorize` con `redirect_uri` correcta y `/app`, `/app/settings` sin sesión → 302 a `/`.
6. **Rectificación de fases 1–2.** `test/e2e-flows.test.ts` añade `E2E-03` (login OAuth y logout), `E2E-04` (edición, pausa, reanudación y borrado de monitor), `E2E-05` (Noise Guard con preview e ignore sin `change.detected`), `E2E-06` (ciclo de API key en settings), `E2E-07` (login y diagnóstico admin) y `E2E-08` (orden + callback PayGate firmado); `test/rate-limit.test.ts` añade `RL-07` (usuarios legítimos dentro del límite y aislamiento por IP/usuario, con prefijado directo del bucket para evitar flancos de ventana fija).
7. **Verificación final.** `npm test`: 21 archivos, 242 tests en verde (19/232 Workers + 2/10 Node); lint, format:check, typecheck, `npm audit --omit=dev --audit-level=high` (0 vulnerabilidades), dry-runs de ambos Workers y scripts (`bash -n` / `node --check`) en verde. Commit, push, CI y deploy en `master` el 2026-12-25.

## Fuera de alcance

P9 (validación de Fase 0), P10 (legal/fiscal), P11 (pago real de prueba), onboarding de 5 beta, login OAuth real, revisión de teclado/impresión, FR-11–FR-14 y conectores.

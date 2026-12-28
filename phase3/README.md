# Fase 3 — Calidad y endurecimiento

> Documentado el 2026-12-24; actualizado el 2026-12-25 tras la remediación. Esta fase cierra huecos de seguridad, fiabilidad, integridad de evidencia y observabilidad antes de abrir el registro público (Fase 4). La remediación P1–P8 está completada y el código P3–P7 (`fa0d6ee`) fue desplegado el 2026-12-25; la prueba real de rollback/restore (P13) sigue pendiente.

## Alcance implementado

| Área                              | Implementación                                                                                                                                                                                                                                                                                                                                              | Pruebas                                                                                       |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| SSRF de URLs objetivo y webhooks  | `validatePublicUrl` rechaza esquemas no HTTP(S), credenciales, `localhost`, sufijos internos, IPv4/IPv6 privadas/reservadas (incluidas formas decimales, octales, hex y IPv4-mapped). Cada redirección se valida con `redirect: 'manual'` y máximo de saltos. El envío de webhooks revalida la URL y no sigue redirecciones.                                | `test/hardening.test.ts` (`SSRF-01`, `SSRF-02`)                                               |
| Noise Guard adversarial           | Reglas por línea real (la extracción conserva límites de bloques HTML), validación anti-ReDoS ampliada (cuantificadores anidados, alternancia cuantificada, wildcards repetidos, lookarounds, backreferences, límites de repetición), fallo de regla aislado y fallback al texto sin filtrar si una regla amplia elimina todo.                              | `test/noise-guard.test.ts`, `test/hardening.test.ts` (`REDOS-01`, `LIMIT-01`)                 |
| Integridad de evidencia           | Snapshots y campos núcleo de eventos son inmutables mediante triggers de D1 (`0004_phase3_integrity.sql`); el contenido de Evidence Reports no puede modificarse por UPDATE; `/r/:token` sirve payload congelado sin PII con `no-store`, `noindex` y `no-referrer`.                                                                                         | `test/hardening.test.ts` (`EVID-01`), `test/evidence.test.ts`                                 |
| Observabilidad                    | Logs JSON estructurados con `request_id`, método, ruta redactada, estado y `duration_ms`; redacción recursiva de tokens, cookies, emails, secretos y contenido; `/r/:token` se registra como `/r/[redacted]`.                                                                                                                                               | `test/hardening.test.ts` (`LOG-01` y prueba de request id)                                    |
| Webhooks                          | Backoff exponencial con jitter determinista configurable por monitor (`webhook_max_attempts` 1–3, `webhook_retry_base_seconds` 10–3600 s, default 60 s, tope 6 h), estado final `delivered`/`failed`, replay con `event_id` preservado, rotación con gracia de 24 h, limpieza del secreto anterior al vencer la gracia y revalidación de URL en cada envío. | `test/checker.test.ts`, `test/webhook-dx.test.ts`, `test/webhook-retry.test.ts` (`RT-01..05`) |
| Backups y CI                      | Workflow en rama `master`; export D1 antes de cada deploy y export semanal programado como artefacto de GitHub Actions.                                                                                                                                                                                                                                     | `.github/workflows/ci.yml`                                                                    |
| Respuesta a incidentes y rollback | Runbooks en `phase3/incident-response.md` y `phase3/rollback.md`.                                                                                                                                                                                                                                                                                           | Revisión operativa                                                                            |
| Aislamiento y carga               | Un monitor que falla no detiene el lote; prueba de fallo aislado y medición de latencia de endpoints.                                                                                                                                                                                                                                                       | `test/checker.test.ts` (`CHECK-01`), `test/performance.test.ts`                               |
| Accesibilidad automática          | Suite axe-core en Node/jsdom sobre landing, sample report, dashboard, reporte público, términos, privacidad, reembolsos y página de auth; falla con violaciones `critical`/`serious`; `color-contrast` desactivado por falta de layout en jsdom (se verifica en navegador real, P12).                                                                       | `test/a11y/pages.test.ts` (`NFR-4`), `test/e2e-flows.test.ts` (`E2E-01..08`)                  |
| Contrato y operación              | `ROUTE-01` compara las 77 rutas de `src/app.ts` con `blueprint/MODULES.md`; `scripts/d1-restore-drill.sh` simula restore local (17 tablas y 6 hashes SHA-256); `scripts/worker-rollback.sh` lista deployments y comprueba `/health`; Lightpanda 1.0.8 verifica navegación pública, autenticada y con clics.                                                 | `test/route-contract.test.ts`, scripts `scripts/*`, verificación del 2026-12-25               |

## Migración nueva

`migrations/0004_phase3_integrity.sql` añade solo triggers de integridad (no cambia tablas ni datos) y ya fue aplicada en D1 remota el 2026-12-24 tras backup; `0005_automatic_billing.sql`, `0006_rate_limits.sql` y `0007_webhook_retry_settings.sql` se aplicaron el 2026-12-25 tras backup. Para futuras migraciones el procedimiento es:

```bash
mkdir -p backups
npx wrangler d1 export alertlark-db --remote --output "backups/alertlark-pre-0004-$(date -u +%Y%m%dT%H%M%SZ).sql"
npx wrangler d1 migrations apply alertlark-db --remote
```

## Verificación (2026-12-25)

| Comando                                              | Resultado                                                                                                                   |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `npm run typecheck`                                  | Pasa (exit 0)                                                                                                               |
| `npm run lint`                                       | Pasa (exit 0)                                                                                                               |
| `npm run format:check`                               | Pasa (exit 0)                                                                                                               |
| `npm test`                                           | Pasa: 21 archivos, 242 tests al cierre de Fase 3 (19/232 Workers + 2/10 Node); suite actual 31 archivos/301 tests, 0 fallos |
| `npx wrangler deploy --dry-run`                      | Pasa (exit 0)                                                                                                               |
| `cd paygate-worker && npx wrangler deploy --dry-run` | Pasa (exit 0)                                                                                                               |

## Revisión contra `blueprint/SECURITY.md`

- SSRF en URL objetivo y webhooks, redirects manuales máximo 3, 1 MB de respuesta máxima y 200 KB de texto extraído: cubierto y probado.
- Reglas Noise Guard: máximo 20 activas, validación anti-ReDoS ampliada, fallo de regla aislado, fallback si se filtra todo y prueba de 200 KB.
- Evidencia: triggers de inmutabilidad (`0004`), token hasheado, headers `no-store`/`noindex`/`no-referrer`, ausencia de PII y monitores pausados incluidos en reportes.
- Logs: JSON con `request_id`, ruta redactada y latencia; redacción de tokens, cookies, emails y secretos.
- Webhooks: HMAC, reintentos con backoff exponencial y jitter configurables por monitor (tope 3 intentos, base default 60 s, tope 6 h), estado final, replay, rotación con gracia y revalidación de URL sin redirects.
- Operación: runbooks de incidente y rollback, backup D1 pre-deploy y export semanal en CI, rama `master`.
- Hallazgos abiertos: ninguno crítico en código local; la prueba real de rollback y la publicación legal definitiva quedan como tareas operativas pendientes.

## Pendiente operativo

- Rollback real de Worker y restore de producción (P13): el drill local de restore (`scripts/d1-restore-drill.sh`) pasó con 17 tablas y 6 hashes críticos OK, y `scripts/worker-rollback.sh` verifica deployments y `/health` en modo lectura; ejecutar rollback/restore real queda como decisión explícita del fundador y debe registrarse en `phase3/rollback.md`.
- Revisión legal/fiscal final de `/terms`, `/privacy` y `/refund-policy` (P10) y checklist operativo.
- Completar un pago real de prueba y confirmar la activación automática por callback firmado (P11/`#1`). `PAYMENTS_ENABLED=true` ya fue activado por decisión explícita del fundador el 2026-12-25; el pago real de prueba y la revisión legal/fiscal siguen pendientes de evidencia.
- Confirmar en la OAuth App de GitHub la callback URL `https://alertlark.relvidra.workers.dev/auth/github/callback` (el Worker ya emite esa `redirect_uri`) y ejecutar el QA de navegador real, contraste, OAuth y onboarding beta (P12). La parte automática de axe y el smoke E2E HTTP ya están cubiertos por `test/a11y/pages.test.ts` y `test/e2e-flows.test.ts` (Fase 1 del plan de corrección de código, 2026-12-25).
- Validación humana de Fase 0 (P9): **diferida** por decisión del fundador (2026-12-27) con trigger aprobado el 2026-12-28 (agente/conectores + C6–C18 mínimamente listos y siempre antes del registro público/escalado); el tracker y el registro de entrevistas siguen vacíos y no se marca como completada.
- Secretos de GitHub Actions y de Worker verificados el 2026-12-25; P3–P7 (`fa0d6ee`) desplegados el 2026-12-25.
- Fase 3 del plan de corrección de código completada el 2026-12-25: contrato ruta↔docs (`ROUTE-01`), `scripts/d1-restore-drill.sh` (PR-3E, drill local OK), `scripts/worker-rollback.sh`, CI con `npm audit --omit=dev --audit-level=high` y verificación de navegación con Lightpanda 1.0.8 (`scripts/lightpanda-nav-check.sh` y `scripts/lightpanda-click-nav.mjs`). La revisión visual de contraste/teclado en navegador real sigue en P12.
- `test/route-contract.test.ts` (`ROUTE-01`) mantiene sincronizadas las rutas de `src/app.ts` y la tabla “Contrato de rutas HTTP” de `blueprint/MODULES.md` (77 rutas).

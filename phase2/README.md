# Fase 2 — Estado, verificación y pendientes

> Documentado el 2026-12-24. Fase 2 está implementada y probada en local; el despliegue y la migración `0004` están pendientes de ejecución. La Fase 0 sigue activa en paralelo (outreach, entrevistas, samples, pago real y decisión).

## Resumen

| Feature / bloque     | Tests principales                        | Qué cubre                                                                                                                                                                                                                                                                                                                          |
| -------------------- | ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `phase2-noise-guard` | `test/noise-guard.test.ts` (`NG-01..12`) | Reglas `ignore_line_contains` / `ignore_regex` por monitor (máx. 20 activas), validación anti-ReDoS, preview, “Ignore this change”, recálculo de baseline sin `change.detected`, aplicación por línea real en checker y UI.                                                                                                        |
| `phase2-feedback`    | `test/feedback.test.ts` (`FB-01..06`)    | Feedback `useful`/`noise` por evento con upsert, propiedad por usuario, persistencia y métricas por monitor en dashboard.                                                                                                                                                                                                          |
| `phase2-evidence`    | `test/evidence.test.ts` (`ER-01..12`)    | Evidence Report congelado, token de 256 bits (solo hash), `/r/:token` sin login, expiración/revocación, headers `noindex/no-store/no-referrer`, sin PII, cuota Starter 10/Pro 50 por mes, Free sin links, payload con cobertura/cambios/salud/ruido/webhooks, mensaje de valor con 0 cambios e inclusión de monitores pausados.    |
| `phase2-billing`     | `test/billing.test.ts` (`BILL-01..15`)   | Billing manual con PayGate.to: creación de orden, link hospedado, callback firmado con RSA que solo marca `callback_received`, activación admin con verificación de `tx_hash` (nunca automática), expiración de plan a 30 días, pausa de monitores sobrantes, revocación de links y purga diaria que preserva el baseline vigente. |
| Legal y cuenta       | `test/account-settings.test.ts`          | `/terms`, `/privacy`, `/refund-policy`; `/app/settings` para API keys/plan/eliminación; eliminación suave con revocación de sesiones, API keys y reportes, purga de monitores/datos y conservación de órdenes y auditoría mínima.                                                                                                  |
| Admin                | `test/admin.test.ts` (`ADMIN-*`)         | `/admin` con cookie y token separados, rate limit de login, acciones auditadas, diagnóstico de monitores degradados/overdue, candidatos atascados, eventos fallidos, reportes activos y purgas/eliminaciones recientes.                                                                                                            |
| Playbooks            | `test/playbooks.test.ts` (`PB-01..03`)   | FR-19: 4 plantillas (Pricing Page, Terms/Policy, Client Critical Pages, Docs/Changelog), edición con prefill, checklist, reglas sugeridas y límites por plan.                                                                                                                                                                      |
| Landing y muestra    | `test/landing.test.ts`                   | Landing actualizada con lenguaje de beta privada, CTAs de GitHub, features/precios honestos, footer legal y email de soporte; sample de Evidence Report actualizado.                                                                                                                                                               |

Total actual: **15 archivos, 181 tests en verde** (incluye landing de Fase 0, Fase 1, Fase 2 y endurecimiento de Fase 3).

## Rutas disponibles

- Web: `GET/POST /app/reports`, `POST /app/reports/:id/revoke`, `POST /app/reports/:id/regenerate`, `GET /r/:token`; `GET /app/billing`, `POST /app/billing`; `GET/POST /app/settings` (API keys y eliminación de cuenta); `GET /app/playbooks`; `GET /terms`, `GET /privacy`, `GET /refund-policy`.
- API: `GET/POST /api/v1/reports`, `POST /api/v1/reports/:id/revoke`, `POST /api/v1/reports/:id/regenerate`; `GET/POST /api/v1/orders`; reglas en `GET/POST /api/v1/monitors/:id/rules`, `PATCH/DELETE /api/v1/monitors/:id/rules/:ruleId`, `POST /api/v1/monitors/:id/rules/preview`, `POST /api/v1/monitors/:id/ignore`; feedback en `POST /api/v1/events/:id/feedback`.
- PayGate: `POST /billing/paygate/callback` (solo verifica firma RSA y marca `callback_received`; no activa planes).
- Admin: `GET /admin`, `POST /admin/login`, `POST /admin/orders/:id/activate`, y equivalentes `POST /api/v1/admin/orders/:id/activate` con `X-Admin-Token`.

## Pagos y flags

- `PAYMENTS_ENABLED=false` por defecto. La pantalla de billing queda deshabilitada hasta publicar las páginas legales y completar un pago real de prueba de $5–$10 con PayGate.to.
- Variables canónicas de PayGate: `PAYGATE_API_ENDPOINT`, `PAYGATE_CHECKOUT_DOMAIN`, `PAYGATE_WALLET_ADDRESS`, `PAYGATE_PUBLIC_KEY` (se conservan alias en `Env`).
- El callback exige `X-PayGate-Signature` (RSA-2048 SHA-256 PKCS#1 v1.5) y `X-PayGate-Key-Id: v1` sobre la URL de callback registrada + query exacta; si falla, responde 403 (fail closed).
- La activación de plan es siempre manual por admin, valida `tx_hash` (`0x` + 64 hex), comprueba la orden y registra auditoría; una segunda activación se rechaza.

## Migraciones

`migrations/0003_phase1_schema.sql` incluye todas las tablas de Fase 2. Para Fase 3 se añade `migrations/0004_phase3_integrity.sql` (solo triggers de inmutabilidad). Pendiente aplicar `0004` en D1 remota tras el backup previo.

## Verificación ejecutada (2026-12-24)

| Comando                         | Resultado                    |
| ------------------------------- | ---------------------------- |
| `npm run typecheck`             | Pasa (exit 0)                |
| `npm run lint`                  | Pasa (exit 0)                |
| `npm run format:check`          | Pasa (exit 0)                |
| `npm test`                      | Pasa: 15 archivos, 181 tests |
| `npx wrangler deploy --dry-run` | Pasa (exit 0)                |

## Pendiente en Fase 2 / bloqueos operativos

- Subir secretos de Worker que falten (`ADMIN_TOKEN`, configuración PayGate) sin imprimir valores.
- Configurar `PAYGATE_CHECKOUT_DOMAIN` y confirmar la URL de callback de la OAuth App de GitHub.
- Completar un pago real de prueba de $5–$10 y una activación manual real; solo entonces evaluar `PAYMENTS_ENABLED=true`.
- Onboarding manual de 5 usuarios beta y revisión de accesibilidad en navegador real (axe sin violaciones críticas).
- Secrets de GitHub Actions (`CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`) para el job `deploy`.

## No verificado en navegador real

- Flujo completo de login OAuth contra GitHub en producción (requiere callback URL registrada y email en `BETA_ALLOWLIST`).
- Walk visual de `/app`, `/app/reports`, `/r/:token`, `/admin`, `/app/settings` y `/app/playbooks`.
- Pago real con tarjeta a través de PayGate.to.

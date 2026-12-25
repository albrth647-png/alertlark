# Fase 2 — Estado, verificación y pendientes

> Documentado el 2026-12-25. Fase 2 está implementada y probada en local; el billing automático de PayGate, el Worker proxy de checkout y la migración `0005` están pendientes de despliegue/aplicación remota. La Fase 0 sigue activa en paralelo (outreach, entrevistas, samples, pago real y decisión).

## Resumen

| Feature / bloque     | Tests principales                        | Qué cubre                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| -------------------- | ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `phase2-noise-guard` | `test/noise-guard.test.ts` (`NG-01..12`) | Reglas `ignore_line_contains` / `ignore_regex` por monitor (máx. 20 activas), validación anti-ReDoS, preview, “Ignore this change”, recálculo de baseline sin `change.detected`, aplicación por línea real en checker y UI.                                                                                                                                                                                                                                                                                                                                                                        |
| `phase2-feedback`    | `test/feedback.test.ts` (`FB-01..06`)    | Feedback `useful`/`noise` por evento con upsert, propiedad por usuario, persistencia y métricas por monitor en dashboard.                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `phase2-evidence`    | `test/evidence.test.ts` (`ER-01..12`)    | Evidence Report congelado, token de 256 bits (solo hash), `/r/:token` sin login, expiración/revocación, headers `noindex/no-store/no-referrer`, sin PII, cuota Starter 10/Pro 50 por mes, Free sin links, payload con cobertura/cambios/salud/ruido/webhooks, mensaje de valor con 0 cambios e inclusión de monitores pausados.                                                                                                                                                                                                                                                                    |
| `phase2-billing`     | `test/billing.test.ts` (`BILL-01..21`)   | Billing automático con PayGate.to: creación de orden con `address_in`/`ipn_token`, checkout hospedado, callback GET firmado (RSA-2048 SHA-256 PKCS#1 v1.5 sobre URL registrada + query exacta), validación de firma/`address_in`/moneda/`txid_in`/monto con tolerancia de liquidación con tarjeta del 60%, activación y renovación/extensión automática por 30 días, idempotencia, rechazo de tx reutilizada (`tx_hash` único global), reconciliación de respaldo limitada, expiración de plan, pausa de monitores sobrantes, revocación de links y purga diaria que preserva el baseline vigente. |
| Legal y cuenta       | `test/account-settings.test.ts`          | `/terms`, `/privacy`, `/refund-policy`; `/app/settings` para API keys/plan/eliminación; eliminación suave con revocación de sesiones, API keys y reportes, purga de monitores/datos y conservación de órdenes y auditoría mínima.                                                                                                                                                                                                                                                                                                                                                                  |
| Admin                | `test/admin.test.ts` (`ADMIN-*`)         | `/admin` con cookie y token separados, rate limit de login, diagnóstico de monitores degradados/overdue, candidatos atascados, eventos fallidos, reportes activos, purgas/eliminaciones recientes y órdenes con prueba de callback en modo solo lectura (sin activación manual).                                                                                                                                                                                                                                                                                                                   |
| Playbooks            | `test/playbooks.test.ts` (`PB-01..03`)   | FR-19: 4 plantillas (Pricing Page, Terms/Policy, Client Critical Pages, Docs/Changelog), edición con prefill, checklist, reglas sugeridas y límites por plan.                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Landing y muestra    | `test/landing.test.ts`                   | Landing actualizada con lenguaje de beta privada, CTAs de GitHub, features/precios honestos, footer legal y email de soporte; sample de Evidence Report actualizado.                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Checkout proxy       | `test/paygate-worker.test.ts`            | Worker `alertlark-paygate` que expone el checkout hospedado en `alertlark-paygate.relvidra.workers.dev`, reenvía al endpoint dedicado de PayGate preservando query cruda, fuerza `domain` del checkout, reenvía `PGTO-IPCountry` y oculta errores upstream.                                                                                                                                                                                                                                                                                                                                        |

Total actual: **16 archivos, 189 tests en verde** (incluye landing de Fase 0, Fase 1, Fase 2, endurecimiento de Fase 3 y proxy de checkout).

## Rutas disponibles

- Web: `GET/POST /app/reports`, `POST /app/reports/:id/revoke`, `POST /app/reports/:id/regenerate`, `GET /r/:token`; `GET /app/billing`, `POST /app/billing`; `GET/POST /app/settings` (API keys y eliminación de cuenta); `GET /app/playbooks`; `GET /terms`, `GET /privacy`, `GET /refund-policy`.
- API: `GET/POST /api/v1/reports`, `POST /api/v1/reports/:id/revoke`, `POST /api/v1/reports/:id/regenerate`; `GET /api/v1/orders`; reglas en `GET/POST /api/v1/monitors/:id/rules`, `PATCH/DELETE /api/v1/monitors/:id/rules/:ruleId`, `POST /api/v1/monitors/:id/rules/preview`, `POST /api/v1/monitors/:id/ignore`; feedback en `POST /api/v1/events/:id/feedback`.
- PayGate: `GET /billing/paygate/callback` (verifica firma RSA fail-closed y activa/extiende el plan automáticamente; idempotente; nunca requiere admin).
- Admin: `GET /admin`, `GET/POST /admin/login`, `POST /admin/logout` (solo lectura; no existen rutas de activación manual).

## Pagos y flags

- `PAYMENTS_ENABLED=false` por defecto. La pantalla de billing queda deshabilitada hasta publicar las páginas legales y completar un pago real de prueba de $5–$10 con PayGate.to.
- Variables canónicas de PayGate: `PAYGATE_API_ENDPOINT`, `PAYGATE_CHECKOUT_DOMAIN`, `PAYGATE_WALLET_ADDRESS`, `PAYGATE_PUBLIC_KEY` (y `PAYGATE_PUBLIC_KEY_ID`, default `v1`). El Worker proxy necesita `PAYGATE_API_ENDPOINT` como secreto y `PAYGATE_CHECKOUT_DOMAIN` como var.
- Checkout: `GET {endpoint}/control/wallet.php?address={wallet}&callback={callback}` devuelve `address_in`, `polygon_address_in` e `ipn_token`; el link hospedado es `{checkoutDomain}/pay.php?address={address_in}&amount=...&email=...&currency=USD&domain={checkoutHost}`. El checkout no se incrusta en iframe.
- Callback: GET con `order_id` propio + campos oficiales (`value_coin`, `coin`, `txid_in`, `txid_out`, `address_in`, `value_forwarded_coin`, `address_out`). Exige `X-PayGate-Signature` (RSA-2048 SHA-256 PKCS#1 v1.5) y `X-PayGate-Key-Id` sobre la URL registrada + query exacta; si falla, responde 403. Responde `ok` 200 para callbacks válidos (incluidos repetidos) y reintentos del proveedor.
- Monto: los pagos con tarjeta llegan en USDC tras la comisión del proveedor; siguiendo el SDK/plugins oficiales de PayGate, se acepta `value_coin >= 60%` del total USD de la orden y se rechazan déficits mayores (`amount_mismatch`).
- Suscripción: PayGate.to no ofrece cobro recurrente con tarjeta guardada. Cada pago confirmado activa o extiende 30 días desde `max(now, plan_expires_at)`; si un usuario Pro compra Starter mientras Pro está activo, conserva Pro y suma 30 días. Al vencer sin nuevo pago, el scheduler lo baja a Free, pausa monitores sobrantes y revoca links activos.
- `tx_hash` es único global (índice parcial `0005`): una transacción no puede activar dos órdenes. Los callbacks repetidos no duplican activación ni auditoría.
- Reconciliación de respaldo: el scheduler consulta `GET {endpoint}/control/payment-status.php?ipn_token=...` solo para órdenes pendientes con edad mínima de 2 min, espaciado de 10 min, máximo 8 intentos y 2 comprobaciones por tick. El callback firmado sigue siendo la fuente principal, tal como advierte la documentación oficial.

## Migraciones

`migrations/0003_phase1_schema.sql` incluye todas las tablas de Fase 2. `migrations/0004_phase3_integrity.sql` añade triggers de inmutabilidad (aplicada en D1 remota el 2026-12-24). `migrations/0005_automatic_billing.sql` añade `orders.ipn_token`, `reconcile_attempts`, `last_reconciled_at` y el índice único parcial de `tx_hash`; pendiente de aplicar en D1 remota tras backup.

## Verificación ejecutada (2026-12-25)

| Comando                                              | Resultado                    |
| ---------------------------------------------------- | ---------------------------- |
| `npm run typecheck`                                  | Pasa (exit 0)                |
| `npm run lint`                                       | Pasa (exit 0)                |
| `npm run format:check`                               | Pasa (exit 0)                |
| `npm test`                                           | Pasa: 16 archivos, 189 tests |
| `npx wrangler deploy --dry-run`                      | Pasa (exit 0)                |
| `cd paygate-worker && npx wrangler deploy --dry-run` | Pasa (exit 0)                |

## Pendiente en Fase 2 / bloqueos operativos

- Aplicar `0005_automatic_billing.sql` en D1 remota tras backup y desplegar el Worker principal con `PAYMENTS_ENABLED=false`.
- Subir `PAYGATE_API_ENDPOINT` al Worker `alertlark-paygate` y desplegarlo.
- Completar un pago real de prueba de $5–$10 y confirmar activación automática end-to-end; solo entonces evaluar `PAYMENTS_ENABLED=true`.
- Confirmar en GitHub OAuth App la callback URL `https://alertlark.relvidra.workers.dev/auth/github/callback`; el Worker ya redirige con esa `redirect_uri`. Secretos de GitHub Actions (`CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`) verificados en el repo `albrth647-png/alertlark`; `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` y `BETA_ALLOWLIST` verificados en `.env` y en Worker Secrets.
- Onboarding manual de 5 usuarios beta y revisión de accesibilidad en navegador real (axe sin violaciones críticas).
- Revisión legal final y entidad/jurisdicción antes de habilitar cobros.

## No verificado en navegador real

- Flujo completo de login OAuth contra GitHub en producción (requiere callback URL registrada y email en `BETA_ALLOWLIST`).
- Walk visual de `/app`, `/app/reports`, `/r/:token`, `/admin`, `/app/settings` y `/app/playbooks`.
- Pago real con tarjeta a través de PayGate.to y callback firmado en producción.

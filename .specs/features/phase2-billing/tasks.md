# Phase 2 Billing Tasks

**Approved**: 2026-12-24 - user: "adelante hacerlo todo pendiente de fase 2 y cargar las skills"
**Updated**: 2026-12-25 - alcance real: billing automático con PayGate.to y admin de solo lectura, sin activación manual

**Slice gate**: `npm run typecheck; npm run lint; npm run format:check`
**Run all**: `npx vitest run test/billing.test.ts --reporter=verbose`
**Build**: `npm run typecheck; npm run lint; npm run format:check; npm test`

## Scope decision

El 2026-12-25 el fundador exigió que la activación y renovación del plan fueran automáticas desde el callback firmado de PayGate.to, sin intervención manual. Se eliminaron las rutas, UI y API de activación manual; `/admin` quedó como diagnóstico de solo lectura. El checkout se publica con un Worker proxy (`alertlark-paygate`) y cada pago activa o extiende 30 días; no hay cobro recurrente con tarjeta guardada.

## Slices

- [x] **S1** Billing service automático: órdenes, checkout hospedado vía endpoint dedicado, callback GET firmado RSA-2048 SHA-256 PKCS#1 v1.5 fail-closed, validaciones de `address_in`/moneda/`txid_in`/monto con tolerancia de liquidación del 60% para tarjeta, `tx_hash` único global, activación/extensión automática de 30 días, idempotencia, expiración con vuelta a Free y pausa de monitores sobrantes/revocación de reportes, purga diaria que conserva el baseline vigente y reconciliación de respaldo limitada con `payment-status.php` - BILL-01..21
  Where: `src/modules/billing/service.ts`, `src/modules/billing/paygate.ts`, `src/modules/billing/reconcile.ts`
- [x] **S2** Web/API de billing y callback: `/app/billing`, `/api/v1/orders`, `GET /billing/paygate/callback`; sin activación manual y sin guardar datos de tarjeta - BILL-01..05, BILL-11..21
  Where: `src/modules/web/billing.ts`, `src/modules/api/billing.ts`, `src/app.ts`
- [x] **S3** Worker proxy de checkout y migración de billing automático - BILL-02, BILL-18
  Where: `paygate-worker/`, `migrations/0005_automatic_billing.sql`, `test/paygate-worker.test.ts`
- [x] **S4** Admin solo lectura y scheduler de expiración/reconciliación/purga - BILL-06..08, ADMIN-*
  Where: `src/modules/web/admin.ts`, `src/modules/checker/index.ts` (`runScheduledTick` llama a `expirePlans`, `reconcilePendingOrders` y `purgeExpiredData`)
- [x] **S5** Playbooks de arranque e integración web - BILL-09, PB-01..03
  Where: `src/modules/web/playbooks.ts`, `test/playbooks.test.ts`

## Verification and handoff

- **Settled mid-build:** activación y extensión automáticas desde callback firmado; `PAYMENTS_ENABLED=false` por defecto; admin de solo lectura sin rutas de activación manual; Worker proxy para checkout hospedado; `tx_hash` único global para evitar doble activación; tolerancia del 60% según docs oficiales de PayGate; renovación mediante pago nuevo de 30 días porque PayGate no ofrece cobro recurrente con tarjeta guardada; reconciliación de respaldo limitada y espaciada.
- **Dispatched:** P1–P8 de la remediación completados; `0005_automatic_billing.sql` aplicada en D1 remota tras backup; Worker principal y `alertlark-paygate` desplegados. P9–P13 pendientes.
- **Walked:** 2026-12-25 — `test/billing.test.ts` (22 tests), `test/admin.test.ts` (6) y `test/paygate-worker.test.ts` (2) en verde; suite completa **16 archivos, 209 tests en verde**; typecheck, lint, format check y dry-runs de ambos Workers en verde; commit de P3–P7 `fa0d6ee` desplegado el 2026-12-25.
- **Not walked / pending:** pago real de prueba de $5–$10 con tarjeta y callback en producción (P11/`#1`), prueba controlada de expiración real, revisión legal/fiscal (P10) y onboarding beta/axe (P12). `PAYMENTS_ENABLED` sigue en `false` hasta cerrar esos bloqueos.

# Runbook — Reembolso y contracargo (AlertLark)

Fecha: 2027-01-01. Estado: documentado, pendiente de validación con pago real (P11).

## Reembolso

1. Solo con aprobación explícita del fundador.
2. Registrar la decisión en `orders` (campo de estado/audit) y notificar al cliente por webhook de soporte.
3. No hay cobro recurrente: cada renovación es un pago nuevo de 30 días. Un reembolso no reactiva el plan anterior.
4. Con `PAYMENTS_ENABLED=true`, el callback firmado RSA activa o extiende planes. Con `PAYMENTS_ENABLED=false`, checkout bloqueado, `reconcilePendingOrders` omitido y callback válido recibe 503 sin escrituras.
5. Conservar evidencia: callback firmado, `tx_hash` único, log de entrega.

## Contracargo

1. Conservar evidencia del callback firmado RSA, `tx_hash` único y log de entrega.
2. Escalar a PayGate con la documentación.
3. Mantener `/health` 200 y logs sin PII (sin email, tx hash, order id ni cookie).

## Verificación

- Revisar `test/payments-adversarial.test.ts` (F4-PAY-01..16) en verde.
- Confirmar que `PAYMENTS_ENABLED` esté en el valor esperado antes de cualquier acción.

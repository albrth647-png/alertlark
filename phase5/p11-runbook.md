# P11 — Runbook de operación y pago real de prueba

## 1. Operación diaria

- Verificar `/health` (debe ser 200, `db: ok`, `stale: false`).
- Revisar `consecutive_failures` y `last_error` en `/health` y `/admin`.
- Revisar entregas de webhook fallidas (`webhook_deliveries` con status `failed`).
- Revisar órdenes pendientes y reconciliación (`orders` con status `pending`).
- Confirmar que el Cron sigue activo en Cloudflare (trigger `* * * * *`).

Referencias: `docs/ops/cron-alert-runbook.md`, `docs/ops/slo.md`, `phase3/incident-response.md`,
`phase3/rollback.md`.

## 2. Kill switches (flags en wrangler.toml)

| Flag                       | Efecto                                                                                                                                                                         | Cuándo usar                        |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------- |
| `PAYMENTS_ENABLED`         | Bloquea creación de órdenes, omite reconciliación y bloquea callbacks firmados con 503 sin escrituras (AUD-16 corregido en `master` el 2026-12-30, pendiente de deploy manual) | Incidente de pagos o abuso         |
| `EVIDENCE_REPORTS_ENABLED` | Bloquea creación de reportes                                                                                                                                                   | Fuga o abuso de links              |
| `VERIFICATION_ENABLED`     | Confirma cambios sin re-chequeo                                                                                                                                                | Investigación de alertas falsas    |
| `CONNECTORS_ENABLED`       | Activa conectores                                                                                                                                                              | Solo beta cerrada (fundador)       |
| `AGENT_READER_ENABLED`     | Activa agente lector                                                                                                                                                           | Solo tras calibración y aprobación |

Procedimiento: cambiar flag → deploy → verificar `/health` 200.

> **Nota (auditoría Fase 4, 2026-12-30):** AUD-16 corregido en `master` el 2026-12-30:
> `PAYMENTS_ENABLED=false` bloquea también los callbacks firmados con 503 y sin escrituras.
> Mientras siga pendiente el deploy manual, en producción el flag aún no bloquea callbacks; para
> contener activaciones durante un incidente hasta ese deploy, retirar/rotar la clave pública de
> PayGate y verificar el estado de órdenes/planes.

## 3. Rotación de secretos

Ver `phase3/incident-response.md` §2. Resumen:

- `ADMIN_TOKEN`: generar nuevo valor, `wrangler secret put`, deploy.
- `GITHUB_CLIENT_SECRET`: rotar en GitHub OAuth App, subir, deploy.
- Sesiones: revocar todas con SQL sobre `sessions`.
- API keys: revocar con SQL sobre `api_keys`.
- Webhooks: rotar desde el dashboard (gracia 24 h).

## 4. Backup y restore

- Backup pre-migración y semanal: CI job `d1-backup` (domingos 03:00 UTC) + pre-deploy.
- Restore local: `scripts/d1-restore-drill.sh` (sin producción).
- Restore remoto: solo con autorización explícita y verificación previa en local/staging.
- Rollback Worker: `scripts/worker-rollback.sh` (lectura) o `--rollback <id>` (real, con aprobación).

## 5. Pago real de prueba (P11) — pendiente de aprobación explícita

**No ejecutar sin aprobación explícita del fundador.** Cuando se apruebe:

1. Crear una orden de prueba (Starter $19 o monto pequeño si PayGate lo permite).
2. Pagar con tarjeta de prueba/real en el checkout hospedado.
3. Verificar el callback GET firmado RSA (debe devolver 200 y activar la orden).
4. Verificar que el plan se activa automáticamente por 30 días (`plan_expires_at`).
5. Verificar idempotencia: repetir el callback no duplica ni extiende de más.
6. Verificar que una tx reutilizada se rechaza.
7. Verificar expiración: al vencer los 30 días, la cuenta vuelve a Free, se pausan
   monitores sobrantes y se revocan links activos.
8. Verificar recuperación: si el callback se pierde, la reconciliación automática
   activa la orden al consultar `payment-status.php`.
9. Registrar evidencia: order ID, tx_hash, fechas, capturas, resultado.

### Checklist de verificación

- [ ] Orden creada y estado `pending`.
- [ ] Pago confirmado por PayGate.
- [ ] Callback verificado (firma RSA válida).
- [ ] Plan activado con `plan_expires_at` = now + 30 días.
- [ ] Callback repetido es idempotente.
- [ ] tx_hash único (segundo uso rechazado).
- [ ] Reconciliación de respaldo funciona.
- [ ] Expiración y vuelta a Free verificadas.
- [ ] Recuperación documentada.
- [ ] Kill switch `PAYMENTS_ENABLED=false` bloquea también activación por callback (AUD-16 corregido en `master` el 2026-12-30; verificar en producción tras el deploy manual).

## 6. Incidentes

Seguir `phase3/incident-response.md` en orden: contención → rotación → rollback/restore →
notificación/cierre. Registrar cada acción con hora UTC y causa raíz en MEMORY.md.

## 7. Contactos

- Soporte: `sopothlark@gmail.com` (configurado en `wrangler.toml`).
- Cloudflare/GitHub: revisar alertas de cuenta y estado de deployments.
- UptimeRobot: monitor externo (configuración humana pendiente, ver `docs/ops/cron-alert-runbook.md`).

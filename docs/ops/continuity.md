# Continuidad y recuperación — AlertLark

Fecha: 2026-12-31. Estado: borrador para aprobación del fundador. No hay ensayo remoto ni valores aprobados todavía (AUD-43, AUD-44, AUD-50, AUD-51).

## RTO / RPO / BIA (propuestos, pendientes de aprobación)

- RPO (D1): ≤ 24 h. El backup pre-deploy y el backup semanal automático (cuando se active) cubren esta ventana.
- RTO (rollback Worker): ≤ 4 h. Usar `scripts/worker-rollback.sh --rollback <version-id>` con confirmación.
- RTO (restore D1): ≤ 8 h. Restore en base nueva o Time Travel aislado; verificar 39 tablas y 6 hashes críticos.
- BIA: D1 es el sistema crítico; el Worker es stateless salvo D1; PayGate es externo. Sin D1, no hay monitoreo ni alertas.

## Backups D1 y Backblaze B2

- Backup pre-deploy: `wrangler d1 export alertlark-db --remote --output <file>` con `umask 077`; subir a B2 privado con `scripts/b2-upload-backup.mjs`.
- Backup semanal: job `schedule` en CI (domingos). Requiere aprobación de revisor en environment `production` (AUD-44).
- Lifecycle B2: retención 90 días para backups pre-deploy, 30 días para semanales; verificar checksum SHA-256 al subir y al restaurar.
- Rotación de application key de B2: cada 90 días o tras incidente; guardar la nueva clave en GitHub Secrets y revocar la anterior.
- Restore: nunca ejecutar `d1 execute --file` sobre una base existente (PK duplicada en `d1_migrations`). Usar base nueva o Time Travel restore aislado, verificar tablas/hashes y medir tiempos.

## Rotación de secretos (matriz)

- GitHub OAuth secret, Cloudflare API token, PayGate RSA keys, B2 application key, connector token key, VAPID keys, Web Bot Auth keys.
- Rotación programada cada 90 días para claves de larga vida; inmediata tras fuga o salida de personal.
- Documentar cada rotación en `blueprint/MEMORY.md` y en el runbook de incidentes.

## Procedimiento de reembolso y contracargo (AUD-51)

- Reembolso: solo con aprobación del fundador; registrar en `orders` y notificar al cliente por webhook de soporte.
- Contracargo: conservar evidencia del callback firmado RSA, `tx_hash` único y log de entrega; escalar a PayGate con la documentación.
- Con `PAYMENTS_ENABLED=true`, el callback firmado activa o extiende planes. Con `PAYMENTS_ENABLED=false`, el checkout se oculta/bloquea, `reconcilePendingOrders` se omite y un callback firmado válido recibe **503 sin escrituras** (AUD-16 corregido y desplegado; ver `F4-PAY-11` en `test/payments-adversarial.test.ts`).

## Monitor externo y alerta (AUD-49)

- UptimeRobot free tier sobre `GET /health` cada 5 min; alerta al email del fundador.
- Configuración y verificación requieren aprobación explícita y red; fecha propuesta 2027-01-08.

## Bus factor y contacto de respaldo (AUD-52)

- Fundador único. Designar contacto de respaldo con acceso de solo lectura a Cloudflare/D1 y GitHub.
- Documentar credenciales de recuperación en bóveda cifrada (AES-256-GCM, Argon2id) con recovery code de 160 bits.

## Estado

Todos los valores anteriores son propuestos y pendientes de aprobación del fundador. No se ha ejecutado ningún ensayo remoto ni se ha configurado monitor externo. Ver `audit-remediation-plan-2026-12-30.md` para fechas y dueños.

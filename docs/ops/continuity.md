# Continuidad y recuperación — AlertLark

Fecha: 2026-12-31. Estado: borrador para aprobación del fundador. Ensayo remoto ejecutado el 2026-12-31 (export B2 por checksum, importación a `alertlark-restore-drill-20261231` en 6530 ms, 39 tablas y 6 hashes coincidentes; rollback real ejecutado y recuperado en Worker principal y PayGate; `/health` 200). Valores RTO/RPO/BIA aprobados el 2026-12-31.

## RTO / RPO / BIA (aprobados por el fundador el 2026-12-31)

- RPO (D1): ≤ 24 h. El backup pre-deploy y el backup semanal automático (cuando se active) cubren esta ventana.
- RTO (rollback Worker): ≤ 4 h. Usar `scripts/worker-rollback.sh --rollback <version-id>` con confirmación.
- RTO (restore D1): ≤ 8 h. Restore en base nueva o Time Travel aislado; verificar 39 tablas y 6 hashes críticos.
- BIA: D1 es el sistema crítico; el Worker es stateless salvo D1; PayGate es externo. Sin D1, no hay monitoreo ni alertas.

## Backups D1 y Backblaze B2

- Export seguro (Fase 1, 2026-12-31): `scripts/d1-export-safe.sh <file>` sustituye al export directo; captura la salida de Wrangler, falla y redacta si contiene URL firmada, y escribe el `.sql` en `0600`. Se usa en los jobs `d1-backup` y `deploy`.
- Backup pre-deploy: `scripts/d1-export-safe.sh backups/<file>.sql` y subida a B2 privado con `scripts/b2-upload-backup.mjs` (guarda también `<key>.sha256`).
- Backup semanal: job `schedule` en CI (domingos). Requiere aprobación de revisor en environment `production` (AUD-44).
- Lifecycle B2 (pendiente de configurar con credenciales): retención 90 días para backups pre-deploy y 30 días para semanales; el checksum SHA-256 ya se guarda al subir y se verifica al restaurar.
- Restore desde B2 (el ensayo requiere credenciales y autorización): `node scripts/b2-restore-backup.mjs <prefix/file.sql> <output.sql>` descarga, verifica el sidecar `.sha256` (falla si falta salvo `--allow-missing-checksum`) y escribe en `0600`.
- Rotación de application key de B2: cada 90 días o tras incidente; guardar la nueva clave en GitHub Secrets y revocar la anterior (pendiente de ensayo).
- Higiene local (Fase 1): `scripts/backup-hygiene.sh` fija `backups/` en `0700` y los `.sql` en `0600`, y aplica retención de 30 días (dry-run por defecto; `--apply` usa `shred -u` si existe y conserva el backup más nuevo); `backups/` ya está en `0700`/`0600` y `would remove=0 kept=13`.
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

## Runbooks creados (2027-01-01)

- `docs/ops/runbooks/refund-chargeback.md`
- `docs/ops/runbooks/gdpr-breach-72h.md`
- `docs/ops/runbooks/bus-factor.md`
- `scripts/backfill-checkout-url.sql` (ejecutado en D1 remota el 2026-12-31; 0 filas cambiadas; éxito)
- `migrations/0023_add_scan_indexes.sql` (aplicada en D1 remota; verificado: `idx_users_plan_expires` e `idx_monitors_webhook_prev_expires` existen en `sqlite_master`)

## Bus factor y contacto de respaldo (AUD-52)

- Fundador único. Designar contacto de respaldo con acceso de solo lectura a Cloudflare/D1 y GitHub.
- Documentar credenciales de recuperación en bóveda cifrada (AES-256-GCM, Argon2id) con recovery code de 160 bits.

## Estado

Valores aprobados el 2026-12-31 tras el ensayo remoto: RPO D1 ≤ 24 h; RTO rollback Worker ≤ 4 h; RTO restore D1 ≤ 8 h; BIA: D1 es el sistema crítico, Worker stateless salvo D1, PayGate externo. Ensayo remoto: export B2 verificado por checksum, importación a `alertlark-restore-drill-20261231` en 6530 ms, 39 tablas y 6 hashes coincidentes; rollback real ejecutado y recuperado en Worker principal y PayGate; `/health` 200 tras la recuperación. Monitor externo activo cada 10 min con alerta verificada por ntfy (HTTP 200); Telegram queda disponible si el fundador inicia el bot. UptimeRobot no se configuró por falta de cuenta/credenciales.

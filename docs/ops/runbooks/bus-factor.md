# Runbook — Bus factor y contacto de respaldo (AlertLark)

Fecha: 2027-01-01. Estado: documentado, pendiente de designar contacto.

## Contacto de respaldo

1. Designar una persona con acceso de solo lectura a Cloudflare/D1 y GitHub.
2. Guardar credenciales de recuperación en bóveda cifrada (AES-256-GCM, Argon2id) con recovery code de 160 bits.
3. Documentar el proceso de activación del contacto en este runbook.

## Accesos mínimos

- Cloudflare: solo lectura de Workers, D1, logs.
- GitHub: solo lectura del repositorio.
- B2: solo lectura de backups.

## Verificación

- Revisar accesos cada 90 días.
- Confirmar que el contacto puede ejecutar `scripts/d1-restore-drill.sh` y `scripts/worker-rollback.sh` en modo solo lectura.

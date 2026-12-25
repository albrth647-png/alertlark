# Rollback de Worker — AlertLark

## Scripts de apoyo

- **Inspección de deployments y health (sin cambios):**
  ```bash
  scripts/worker-rollback.sh
  ```
  Lista los últimos deployments con `wrangler deployments list` y comprueba `/health`; no modifica nada.
- **Rollback explícito:**
  ```bash
  scripts/worker-rollback.sh --rollback <version-id>
  ```
  Pide confirmación (usar `--yes` solo en automatización deliberada), ejecuta `wrangler rollback <version-id> --message "rollback" --yes` y comprueba `/health`. Para el proxy usar `--config paygate-worker/wrangler.toml`.
- **Drill local de restore D1 (PR-3E):**
  ```bash
  scripts/d1-restore-drill.sh [backups/<export>.sql]
  ```
  Restaura el export en un D1 local temporal (`--local --persist-to`), compara conteos de todas las tablas y hashes SHA-256 de `users`, `monitors`, `orders`, `snapshots`, `evidence_reports` y `waitlist` contra SQLite en memoria, imprime tiempos y rechaza `--remote`. No toca producción.

## Procedimiento

1. **Backup previo (si el incidente no lo impide):**
   ```bash
   mkdir -p backups
   npx wrangler d1 export alertlark-db --remote --output "backups/alertlark-pre-rollback-$(date -u +%Y%m%dT%H%M%SZ).sql"
   ```
2. **Listar deployments:**
   ```bash
   npx wrangler deployments list
   ```
3. **Rollback al deployment anterior estable:**
   ```bash
   npx wrangler rollback
   ```
   (Wrangler pide confirmación; en CI/local usar el deployment id mostrado por `deployments list` si se necesita uno específico.)
4. **Verificar:**
   ```bash
   curl -fsS https://alertlark.relvidra.workers.dev/health
   curl -fsSI https://alertlark.relvidra.workers.dev/ | head -20
   ```
5. **Revisar logs** del deployment restaurado (`request_id`, errores 5xx) y confirmar que los cron siguen activos.
6. **Si el rollback incluye un cambio de D1:** las migraciones son aditivas; no revertir tablas sin restaurar el export correspondiente. Los triggers de `0004_phase3_integrity.sql` son compatibles hacia atrás y pueden mantenerse durante un rollback de Worker.

## Simulacro / prueba registrada

- **Drill local de restore D1 (2026-12-25):** `scripts/d1-restore-drill.sh` con `backups/alertlark-pre-0006-20261225T133331Z.sql`: `RESULT: OK (17 tables and 6 critical hashes match)`, restore 10,5 s, total 16,9 s, `--local` únicamente, sin contacto con producción. El export es previo a `0006`/`0007`, así que su `d1_migrations` tiene 5 filas; los conteos y hashes se comparan contra el propio export.
- **Inspección de deployments/health (2026-12-25):** `scripts/worker-rollback.sh` listó los deployments del Worker y comprobó `/health` con `{"ok":true,"app":"AlertLark","db":"ok"}`; no ejecutó cambios.
- **Rollback real:** no ejecutado por decisión operativa; según el alcance aprobado, la ejecución real de `wrangler rollback` es decisión del fundador. Para registrarlo: anotar deployment id anterior, deployment id restaurado, hora UTC, resultado de `/health` y smoke de CI.
- **Resultado esperado:** `wrangler rollback <version-id>` restaura la versión previa, `/health` responde `{"ok":true,...}` y el smoke test de CI pasa.

## Notas

- El rollback de Worker no revierte datos en D1 ni secretos; para secretos rotados, mantener el valor nuevo y redeploy.
- Para deshabilitar funciones sin rollback, usar los flags de `wrangler.toml` (`PAYMENTS_ENABLED`, `EVIDENCE_REPORTS_ENABLED`, `VERIFICATION_ENABLED`).

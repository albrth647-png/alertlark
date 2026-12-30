# P13 — Rollback/restore documentado y ejecutado

## 1. Drill local D1 (ejecutado 2026-12-29)

Comando:

```bash
./scripts/d1-restore-drill.sh backups/d1-backup-pre-connectors-20261229T231006Z.sql
```

Resultado:

- `RESULT: OK (39 tables and 6 critical hashes match)`
- Restore: 6743 ms. Total: 11304 ms.
- `--local` únicamente, sin contacto con producción.
- Backup usado: `backups/d1-backup-pre-connectors-20261229T231006Z.sql` (22 migraciones, 1 usuario, 2 órdenes, 6 sesiones, 1 cron_heartbeat).

Evidencia reproducible: re-ejecutar el comando produce el mismo resultado.

## 2. Inspección de deployments (sin cambios)

```bash
scripts/worker-rollback.sh
```

Lista los últimos deployments y comprueba `/health`. No modifica nada. Verificado en
2026-12-25 (health `{\"ok\":true,\"app\":\"AlertLark\",\"db\":\"ok\"}`).

## 3. Rollback real de Worker (pendiente de aprobación)

**No ejecutado.** Según el alcance aprobado, la ejecución real de `wrangler rollback`
es decisión del fundador. Procedimiento (cuando se apruebe):

1. Backup D1 previo (si el incidente lo permite).
2. `npx wrangler deployments list` → anotar deployment id anterior y actual.
3. `scripts/worker-rollback.sh --rollback <version-id>` (pide confirmación; `--yes` solo
   en automatización deliberada).
4. Verificar `/health` 200 y smoke de CI.
5. Registrar: deployment id anterior, deployment id restaurado, hora UTC, resultado
   de `/health`, smoke de CI.

Para el proxy: `--config paygate-worker/wrangler.toml`.

## 4. Restore remoto de D1 (pendiente de autorización)

Solo con autorización explícita. Procedimiento:

1. Verificar primero en base local/staging con el drill.
2. `npx wrangler d1 execute alertlark-db --remote --file backups/<export>.sql`
3. Verificar conteos y hashes contra el export.
4. Confirmar `/health` 200.

No ejecutar a ciegas sobre producción.

## 5. Checklist de salida P13

- [x] Drill local D1 ejecutado y OK (2026-12-29).
- [x] Inspección de deployments/health verificada (2026-12-25).
- [ ] Rollback real de Worker ejecutado y registrado (decisión del fundador).
- [ ] Restore remoto autorizado y ejecutado (decisión del fundador).
- [ ] Confirmación `/health` 200 tras rollback/restore.

## 6. Notas

- El rollback de Worker no revierte datos en D1 ni secretos.
- Las migraciones son aditivas; no revertir tablas sin restaurar el export.
- Los triggers de `0004_phase3_integrity.sql` son compatibles hacia atrás.
- Para deshabilitar funciones sin rollback, usar los flags de `wrangler.toml`.

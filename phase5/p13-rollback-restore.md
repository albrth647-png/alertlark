# P13 — Rollback/restore documentado y ejecutado

**Estado 2026-12-30:** P13 sigue **abierto**. El drill local de restore D1 está ejecutado y en verde; el
rollback real de Worker, el restore remoto y el restore de Time Travel **no se han ejecutado**; el
procedimiento de restore remoto anterior era inviable y quedó corregido en `phase3/rollback.md` y
`phase3/incident-response.md`. Detalle en [audit-findings-2026-12-30.md](../docs/ops/audit-findings-2026-12-30.md)
(AUD-43/44/47) y [tabletop-2026-12-30.md](../docs/ops/tabletop-2026-12-30.md).

## 1. Drill local D1 (ejecutado 2026-12-29 y 2026-12-30)

Comando (último backup local):

```bash
./scripts/d1-restore-drill.sh backups/alertlark-pre-backfill-20261230T151341Z.sql
```

Resultado (2026-12-30):

- `RESULT: OK (39 tables and 6 critical hashes match)`
- Restore: 5967–6967 ms. Total: 10871 ms.
- `--local` únicamente, sin contacto con producción.
- Backup usado: `backups/alertlark-pre-backfill-20261230T151341Z.sql` (13 backups locales, 347.184 bytes en
  total, ignorados por Git; contienen PII y no están cifrados). **Fase 1 (2026-12-31):** `backups/` quedó en
  `0700` y los `.sql` en `0600`; `scripts/backup-hygiene.sh` aplica retención de 30 días (dry-run por defecto;
  `--apply` con `shred -u` si existe y conserva el más nuevo; dry-run `would remove=0 kept=13`); AUD-46 parcial.

Resultado anterior (2026-12-29): `backups/d1-backup-pre-connectors-20261229T231006Z.sql` → 39 tablas y
6 hashes OK, restore 6.743 ms, total 11.304 ms.

**Limitación descubierta el 2026-12-30:** el export no incluye `DROP TABLE` y sí `CREATE TABLE IF NOT EXISTS`
e `INSERT INTO "d1_migrations"`. Reaplicar el mismo export sobre una D1 local ya poblada falla con
`UNIQUE constraint failed: d1_migrations.id: SQLITE_CONSTRAINT (extended: SQLITE_CONSTRAINT_PRIMARYKEY)`.
El drill solo funciona porque restaura en una base temporal nueva. Por eso **no** se puede usar
`wrangler d1 execute alertlark-db --remote --file backups/<export>.sql` sobre una base existente.

## 2. Inspección de deployments (sin cambios)

```bash
ALERTLARK_ALLOW_NETWORK=1 scripts/worker-rollback.sh
```

Lista los últimos deployments y comprueba `/health`. No modifica nada. Verificado en 2026-12-25 y
2026-12-30 (health `{"ok":true,"app":"AlertLark","db":"ok"}`). Para el proxy PayGate:
`--config paygate-worker/wrangler.toml` lista los deployments del proxy. Al corte (2026-12-30) el health
check por defecto apuntaba al Worker principal y el proxy no tenía `/health` (404), sin verificación
automática del proxy (AUD-47). **Actualización 2026-12-31 (`7fe1c88`, sin deploy):** el proxy sirve
`/health` 200 `{ok:true,app:"alertlark-paygate"}` y el script usa la URL del proxy con `--config
paygate...`; pendiente deploy y verificación post-deploy.

## 3. Rollback real de Worker (pendiente de aprobación)

**No ejecutado.** Según el alcance aprobado, la ejecución real de `wrangler rollback` es decisión del
fundador. Procedimiento (cuando se apruebe):

1. Backup D1 previo (si el incidente lo permite), sin publicar la URL firmada del export: usar `scripts/d1-export-safe.sh backups/<file>.sql` (Fase 1; bloquea y redacta URLs; AUD-45 mitigado, pendiente borrar el log histórico de `52768789672`).
2. `npx wrangler deployments list` (principal y `--config paygate-worker/wrangler.toml`) → anotar
   deployment id anterior y actual.
3. `ALERTLARK_ALLOW_NETWORK=1 scripts/worker-rollback.sh --rollback <version-id>` (pide confirmación;
   `--yes` solo en automatización deliberada).
4. Verificar `/health` 200, smoke funcional del Worker principal y una ruta permitida del proxy PayGate.
5. Registrar: deployment id anterior, deployment id restaurado, hora UTC, resultado de `/health`, smoke.

Versiones desplegadas actualmente (deploy manual del 2026-12-30T14:26Z, run `52768789672`, commit
`2fa5759`): principal `11af101c-9778-4c84-a1ca-0e58c221b182`, PayGate
`f6a991fe-5c07-4f15-937a-a2482be1fabd`.

## 4. Restore remoto/Time Travel de D1 (pendiente de autorización y ensayo)

**No ejecutado.** El procedimiento anterior (`d1 execute --remote --file` sobre la base existente) quedó
descartado por la PK duplicada de `d1_migrations`. Opciones documentadas en `phase3/rollback.md`:

1. **Time Travel:** consulta de solo lectura ejecutada el 2026-12-30 con
   `wrangler d1 time-travel info alertlark-db --config wrangler.toml`: bookmarks disponibles para timestamps
   del 24–30 dic 2026; fallo para `2026-12-23T03:00:00Z` (base creada el 2026-12-24). Bookmark actual
   anotado: `0000001e-00000284-00005151-c107f1f3a4cb1c298c90b5f62ddd71c4`. Restore no ejecutado; falta
   probar en entorno aislado, confirmar retención del plan y documentar el procedimiento oficial.
2. **Base nueva/importación gestionada:** crear D1 nueva, importar export en base vacía, verificar
   conteos/hashes y cambiar binding tras aprobación; no ejecutado.
3. **Backup en B2:** el pre-deploy del 2026-12-30 (41.695 bytes) se subió a
   `d1-pre-deploy/alertlark-pre-deploy-20261230T142604Z.sql`; el job semanal `d1-backup` usa environment
   `production` con revisor obligatorio y no hay ejecución semanal verificada (AUD-44). **Fase 1 (2026-12-31):**
   los nuevos uploads guardan sidecar `.sha256` y `scripts/b2-restore-backup.mjs` descarga, verifica el checksum
   y escribe en `0600` (4 tests en `test/backup-scripts.test.ts`); el objeto antiguo no tiene sidecar y exige
   `--allow-missing-checksum` explícito. No se descargó ni restauró el objeto B2 en esta pasada (requiere
   credenciales y autorización).

No ejecutar a ciegas sobre producción. Cualquier restore requiere backup previo, autorización explícita y
verificación posterior de `/health`, conteos y hashes críticos.

## 5. Checklist de salida P13

- [x] Drill local D1 ejecutado y OK (2026-12-29 y 2026-12-30; 39 tablas, 6 hashes).
- [x] Inspección de deployments/health verificada (2026-12-25 y 2026-12-30).
- [x] Consulta de solo lectura de Time Travel info (2026-12-30; bookmarks desde 24 dic 2026).
- [ ] Rollback real de Worker ejecutado y registrado (decisión del fundador; no ejecutado).
- [ ] Restore remoto/Time Travel o en base nueva ejecutado en aislado y registrado (no ejecutado).
- [ ] Restore verificado desde backup B2 y medición de RTO/RPO (no ejecutado; RTO/RPO propuestos sin aprobar; descarga/verificación de checksum ya implementada en `scripts/b2-restore-backup.mjs` con tests).
- [ ] Confirmación `/health` 200 y smoke funcional (incluido proxy) tras rollback/restore.

## 6. Notas

- El rollback de Worker no revierte datos en D1 ni secretos.
- Las migraciones son aditivas; no revertir tablas sin restore/Time Travel y backup previo.
- Los triggers de `0004_phase3_integrity.sql` son compatibles hacia atrás.
- Para deshabilitar funciones sin rollback, usar los flags de `wrangler.toml` con deploy manual.
- No marcar P13 como cerrado sin rollback/restore remoto ejecutado y evidencia reproducible.

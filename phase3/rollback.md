# Rollback de Worker y restore D1 — AlertLark

**Estado 2026-12-30:** el Worker principal está en la versión
`11af101c-9778-4c84-a1ca-0e58c221b182` y PayGate en
`f6a991fe-5c07-4f15-937a-a2482be1fabd` (deploy manual del run `52768789672` sobre `2fa5759`,
2026-12-30T14:26Z). El rollback real **no se ha ejecutado** y el restore remoto **no está ensayado**;
ver [audit-findings-2026-12-30.md](../docs/ops/audit-findings-2026-12-30.md) (AUD-43/44/47) y
[tabletop-2026-12-30.md](../docs/ops/tabletop-2026-12-30.md).

## Scripts de apoyo

- **Inspección de deployments y health (sin cambios):**
  ```bash
  ALERTLARK_ALLOW_NETWORK=1 scripts/worker-rollback.sh
  ```
  Lista los últimos deployments con `wrangler deployments list` y comprueba `/health`; no modifica nada.
  Sin `ALERTLARK_ALLOW_NETWORK=1` el script rechaza la ejecución (modo offline por defecto).
- **Rollback explícito:**
  ```bash
  ALERTLARK_ALLOW_NETWORK=1 scripts/worker-rollback.sh --rollback <version-id>
  ```
  Pide confirmación (usar `--yes` solo en automatización deliberada), ejecuta
  `wrangler rollback <version-id> --message "rollback" --yes` y comprueba `/health`.
  **Advertencia PayGate:** el script usa por defecto la URL del Worker principal; si se ejecuta con
  `--config paygate-worker/wrangler.toml` sin `--url`, el health check puede validar el Worker principal
  (falso positivo) y no el proxy. El proxy no tiene endpoint `/health` (responde 404); usar una ruta
  permitida como `/pay.php` para una comprobación manual y revisar los deployments del proxy. Ver AUD-47.
- **Drill local de restore D1 (PR-3E):**
  ```bash
  scripts/d1-restore-drill.sh [backups/<export>.sql]
  ```
  Restaura el export en un D1 local temporal (`--local --persist-to`), compara conteos de todas las tablas
  y hashes SHA-256 de `users`, `monitors`, `orders`, `snapshots`, `evidence_reports` y `waitlist` contra
  SQLite en memoria, imprime tiempos y rechaza `--remote`. No toca producción.
  **Limitación:** el export contiene `CREATE TABLE IF NOT EXISTS` e `INSERT INTO "d1_migrations"`; volver a
  aplicar el mismo export sobre una base ya poblada falla por
  `UNIQUE constraint failed: d1_migrations.id`. El drill usa una base temporal nueva, por eso pasa.

## Procedimiento de rollback de Worker

1. **Backup previo (si el incidente no lo impide):**
   ```bash
   mkdir -p backups
   npx wrangler d1 export alertlark-db --remote --output "backups/alertlark-pre-rollback-$(date -u +%Y%m%dT%H%M%SZ).sql"
   ```
   **Precaución AUD-45:** `wrangler d1 export` imprime en la salida una URL firmada de descarga válida 1 h.
   No ejecutar este comando en un runner de logs públicos sin redirigir/suprimir la salida; el job de CI
   actual la publica en los logs del repo público. Preferir ejecución local o entorno con logs privados
   hasta corregir el workflow.
2. **Listar deployments:**
   ```bash
   npx wrangler deployments list
   npx wrangler deployments list --config paygate-worker/wrangler.toml
   ```
3. **Rollback al deployment anterior estable:**
   ```bash
   npx wrangler rollback <version-id> --message "rollback" --yes
   ```
   (El script de apoyo envuelve este paso con confirmación.)
4. **Verificar:**
   ```bash
   curl -fsS https://alertlark.relvidra.workers.dev/health
   curl -fsSI https://alertlark.relvidra.workers.dev/ | head -20
   ```
   Para el proxy PayGate, verificar una ruta permitida (`GET /pay.php` con el `domain` esperado) y no
   asumir que `/health` existe (404).
5. **Revisar logs** del deployment restaurado (`request_id`, errores 5xx) y confirmar que el Cron sigue
   activo (`cron_heartbeat`/`/admin`).
6. **Si el rollback incluye un cambio de D1:** las migraciones son aditivas; no revertir tablas sin
   restore/Time Travel y backup previo. Los triggers de `0004_phase3_integrity.sql` son compatibles hacia
   atrás y pueden mantenerse durante un rollback de Worker.
7. **Registrar:** deployment id anterior, deployment restaurado, hora UTC, resultado de `/health`, smoke
   del Worker principal y comprobación del proxy (si aplica).

## Restore de D1: procedimiento correcto y límites

**No usar `wrangler d1 execute alertlark-db --remote --file backups/<export>.sql` sobre una base
existente.** El export de `wrangler d1 export` no incluye `DROP TABLE`; al aplicar todas las sentencias
sobre una base ya poblada, la fila de `d1_migrations` choca con la PK existente. Reproducido en local el
2026-12-30: `UNIQUE constraint failed: d1_migrations.id: SQLITE_CONSTRAINT (extended:
SQLITE_CONSTRAINT_PRIMARYKEY)` al intentar reaplicar `backups/alertlark-pre-backfill-20261230T151341Z.sql`
sobre una D1 local ya restaurada. `phase3/incident-response.md` y versiones anteriores de P13
recomendaban ese comando; quedó corregido.

Opciones válidas (ninguna ejecutada contra producción):

1. **D1 Time Travel (preferida si aplica y está dentro de la retención):**
   - Consulta de solo lectura (verificada el 2026-12-30): `npx wrangler d1 time-travel info alertlark-db --config wrangler.toml`
     devolvió bookmarks para timestamps del 24–30 de diciembre de 2026; para `2026-12-23T03:00:00Z`
     falló porque la base se creó el 2026-12-24. El bookmark más reciente anotado fue
     `0000001e-00000284-00005151-c107f1f3a4cb1c298c90b5f62ddd71c4`.
   - El restore de Time Travel (`wrangler d1 time-travel restore ...`) **no se ha ejecutado**; requiere
     autorización explícita, backup/export previo si es posible y seguimiento de la guía oficial de
     Cloudflare. Verificar el límite de retención del plan (7 días en Free / 30 días en Paid) y que la base
     no supere la retención disponible; con la antigüedad actual (creada el 24 dic 2026) el límite de 7
     días aún no discrimina el plan.
   - Tras el restore, verificar `/health`, conteos y hashes críticos, y revisar escrituras recientes.
2. **Base nueva/importación gestionada:** crear una D1 nueva, aplicar migraciones/importar el export en
   una base vacía (sin choque de PK), verificar conteos/hashes, cambiar el binding de `wrangler.toml` tras
   aprobación, desplegar y comprobar `/health`. Requiere acción humana y no se ha ensayado.
3. **Drill local reproducible:**
   ```bash
   scripts/d1-restore-drill.sh backups/alertlark-pre-backfill-20261230T151341Z.sql
   ```
   Resultado 2026-12-30: `RESULT: OK (39 tables and 6 critical hashes match)`, restore 5967–6967 ms,
   total 10871 ms, `--local` únicamente. El backup de `backups/` es local (0644) y contiene PII; no
   versionarlo ni publicarlo.

**Backups en B2:** los jobs `d1-backup`/`deploy` suben el SQL a B2 privado (`d1-backups`/`d1-pre-deploy`)
mediante `scripts/b2-upload-backup.mjs`. El backup pre-deploy del 2026-12-30T14:26Z se subió
(41.695 bytes, `d1-pre-deploy/alertlark-pre-deploy-20261230T142604Z.sql`). No hay verificación automática
de restore/checksum desde B2, lifecycle/retención ni rotación de la application key; además el job `d1-backup`
usa environment `production` con revisor obligatorio, por lo que el backup semanal no corre sin aprobación
humana (AUD-43/44). No se ejecutó restore remoto.

## Simulacro / pruebas registradas

- **Drill local de restore D1 (2026-12-25):** `backups/alertlark-pre-0006-20261225T133331Z.sql`:
  `RESULT: OK (17 tables and 6 critical hashes match)`, restore 10,5 s, total 16,9 s, `--local` únicamente.
- **Drill local de restore D1 (2026-12-29):** `backups/d1-backup-pre-connectors-20261229T231006Z.sql`:
  39 tablas y 6 hashes OK, restore 6.743 ms, total 11.304 ms.
- **Drill local de restore D1 (2026-12-30):** `backups/alertlark-pre-backfill-20261230T151341Z.sql`:
  39 tablas y 6 hashes OK, restore 5.967–6.967 ms, total 10.871 ms; reaplicación sobre la misma base local
  falla por PK duplicada (evidencia de AUD-43).
- **Time Travel info (2026-12-30, solo lectura):** bookmarks desde el 24 dic 2026; sin restore ejecutado.
- **Inspección de deployments/health (2026-12-25 y 2026-12-30):** `scripts/worker-rollback.sh` listó los
  deployments y comprobó `/health`; para el proxy no hay health propio (AUD-47). Sin cambios.
- **Rollback real:** **no ejecutado**. Según el alcance aprobado, la ejecución real de `wrangler rollback`
  es decisión del fundador y requiere autorización explícita. Registrar deployment id anterior,
  deployment restaurado, hora UTC, resultado de `/health` y smoke funcional.
- **Restore remoto/Time Travel real:** **no ejecutado**; requiere autorización explícita y ensayo aislado.

## Notas

- El rollback de Worker no revierte datos en D1 ni secretos; para secretos rotados, mantener el valor nuevo
  y redeploy.
- Para deshabilitar funciones sin rollback, usar los flags de `wrangler.toml` (`PAYMENTS_ENABLED`,
  `EVIDENCE_REPORTS_ENABLED`, `VERIFICATION_ENABLED`, `WEB_BOT_AUTH_ENABLED`, `CONNECTORS_ENABLED`,
  `AGENT_READER_ENABLED`) con deploy manual.
- No hay RTO/RPO aprobados ni BIA; propuesta de la auditoría (pendiente de fundador): RPO ≤ 24 h para D1,
  RTO ≤ 4 h para rollback de Worker y ≤ 8 h para restore D1 (ver tabletop 2026-12-30).

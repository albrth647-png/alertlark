# Rollback de Worker — AlertLark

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

- **Fecha:** pendiente de ejecutar la primera prueba real tras el deploy.
- **Resultado esperado:** `wrangler rollback` restaura la versión previa, `/health` responde `{"ok":true,...}` y el smoke test de CI pasa.
- **Registro:** anotar aquí deployment id anterior, deployment id restaurado, hora UTC y resultado de `/health`.

## Notas

- El rollback de Worker no revierte datos en D1 ni secretos; para secretos rotados, mantener el valor nuevo y redeploy.
- Para deshabilitar funciones sin rollback, usar los flags de `wrangler.toml` (`PAYMENTS_ENABLED`, `EVIDENCE_REPORTS_ENABLED`, `VERIFICATION_ENABLED`).

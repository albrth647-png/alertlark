# Respuesta a incidentes — AlertLark

Guía operativa basada en `blueprint/SECURITY.md`. Aplicar en orden y registrar cada acción con hora UTC.

## 1. Contención inmediata

1. **Pagos:** poner `PAYMENTS_ENABLED=false` en `wrangler.toml` y desplegar, o deshabilitar el checkout en Cloudflare. No activar órdenes pendientes durante el incidente.
2. **Evidence Reports:** si hay fuga o abuso de links, poner `EVIDENCE_REPORTS_ENABLED=false` y revocar los reportes afectados:
   ```bash
   npx wrangler d1 execute alertlark-db --remote --command \
     "UPDATE evidence_reports SET revoked_at = CAST(strftime('%s','now') AS INTEGER) * 1000 WHERE revoked_at IS NULL"
   ```
3. **Verificación:** si hay alertas falsas o corrupción de baselines, poner `VERIFICATION_ENABLED=false` para confirmar cambios sin re-chequeo mientras se investiga.
4. **Admin:** si se sospecha fuga de `ADMIN_TOKEN`, rotarlo de inmediato y volver a desplegar.

## 2. Rotación de secretos

- `ADMIN_TOKEN`: generar valor nuevo de alta entropía, subir con `npx wrangler secret put ADMIN_TOKEN` (sin pegar el valor en el chat ni en Git) y desplegar.
- `GITHUB_CLIENT_SECRET`: rotar en la GitHub OAuth App y subir con `npx wrangler secret put GITHUB_CLIENT_SECRET`.
- `SESSION_SECRET` / sesiones: revocar todas las sesiones activas:
  ```bash
  npx wrangler d1 execute alertlark-db --remote --command \
    "UPDATE sessions SET revoked_at = CAST(strftime('%s','now') AS INTEGER) * 1000 WHERE revoked_at IS NULL"
  ```
- API keys comprometidas:
  ```bash
  npx wrangler d1 execute alertlark-db --remote --command \
    "UPDATE api_keys SET revoked_at = CAST(strftime('%s','now') AS INTEGER) * 1000 WHERE revoked_at IS NULL"
  ```
- Webhooks comprometidos: pedir al dueño rotar el secreto desde el dashboard (`webhook/rotate`); la gracia es de 24 h. Si hay exfiltración confirmada, rotar y avisar que actualice el receptor.

## 3. Rollback y restauración

- **Worker:** seguir `phase3/rollback.md`.
- **D1:** si hubo corrupción, restaurar desde el último export de CI o local:
  ```bash
  npx wrangler d1 execute alertlark-db --remote --file backups/alertlark-<fecha>.sql
  ```
  Verificar primero en una base local/staging; no ejecutar a ciegas sobre producción.

## 4. Notificación y cierre

- Si hubo acceso a datos personales, notificar a los usuarios afectados con alcance, fechas y mitigación.
- Revisar logs por `request_id` y `audit_logs` para reconstruir la línea de tiempo.
- Registrar el incidente, causa raíz, acciones y seguimiento en `blueprint/MEMORY.md`.
- Confirmar que los kill switches quedan en el estado operativo correcto y que `/health` responde 200.

## Contactos y escalado

- Soporte: `SUPPORT_EMAIL` configurado en `wrangler.toml`.
- Cloudflare/GitHub: revisar alertas de la cuenta y el estado de deployments.

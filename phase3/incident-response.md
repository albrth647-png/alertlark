# Respuesta a incidentes — AlertLark

Guía operativa basada en `blueprint/SECURITY.md`. Aplicar en orden y registrar cada acción con hora UTC.
**Estado de referencia (2026-12-30):** producción ejecuta las versiones desplegadas el 2026-12-30T14:26Z
(Worker principal `11af101c-9778-4c84-a1ca-0e58c221b182`, PayGate `f6a991fe-5c07-4f15-937a-a2482be1fabd`,
commit `2fa5759`); incluye las correcciones AUD-03..18. Esta guía no sustituye un tabletop presencial ni
convierte P10–P13 en cerrados; ver [tabletop-2026-12-30.md](../docs/ops/tabletop-2026-12-30.md) y
[audit-findings-2026-12-30.md](../docs/ops/audit-findings-2026-12-30.md).

## 1. Contención inmediata

1. **Pagos:** poner `PAYMENTS_ENABLED=false` en `wrangler.toml` y desplegar de forma manual
   (`workflow_dispatch` con `deploy=true`). No activar órdenes pendientes durante el incidente.
   En el código desplegado (`2fa5759`) el callback firmado devuelve 503 sin escrituras cuando el flag está
   apagado; esto no se ha ensayado con un pago real (P11 abierto). Si el incidente afecta al propio proxy
   de checkout o a la firma de PayGate, valorar retirar el checkout (`/app/billing`) o desplegar el proxy
   con el endpoint deshabilitado.
2. **Evidence Reports:** si hay fuga o abuso de links, poner `EVIDENCE_REPORTS_ENABLED=false` y desplegar;
   revocar los reportes afectados:
   ```bash
   npx wrangler d1 execute alertlark-db --remote --command \
     "UPDATE evidence_reports SET revoked_at = CAST(strftime('%s','now') AS INTEGER) * 1000 WHERE revoked_at IS NULL"
   ```
   Antes de ejecutar SQL de escritura en remoto, hacer backup D1 (ver `phase3/rollback.md`) y confirmar el
   alcance con el fundador. No usar `--file` con un export completo sobre una base existente (ver §3).
3. **Verificación:** si hay alertas falsas o corrupción de baselines, poner `VERIFICATION_ENABLED=false`
   para confirmar cambios sin re-chequeo mientras se investiga.
4. **Web Bot Auth / conectores / agente:** si se sospecha abuso del endpoint de firma, poner
   `WEB_BOT_AUTH_ENABLED=false` y desplegar; si hay compromiso de tokens de conectores, rotar
   `CONNECTOR_TOKEN_KEY`/aumentar versión y revocar conexiones afectadas; con `AGENT_READER_ENABLED=false`
   las rutas del agente no están activas, pero revisar backups B2 y metadatos si el incidente involucra B2.
5. **Admin:** si se sospecha fuga de `ADMIN_TOKEN`, rotarlo de inmediato y volver a desplegar.
6. **Evidencia:** preservar logs/audit logs y exportaciones relevantes antes de limpiar o rotar; no incluir
   tokens, cookies, emails ni dumps completos en el chat, en Git o en el informe de incidentes.

## 2. Rotación de secretos

Nunca pegar valores de secretos en el chat, en Git ni en el informe. Generar valores nuevos, subirlos con
`wrangler secret put` y desplegar; registrar solo nombre, fecha UTC y motivo.

| Secreto / credencial                                                                   | Acción                                                                                                                                                                       | Evidencia / nota                                                                                                                          |
| -------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `ADMIN_TOKEN`                                                                          | Generar valor de alta entropía, `npx wrangler secret put ADMIN_TOKEN` y desplegar                                                                                            | Revocar sesiones admin activas si existen; revisar acceso a `/admin`                                                                      |
| `GITHUB_CLIENT_SECRET` y `GITHUB_CLIENT_ID`                                            | Rotar en la GitHub OAuth App, subir el secreto y desplegar; si hay sospecha de uso, revocar autorizaciones de la app en GitHub                                               | Revisar tokens/sesiones de usuarios                                                                                                       |
| `SESSION_SECRET` / sesiones                                                            | Rotar `SESSION_SECRET`, revocar todas las sesiones activas y desplegar                                                                                                       | `UPDATE sessions SET revoked_at = ... WHERE revoked_at IS NULL`                                                                           |
| API keys (`al_live_...`)                                                               | Revocar claves afectadas o todas las del usuario; revisar `api_keys`                                                                                                         | `UPDATE api_keys SET revoked_at = ...` (solo si el alcance lo justifica)                                                                  |
| Webhooks de clientes                                                                   | Pedir al dueño rotar el secreto desde el dashboard (`webhook/rotate`); gracia de 24 h; si hay exfiltración confirmada, avisar y rotar sin gracia                             | Revisar `webhook_deliveries`                                                                                                              |
| `WEB_BOT_AUTH_PRIVATE_KEY` / `WEB_BOT_AUTH_KEY_ID`                                     | Generar nuevo par Ed25519, publicar clave anterior en `WEB_BOT_AUTH_PRIVATE_KEY_PREVIOUS`/`WEB_BOT_AUTH_KEY_ID_PREVIOUS` durante la ventana de rotación y desplegar          | Procedimiento en `docs/plans/alertlark-e12-web-bot-auth-workers-dev.md` §8.1; JWKS debe publicar ambas claves mientras exista la anterior |
| `CONNECTOR_TOKEN_KEY` / `CONNECTOR_TOKEN_KEY_VERSION`                                  | Incrementar versión (`CONNECTOR_TOKEN_KEY_VERSION`), configurar nueva clave y rotar tokens cifrados según el runbook de conectores; no perder la clave anterior hasta migrar | Revisar `connections`/`connector_usage_daily`; no imprimir tokens                                                                         |
| `PAYGATE_API_ENDPOINT`, `PAYGATE_PUBLIC_KEY`, `PAYGATE_WALLET_ADDRESS`                 | Rotar/actualizar desde PayGate/gestión del fundador, subir con `wrangler secret put` o actualizar vars y desplegar; coordinar con PayGate si cambió la clave de firma        | No hay procedimiento probado con PayGate real (P10/P11 abiertos)                                                                          |
| `B2_ENDPOINT`, `B2_REGION`, `B2_BUCKET`, `B2_APPLICATION_KEY_ID`, `B2_APPLICATION_KEY` | Crear nueva application key restringida al bucket en Backblaze, actualizar secrets de GitHub Actions (`B2_*`), revocar la anterior y verificar subida/lectura                | Rotación pendiente (AUD-44); no hay lifecycle/restauración verificada desde B2                                                            |
| `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`                                        | Rotar el token en Cloudflare con permisos mínimos, actualizar el secret de GitHub Actions y revocar el anterior                                                              | Revisar deployments y actividad de la cuenta; el repo público no debe contener valores                                                    |
| Secretos de GitHub Actions                                                             | Rotar en GitHub → Settings → Secrets y en el proveedor; revisar historial de ejecuciones (incluidos logs de `wrangler d1 export`)                                            | AUD-45: los logs de export pueden mostrar URL firmada; revisar y limitar acceso                                                           |

Rotación de sesiones/API keys (ejemplos; usar la fecha actual en ms y backup previo):

```bash
npx wrangler d1 execute alertlark-db --remote --command \
  "UPDATE sessions SET revoked_at = CAST(strftime('%s','now') AS INTEGER) * 1000 WHERE revoked_at IS NULL"
npx wrangler d1 execute alertlark-db --remote --command \
  "UPDATE api_keys SET revoked_at = CAST(strftime('%s','now') AS INTEGER) * 1000 WHERE revoked_at IS NULL"
```

## 3. Rollback y restauración

- **Worker:** seguir `phase3/rollback.md`. El rollback real de Worker no se ha ejecutado todavía; el script
  `scripts/worker-rollback.sh --rollback <id>` requiere autorización explícita. El proxy PayGate no tiene
  endpoint `/health` propio: verificar el proxy con una ruta permitida `/pay.php`/`/process-payment.php` y
  revisar deployments (AUD-47).
- **D1 — no aplicar un export completo sobre una base existente:** `npx wrangler d1 execute alertlark-db
--remote --file backups/<export>.sql` falla en una base ya poblada porque el export contiene
  `CREATE TABLE IF NOT EXISTS` e `INSERT INTO "d1_migrations"` (PK duplicada); se reprodujo en local con
  `UNIQUE constraint failed: d1_migrations.id`. No usar ese procedimiento.
- **Opciones correctas (pendientes de ensayo remoto, AUD-43):**
  1. **Time Travel:** consultar bookmarks con `wrangler d1 time-travel info alertlark-db` (solo lectura,
     verificado el 2026-12-30 con bookmarks desde el 24 dic 2026) y restaurar a un bookmark con el
     procedimiento oficial de Cloudflare, con autorización explícita y backup previo. La restauración no se
     ha ejecutado; confirmar límites de retención del plan (7/30 días) y el impacto en escrituras.
  2. **Base nueva/importación gestionada:** crear una D1 nueva, importar el export en una base vacía,
     verificar conteos y hashes críticos, cambiar el binding tras aprobación y comprobar `/health`. Requiere
     acción humana y no se ha ejecutado.
  3. **Drill local:** `scripts/d1-restore-drill.sh <export>` restaura en una D1 local temporal y compara
     tablas/hashes; última ejecución 2026-12-30: 39 tablas y 6 hashes OK, restore 5967–6967 ms, total
     10871 ms (`backups/alertlark-pre-backfill-20261230T151341Z.sql`). El mismo export no se puede reaplicar
     dos veces sobre la misma base local.
- Verificar siempre primero en local/staging y no ejecutar a ciegas sobre producción.

## 4. Brecha de datos personales (RGPD) y notificación

Si el incidente puede implicar acceso, pérdida, alteración o divulgación de datos personales (usuarios,
emails, sesiones, monitores, snapshots, órdenes, waitlist, tokens/backups):

1. **Contener y preservar evidencia** (§1–§2); no borrar logs, SQL de auditoría ni backups antes de evaluar.
2. **Evaluar el riesgo para los derechos y libertades** de las personas afectadas; documentar categorías de
   datos, volumen aproximado, causa, duración y mitigación. No incluir PII innecesaria en el informe.
3. **Notificación a la autoridad de control:** si existe riesgo probable, el RGPD exige notificación en un
   plazo máximo de 72 h desde el conocimiento del hecho; el fundador debe consultar con asesoría legal
   (P10) y registrar la decisión, fecha UTC y autoridad/contacto. Si no se notifica, documentar el motivo.
4. **Notificación a los usuarios afectados:** si existe riesgo alto, informar sin dilación indebida con
   alcance, fechas, datos implicados, mitigación y contacto (`SUPPORT_EMAIL`). Usar la plantilla que fije
   la revisión legal (pendiente, AUD-50).
5. **Registro:** mantener un registro interno del incidente con cronología, decisiones, acciones y
   responsables en `docs/ops/` o `blueprint/MEMORY.md`, sin secretos ni PII innecesaria.

> **Gap abierto (AUD-50):** esta sección es un procedimiento mínimo; falta validación legal, plantilla de
> notificación, contacto de autoridad y un tabletop con el fundador. Fecha propuesta: 2027-01-15.

## 5. Incidentes de pago, reembolsos y contracargos

**No hay auto-reembolso ni integración de disputas en el código** (`blueprint/PRD.md`; el esquema admite
`orders.status = 'refunded'`, pero no hay flujo automático). Con `PAYMENTS_ENABLED=true` (activo desde
2026-12-25) y P10/P11 abiertos, ante un cobro erróneo o reclamación:

1. Desactivar `PAYMENTS_ENABLED=false` si hay riesgo de nuevos cobros/activaciones y desplegar; no activar
   órdenes pendientes a mano.
2. Identificar la orden por `id`/`provider_order_id` y revisar `orders`, `audit_logs` y logs de billing sin
   copiar `tx_hash`, email ni `checkout_url` innecesariamente. Confirmar si existe duplicado, importe o plan
   incorrecto, o callback perdido.
3. Seguir la `/refund-policy` publicada: solicitud a `SUPPORT_EMAIL` en 14 días; reembolso por la ruta
   original cuando sea posible o por acuerdo (por ejemplo USDC en Polygon), con revisión manual. Mantener
   constancia de la decisión y del comprobante/identificador de PayGate (sin datos de tarjeta).
4. Si el cliente inicia contracargo/disputa, responder por el canal del proveedor con evidencia de la
   transacción y la política; valorar pausar la cuenta durante la revisión; documentar el resultado.
5. Si el plan quedó activado sin pago o pagado sin activación, corregir el estado con backup previo y
   registrar el ajuste; verificar `plan_expires_at`, monitores y links de reporte.
6. **Gap abierto (AUD-50/51):** faltan pasos exactos con PayGate, SLA, plantillas, responsable y prueba con
   pago real; P10 (legal/fiscal/PCI SAQ A) y P11 siguen abiertos. Fecha propuesta para el procedimiento:
   2027-01-15.

## 6. Comunicación y cierre

- **Comunicación de estado:** no hay status page; para caídas que afecten a usuarios, usar el canal de
  soporte (`SUPPORT_EMAIL`) con plantilla breve de estado y próxima actualización (gap AUD-50; plantilla
  pendiente).
- Si hubo acceso a datos personales, aplicar §4 además de notificar a los usuarios afectados con alcance,
  fechas y mitigación.
- Revisar logs por `request_id` y `audit_logs` para reconstruir la línea de tiempo.
- Registrar el incidente, causa raíz, acciones y seguimiento en `blueprint/MEMORY.md` (o enlace desde allí
  a un documento en `docs/ops/`); revisar si aplica actualizar `blueprint/MEMORY.md` con la decisión.
- Confirmar que los kill switches quedan en el estado operativo correcto, que `/health` responde 200 y que
  el Cron está fresco (`/admin`); comprobar el proxy PayGate por una ruta permitida si el incidente lo tocó.
- **Dueño:** fundador. **Contacto de escalado:** soporte `sopothlark@gmail.com`; revisar alertas de
  Cloudflare, GitHub, PayGate y Backblaze según el proveedor afectado. El bus factor es único: no hay
  contacto de respaldo documentado todavía (AUD-52).

## 7. Referencias

- [Tabletop 2026-12-30](../docs/ops/tabletop-2026-12-30.md) (fuga, caída y cobro erróneo; gaps y fechas propuestas).
- [SLO 2026-12-30](../docs/ops/slo.md) y [runbook de Cron](../docs/ops/cron-alert-runbook.md).
- [Rollback](rollback.md) y [P13](../phase5/p13-rollback-restore.md).
- [Runbook P11](../phase5/p11-runbook.md) y [checklist P10](../phase5/p10-legal-fiscal.md).
- [Hallazgos AUD-42..52](../docs/ops/audit-findings-2026-12-30.md).

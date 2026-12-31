# Runbook — alerta externa del Cron (C17)

Fecha: 2026-12-29; **revisión F6: 2026-12-30**. Objetivo: detectar si el Cron del
Worker se detiene o si D1 deja de responder, y avisar al fundador por email
mediante un servicio externo gratuito.

## Estado (verificado 2026-12-30)

Endpoint verificado en producción (solo lectura): `GET
https://alertlark.relvidra.workers.dev/health` devolvió HTTP `200` con
`{"ok": true, "app": "AlertLark", "db": "ok"}`, `Cache-Control: no-store` y
cabeceras de seguridad. Producción ejecuta el Worker principal
`11af101c-9778-4c84-a1ca-0e58c221b182` y PayGate
`f6a991fe-5c07-4f15-937a-a2482be1fabd` (deploy manual del 2026-12-30T14:26Z, run
`52768789672`, commit `2fa5759`), que ya incluye AUD-12 (respuesta mínima) y
AUD-03..18. La fila `cron_heartbeat` (id=1) existe y está fresca:
`consecutive_failures=0`, `last_error=null`. Las tablas `export_tokens` (0017),
`cron_heartbeat` (0018) y las columnas `monitor_kind`/`radar_mode` (0019) están
aplicadas en D1 remota.

**Nota AUD-12 (ya desplegado):** el `/health` público responde solo
`{ ok, app, db }`; el detalle de Cron (`last_tick_at`, `last_success_at`,
`age_seconds`, `stale`, `consecutive_failures`, `last_error`) se consulta en
`/admin` (autenticado) y en los logs. El monitor externo solo necesita el código
HTTP.

**Estado del monitor externo (revisión F6 2026-12-30): NO CONFIGURADO.** No hay
evidencia de cuenta, monitor ni alerta de UptimeRobot (solo existe esta
plantilla/runbook). Por tanto un fallo de Cron, D1 o Worker puede pasar
inadvertido hasta una revisión manual o aviso de usuario; esto confirma el
hallazgo H14/AUD-49. La configuración es humana y requiere acción del
fundador; fecha propuesta por la auditoría: **2027-01-08**. No usar planes
pagos.

Configuración prevista (plantilla operativa; creación de la cuenta del servicio
pendiente de acción humana):

- Servicio: UptimeRobot (plan gratuito) o monitor HTTP gratuito equivalente.
- Monitor HTTP(S): `https://alertlark.relvidra.workers.dev/health`, método GET,
  intervalo 5 minutos, timeout 10 segundos.
- Contacto de alerta: `sopothlark@gmail.com`, aviso cuando el estado no es
  `2xx`.
- No se guardan tokens ni credenciales del servicio en el repositorio.
- Probar la alerta una vez configurado (por ejemplo, sin tocar producción, usando
  el estado de prueba del proveedor o aceptando una notificación de verificación)
  y registrar la evidencia en `docs/ops/` sin incluir tokens.

## Qué configura el fundador (fuera del repo)

1. Crear una cuenta gratuita en UptimeRobot (https://uptimerobot.com) o un
   monitor HTTP gratuito equivalente. No usar planes pagos.
2. Crear un monitor HTTP(S) con:
   - URL: `https://alertlark.relvidra.workers.dev/health`
   - Método: `GET`
   - Intervalo: 5 minutos (o el mínimo gratuito disponible)
   - Timeout: 10 segundos
3. Configurar el contacto de alerta con el email del fundador
   (`sopothlark@gmail.com`). Activar el aviso cuando el estado no sea `2xx`.
4. El monitor externo solo comprueba el código HTTP: `200` es sano y `503`
   cubre D1 caído o Cron vencido. Para diagnóstico, abrir `/admin` y ver el
   detalle de Cron.
5. Esperar el primer `200` antes de activar el monitor. Justo después de aplicar
   la migración `0018` y antes del primer tick, `/health` devuelve `503`.
6. Anotar en este runbook la fecha de alta, el intervalo y la prueba de alerta
   (sin tokens ni credenciales).

Esta configuración es humana y no se puede completar solo con el repositorio.
No guardar tokens del servicio externo en el repo.

## Verificación manual

```bash
curl -fsS https://alertlark.relvidra.workers.dev/health
```

Respuesta sana esperada (mínima, AUD-12):

```json
{
  "ok": true,
  "app": "AlertLark",
  "db": "ok"
}
```

Respuesta con Cron vencido o sin heartbeat: HTTP `503`, `"ok": false`,
`"db": "ok"`. El detalle de Cron se consulta en `/admin` (autenticado).

Consulta directa de D1 (solo lectura; requiere acceso a Cloudflare):

```bash
./node_modules/.bin/wrangler d1 execute alertlark-db --config wrangler.toml --remote \
  --command "SELECT * FROM cron_heartbeat WHERE id = 1"
```

## Qué hacer si llega la alerta

1. Abrir `/health` y anotar hora, `ok` y `db`; abrir `/admin` (autenticado)
   para anotar `cron.stale`, `age_seconds`, `consecutive_failures` y `last_error`.
2. Si `db` es `error`: revisar el estado de D1 en Cloudflare y los logs
   `health.db_failed`. No aplicar migraciones sin backup.
3. Si `db` es `ok` y en `/admin` el Cron aparece `stale`:
   - Revisar los logs `cron.heartbeat_start_failed`, `cron.tick_failed`,
     `cron.heartbeat_failure_failed` y `health.cron_stale`. Los logs de Workers
     no tienen retención configurada en el repo; revisar cuanto antes en
     Cloudflare.
   - Revisar en Cloudflare que el Cron Trigger `* * * * *` sigue activo.
   - Comprobar si hubo un deploy reciente (run manual de CI); si el fallo
     empezó con el deploy, valorar rollback con
     `ALERTLARK_ALLOW_NETWORK=1 scripts/worker-rollback.sh --rollback <id>` y
     autorización explícita. El rollback real no se ha ejecutado todavía.
   - Verificar la fila `cron_heartbeat` en D1. Si no existe o está vieja y el
     Cron no corre, no borrar ni recrear tablas a mano: investigar primero.
   - Si se sospecha corrupción/pérdida de D1, seguir `phase3/incident-response.md`
     §3 y `phase3/rollback.md`: **no** usar `wrangler d1 execute --remote --file`
     sobre una base existente; usar Time Travel o base nueva/importación
     gestionada con autorización y backup previo.
4. Si `consecutive_failures` sube por fallos de un límite/expiración de plan,
   corregir la causa y confirmar que un tick correcto reinicia el contador a 0.
5. Registrar el incidente en una nota breve: inicio, detección, causa, acción y
   recuperación. Actualizar el SLO si el umbral de 600 s resulta ruidoso o lento.
   Ver [tabletop-2026-12-30.md](tabletop-2026-12-30.md) para gaps de continuidad.

## Notas de despliegue

- `0018_phase4_cron_heartbeat.sql` es aditiva. Se aplica en local para probar y
  en remoto solo con backup D1 previo y autorización explícita.
- El código nuevo tolera que el heartbeat no se pueda escribir: registra el
  error y no detiene los chequeos. Aun así, aplicar la migración antes de
  desplegar el Worker que espera la tabla.
- Secuencia de despliegue: backup D1 aprobado → migración `0018` → deploy manual
  (`workflow_dispatch` con `deploy=true`) → esperar el primer tick del Cron (como
  máximo ~60 s) hasta obtener `GET /health` con HTTP `200`. Mientras no exista
  heartbeat, `/health` devuelve `503` con `"db": "ok"` de forma esperada; no
  activar ni considerar caído el monitor externo durante esa transición.
- `scripts/worker-rollback.sh` ya acepta ese `503` transitorio (`"db": "ok"`) y
  reintenta hasta recibir `200` (por defecto 20 intentos cada 5 s; ajustable con
  `ALERTLARK_HEALTH_ATTEMPTS` y `ALERTLARK_HEALTH_INTERVAL`). Un `503` por
  D1 caído o un error de red sigue haciendo fallar la comprobación.
- El smoke de CI solo prueba `/health` del Worker principal; el proxy PayGate no
  tiene `/health` y no está cubierto por el smoke (AUD-47).

# Runbook — alerta externa del Cron (C17)

Fecha: 2026-12-29. Objetivo: detectar si el Cron del Worker se detiene o si D1
deja de responder, y avisar al fundador por email mediante un servicio externo
gratuito.

## Estado

Endpoint verificado en producción el 2026-12-29: `GET https://alertlark.relvidra.workers.dev/health` devolvió HTTP `200` con `"ok": true`, `"db": "ok"`, `"stale": false`, `age_seconds` 17 s, `consecutive_failures` 0 y `last_error` null. La fila `cron_heartbeat` (id=1) existe y coincide con el tick reciente. Las tablas `export_tokens` (0017), `cron_heartbeat` (0018) y las columnas `monitor_kind`/`radar_mode` (0019) están aplicadas en D1 remota.

**Nota AUD-12 (Bloque B, código en `master` pendiente de deploy manual):** el `/health` público pasa a responder solo `{ ok, app, db }`; el detalle de Cron se consulta en `/admin` (autenticado) y en los logs. Hasta el deploy manual, producción conserva la respuesta detallada. El monitor externo solo necesita el código HTTP.

Configuración prevista (plantilla operativa; creación de la cuenta del servicio pendiente de acción humana):

- Servicio: UptimeRobot (plan gratuito).
- Monitor HTTP(S): `https://alertlark.relvidra.workers.dev/health`, método GET,
  intervalo 5 minutos, timeout 10 segundos.
- Contacto de alerta: `sopothlark@gmail.com`, aviso cuando el estado no es `2xx`.
- No se guardan tokens ni credenciales del servicio en el repositorio.
- Verificación externa: el endpoint está sano y listo para monitorizar (evidencia arriba, 2026-12-29). La cuenta y el monitor de UptimeRobot se configuran fuera del repo y requieren acción humana; no hay evidencia de monitor activo todavía.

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
./node_modules/.bin/wrangler d1 execute DB --remote \
  --command "SELECT * FROM cron_heartbeat WHERE id = 1"
```

## Qué hacer si llega la alerta

1. Abrir `/health` y anotar hora, `ok` y `db`; abrir `/admin` (autenticado)
   para anotar `cron.stale`, `age_seconds`, `consecutive_failures` y `last_error`.
2. Si `db` es `error`: revisar el estado de D1 en Cloudflare y los logs
   `health.db_failed`. No aplicar migraciones sin backup.
3. Si `db` es `ok` y en `/admin` el Cron aparece `stale`:
   - Revisar los logs `cron.heartbeat_start_failed`, `cron.tick_failed`,
     `cron.heartbeat_failure_failed` y `health.cron_stale`.
   - Revisar en Cloudflare que el Cron Trigger `* * * * *` sigue activo.
   - Comprobar si hubo un deploy reciente; si el fallo empezó con el deploy,
     valorar rollback con `scripts/worker-rollback.sh --rollback <id>` y
     autorización explícita.
   - Verificar la fila `cron_heartbeat` en D1. Si no existe o está vieja y el
     Cron no corre, no borrar ni recrear tablas a mano: investigar primero.
4. Si `consecutive_failures` sube por fallos de un límite/expiración de plan,
   corregir la causa y confirmar que un tick correcto reinicia el contador a 0.
5. Registrar el incidente en una nota breve: inicio, detección, causa, acción y
   recuperación. Actualizar el SLO si el umbral de 600 s resulta ruidoso o lento.

## Notas de despliegue

- `0018_phase4_cron_heartbeat.sql` es aditiva. Se aplica en local para probar y
  en remoto solo con backup D1 previo y autorización explícita.
- El código nuevo tolera que el heartbeat no se pueda escribir: registra el
  error y no detiene los chequeos. Aun así, aplicar la migración antes de
  desplegar el Worker que espera la tabla.
- Secuencia de despliegue: backup D1 aprobado → migración `0018` → deploy →
  esperar el primer tick del Cron (como máximo ~60 s) hasta obtener
  `GET /health` con HTTP `200`. Mientras no exista heartbeat, `/health`
  devuelve `503` con `"db": "ok"` de forma esperada; no activar ni considerar
  caído el monitor externo durante esa transición.
- `scripts/worker-rollback.sh` ya acepta ese `503` transitorio (`"db": "ok"`) y
  reintenta hasta recibir `200` (por defecto 20 intentos cada 5 s; ajustable
  con `ALERTLARK_HEALTH_ATTEMPTS` y `ALERTLARK_HEALTH_INTERVAL`). Un `503` por
  D1 caído o un error de red sigue haciendo fallar la comprobación.

# SLO — AlertLark (C17)

Fecha: 2026-12-29; **revisión F6: 2026-12-30**. Alcance: Worker principal `alertlark`, D1
`alertlark-db` y el Cron de cada minuto. No cubre el agente lector: su heartbeat
(`last_seen_at`) y su umbral de offline (>10 min) son otra señal (E4/E10).

## Objetivo

Detectar de forma externa si el Cron deja de ejecutarse o si el Worker deja de
responder, a coste $0, sin email nativo y sin IA.

La señal principal es `GET /health`:

- `200` si D1 responde y el último tick correcto del Cron está dentro del umbral.
- `503` si falla D1 o si el heartbeat falta o está vencido.
- `Cache-Control: no-store`.
- Campos públicos: `ok`, `app` y `db` (respuesta mínima, AUD-12). El detalle de Cron
  (`last_tick_at`, `last_success_at`, `age_seconds`, `stale`,
  `consecutive_failures`, `last_error`, `stale_after_seconds`) se muestra solo en
  `/admin` (autenticado) y en los logs.

**Verificación 2026-12-30 (solo lectura):** `GET
https://alertlark.relvidra.workers.dev/health` respondió HTTP `200` con
`{"ok":true,"app":"AlertLark","db":"ok"}`, `Cache-Control: no-store` y cabeceras de
seguridad. El Worker principal desplegado es `11af101c-9778-4c84-a1ca-0e58c221b182`
(run manual `52768789672`, `2026-12-30T14:26Z`, commit `2fa5759`) y el proxy PayGate
`f6a991fe-5c07-4f15-937a-a2482be1fabd`. El Cron heartbeat en D1 remota estaba fresco
(`consecutive_failures=0`, `last_error=null`).

## SLI y SLO iniciales

| SLI                             | Definición                                                                          | SLO inicial                                     | Medición                                                                | Estado (revisión F6 2026-12-30)                                                                                                                         |
| ------------------------------- | ----------------------------------------------------------------------------------- | ----------------------------------------------- | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Disponibilidad del Worker       | `GET /health` responde `200`                                                        | ≥ 99,5 % en 30 días                             | Monitor externo gratuito cada 5 min                                     | **No medido / monitor no configurado.** El endpoint está sano y listo; UptimeRobot solo existe como plantilla sin cuenta/monitor verificado (AUD-49/52) |
| Frescura del Cron               | `/health` no devuelve `503` con `db: ok` (`age_seconds` ≤ `SLO_CRON_STALE_SECONDS`) | 100 % de las muestras externas; alerta si falla | Monitor externo sobre `/health`; detalle en `/admin` + `cron_heartbeat` | Activo en código; heartbeat verificado 2026-12-30; **sin muestreo externo ni alerta automática**                                                        |
| Latencia de endpoints críticos  | p95 de `/health`, landing, dashboard, API y reporte público                         | < 300 ms en entorno local                       | Test `PERF-01`                                                          | Presupuesto de referencia local; sin medición de producción continua                                                                                    |
| Latencia de chequeo             | Duración de un tick del Cron                                                        | Revisión semanal; sin umbral automático todavía | Logs y medición local                                                   | Sin instrumentación de producción; no hay lock explícito documentado para ticks solapados (observación F6)                                              |
| Tasa de verificación confirmada | `changes_confirmed` frente a candidatos/chequeos                                    | Revisión semanal; sin alerta automática         | `monitor_daily_stats`                                                   | Revisión operativa manual; no hay informe semanal generado                                                                                              |
| Webhooks entregados             | Entregas correctas frente a fallidas en la ventana                                  | Revisión semanal; sin alerta automática         | `webhook_deliveries` e informe de cobertura                             | Revisión operativa manual; sin alerta automática                                                                                                        |
| Callbacks aceptados             | Callbacks PayGate válidos frente a rechazados                                       | Revisión semanal; sin alerta automática         | Logs de billing y órdenes                                               | Revisión operativa manual; sin alerta automática (AUD-51)                                                                                               |
| Errores/latencia D1             | Fallos de D1 visibles en `/health` y logs                                           | `503` inmediato en `/health`; revisar logs      | `/health`, logs `health.db_failed` y `cron.*`                           | Parcial: `/health` 503 en fallo; **logs sin retención configurada en el repo**                                                                          |
| Respuestas 429                  | Cantidad de límites alcanzados                                                      | Revisión semanal; sin alerta automática         | `rate_limits` y logs                                                    | Revisión operativa manual                                                                                                                               |

Los SLO sin instrumentación automática son objetivos de revisión semanal. No se
presentan como medidos en producción hasta tener muestras reales.

## Umbral del Cron

- `SLO_CRON_STALE_SECONDS`: 600 s por defecto (10 minutos). Se puede ajustar
  entre 60 y 86400 s. En `wrangler.toml` queda fijado en `600`.
- El Cron corre cada minuto (`* * * * *`). 10 minutos sin éxito permite ver un
  fallo del Cron sin una alerta por un tick aislado.
- Si no existe fila en `cron_heartbeat` (por ejemplo, antes del primer tick tras
  aplicar la migración), `/health` devuelve `503`. Configurar el monitor externo
  después de confirmar el primer `200`.
- `consecutive_failures` y `last_error` se muestran en `/admin` (no en el
  `/health` público). `last_error` guarda solo el nombre de la clase de error,
  nunca el mensaje.
- `runScheduled` procesa monitores en serie dentro del tick y registra
  `last_tick_at`, `last_success_at` y fallos; no hay lock de concurrencia
  distribuido en el código. Si un tick supera el intervalo o coincide con otra
  invocación, pueden solaparse comprobaciones; revisar en la operación (F6).
- El fallo de un monitor aislado se registra (`checker.monitor_failed`) y no
  detiene el tick; un fallo del tick marca `consecutive_failures` y
  `last_error`.

## Presupuesto de error y revisión

- Incidencias que consumen presupuesto: `/health` en `503` por D1 o Cron vencido.
- No cuentan como incidencia: mantenimiento local sin tráfico, errores de un
  monitor aislado que el checker registra sin detener el tick, o fallos de
  webhook de un cliente.
- Revisión mensual: disponibilidad observada, alertas disparadas, causa raíz,
  tiempo hasta detectar y tiempo hasta recuperar. Sin postmortems largos; basta
  un registro breve en el runbook.
- **Estado F6 (2026-12-30):** no hay medición real de disponibilidad, alertas
  disparadas ni error budget; no existe un registro mensual ni un dueño con fecha
  más allá del fundador. Los logs de Workers no tienen retención/exportación
  configurada en el repositorio. El bus factor es único (un solo fundador).
- El monitor externo previsto es gratuito (UptimeRobot free tier) y avisa al
  email del fundador. Su configuración y verificación externa requieren
  aprobación explícita y red; pasos y estado en
  [cron-alert-runbook.md](cron-alert-runbook.md). Fecha propuesta por la
  auditoría para configurarlo y probar la alerta: **2027-01-08**.
- **RTO/RPO/BIA:** no hay valores aprobados. Propuesta de la auditoría (pendiente
  de aceptación del fundador): RPO ≤ 24 h para D1, RTO ≤ 4 h para rollback de
  Worker y ≤ 8 h para restore D1. Ver [tabletop-2026-12-30.md](tabletop-2026-12-30.md).

## Límites

- No hay email nativo, LLM ni servicios pagos.
- No se mide el heartbeat del agente lector en esta señal.
- No hay alertas automáticas para todos los SLI de revisión semanal.
- No hay status page ni comunicación automática de incidentes; ver
  [incident-response.md](../../phase3/incident-response.md) y hallazgos AUD-49/50/52.

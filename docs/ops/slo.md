# SLO — AlertLark (C17)

Fecha: 2026-12-29. Alcance: Worker principal `alertlark`, D1 `alertlark-db` y el
Cron de cada minuto. No cubre el agente lector: su heartbeat (`last_seen_at`) y
su umbral de offline (>10 min) son otra señal (E4/E10).

## Objetivo

Detectar de forma externa si el Cron deja de ejecutarse o si el Worker deja de
responder, a coste $0, sin email nativo y sin IA.

La señal principal es `GET /health`:

- `200` si D1 responde y el último tick correcto del Cron está dentro del umbral.
- `503` si falla D1 o si el heartbeat falta o está vencido.
- `Cache-Control: no-store`.
- Campos públicos: `ok`, `app` y `db` (respuesta mínima, AUD-12). El detalle de Cron (`last_tick_at`, `last_success_at`, `age_seconds`, `stale`, `consecutive_failures`, `last_error`, `stale_after_seconds`) se muestra solo en `/admin` (autenticado) y en los logs.

## SLI y SLO iniciales

| SLI                             | Definición                                                                          | SLO inicial                                     | Medición                                                                | Estado                                                                     |
| ------------------------------- | ----------------------------------------------------------------------------------- | ----------------------------------------------- | ----------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Disponibilidad del Worker       | `GET /health` responde `200`                                                        | ≥ 99,5 % en 30 días                             | Monitor externo gratuito cada 5 min                                     | Pendiente de verificación externa (requiere aprobación y red; ver runbook) |
| Frescura del Cron               | `/health` no devuelve `503` con `db: ok` (`age_seconds` ≤ `SLO_CRON_STALE_SECONDS`) | 100 % de las muestras externas; alerta si falla | Monitor externo sobre `/health`; detalle en `/admin` + `cron_heartbeat` | Activo en código                                                           |
| Latencia de endpoints críticos  | p95 de `/health`, landing, dashboard, API y reporte público                         | < 300 ms en entorno local                       | Test `PERF-01`                                                          | Presupuesto de referencia local                                            |
| Latencia de chequeo             | Duración de un tick del Cron                                                        | Revisión semanal; sin umbral automático todavía | Logs y medición local                                                   | Sin instrumentación de producción                                          |
| Tasa de verificación confirmada | `changes_confirmed` frente a candidatos/chequeos                                    | Revisión semanal; sin alerta automática         | `monitor_daily_stats`                                                   | Revisión operativa                                                         |
| Webhooks entregados             | Entregas correctas frente a fallidas en la ventana                                  | Revisión semanal; sin alerta automática         | `webhook_deliveries` e informe de cobertura                             | Revisión operativa                                                         |
| Callbacks aceptados             | Callbacks PayGate válidos frente a rechazados                                       | Revisión semanal; sin alerta automática         | Logs de billing y órdenes                                               | Revisión operativa                                                         |
| Errores/latencia D1             | Fallos de D1 visibles en `/health` y logs                                           | `503` inmediato en `/health`; revisar logs      | `/health`, logs `health.db_failed` y `cron.*`                           | Parcial                                                                    |
| Respuestas 429                  | Cantidad de límites alcanzados                                                      | Revisión semanal; sin alerta automática         | `rate_limits` y logs                                                    | Revisión operativa                                                         |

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

## Presupuesto de error y revisión

- Incidencias que consumen presupuesto: `/health` en `503` por D1 o Cron vencido.
- No cuentan como incidencia: mantenimiento local sin tráfico, errores de un
  monitor aislado que el checker registra sin detener el tick, o fallos de
  webhook de un cliente.
- Revisión mensual: disponibilidad observada, alertas disparadas, causa raíz,
  tiempo hasta detectar y tiempo hasta recuperar. Sin postmortems largos; basta
  un registro breve en el runbook.
- El monitor externo previsto es gratuito (UptimeRobot free tier) y avisa al
  email del fundador. Su configuración y verificación externa requieren
  aprobación explícita y red; pasos y estado en
  [cron-alert-runbook.md](cron-alert-runbook.md).

## Límites

- No hay email nativo, LLM ni servicios pagos.
- No se mide el heartbeat del agente lector en esta señal.
- No hay alertas automáticas para todos los SLI de revisión semanal.

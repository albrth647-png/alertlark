# Propuesta de intervalos: Free 1 h, Starter 30 min, Pro 10 min

**Fecha:** 2027-01-01
**Estado:** aprobado por el fundador e implementado en local el 2027-01-01 (sin commit, deploy ni aplicación de migraciones remotas). El análisis de consumo de abajo conserva los supuestos previos a la implementación; el cron ya incorpora jitter determinista y lote máximo por tick (`CHECK_BATCH_LIMIT`).

**Interpretación confirmada de la propuesta:**

| Plan    |        Precio | Intervalo actual | Intervalo propuesto | Cambio             |
| ------- | ------------: | ---------------: | ------------------: | ------------------ |
| Free    |            $0 |    6 h (360 min) |    **1 h (60 min)** | 6× más frecuente   |
| Starter | $19 / 30 días |     1 h (60 min) |          **30 min** | 2× más frecuente   |
| Pro     | $49 / 30 días |           15 min |          **10 min** | 1,5× más frecuente |

Solo se propone cambiar el intervalo mínimo por plan. El resto de límites actuales (monitores 1/15/60, retención 7/90/365 días, Evidence Reports 0/10/50 al mes, conectores 0/8/30 monitores conectados, etc.) se mantiene salvo decisión aparte. No se propone cambiar precios.

---

## 1. Por qué encaja la escalera

- **Free 1 h:** mejora la activación y deja probar “Know. Verify.” el mismo día en el único monitor del plan gratuito, sin dar Evidence Reports compartibles ni quitar volumen a Starter.
- **Starter 30 min:** mantiene una diferencia clara de frecuencia (Free 1 h → Starter 30 min) y refuerza el plan de agencia pequeña/freelancer.
- **Pro 10 min:** diferencia a Pro por cadencia real (3× más frecuente que Starter y 6× que Free), coherente con el posicionamiento de plan superior.

Escalera resultante: **1 h → 30 min → 10 min** (2× y 3× entre pasos; 6× de Free a Pro).

---

## 2. Límites gratuitos de Cloudflare que aplican

Según la documentación oficial de Cloudflare consultada el 2026-12-31:

| Recurso                    | Workers Free / D1 Free                                                                                                                   |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Requests al Worker         | 100.000 / día                                                                                                                            |
| CPU por invocación         | **10 ms** (también por cada tick del Cron)                                                                                               |
| Subrequests por invocación | **50** (la doc define subrequest incluyendo `fetch` y D1/KV/R2)                                                                          |
| Queries D1 por invocación  | La página de D1 indica 1.000 en Free; la de Workers fija 50 subrequests. Se usa **50 como caso conservador** y 1.000 como caso optimista |
| Filas leídas D1            | **5.000.000 / día**                                                                                                                      |
| Filas escritas D1          | **100.000 / día**                                                                                                                        |
| Almacenamiento D1          | 5 GB por cuenta; **máximo 500 MB por base** en Free                                                                                      |
| Cron                       | 1 tick/minuto = **1.440 invocaciones/día** (24 h)                                                                                        |

---

## 3. Qué consume el código actual

Referencias: `wrangler.toml` (`crons = ["* * * * *"]`), `src/modules/checker/index.ts` (`runScheduledTick`, `runScheduledTickWork`, `processMonitor`), `src/modules/shared/cron-heartbeat.ts`, `src/modules/billing/service.ts` (`expirePlans`), `src/modules/notifier/webhooks.ts` (`cleanupExpiredWebhookSecrets`), `src/modules/shared/rate-limit.ts`, `src/modules/billing/reconcile.ts`.

**Cada minuto, aunque no haya monitores vencidos:**

- ~9 consultas D1 fijas (heartbeat inicio y fin, candidatos pendientes, monitores due, `expirePlans`, `reconcilePendingOrders`, limpieza de secretos, limpieza de rate limits, reintentos de webhook).
- 2 filas escritas/minuto de heartbeat → **2.880 filas escritas/día**.
- Dos **scans completos cada minuto** sin índice:
  - `expirePlans` lee toda la tabla `users` cada minuto.
  - `cleanupExpiredWebhookSecrets` lee toda la tabla `monitors` cada minuto.
- Coste aproximado de esos scans: **1.440 filas leídas/día por usuario** + **1.440 filas leídas/día por monitor**, independientemente del intervalo.

**Por cada check normal (página sin cambios):**

- 1 `fetch` externo.
- 6 consultas D1: `getMonitor`, longitud del baseline, reglas activas, candidato pendiente, `UPDATE monitors` (toca el índice `idx_monitors_due`) y `UPSERT monitor_daily_stats`.
- ≈ **7 subrequests**, **~4 filas leídas** y **~2–3 filas escritas** por check.
- Si hay cambio: re-chequeo adicional (60 s por defecto) y escrituras de candidato/snapshot/evento/webhook → 2–3× ese check. No incluido en los cálculos base.

**Supuestos de cálculo:** 1 monitor Free, 15 monitores Starter y 60 monitores Pro, todos activos y al intervalo mínimo todo el día (peor caso). Filas escritas por check = 2,5. No incluye tráfico de dashboard/API, logins ni webhooks.

---

## 4. Consumo diario con la propuesta

| Concepto                                                |   Free 1 h | Starter 30 min |   Pro 10 min |
| ------------------------------------------------------- | ---------: | -------------: | -----------: |
| Monitores activos                                       |          1 |             15 |           60 |
| Checks por monitor/día                                  |         24 |             48 |          144 |
| **Checks del plan/día**                                 |     **24** |        **720** |    **8.640** |
| `fetch` de páginas/día                                  |         24 |            720 |        8.640 |
| Consultas D1 propias/día (6/check)                      |        144 |          4.320 |       51.840 |
| Filas escritas D1/día (2,5/check)                       |         60 |          1.800 |       21.600 |
| Filas leídas D1 por checks/día (4/check)                |         96 |          2.880 |       34.560 |
| Filas leídas por scans atribuibles/día*                 |      2.880 |         23.040 |       87.840 |
| **Total filas leídas D1/día aprox.**                    | **~2.976** |    **~25.920** | **~122.400** |
| Pico de subrequests en un tick si todos vencen juntos** |        ~16 |           ~114 |         ~429 |
| Promedio de checks/minuto del plan                      |     ~0,017 |            0,5 |            6 |

\* Scans: 1.440 por usuario + 1.440 por monitor (1 monitor Free; 15 monitores Starter; 60 monitores Pro).
\** 9 subrequests fijos del tick + 7 por check (1 fetch + 6 consultas D1). En la práctica los monitores pueden quedar escalonados, pero el código actual asigna `next_check_at = now + interval`, por lo que los monitores creados en el mismo minuto vencen juntos.

### Coste de la propuesta frente a la cuota gratuita (un usuario al máximo)

| Plan           | Checks/día vs objetivo TRD Free (2.400/día) | Filas escritas/día vs 100k | Filas leídas/día vs 5M | Pico subrequests vs 50 por tick |
| -------------- | ------------------------------------------: | -------------------------: | ---------------------: | ------------------------------: |
| Free 1 h       |                                     24 (1%) |                 60 (0,06%) |         ~2.976 (0,06%) |                      ~16 (cabe) |
| Starter 30 min |                                   720 (30%) |               1.800 (1,8%) |        ~25.920 (0,52%) |                 ~114 (**2,3×**) |
| Pro 10 min     |                            8.640 (**360%**) |             21.600 (21,6%) |       ~122.400 (2,45%) |                 ~429 (**8,6×**) |

Además, cada cuenta suma aparte los **~12.960 queries/día** (9×1.440) y **2.880 escrituras/día** del cron/heartbeat, compartidos entre todos los planes.

---

## 5. Cuántos usuarios soporta Cloudflare Free

### 5.1 Solo usuarios Free a 1 h (1 monitor cada uno)

| Cuello                                                 |                                            Techo bruto |  Techo con margen |
| ------------------------------------------------------ | -----------------------------------------------------: | ----------------: |
| 50 subrequests por tick del Cron (conservador)         |                                          ~350 usuarios | ~200–300 usuarios |
| CPU 10 ms por tick (objetivo TRD: 100 monitores a 1 h) |                                     ~100–250 monitores | ~100–200 usuarios |
| Filas leídas D1 (5M/día)                               |                                           ~1.650–1.700 |      ~1.200–1.400 |
| Filas escritas D1 (100k/día)                           |                                                 ~1.600 |            ~1.200 |
| Storage D1 (500 MB/base)                               | ~1.000–1.500 si cambian a diario; más si son estáticas |                 — |

**Resultado práctico:** con el código actual y cuenta Free, ~**200–300 usuarios Free activos** con 1 monitor a 1 h es el rango cómodo. El techo estructural de D1 hoy es ~1.200–1.600 usuarios por los scans sin índice. Con `Workers Paid` ($5/mes) y los índices correspondientes se supera ese techo; el propio `blueprint/TRD.md` (NFR-3) fija 100 monitores a 1 h como objetivo Free y pide migrar a Workers Paid antes de ~250 monitores activos o 5 min generalizado.

### 5.2 Starter a 30 min

- Un Starter al máximo (15 monitores, 720 checks/día) consume 1,8% de las escrituras diarias Free y 0,52% de las lecturas, pero **su pico de 15 monitores vencidos a la vez son ~114 subrequests en un tick**, por encima del tope conservador de 50. Con escalonamiento de monitores el promedio es 0,5 checks/minuto, pero hoy no hay jitter.
- Por cuotas diarias, la cuenta Free aguantaría ~55 Starter maximizados por escrituras y ~190 por lecturas (sin contar Free ni Pro ni el resto de tráfico), pero **el límite por invocación y la CPU pegan antes**.
- Con escalonamiento/lotes o `Workers Paid`, el techo de escrituras pasa a ~925 Starter maximizados en el plan Paid de $5/mes (50M escrituras/mes).

### 5.3 Pro a 10 min

- Un Pro al máximo (60 monitores, 8.640 checks/día) consume **3,6× el objetivo de 2.400 checks/día** que el TRD marca para Workers Free y **21,6% de las escrituras diarias gratuitas**.
- En la cuenta Free, por escrituras caben ~**4 Pro maximizados** (4×21.600 = 86.400 + 2.880 heartbeat = 89.280; el quinto ya supera 100k). Por lecturas (sin índices) cabrían ~40, pero el pico de 60 monitores vencidos a la vez son ~429 subrequests (y 60 `fetch` si solo se contaran los fetch), por encima del tope de 50 en cualquier lectura.
- **Conclusión:** Pro a 10 min con 60 monitores **no es viable de forma responsable en Cloudflare Free tal como está el código**. Requiere como mínimo:
  1. `Workers Paid` ($5/mes), financiado con los primeros ingresos (un solo Starter de $19 lo cubre).
  2. Escalonar `next_check_at`/procesar por lotes para que ningún tick supere los subrequests/CPU.
  3. Índices para los dos scans por minuto.
  4. Prueba de carga antes de activar la oferta.

En Workers Paid ($5/mes), con 10.000 subrequests/invocación, 30 s de CPU por defecto en cron (<1 h), 25B filas leídas/mes y 50M filas escritas/mes:

- ~**77 Pro maximizados** por escrituras mensuales (648k escrituras/mes cada uno) y ~6.800 por lecturas sin índices; con índices las lecturas bajan a ~1,04M/mes por Pro (techo por lecturas mucho mayor).
- ~**925 Starter maximizados** por escrituras mensuales.
- ~**27.700 usuarios Free maximizados** por escrituras mensuales.
- El límite de wall time del Cron (15 min) y el procesamiento secuencial de `fetch` pueden pegar antes que las cuotas de D1; hay que medirlo con carga real.

---

## 6. Riesgos y decisiones abiertas

1. **Aprobación de producto (resuelta):** escalera 1 h / 30 min / 10 min aprobada sin cambios de precios ni otros límites; decisión registrada en `blueprint/MEMORY.md` y replicada en PRD, landing, `/terms`, playbooks y tests.
2. **Cloudflare Free vs Paid (pendiente):** con Pro a 10 min el plan Free de Cloudflare no alcanza. `Workers Paid` ($5/mes) queda como prerrequisito operativo antes de abrir Pro 10 min en producción; el presupuesto $0 se mantiene hasta que haya ingresos y un pago de $19/$49 lo cubre.
3. **Arquitectura del cron (parcial):** implementados jitter determinista de hasta 10 % hacia adelante (`nextCheckAt`) y lote máximo por tick `CHECK_BATCH_LIMIT=5` (tope 500), con candidatos vencidos primero; falta prueba de carga y medición real de CPU/subrequests.
4. **Índices D1 (pendiente):** añadir índices para `expirePlans` (`users` plan/expiración) y `cleanupExpiredWebhookSecrets` (`monitors` webhook_secret_prev_expires_at) antes de crecer; hoy implican ~1.440 filas leídas/día por usuario y por monitor. La migración aditiva `migrations/0023_add_scan_indexes.sql` está propuesta en local, sin revisar ni aplicar; requiere backup previo y aplicación manual.
5. **Conectores (abierto, sin cambio):** el límite actual `maxConnectedChecksPerDay = 48` por conexión choca con los nuevos intervalos (Starter 30 min = 48 checks/día por monitor conectado; Pro 10 min = 144/día). No se anuncian conectores en beta cerrada y no se cambió el límite; si se abren más adelante hay que recalcularlo o el intervalo conectado no será real.
6. **Monitores existentes (abierto):** el intervalo se guarda por monitor; cambiar el mínimo no acelera los monitores ya creados (conservan su intervalo guardado hasta editarlos). Decidir si se migran los monitores existentes o se dejan como están; la propuesta es no acelerarlos automáticamente.
7. **Consumo compartido:** los límites de Cloudflare son de la cuenta; si los Free agotan D1/Workers, afectan también a Starter/Pro. Conviene monitorizar uso y pasar a Paid con margen.
8. **Páginas que cambian mucho:** cada cambio añade re-chequeo y escrituras; puede multiplicar el consumo 2–3×. Pro a 10 min con páginas ruidosas puede acercar antes los límites.

---

## 7. Estado de implementación (2027-01-01, local)

- **Hecho:** `src/modules/shared/plans.ts` con `minIntervalMinutes` Free 60, Starter 30, Pro 10; `/terms` actualizado; landing y playbooks consumen `PLANS`; `blueprint/` y tests actualizados; `test/plan-intervals.test.ts` cubre escalera, jitter, parseo de `CHECK_BATCH_LIMIT` y drenaje en varios ticks; `src/modules/checker/index.ts` usa `nextCheckAt` y lote acotado.
- **Pendiente:** revisar, respaldar y aplicar manualmente la migración aditiva `0023_add_scan_indexes.sql` (índices de scans); prueba de carga y medición de CPU/subrequests; activar `Workers Paid` ($5/mes) antes de abrir Pro 10 min en producción; decidir si se migran monitores existentes; revisar `maxConnectedChecksPerDay` si se abre el uso de conectores a 30/10 min; desplegar solo tras esos prerrequisitos.

---

## Fuentes internas y externas consultadas

- Código: `src/modules/shared/plans.ts`, `src/modules/checker/index.ts`, `src/modules/monitors/input.ts`, `src/modules/monitors/service.ts`, `src/modules/billing/service.ts`, `src/modules/billing/reconcile.ts`, `src/modules/notifier/webhooks.ts`, `src/modules/shared/rate-limit.ts`, `src/modules/shared/cron-heartbeat.ts`, `wrangler.toml`, `migrations/0001_init.sql`–`0022_phase4_agent_approvals.sql`.
- Documentación: `blueprint/TRD.md` (NFR-3), `blueprint/PRD.md`, `blueprint/MEMORY.md`, `docs/ops/audit-findings-2026-12-30.md`.
- Cloudflare: <https://developers.cloudflare.com/workers/platform/limits/>, <https://developers.cloudflare.com/d1/platform/limits/>, <https://developers.cloudflare.com/d1/platform/pricing/>, <https://developers.cloudflare.com/workers/configuration/cron-triggers/>.

**Nota de honestidad:** no se ejecutó prueba de carga ni se midió CPU real; los números son estimaciones a partir del código y de los límites documentados. La discrepancia 50 subrequests vs 1.000 queries D1 por invocación debe confirmarse en el dashboard de Cloudflare con una prueba real.

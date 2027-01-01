# Propuesta de intervalos: Free 1 h, Starter 30 min, Pro 15 min (revisión por presupuesto $0)

**Fecha:** 2027-01-01
**Estado:** vigente en local el 2027-01-01 (sin deploy ni aplicación de migraciones remotas desde esta tarea). El fundador aprobó inicialmente la escalera **Free 1 h / Starter 30 min / Pro 10 min**; ese mismo día, con presupuesto $0 y sin poder activar Workers Paid ($5/mes), decidió **Pro 15 min por ahora** y dejó Pro 10 min diferido hasta contar con Workers Paid y subir `CHECK_BATCH_LIMIT` con margen. La base 60/30/10 quedó en el commit `be34b96` —que también contiene archivos ajenos—, con la rama `feat/scan-indexes-and-intervals` publicada en origin y `master` local 1 commit por delante de `origin/master`; el ajuste de Pro a 15 min está en el working tree sin commitear. El cron ya incorpora jitter determinista y lote máximo por tick (`CHECK_BATCH_LIMIT=5`). El análisis de consumo de abajo muestra la escalera vigente (Pro 15) y conserva la referencia histórica de Pro 10 como decisión diferida.

**Interpretación de la propuesta y revisión:**

| Plan    |        Precio | Intervalo original |     Propuesta inicial |    Vigente (2027-01-01) |
| ------- | ------------: | -----------------: | --------------------: | ----------------------: |
| Free    |            $0 |      6 h (360 min) |      **1 h (60 min)** |        **1 h (60 min)** |
| Starter | $19 / 30 días |       1 h (60 min) |            **30 min** |              **30 min** |
| Pro     | $49 / 30 días |             15 min | **10 min** (diferido) | **15 min** (sin cambio) |

Solo se cambia el intervalo mínimo por plan. El resto de límites actuales (monitores 1/15/60, retención 7/90/365 días, Evidence Reports 0/10/50 al mes, conectores 0/8/30 monitores conectados, etc.) se mantiene salvo decisión aparte. No se cambian precios.

---

## 1. Por qué encaja la escalera

- **Free 1 h:** mejora la activación y deja probar “Know. Verify.” el mismo día en el único monitor del plan gratuito, sin dar Evidence Reports compartibles ni quitar volumen a Starter.
- **Starter 30 min:** mantiene una diferencia clara de frecuencia (Free 1 h → Starter 30 min) y refuerza el plan de agencia pequeña/freelancer.
- **Pro 15 min (vigente por presupuesto $0):** mantiene la diferenciación de Pro por cadencia real (2× más frecuente que Starter y 4× que Free) sin exigir Workers Paid para un usuario; Pro 10 min (3× Starter, 6× Free) fue la propuesta inicial y queda diferido hasta que haya ingresos para Workers Paid y se suba `CHECK_BATCH_LIMIT`.

Escalera vigente: **1 h → 30 min → 15 min** (2× entre cada paso; 4× de Free a Pro). La escalera inicialmente propuesta era **1 h → 30 min → 10 min** (2× y 3×; 6× de Free a Pro), pendiente de presupuesto.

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

## 4. Consumo diario con la escalera vigente

| Concepto                                               |   Free 1 h | Starter 30 min |   Pro 15 min |
| ------------------------------------------------------ | ---------: | -------------: | -----------: |
| Monitores activos                                      |          1 |             15 |           60 |
| Checks por monitor/día                                 |         24 |             48 |           96 |
| **Checks del plan/día**                                |     **24** |        **720** |    **5.760** |
| `fetch` de páginas/día                                 |         24 |            720 |        5.760 |
| Consultas D1 propias/día (6/check)                     |        144 |          4.320 |       34.560 |
| Filas escritas D1/día (2,5/check)                      |         60 |          1.800 |       14.400 |
| Filas leídas D1 por checks/día (4/check)               |         96 |          2.880 |       23.040 |
| Filas leídas por scans atribuibles/día*                |      2.880 |         23.040 |       87.840 |
| **Total filas leídas D1/día aprox.**                   | **~2.976** |    **~25.920** | **~110.880** |
| Pico de subrequests sin lote/jitter (60 vencen juntos) |        ~16 |           ~114 |         ~429 |
| Promedio de checks/minuto del plan (nominal)           |     ~0,017 |            0,5 |            4 |

\* Scans: 1.440 por usuario + 1.440 por monitor (1 monitor Free; 15 monitores Starter; 60 monitores Pro).
\** 9 subrequests fijos del tick + 7 por check (1 fetch + 6 consultas D1). Con el jitter determinista y el lote de 5 implementados, ningún tick procesa más de 5 checks: el pico real queda acotado a ~44 subrequests (9 + 5×7), por debajo de los 50 conservadores, y los monitores vencidos restantes se drenan en ticks siguientes. Un Pro a 15 min con jitter medio (~5 %) ronda **5.486 checks/día (~3,8/min)**; uno a 10 min rondaría 8.229/día (~5,7/min).

### Coste de la escalera vigente frente a la cuota gratuita (un usuario al máximo)

| Plan           | Checks/día vs objetivo TRD Free (2.400/día) | Filas escritas/día vs 100k | Filas leídas/día vs 5M | Pico sin lote/jitter vs 50 por tick |
| -------------- | ------------------------------------------: | -------------------------: | ---------------------: | ----------------------------------: |
| Free 1 h       |                                     24 (1%) |                 60 (0,06%) |         ~2.976 (0,06%) |                          ~16 (cabe) |
| Starter 30 min |                                   720 (30%) |               1.800 (1,8%) |        ~25.920 (0,52%) |                     ~114 (**2,3×**) |
| Pro 15 min     |                            5.760 (**240%**) |             14.400 (14,4%) |       ~110.880 (2,22%) |                     ~429 (**8,6×**) |

Con lote 5 y jitter el pico real por tick queda en ~44 subrequests; el límite que aprieta es el **cupo global del lote** (5 checks/min = 7.200/día): un Pro a 15 min con jitter consume ~76 % de ese cupo. Además, cada cuenta suma aparte los **~12.960 queries/día** (9×1.440) y **2.880 escrituras/día** del cron/heartbeat, compartidos entre todos los planes.

### 4.1 Referencia histórica: Pro 10 min (propuesta inicial, diferida)

Con Pro a 10 min (144 checks/monitor/día): 8.640 checks/día del plan (360 % del objetivo TRD), 51.840 consultas D1 propias, 21.600 filas escritas/día (21,6 %), 34.560 filas leídas por checks + 87.840 por scans ≈ **122.400 filas leídas/día** (2,45 %), ~429 subrequests sin lote y ~6/min nominales (~5,7/min con jitter). Supera el techo global del lote de 5/min, por lo que queda diferido hasta activar Workers Paid y subir `CHECK_BATCH_LIMIT` con margen; el detalle se conserva en las secciones 5.3 y 6.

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

- Un Starter al máximo (15 monitores, 720 checks/día) consume 1,8% de las escrituras diarias Free y 0,52% de las lecturas. Su pico sin lote/jitter serían ~114 subrequests en un tick (por encima de 50), pero con el jitter determinista y el lote de 5 ya implementados ningún tick procesa más de 5 checks (~44 subrequests como máximo) y el promedio es 0,5 checks/minuto.
- Por cuotas diarias, la cuenta Free aguantaría ~55 Starter maximizados por escrituras y ~190 por lecturas (sin contar Free ni Pro ni el resto de tráfico), pero **el cupo global del lote (5 checks/min) limita a ~10 Starter maximizados a la vez** antes de tener que subir `CHECK_BATCH_LIMIT`, y la CPU por tick puede pegar antes.
- Con `Workers Paid`, el techo de escrituras pasa a ~925 Starter maximizados en el plan de $5/mes (50M escrituras/mes), siempre que se suba también el lote.

### 5.3 Pro a 15 min (vigente) y Pro a 10 min (diferido)

**Pro 15 min (vigente).** Un Pro al máximo (60 monitores, 96 checks/monitor/día = **5.760 checks/día**, ~5.486/día con jitter medio, ~3,8/min) consume **2,4× el objetivo de 2.400 checks/día** que el TRD marca para Workers Free y **14,4 % de las escrituras diarias gratuitas** (14.400/día). En la cuenta Free:

- Por escrituras caben ~**6 Pro maximizados** (6×14.400 = 86.400 + 2.880 heartbeat = 89.280; el séptimo ya supera 100k). Por lecturas (sin índices) cabrían bastantes más.
- Con el lote de 5 y el jitter implementados, ningún tick procesa más de 5 checks (~44 subrequests, por debajo de 50), y un solo Pro con jitter consume ~3,8/min de los 5/min globales (~76 % del cupo total del lote). Cabe **para un usuario**, pero el cupo global solo alcanza para ~79 monitores a 15 min o ~300 a 1 h en total.
- **Conclusión:** Pro a 15 min es viable “por ahora” en Cloudflare Free para un usuario con el lote 5 y el jitter, sin Workers Paid, sujeto a prueba de carga, índices y vigilancia de la cola (los candidatos comparten el cupo). Varios Pro maximizados a la vez no caben en el lote global de 5/min.
- **Requisitos antes de desplegar:** índices para los dos scans por minuto (migración `0023`), prueba de carga y medición real de CPU/subrequests/cola. No requiere Workers Paid para la escalera actual.

**Pro 10 min (propuesta inicial, diferida).** Un Pro al máximo tendría 144 checks/monitor/día = **8.640 checks/día** (~8.229/día con jitter, ~5,7/min), **3,6× el objetivo de 2.400/día** y **21,6 % de las escrituras diarias gratuitas**. En Cloudflare Free, el techo del lote de 5/min (7.200/día, candidatos incluidos) queda por debajo de su consumo medio, así que **no es viable de forma responsable tal como está el código**. Requiere como mínimo:

1. `Workers Paid` ($5/mes), financiado con los primeros ingresos (un solo Starter de $19 lo cubre).
2. Subir `CHECK_BATCH_LIMIT` con margen (≥6 de media) y procesar por lotes para que ningún tick supere subrequests/CPU.
3. Índices para los dos scans por minuto (migración `0023`).
4. Prueba de carga antes de activar la oferta.

En Workers Paid ($5/mes), con 10.000 subrequests/invocación, 30 s de CPU por defecto en cron (<1 h), 25B filas leídas/mes y 50M filas escritas/mes (cálculo histórico para Pro 10):

- ~**77 Pro 10 maximizados** por escrituras mensuales (648k escrituras/mes cada uno) y ~6.800 por lecturas sin índices; con índices las lecturas bajan a ~1,04M/mes por Pro (techo por lecturas mucho mayor). Un Pro 15 generaría ~432k escrituras/mes, con más margen.
- ~**925 Starter maximizados** por escrituras mensuales.
- ~**27.700 usuarios Free maximizados** por escrituras mensuales.
- El límite de wall time del Cron (15 min) y el procesamiento secuencial de `fetch` pueden pegar antes que las cuotas de D1; hay que medirlo con carga real.

---

## 6. Riesgos y decisiones abiertas

1. **Aprobación de producto (resuelta y revisada):** el fundador aprobó inicialmente 1 h / 30 min / 10 min sin cambios de precios ni otros límites; el mismo 2027-01-01, con presupuesto $0, decidió **Pro 15 min por ahora** y dejó Pro 10 min diferido hasta contar con Workers Paid y subir el lote. Escalera vigente: **1 h / 30 min / 15 min**, registrada en `blueprint/MEMORY.md` y replicada en PRD, landing, `/terms`, playbooks y tests.
2. **Cloudflare Free vs Paid (matizada por presupuesto $0):** la escalera vigente con Pro 15 min cabe para un usuario en Workers Free con el lote 5 y el jitter; `Workers Paid` ($5/mes) **no es prerrequisito actual** y no se activa con presupuesto $0. Pro 10 min (~8.229/día, ~5,7/min) sí exigiría Workers Paid, subir `CHECK_BATCH_LIMIT` con margen (≥6 de media), índices y prueba de carga; el presupuesto $0 se mantiene hasta que haya ingresos (un pago de $19/$49 lo cubre).
3. **Arquitectura del cron (parcial):** implementados jitter determinista de hasta 10 % hacia adelante (`nextCheckAt`) y lote máximo por tick `CHECK_BATCH_LIMIT=5` (tope 500, default conservador alineado con los 50 subrequests de Workers Free), con candidatos vencidos primero. **Techo del lote:** 5 checks/minuto = 7.200 checks/día globales (los candidatos compiten por el mismo cupo); un Pro maximizado a 15 min con jitter ronda 5.486 checks/día (~3,8/min) y consume ~76 % de ese cupo (~79 monitores a 15 min o ~300 a 1 h en total), así que cabe para un usuario pero no para varios Pro maximizados. Pro 10 min (~8.229/día, ~5,7/min) queda diferido: antes de abrirlo hay que subir `CHECK_BATCH_LIMIT` con margen junto con Workers Paid y medir carga real de CPU/subrequests. **Posible inanición:** los candidatos vencidos tienen prioridad absoluta dentro del lote; una cola sostenida de ≥5 candidatos/minuto puede retrasar monitores regulares. El riesgo está acotado porque cada candidato se resuelve o expira en ≤3 intentos y solo se genera desde chequeos previos, pero debe validarse con carga real y, si aparece, reservar cupo para monitores vencidos.
4. **Índices D1 (pendiente):** añadir índices para `expirePlans` (`users` plan/expiración) y `cleanupExpiredWebhookSecrets` (`monitors` webhook_secret_prev_expires_at) antes de crecer; hoy implican ~1.440 filas leídas/día por usuario y por monitor. La migración aditiva `migrations/0023_add_scan_indexes.sql` está propuesta en local; requiere backup previo y aplicación manual. `docs/ops/continuity.md` (cambios ajenos sin commitear) registra la `0023` y el backfill `checkout_url` como aplicados/verificados en D1 remota; esa aplicación no fue verificada por esta tarea y debe confirmarse antes de desplegar.
5. **Conectores (abierto, sin cambio):** el límite actual `maxConnectedChecksPerDay = 48` por conexión choca con los nuevos intervalos (Starter 30 min = 48 checks/día por monitor conectado; Pro 15 min nominal = 96/día, pero queda limitado a 48; Pro 10 min = 144/día). No se anuncian conectores en beta cerrada y no se cambió el límite; si se abren más adelante hay que recalcularlo o el intervalo conectado no será real.
6. **Monitores existentes (abierto):** el intervalo se guarda por monitor; cambiar el mínimo no acelera los monitores ya creados (conservan su intervalo guardado hasta editarlos). Decidir si se migran los monitores existentes o se dejan como están; la propuesta es no acelerarlos automáticamente.
7. **Consumo compartido:** los límites de Cloudflare son de la cuenta; si los Free agotan D1/Workers, afectan también a Starter/Pro. Conviene monitorizar uso y pasar a Paid con margen.
8. **Páginas que cambian mucho:** cada cambio añade re-chequeo y escrituras; puede multiplicar el consumo 2–3×. Pro a 15 min con páginas ruidosas puede acercar antes los límites (Pro 10 min lo haría más rápido; sigue diferido).

---

## 7. Estado de implementación (2027-01-01, local)

- **Hecho:** `src/modules/shared/plans.ts` con `minIntervalMinutes` Free 60, Starter 30, Pro 15 (la base 60/30/10 está en `be34b96`; el ajuste a 15 está sin commitear); `/terms` actualizado a Pro “every 15 minutes or slower”; landing y playbooks consumen `PLANS`; `blueprint/` y tests actualizados; `test/plan-intervals.test.ts` cubre escalera, jitter, parseo de `CHECK_BATCH_LIMIT` y drenaje en varios ticks; `src/modules/checker/index.ts` usa `nextCheckAt` y lote acotado.
- **Pendiente:** revisar, respaldar y aplicar manualmente la migración aditiva `0023_add_scan_indexes.sql` (índices de scans; ver estado en `docs/ops/continuity.md`, a confirmar antes de desplegar); prueba de carga y medición de CPU/subrequests/cola; decidir si se migran monitores existentes; revisar `maxConnectedChecksPerDay` si se abre el uso de conectores a 30/15 min; desplegar solo tras esos prerrequisitos. **Pro 10 min sigue diferido:** retomarlo exige activar `Workers Paid` ($5/mes), subir `CHECK_BATCH_LIMIT` con margen (≥6 de media), aplicar índices y medir carga; no es prerrequisito de la escalera actual.

---

## Fuentes internas y externas consultadas

- Código: `src/modules/shared/plans.ts`, `src/modules/checker/index.ts`, `src/modules/monitors/input.ts`, `src/modules/monitors/service.ts`, `src/modules/billing/service.ts`, `src/modules/billing/reconcile.ts`, `src/modules/notifier/webhooks.ts`, `src/modules/shared/rate-limit.ts`, `src/modules/shared/cron-heartbeat.ts`, `wrangler.toml`, `migrations/0001_init.sql`–`0022_phase4_agent_approvals.sql`.
- Documentación: `blueprint/TRD.md` (NFR-3), `blueprint/PRD.md`, `blueprint/MEMORY.md`, `docs/ops/audit-findings-2026-12-30.md`.
- Cloudflare: <https://developers.cloudflare.com/workers/platform/limits/>, <https://developers.cloudflare.com/d1/platform/limits/>, <https://developers.cloudflare.com/d1/platform/pricing/>, <https://developers.cloudflare.com/workers/configuration/cron-triggers/>.

**Nota de honestidad:** no se ejecutó prueba de carga ni se midió CPU real; los números son estimaciones a partir del código y de los límites documentados. La discrepancia 50 subrequests vs 1.000 queries D1 por invocación debe confirmarse en el dashboard de Cloudflare con una prueba real.

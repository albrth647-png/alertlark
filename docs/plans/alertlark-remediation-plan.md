# Project Plan: AlertLark — Remediación de auditoría y cierre de lanzamiento

> **Nota de estado (2026-12-30):** las menciones a `CONNECTORS_ENABLED=false` o conectores “no desplegados” son históricas. Estado vigente en [docs/ops/status-clarification-2026-12-30.md](../ops/status-clarification-2026-12-30.md): conectores activos solo en beta cerrada del fundador (`CONNECTORS_ENABLED=true`, MCP/WebMCP apagados); Web Bot Auth WB-1–WB-4 activos en `workers.dev` (`WEB_BOT_AUTH_ENABLED=true`, WB-5/dominio propio y la integración con jobs pendientes); migraciones `0001`–`0022` aplicadas según documentación operativa del 2026-12-29; P9 diferida y P10–P13 pendientes de evidencia.

**Generated:** 2026-12-25
**Status:** Active — P1–P8 completados (2026-12-25); P9 diferida por decisión del fundador (2026-12-27) con trigger aprobado el 2026-12-28; P10–P13 pendientes
**Owner:** @albrth647-png
**Base auditada:** `606d923` · 2026-12-25
**Documentos relacionados:** [Plan de completitud](alertlark-completeness-plan.md) · [Prioridades P0–P4 y auditoría de cobertura](alertlark-priority-roadmap.md) · [MEMORY](../../blueprint/MEMORY.md) · [Fase 0](../../phase0/README.md) · [Fase 1](../../phase1/README.md) · [Fase 2](../../phase2/README.md) · [Fase 3](../../phase3/README.md)

> **IDs provisionales:** `P1`–`P13` son ids locales de planificación. Se sustituirán por los números reales de GitHub cuando se creen los issues. Los issues existentes `#1` y `#3` se referencian, pero no se duplican.

## Overview

Plan para corregir todas las brechas detectadas entre la documentación y el código real de AlertLark, migrar el correo de soporte a `sopothlark@gmail.com` y cerrar los bloqueos operativos de lanzamiento. Mantiene el alcance del MVP, el presupuesto de infraestructura de $0. `PAYMENTS_ENABLED=true` se activó por decisión explícita del fundador el 2026-12-25; P10/P11 siguen pendientes de evidencia y el pago real de prueba no se ha ejecutado.

## Estado de ejecución (actualizado 2026-12-28)

- **P1–P8:** completados y desplegados en `master`: P1/P2 en `6bdf114`; P3–P7 en `fa0d6ee`, desplegados y verificados en producción el 2026-12-25 (sin migraciones nuevas, `PAYMENTS_ENABLED=true`); P8 documentado en esta pasada.
- **P9:** **diferida por decisión del fundador (2026-12-27)**; se reanuda cuando el prototipo de agente/conectores y C6–C18 estén mínimamente listos, y siempre antes del registro público o de escalar planes (coordinada con P11). No ejecutada y sin evidencia real; requiere outreach, samples, entrevistas, compromisos, pago real y decisión humana con evidencia verificable cuando se retome.
- **P10–P13:** pendientes (checklist legal/fiscal, runbook/prueba de pago y expiración, QA de lanzamiento/beta y rollback/restore).
- **Estado posterior (2026-12-28):** Gate 0 aprobado; C1–C5 de Fase 4 desplegados en producción (migraciones `0008`–`0013` aplicadas en D1 remota con backup previo; `/health` OK); suite actual 31 archivos/301 tests. Ver `docs/plans/alertlark-implementation-plan-2026-12-27.md`.

## Goals

- Corregir todas las discrepancias contrato-código: FR-17, Evidence Reports, API keys, secreto anterior de webhook y retención de waitlist.
- Aplicar `sopothlark@gmail.com` en configuración, código, páginas públicas, tests y documentación operativa.
- Actualizar la documentación obsoleta, incluidos `docs/plans/alertlark-completeness-plan.md` y `docs/plans/alertlark-priority-roadmap.md`.
- Cerrar la validación de Fase 0, la revisión legal/fiscal, el pago real de prueba, el QA de lanzamiento y la prueba de rollback/restore.
- No activar cobros ni ampliar features fuera del alcance aprobado (en esa fecha; los pagos se activaron el 2026-12-25 por decisión explícita del fundador y P10/P11 siguen pendientes).

## Scope

### Incluido

- Correcciones de código y tests de las brechas de la auditoría.
- Limpieza y actualización de documentación operativa y contractual.
- Runbooks y evidencia operativa de pago de prueba, expiración, legal/fiscal, QA y rollback.
- Validación humana de Fase 0 y onboarding beta.

### Fuera de alcance

- Conectores de aplicaciones: WIP en rama `feat/connectors` (C2–C4 implementados localmente, no desplegados); `CONNECTORS_ENABLED=false`; migración `0008` corregida y aplicada en D1 remota el 2026-12-28.
- Features de los issues existentes `#2` y `#4`–`#12`.
- Activar `PAYMENTS_ENABLED=true`: queda condicionado a `#1`, P10 y P11.
- IA/LLM, MCP, screenshots, navegador headless, canales nativos, white-label y plan Agency.
- Cambios de precio, planes, límites o retención de datos fuera de P7.

## Decisiones y supuestos

- **Waitlist (P7):** se recomienda alinear `SCHEMA.md` y `/privacy` a **90 días desde el alta o solicitud de borrado**, que es lo que ya ejecuta la purga. Mantener “contactado + 90 días” exigiría migración y un mecanismo para marcar contacto.
- **API keys (P5):** se recomienda eliminar `al_test_` del contrato porque no tiene semántica ni permisos definidos; solo se emiten y aceptan `al_live_`. Si el fundador quiere keys de prueba reales, hay que definir su modo y permisos antes de implementar.
- **Correo (P1):** `sopothlark@gmail.com` es el correo oficial indicado por el fundador. La recepción efectiva en el buzón fue confirmada manualmente por el fundador el 2026-12-25.
- **CI/CD (P8):** se documenta el flujo real: rama `master`, checks + backups + deploy de ambos Workers en CI, migraciones D1 manuales con backup previo. No se automatizan migraciones sin aprobación explícita.
- **Pago real (P10–P11, `#1`):** no se abre el cobro al público; se usa el procedimiento controlado del runbook y se registra evidencia redaccionada sin datos de tarjeta ni secretos.
- **Estimaciones:** escala powers-of-two, máximo 8 puntos por issue; para el cronograma se asume `1 punto = 1 día` y ejecución en paralelo cuando no hay dependencia.
- **Sub-skills:** `issue-decomposition`, `dependency-mapping` y `timeline-planning` se ejecutaron inline porque no estaban disponibles como skills separadas en esta sesión. La arquitectura usó `architecture-diagramming`.

## System Architecture

```mermaid
flowchart TB
  subgraph Clients[Clientes]
    Browser[Navegador - landing dashboard reportes]
    APIClient[Cliente REST API]
    Reader[Cliente de agencia lee reporte publico]
  end
  subgraph Edge[Cloudflare Edge]
    Worker[Worker principal AlertLark - Hono]
    Cron[Cron Trigger cada minuto]
    Proxy[Worker proxy checkout PayGate]
  end
  subgraph Modules[Modulos internos]
    Web[web - SSR y formularios]
    API[api - REST v1]
    Auth[auth - OAuth sesiones API keys]
    Checker[checker - chequeo verificacion scheduler]
    Notifier[notifier - firma HMAC entregas replay rotacion]
    Evidence[evidence - reportes congelados]
    Billing[billing - ordenes callback reconciliacion purga]
  end
  subgraph Data[Datos]
    D1[(D1 SQLite)]
  end
  subgraph External[Externos]
    GitHub[GitHub OAuth]
    Sites[Sitios web objetivo]
    PayGate[PayGate.to]
    Hooks[Webhooks de clientes]
    Actions[GitHub Actions - checks backup deploy]
  end
  Browser --> Worker
  APIClient --> Worker
  Reader --> Worker
  Browser --> Proxy
  Cron --> Worker
  Worker --> Web
  Worker --> API
  Worker --> Auth
  Worker --> Checker
  Worker --> Notifier
  Worker --> Evidence
  Worker --> Billing
  Web --> D1
  API --> D1
  Auth --> D1
  Checker --> D1
  Notifier --> D1
  Evidence --> D1
  Billing --> D1
  Auth --> GitHub
  Checker --> Sites
  Notifier --> Hooks
  Billing --> PayGate
  PayGate -->|callback firmado| Worker
  Proxy --> PayGate
  Actions -->|deploy| Worker
  Actions -->|deploy| Proxy
  Actions -->|backup D1| D1
```

## Issues propuestos

**13 issues nuevos · 42 puntos** (más `#1` existente de 4 puntos referenciado).

| Plan id | Título                                                                                     | Pts | Labels                                       | Dependencias                           |
| ------- | ------------------------------------------------------------------------------------------ | --: | -------------------------------------------- | -------------------------------------- |
| P1      | Migrar el correo de soporte a `sopothlark@gmail.com`                                       |   2 | `bug`, `documentation`                       | Ninguna                                |
| P2      | FR-17: recalcular baseline desde el candidato pendiente al ignorar un cambio               |   4 | `bug`                                        | Ninguna                                |
| P3      | Noise Guard web: preview y acción “Ignore this change” desde el diff                       |   4 | `bug`                                        | P2 (completado)                        |
| P4      | Alinear contrato de Evidence Reports: título de 120 caracteres y `period_out_of_retention` |   4 | `bug`                                        | Ninguna                                |
| P5      | Unificar contrato de API keys: eliminar la ambigüedad de `al_test_`                        |   2 | `bug`, `documentation`                       | Ninguna                                |
| P6      | Eliminar el secreto anterior de webhook al vencer la gracia de 24 h                        |   2 | `bug`, `reliability`                         | Ninguna                                |
| P7      | Alinear retención de waitlist y texto legal con el código real                             |   2 | `documentation`                              | Ninguna                                |
| P8      | Barrido documental: estado real, flags, CI/CD, interfaces y conteos de tests               |   4 | `documentation`                              | Bloqueado por P1–P7                    |
| P9      | Ejecutar la validación de Fase 0 y registrar la decisión final                             |   8 | `documentation`, `operations`                | Ninguna; el pago real va con `#1`/P11  |
| P10     | Checklist legal/fiscal y confirmación operativa del buzón de soporte                       |   2 | `billing`, `documentation`, `operations`     | Bloqueado por P1                       |
| P11     | Runbook de orden de prueba PayGate y prueba controlada de expiración                       |   2 | `billing`, `documentation`, `operations`     | Bloqueado por P10; alimenta `#1`       |
| P12     | QA de lanzamiento: OAuth real, walk de navegador, axe y onboarding de 5 beta               |   4 | `accessibility`, `reliability`, `operations` | Bloqueado por P1; se coordina con `#3` |
| P13     | Prueba documentada de rollback de Worker y restore de D1                                   |   2 | `reliability`, `operations`                  | Ninguna                                |

## Detalle de issues

### P1 — Migrar el correo de soporte a `sopothlark@gmail.com`

**Puntos:** 2 · **Labels:** `bug`, `documentation` · **Dependencias:** ninguna

**User story:** Como visitante o usuario, quiero que todas las páginas y canales de soporte muestren el correo oficial `sopothlark@gmail.com` para poder contactar a AlertLark.

**Estado de implementación (2026-12-25):** aplicado y desplegado en producción en `wrangler.toml`, `src/modules/web/{legal,landing,sample-report,dashboard}.ts`, `src/app.ts` y tests (commit `6bdf114`, Worker version `31fa9c52-3f2b-4cb7-9277-2cd8dbf1f651`). Verificado en producción que `/`, `/sample-report`, `/terms`, `/privacy` y `/refund-policy` muestran `sopothlark@gmail.com` y no el correo anterior. El fundador confirmó el 2026-12-25 que el buzón recibe correo de prueba; P1 queda cerrado.

**Criterios de aceptación:**

- [x] `wrangler.toml` define `SUPPORT_EMAIL = "sopothlark@gmail.com"`.
- [x] `src/modules/web/legal.ts` usa `sopothlark@gmail.com` como `DEFAULT_SUPPORT_EMAIL`; landing, sample report, dashboard y páginas legales usan el correo configurado y no contienen el correo anterior.
- [x] `grep -R` del correo anterior no devuelve referencias activas en `src/`, `test/`, `wrangler.toml` ni documentación operativa; las menciones históricas quedan señaladas como reemplazadas (solo queda la expresión de test que comprueba su ausencia).
- [x] Tests actualizados: `/`, `/sample-report`, `/terms`, `/privacy`, `/refund-policy` y dashboard muestran `sopothlark@gmail.com` (y fallback por defecto + override de `SUPPORT_EMAIL`); ningún HTML público muestra el correo anterior.
- [x] `docs/plans/alertlark-completeness-plan.md` actualiza **Soporte y contacto**: el correo figura como aplicado, desplegado y con recepción confirmada.
- [x] `docs/plans/alertlark-priority-roadmap.md` actualiza **P0.1** y **PR-0A**: retira “el correo aún no se aplica en código” y registra que el buzón fue confirmado operativo.
- [x] `blueprint/MEMORY.md` actualiza el estado de la decisión del correo (aplicado en código/configuración, deploy, verificación en producción y recepción confirmada).
- [x] Deploy en producción y verificación HTTP/HTML de las páginas públicas con el nuevo correo (`/`, `/sample-report`, `/terms`, `/privacy`, `/refund-policy`).
- [x] El fundador confirma el 2026-12-25 que `sopothlark@gmail.com` recibe un correo de prueba.

### P2 — FR-17: recalcular baseline desde el candidato pendiente al ignorar un cambio

**Puntos:** 4 · **Labels:** `bug` · **Dependencias:** ninguna

**User story:** Como usuario que ignora un cambio pendiente, quiero que el baseline se ajuste al contenido candidato para no volver a recibir la misma alerta en el siguiente chequeo.

**Estado de implementación (2026-12-25):** implementado y desplegado en producción en `src/modules/checker/index.ts` (`recalculateBaseline` con opción `fromPendingCandidate`) y `src/modules/monitors/rules.ts` (`ignoreChange` → `createRule` con `recalculateFromPendingCandidate: true`), con tests `FR-17` en `test/noise-guard.test.ts`, documentación alineada y Worker desplegado (commit `6bdf114`, version `31fa9c52-3f2b-4cb7-9277-2cd8dbf1f651`).

**Criterios de aceptación:**

- [x] Al crear una regla literal desde `POST /api/v1/monitors/:id/ignore` con un candidato `pending`, el nuevo snapshot `baseline` con razón `noise_rule` se calcula desde `candidate_raw_content` aplicando todas las reglas activas, incluida la nueva.
- [x] El monitor actualiza `last_hash`, `last_raw_hash` y `baseline_snapshot_id`; el candidato pendiente pasa a `superseded` con `resolved_at`; no se emite `change.detected`; se registra auditoría (`monitor.noise_rule_recalculate` con `source` y `candidate_id`).
- [x] Sin candidato pendiente, el recálculo sigue usando el `raw_content` del snapshot baseline vigente.
- [x] El CRUD normal de reglas (`createRule`, `updateRule`, `deleteRule`) sigue recalculando desde el baseline vigente, no desde candidatos.
- [x] Tests cubren: ignore con candidato pendiente, ignore sin candidato, regla normal sin cambios de comportamiento y ausencia de evento `change.detected`.
- [x] `blueprint/SCHEMA.md` y `blueprint/MODULES.md` se mantienen coherentes con el comportamiento implementado.

#### Registro de ejecución local P1/P2 (2026-12-25)

- **P1:** `SUPPORT_EMAIL = "sopothlark@gmail.com"` en `wrangler.toml`; `DEFAULT_SUPPORT_EMAIL` en `src/modules/web/legal.ts`; landing, sample report, dashboard y páginas legales usan el correo configurado con fallback Gmail; `src/app.ts` pasa `supportEmail(c)`. Tests actualizados en `test/landing.test.ts` y `test/account-settings.test.ts` (páginas públicas, legal, dashboard, fallback y override).
- **P2:** `src/modules/checker/index.ts` añade `RecalculateBaselineOptions.fromPendingCandidate`; al estar activo lee `candidate_raw_content` del candidato `pending`, actualiza snapshot/hashes y deja auditoría con `source: 'pending_candidate'` y `candidate_id`. Sin candidato pendiente usa el `raw_content` del baseline. `src/modules/monitors/rules.ts` pasa la opción solo desde `ignoreChange`; `createRule`, `updateRule` y `deleteRule` siguen en modo baseline. Tests `FR-17` añadidos en `test/noise-guard.test.ts` (ignore con candidato, ignore sin candidato, CRUD normal con candidato pendiente, supresión de `change.detected`, hashes/snapshot/candidato `superseded`/auditoría y siguiente chequeo sin re-alerta).
- **Documentación:** actualizados `blueprint/MEMORY.md`, `blueprint/SCHEMA.md`, `blueprint/MODULES.md`, `docs/plans/alertlark-completeness-plan.md`, `docs/plans/alertlark-priority-roadmap.md`, `phase2/README.md`, `phase3/README.md`, `README.md` y `AGENTS.md` (conteo actualizado a 194 tests).
- **Verificación local:** `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm test` (16 archivos, 194 tests) y ambos `wrangler deploy --dry-run` en verde.
- **Commit y deploy:** commit `6bdf114` en `master` (`fix: apply support Gmail and FR-17 candidate baseline recalculation`) y `npx wrangler deploy` correcto; Worker `alertlark` desplegado en https://alertlark.relvidra.workers.dev con `SUPPORT_EMAIL "sopothlark@gmail.com"` (version `31fa9c52-3f2b-4cb7-9277-2cd8dbf1f651`).
- **Verificación en producción:** HTTP 200 en `/health`; `/`, `/sample-report`, `/terms`, `/privacy` y `/refund-policy` contienen `sopothlark@gmail.com` y no el correo anterior (comprobado tras la propagación y también con caché bypass).
- **Confirmación operativa (2026-12-25):** el fundador confirmó que `sopothlark@gmail.com` recibió el correo de prueba; P1 queda cerrado. No se crearon issues.

### P3 — Noise Guard web: preview y acción “Ignore this change” desde el diff

**Puntos:** 4 · **Labels:** `bug` · **Dependencias:** P2

**User story:** Como usuario del dashboard, quiero previsualizar el texto filtrado y pulsar “Ignore this change” desde el diff del candidato para crear una regla sin usar la API.

**Estado de implementación (2026-12-25):** implementado y verificado en local (commit `fa0d6ee` en `master`; desplegado y verificado en producción el 2026-12-25) en `src/modules/web/monitors.ts`, `src/app.ts`, `src/modules/monitors/rules.ts` (`assertRuleCanBeCreated` reutilizado por `createRule` y por las vistas previas) y `src/modules/web/assets.ts`; tests `P3-01..07` en `test/noise-guard.test.ts`.

**Criterios de aceptación:**

- [x] El detalle del monitor muestra el diff del candidato pendiente con un formulario accesible de “Ignore this change” (grupo etiquetado, `label` explícito para `Text to ignore`, `maxlength="500"`, `aria-describedby` y botón “Preview filtered text”).
- [x] El flujo permite previsualizar el texto normalizado/filtrado antes de guardar, reutilizando `previewRules`/`previewNoiseRules`: `POST /app/monitors/:id/ignore/preview` usa `candidate_raw_content` del candidato pendiente y `POST /app/monitors/:id/rules/preview` usa el `raw_content` del baseline vigente. Sin dependencias de frontend nuevas ni JS inline; los formularios son SSR y compatibles con la CSP `script-src 'self'`.
- [x] Al confirmar `POST /app/monitors/:id/ignore` se crea una regla activa `ignore_line_contains` mediante `ignoreChange` y se ejecuta el recálculo de P2 desde `candidate_raw_content`; la UI redirige a `?notice=ignore-ok` con el mensaje estable “Rule saved. Baseline adjusted without an alert.” y los errores devuelven páginas 400/404 estables.
- [x] El formulario está protegido por `csrfProtection` (`/app/*`, `POST`) y aislado por `user_id` vía `getMonitor`/`listRules`/`ignoreChange`; otro usuario recibe 404 y un POST sin sesión redirige a `/`.
- [x] Tests del flujo web (`P3-01..07`): preview sin guardar, creación, CSRF, aislamiento, confirmación estable, límite de 20 reglas activas, validación de entrada/anti-ReDoS, preview de regla general, ausencia de candidato y verificación de que no se emite `change.detected`.
- [x] Se respeta el límite de 20 reglas activas y las reglas de validación anti-ReDoS existentes (validación compartida en `assertRuleCanBeCreated` antes de preview y al confirmar; también aplica al formulario web de reglas).

#### Registro de ejecución local P3 (2026-12-25)

- **Rutas web:** `POST /app/monitors/:id/rules/preview`, `POST /app/monitors/:id/ignore/preview` y `POST /app/monitors/:id/ignore`; todas protegidas por sesión, CSRF global y ownership del monitor.
- **UI:** el detalle añade el formulario “Ignore this change” al bloque del candidato pendiente y el botón “Preview filtered text” al formulario de reglas; la página de preview muestra tipo/patrón, fuente del texto, líneas eliminadas, texto filtrado (`<pre tabindex="0">`) y confirmación con campos ocultos, sin JS inline.
- **Servicio:** `src/modules/monitors/rules.ts` extrae `assertRuleCanBeCreated` para compartir validación de longitud/patrón, anti-ReDoS, duplicados y máximo de 20 reglas activas entre `createRule` y las vistas previas web; `ignoreChange` mantiene `recalculateFromPendingCandidate: true` de P2.
- **Tests:** 7 tests nuevos `P3-01..07` en `test/noise-guard.test.ts`; suite total **16 archivos, 201 tests en verde**.
- **Verificación local:** `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm test` y ambos `wrangler deploy --dry-run` en verde.
- **Commit y push:** realizados en `master` el 2026-12-25 (`fa0d6ee`); deploy y verificación en producción el 2026-12-25.

### P4 — Alinear contrato de Evidence Reports: título de 120 caracteres y `period_out_of_retention`

**Puntos:** 4 · **Labels:** `bug` · **Dependencias:** ninguna

**User story:** Como usuario, quiero que los límites de Evidence Reports coincidan con la política de retención y seguridad documentada.

**Estado de implementación (2026-12-25):** implementado y verificado en local (commit `fa0d6ee` en `master`; desplegado y verificado en producción el 2026-12-25) en `src/modules/evidence/service.ts`, `src/modules/web/reports.ts` y tests `P4-01..04` en `test/evidence.test.ts`; documentación alineada en `blueprint/SECURITY.md` y `blueprint/MODULES.md`.

**Criterios de aceptación:**

- [x] Título máximo **120** caracteres en `src/modules/evidence/service.ts`, API, formulario web (`maxlength="120"`) y mensaje de error.
- [x] Un título de 120 caracteres se acepta; 121 se rechaza con `invalid_report` y status 400.
- [x] `createReport` valida `period_start` contra `limits.retentionDays` del plan: un periodo que empieza antes de `now - retentionDays * 24 h` se rechaza con código estable `period_out_of_retention` (API 422; web muestra el error).
- [x] Tests de borde para Starter (90 días) y Pro (365 días), y regresión del rechazo de periodo invertido (`invalid_report`).
- [x] `blueprint/SECURITY.md` y `blueprint/MODULES.md` quedan alineados con 120 caracteres y `period_out_of_retention`.
- [x] `EVIDENCE_REPORTS_ENABLED` y la cuota mensual no cambian.

#### Registro de ejecución local P4 (2026-12-25)

- **Servicio y API:** `createReport` acepta títulos de hasta 120 caracteres (121 devuelve 400 `invalid_report`) y rechaza `period_start < now - limits.retentionDays * 24 h` con 422 `period_out_of_retention`; el orden de validación mantiene el periodo invertido como 400 `invalid_report`. El mapeo de errores de la API ya propaga 422; la cuota mensual y `EVIDENCE_REPORTS_ENABLED` no cambian.
- **Web:** el formulario de `/app/reports` usa `maxlength="120"` y los errores de retención muestran la página de error con status 422 y mensaje estable.
- **Tests y documentación:** `P4-01..04` en `test/evidence.test.ts` (120/121, frontera 90/365 días y regresión de periodo invertido, API 422 y formulario web); `blueprint/SECURITY.md` y `blueprint/MODULES.md` documentan 120 caracteres y `period_out_of_retention`.
- **Commit y push:** realizados en `master` el 2026-12-25 (`fa0d6ee`); deploy y verificación en producción el 2026-12-25.

### P5 — Unificar contrato de API keys: eliminar la ambigüedad de `al_test_`

**Puntos:** 2 · **Labels:** `bug`, `documentation` · **Dependencias:** ninguna

**User story:** Como developer, quiero un contrato de API keys sin prefijos ambiguos para saber exactamente qué credenciales pueden emitirse y usarse.

**Estado de implementación (2026-12-25):** implementado y verificado en local (commit `fa0d6ee` en `master`; desplegado y verificado en producción el 2026-12-25) en `src/modules/auth/api-keys.ts` (solo `al_live_`) y tests `P5-01` en `test/api.test.ts`; documentación alineada en `blueprint/PRD.md` (FR-7), `blueprint/SCHEMA.md`, `blueprint/SECURITY.md` y `blueprint/MODULES.md`. Se eligió la opción recomendada A: no se emiten ni aceptan claves `al_test_`.

**Criterios de aceptación (opción recomendada A):**

- [x] `createApiKey` solo emite claves con prefijo `al_live_`.
- [x] `authenticateApiKey` solo acepta `al_live_`; una clave `al_test_` se rechaza con 401 y no actualiza `last_used_at`.
- [x] `blueprint/PRD.md` (FR-7), `blueprint/SCHEMA.md`, `blueprint/SECURITY.md` y `blueprint/MODULES.md` dejan de prometer `al_test_` y describen solo `al_live_`.
- [x] Tests actualizados: emisión `al_live_`, autenticación válida, revocada/desconocida y `al_test_` rechazada.
- [x] No se altera el hash SHA-256, la visualización única ni la revocación inmediata.
- [x] Opción B no aplica: el fundador confirmó la opción recomendada A al rectificar el alcance a P4 y P5; no se define ni implementa `al_test_`.

#### Registro de ejecución local P5 (2026-12-25)

- **Servicio:** `createApiKey` sigue emitiendo únicamente `al_live_`; `authenticateApiKey` rechaza cualquier prefijo distinto de `al_live_` antes de consultar D1, por lo que una clave `al_test_` devuelve 401 sin actualizar `last_used_at`. Se conservan el hash SHA-256, la visualización única y la revocación inmediata.
- **Tests y documentación:** `P5-01` en `test/api.test.ts` siembra una fila legada `al_test_` y verifica 401 y `last_used_at` nulo; se actualizaron FR-7 de `blueprint/PRD.md`, `blueprint/SCHEMA.md`, `blueprint/SECURITY.md` y `blueprint/MODULES.md` para describir solo `al_live_`.
- **Commit y push:** realizados en `master` el 2026-12-25 (`fa0d6ee`); deploy y verificación en producción el 2026-12-25.

### P6 — Eliminar el secreto anterior de webhook al vencer la gracia de 24 h

**Puntos:** 2 · **Labels:** `bug`, `reliability` · **Dependencias:** ninguna

**User story:** Como dueño de un monitor, quiero que el secreto anterior deje de existir al terminar la gracia de 24 horas para reducir la exposición si se filtró.

**Estado de implementación (2026-12-25):** implementado y verificado en local (commit `fa0d6ee` en `master`; desplegado y verificado en producción el 2026-12-25) en `src/modules/notifier/webhooks.ts` y `src/modules/checker/index.ts`; tests `P6-01..02` en `test/webhook-dx.test.ts`.

**Criterios de aceptación:**

- [x] Mientras la gracia está vigente (`webhook_secret_prev_expires_at > now`), se sigue firmando con el secreto actual y con `X-AlertLark-Signature-Previous`.
- [x] Pasada la gracia, una limpieza determinista en el scheduler deja `webhook_secret_previous` y `webhook_secret_prev_expires_at` en `NULL`.
- [x] Un secreto expirado nunca se usa para firmar aunque la fila no se haya limpiado todavía (también si `webhook_secret_prev_expires_at` es `NULL`).
- [x] Tests: firma doble dentro de la gracia, fuera de la gracia sin `X-AlertLark-Signature-Previous`, y columnas en `NULL` tras la limpieza.
- [x] La limpieza no afecta a monitores sin rotación previa ni a secretos vigentes.

#### Registro de ejecución local P6 (2026-12-25)

- **Firma:** `signAndSend` solo añade `X-AlertLark-Signature-Previous` si existe `webhook_secret_previous` y `webhook_secret_prev_expires_at` es no nulo y mayor que `now`.
- **Limpieza:** `cleanupExpiredWebhookSecrets(db, now)` actualiza a `NULL` ambas columnas en monitores con `webhook_secret_prev_expires_at IS NOT NULL` y `<= now`; `runScheduledTick` la ejecuta en cada tick del scheduler.
- **Tests:** `P6-01` comprueba firma doble en gracia y ausencia de firma anterior vencida o con expiración nula sin limpiar; `P6-02` comprueba columnas `NULL` tras el tick y que se preservan el secreto vigente en gracia y el monitor sin rotación.
- **Verificación local:** suite total **16 archivos, 209 tests en verde**; typecheck, lint, format check y dry-runs de ambos Workers en verde.
- **Commit y push:** realizados en `master` el 2026-12-25 (`fa0d6ee`); deploy y verificación en producción el 2026-12-25.

### P7 — Alinear retención de waitlist y texto legal con el código real

**Puntos:** 2 · **Labels:** `documentation` · **Dependencias:** ninguna

**User story:** Como interesado en la beta, quiero que la política pública de retención coincida con lo que el sistema realmente hace con mis datos.

**Estado de implementación (2026-12-25):** implementado y verificado en local (commit `fa0d6ee` en `master`; desplegado y verificado en producción el 2026-12-25) en `blueprint/SCHEMA.md`, `src/modules/web/legal.ts` y `src/modules/billing/service.ts`; tests `P7-01` en `test/account-settings.test.ts` y retención de waitlist en `test/billing.test.ts` (`BILL-10`).

**Criterios de aceptación (opción recomendada A):**

- [x] `blueprint/SCHEMA.md` cambia la retención de `waitlist` a “90 días desde el alta o solicitud de borrado”.
- [x] `blueprint/SCHEMA.md` (sección de retención y eliminación) y `src/modules/web/legal.ts` (`/privacy`) dejan de decir “hasta contactar + 90 días” y dicen “90 días desde el alta o solicitud de borrado”.
- [x] La purga existente (`DELETE FROM waitlist WHERE created_at < now - 90 días`) se mantiene y se comenta con la política correcta; la eliminación por solicitud del usuario sigue funcionando (eliminación de cuenta por email).
- [x] Test de `/privacy` y de la purga que fijan el texto y el comportamiento esperado.
- [x] Opción B no aplica: se eligió la opción recomendada A para alinear la política pública al comportamiento real sin migración.

#### Registro de ejecución local P7 (2026-12-25)

- **Documentación y legal:** `blueprint/SCHEMA.md` (tabla `waitlist` y sección de retención) y `/privacy` indican 90 días desde el alta o solicitud de borrado; se eliminó la redacción “hasta contactar + 90 días”.
- **Purga y borrado:** `purgeExpiredData` mantiene `DELETE FROM waitlist WHERE created_at < now - 90 días` con comentario de política; la eliminación de cuenta sigue borrando la fila por email normalizado (`test/account-settings.test.ts`).
- **Tests:** `P7-01` fija el texto de `/privacy`; `BILL-10` verifica la purga de entradas antiguas y conserva las recientes; la eliminación de cuenta verifica que la waitlist se borra.
- **Verificación local:** suite total **16 archivos, 209 tests en verde**; typecheck, lint, format check y dry-runs de ambos Workers en verde.
- **Commit y push:** realizados en `master` el 2026-12-25 (`fa0d6ee`); deploy y verificación en producción el 2026-12-25.

### P8 — Barrido documental: estado real, flags, CI/CD, interfaces y conteos de tests

**Puntos:** 4 · **Labels:** `documentation` · **Dependencias:** P1–P7

**User story:** Como mantenedor, quiero que la documentación describa el estado y los contratos reales para que las decisiones y el onboarding no se basen en información obsoleta.

**Criterios de aceptación:**

- [x] `phase0/README.md`: eliminar la afirmación de que el resto de `0001_init.sql` sigue siendo esqueleto; reflejar migraciones `0001`–`0005` aplicadas y que la validación humana de Fase 0 sigue pendiente (en esa fecha; P9 fue diferida el 2026-12-27).
- [x] `phase1/README.md`: reescribir el estado actual: fases desplegadas, migraciones remotas aplicadas, `phase1-webhook-dx` commiteado, `/app/settings` existe, rama `master`, secretos de CI verificados y conteo real de tests; eliminar “no se hizo push/deploy”, “pendiente de commit” y “próximo paso commitear”.
- [x] `phase2/README.md` y `phase3/README.md`: actualizar fechas, conteos de tests y estado de verificación tras todas las correcciones.
- [x] `.specs/features/phase2-billing/tasks.md`: marcar el alcance real (billing automático y admin de solo lectura, sin activación manual) y actualizar handoff/estado.
- [x] `blueprint/TRD.md`: corregir `EVIDENCE_REPORTS_ENABLED` (activo desde Fase 2; no “false hasta Fase 2”) y la nota de migración inicial.
- [x] `blueprint/ARCHITECTURE.md`: corregir frontend (plantillas HTML/SSR con escape, no Hono JSX), rama `master`, CI real (checks, backup, deploy de ambos Workers y smoke; migraciones manuales con backup), y cualquier afirmación de auto-migración.
- [x] `blueprint/MODULES.md` y `blueprint/RULES.md`: usar nombres reales de módulos/funciones (`validatePublicUrl`, `runScheduledTick`, `processMonitor`, etc.; sin interfaces inexistentes ni módulo `scheduler` separado), eliminar el alias `@/` si no existe en `tsconfig.json`, cambiar `main` por `master` donde corresponda.
- [x] `docs/plans/alertlark-completeness-plan.md`: actualizar notas de soporte/estado, conteo de tests/verificación, enlaces y relación con este plan de remediación; mantener la tabla `#1`–`#12`.
- [x] `docs/plans/alertlark-priority-roadmap.md`: actualizar P0.1/PR-0A y estado del correo, enlazar este plan y dejar claro qué candidatos `PR-*` siguen pendientes y cuáles cubre la remediación.
- [x] `AGENTS.md`, `README.md` y `blueprint/MEMORY.md`: actualizar conteos reales de archivos/tests, fecha de verificación, decisión del correo y decisiones tomadas en P5/P7.
- [x] `docs/plans/alertlark-connectors-*.md`, `docs/research/*` y `docs/specs/alertlark-connectors-implementation-spec.md` permanecen como discovery/draft sin aprobación en esa fecha (posteriormente las propuestas de investigación fueron aprobadas en Gate 0 el 2026-12-27; C1–C5 están desplegados en producción (2026-12-28) y los conectores siguen WIP en `feat/connectors`); no se presentan como implementados.
- [x] `npm run format:check` pasa y no quedan referencias obsoletas detectables con búsquedas de control.

**Estado de implementación (2026-12-25):** completado, commiteado y desplegado en `master`. Documentación alineada con el código real y los flags vigentes; los documentos de conectores y research se mantienen como discovery/draft sin aprobación.

#### Registro de ejecución P8 (2026-12-25)

- **Documentación actualizada:** `phase0/README.md` (migraciones `0001`–`0005`, 16 archivos/209 tests, P9 pendiente en esa fecha y tracker vacío), `phase1/README.md` (estado desplegado, rama `master`, CI real, 85 tests de Fase 1 y suite de 209), `phase2/README.md` y `phase3/README.md` (fechas, conteos, P1–P8 desplegados, bloqueos P9–P13), `.specs/features/phase2-billing/tasks.md` (billing automático y admin de solo lectura, sin activación manual, handoff actualizado), `blueprint/TRD.md` (`EVIDENCE_REPORTS_ENABLED=true` desde Fase 2, migraciones aplicadas), `blueprint/ARCHITECTURE.md` (SSR con `escapeHtml`, rama `master`, CI con backups/deploy de ambos Workers/smoke y migraciones manuales), `blueprint/MODULES.md` y `blueprint/RULES.md` (módulos reales, funciones reales, sin `scheduler` separado ni alias `@/`), `blueprint/SCHEMA.md`, `blueprint/SECURITY.md`, `blueprint/PHASES.md`, `docs/plans/alertlark-completeness-plan.md`, `docs/plans/alertlark-priority-roadmap.md`, `AGENTS.md`, `README.md`, `blueprint/MEMORY.md` y `.specs/STATE.md`.
- **Conteos y flags:** **16 archivos, 209 tests en verde** (account-settings 10, admin 6, api 13, auth 18, billing 22, checker 19, evidence 16, feedback 6, hardening 18, landing 13, monitors 17, noise-guard 26, paygate-worker 2, performance 2, playbooks 3, webhook-dx 18); `PAYMENTS_ENABLED=false` en esa fecha (activado a `true` el 2026-12-25 por decisión explícita del fundador, con P10/P11 y pago real de prueba pendientes), `EVIDENCE_REPORTS_ENABLED=true`, `VERIFICATION_ENABLED=true`.
- **Verificación:** `npm run format:check`, `npm run typecheck`, `npm run lint`, `npm test` y dry-runs de `alertlark` y `alertlark-paygate` en verde; búsquedas de control sin referencias obsoletas a `main`, Hono JSX, alias `@/`, `assertPublicUrl`, módulo `scheduler` o “deploy pendiente” en la documentación operativa.
- **Commit, push y deploy:** realizados en `master` el 2026-12-25; sin migraciones nuevas y sin activar pagos.

### P9 — Ejecutar la validación de Fase 0 y registrar la decisión final

**Puntos:** 8 · **Labels:** `documentation`, `operations` · **Dependencias:** ninguna para iniciar; el pago real se coordina con P11 y `#1`

**User story:** Como fundador, quiero validar con agencias y developers reales que el dolor, la oferta y el precio se sostienen antes de lanzar.

**Estado de implementación (actualizado 2026-12-28): diferido por decisión del fundador (2026-12-27); se reanuda cuando el prototipo de agente/conectores y C6–C18 estén mínimamente listos, y siempre antes del registro público o de escalar planes (coordinada con P11); no ejecutado.** La validación humana de Fase 0 no puede cerrarse con evidencia real desde el repositorio: `phase0/outreach-tracker.csv` contiene 50 filas (`A01`–`A30`, `D01`–`D10`, `R01`–`R10`) sin estado, fechas, seguimiento ni opt-out; `phase0/interviews.md` no registra entrevistas; no hay constancia de samples solicitados/entregados, compromisos de piloto/pre-venta por escrito, agencia que comparta un sample, pago real de prueba ni decisión escrita de avanzar/ajustar/abandonar. No se inventan datos ni se marca P9 como completada; el pago real depende además de P10/P11/`#1` (`PAYMENTS_ENABLED=true` desde el 2026-12-25 por decisión explícita del fundador). Cuando se retome, el fundador debe ejecutar y documentar el outreach, los samples, las entrevistas, los compromisos y el pago de prueba, y registrar la decisión final en `blueprint/MEMORY.md`.

**Criterios de aceptación:**

- [ ] `phase0/outreach-tracker.csv`: al menos 40 contactos calificados registrados (30 agencias + 10 developers/freelancers; objetivo 50), con estado, fechas, seguimiento y opt-out.
- [ ] Al menos 10 solicitudes de sample o samples entregados según `phase0/sample-report-process.md`, con borrado/anonimización al terminar.
- [ ] Al menos 5 entrevistas documentadas en `phase0/interviews.md` con citas anonimizadas.
- [ ] Al menos 3 compromisos de piloto/pre-venta por escrito, idealmente pagados.
- [ ] Al menos 1 agencia comparte un sample con cliente/stakeholder con permiso o confirma que lo usaría.
- [ ] Evidencia del pago real de prueba registrada vía P11/`#1` o decisión documentada de cambiar a cripto-only.
- [ ] Decisión escrita **avanzar / ajustar / abandonar** en `blueprint/MEMORY.md`, con fecha, datos y evaluación de criterios de abandono.

### P10 — Checklist legal/fiscal y confirmación operativa del buzón de soporte

**Puntos:** 2 · **Labels:** `billing`, `documentation`, `operations` · **Dependencias:** P1

**User story:** Como fundador, quiero cerrar entidad, jurisdicción, impuestos y soporte antes de aceptar pagos reales.

**Criterios de aceptación:**

- [ ] Checklist documentado con país/entidad, jurisdicción, tratamiento de impuestos/VAT, recibos/facturas, política de reembolso/disputas, términos, privacidad y canal de soporte; incluye responsable y fecha.
- [ ] Revisión final de `/terms`, `/privacy` y `/refund-policy` registrada; si cambian textos, se actualiza la fecha de vigencia y los tests correspondientes.
- [x] Confirmación manual de que `sopothlark@gmail.com` recibe correo y está configurado como canal de soporte (confirmado por el fundador el 2026-12-25).
- [ ] `docs/plans/alertlark-completeness-plan.md` y `docs/plans/alertlark-priority-roadmap.md` reflejan el checklist y el estado del buzón.
- [ ] Decisión registrada en `blueprint/MEMORY.md`; no se activa `PAYMENTS_ENABLED=true` en este issue.

### P11 — Runbook de orden de prueba PayGate y prueba controlada de expiración

**Puntos:** 2 · **Labels:** `billing`, `documentation`, `operations` · **Dependencias:** P10; alimenta `#1`

**User story:** Como fundador, quiero validar orden, callback firmado y expiración sin abrir los pagos al público ni dejar datos sucios en producción.

**Criterios de aceptación:**

- [ ] Runbook con procedimiento seguro para crear una orden de $5–$10: flag temporal + allowlist o entorno aislado, pasos de pago con tarjeta, verificación de callback y plan de limpieza.
- [ ] Se verifica orden `paid`, plan activo, 30 días correctos, callback duplicado idempotente, callback inválido/firmado incorrectamente/monto insuficiente/tx reutilizada sin activación ni extensión, y orden fallida/abandonada sin activar nada.
- [ ] Prueba controlada de expiración: vuelta a Free, pausa de monitores sobrantes, revocación de links de Evidence Report activos y aviso/registro correspondiente.
- [ ] Evidencia redaccionada guardada (sin datos de tarjeta, tokens, secretos ni PII innecesaria).
- [ ] `phase2/README.md` y `phase3/README.md` enlazan el runbook y registran el resultado; la activación final de `PAYMENTS_ENABLED=true` se decide en `#1` solo tras P10, P11 y la revisión legal.

### P12 — QA de lanzamiento: OAuth real, walk de navegador, axe y onboarding de 5 beta

**Puntos:** 4 · **Labels:** `accessibility`, `reliability`, `operations` · **Dependencias:** P1; se coordina con `#3`

**User story:** Como fundador, quiero comprobar el flujo real en navegador y onboardear beta usuarios antes de invitar clientes.

**Criterios de aceptación:**

- [ ] Callback URL de la GitHub OAuth App confirmada como `https://alertlark.relvidra.workers.dev/auth/github/callback`; login real con cuenta allowlisted funciona y una cuenta no allowlisted es rechazada.
- [ ] Walk de navegador documentado en escritorio y móvil: `/`, `/sample-report`, OAuth, `/app`, alta y detalle de monitor, estados pendientes/límites/errores, `/app/reports`, `/r/:token`, `/app/settings`, `/app/playbooks`, páginas legales y `/admin`.
- [ ] Auditoría axe en landing, dashboard y reporte público sin violaciones críticas ni serias; comprobaciones básicas de teclado y foco.
- [ ] 5 usuarios beta onboardeados con checklist y registro de feedback/incidencias; los bloqueos se convierten en issues o se corrigen.
- [ ] Resultados enlazados en `phase2/README.md` o `phase3/README.md`; pagos siguen desactivados durante el QA.

### P13 — Prueba documentada de rollback de Worker y restore de D1

**Puntos:** 2 · **Labels:** `reliability`, `operations` · **Dependencias:** ninguna

**User story:** Como operador, quiero demostrar que puedo volver atrás un deploy y recuperar D1 desde un backup.

**Criterios de aceptación:**

- [ ] Prueba de rollback de Worker según `phase3/rollback.md` (o validación aislada documentada si producción requiere aprobación), registrando deployment anterior/nuevo, comandos, `/health` y rutas clave.
- [ ] Restore de un export D1 de `backups/` o artefacto de CI en local/entorno aislado; comparar conteos de tablas y hashes críticos, medir tiempo y documentar diferencias.
- [ ] No se restaura D1 de producción sin aprobación explícita.
- [ ] `phase3/rollback.md` y `phase3/incident-response.md` actualizados con resultados, tiempos y lecciones.
- [ ] Resultado registrado en `blueprint/MEMORY.md` o `phase3/README.md`.

## Labels

- **Existentes usados:** `bug`, `documentation`, `enhancement`, `billing`, `retention`, `reliability`, `accessibility`.
- **A crear:** `operations` (para P9–P13).

## Issue Dependency Graph

```mermaid
flowchart LR
  P1["P1 Correo soporte"]
  P2["P2 FR-17 baseline candidato"]
  P3["P3 Noise Guard UI"]
  P4["P4 Evidence Report contrato"]
  P5["P5 API keys contrato"]
  P6["P6 Limpieza secreto webhook"]
  P7["P7 Retencion waitlist y legal"]
  P8["P8 Barrido documental"]
  P9["P9 Validacion Fase 0"]
  P10["P10 Checklist legal y fiscal"]
  P11["P11 Runbook pago y expiracion"]
  P12["P12 QA lanzamiento y beta"]
  P13["P13 Rollback y restore"]
  I1["#1 Pago real y activacion E2E"]

  P1 --> P8
  P2 --> P3
  P2 --> P8
  P3 --> P8
  P4 --> P8
  P5 --> P8
  P6 --> P8
  P7 --> P8
  P1 --> P10
  P10 --> P11
  P11 --> I1
  P1 --> P12
```

**Camino crítico:** `P2 → P3 → P8` = 12 días con un solo carril.
**Ruta de cobro:** `P1 → P10 → P11 → #1` = 10 días.
**Paralelizables:** P4, P5, P6, P7, P9 y P13.

## Timeline

```mermaid
gantt
    title AlertLark - Plan de remediacion
    dateFormat YYYY-MM-DD
    axisFormat %d/%m
    section Codigo y contratos
    P1 Correo soporte :p1, 2026-12-25, 2d
    P2 FR-17 baseline candidato :p2, 2026-12-25, 4d
    P3 Noise Guard UI :p3, after p2, 4d
    P4 Evidence Report contrato :p4, 2026-12-25, 4d
    P5 API keys contrato :p5, 2026-12-25, 2d
    P6 Secreto webhook :p6, 2026-12-25, 2d
    P7 Retencion waitlist y legal :p7, 2026-12-25, 2d
    section Documentacion
    P8 Barrido documental :p8, after p3, 4d
    section Operacion y lanzamiento
    P9 Validacion Fase 0 :p9, 2026-12-25, 8d
    P10 Checklist legal y fiscal :p10, after p1, 2d
    P11 Runbook pago y expiracion :p11, after p10, 2d
    Issue 1 Pago real y activacion E2E :i1, after p11, 4d
    P12 QA lanzamiento y beta :p12, after p1, 4d
    P13 Rollback y restore :p13, 2026-12-28, 2d
    section Hitos
    M1 Correcciones y docs completas :milestone, m1, after p8, 0d
    M2 Pago real validado :milestone, m2, after i1, 0d
    M3 Beta QA verificada :milestone, m3, after p12, 0d
```

**Esfuerzo:** 42 puntos nuevos + 4 puntos de `#1` existente. Fechas asumiendo inicio el 2026-12-25, `1 punto = 1 día` y ejecución paralela cuando no hay dependencia; las tareas humanas de P9–P12 pueden alargar el calendario.

### Hitos

- **M1 — Correcciones y docs completas:** tras P8; código, contratos y documentación alineados con la auditoría.
- **M2 — Pago real validado:** tras `#1`; `PAYMENTS_ENABLED=true` solo con P10, P11, pago real documentado y revisión legal/fiscal.
- **M3 — Beta QA verificada:** tras P12; OAuth real, navegación, accesibilidad y 5 beta usuarios verificados.

## Risks & Assumptions

- **Correo:** la recepción en `sopothlark@gmail.com` fue confirmada manualmente por el fundador el 2026-12-25; el deploy no puede probar la bandeja de entrada. La revisión legal/fiscal (P10) sigue pendiente.
- **Waitlist:** alinear la política pública a 90 días desde el alta evita una migración; si el fundador prefiere “contactado + 90 días”, P7 crece y necesita migración/marcado de contacto.
- **API keys:** eliminar `al_test_` es la opción recomendada; si se quieren keys de prueba reales, hay que definirlas antes y actualizar el alcance de P5.
- **Tareas humanas:** P9, P10, P11 y parte de P12 dependen del fundador; el calendario puede alargarse y no deben simularse como completadas.
- **Producción:** deploy, cambio de variable `SUPPORT_EMAIL`, migraciones, pago de prueba, rollback y restore requieren aprobación y evidencia; no se restauran backups sobre producción sin autorización.
- **Alcance:** los conectores y las features de `#2` y `#4`–`#12` no se implementan aquí; `PAYMENTS_ENABLED` seguía en `false` durante toda la remediación (estado histórico al 2026-12-25; fue activado a `true` ese mismo día por decisión explícita del fundador, con P10/P11 y pago real de prueba pendientes).
- **Estimaciones:** los puntos son orientativos; las fechas asumen dedicación completa y capacidad para ejecutar tareas independientes en paralelo.

## Definition of Done global

- `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm test`, `npx wrangler deploy --dry-run` y `npx wrangler deploy --dry-run --config paygate-worker/wrangler.toml` pasan en verde.
- No quedan discrepancias conocidas entre `blueprint/`, `phase*/README.md`, `docs/plans/` y el código real.
- `sopothlark@gmail.com` está configurado y verificado en las páginas públicas desplegadas.
- Los documentos de `docs/plans/alertlark-completeness-plan.md` y `docs/plans/alertlark-priority-roadmap.md` están actualizados y enlazan este plan.
- Los bloqueos operativos están cerrados o explícitamente documentados con responsable y fecha en `blueprint/MEMORY.md`.

## Estado de issues

Ningún issue de este plan fue creado todavía. Al confirmar la creación se deben reconciliar labels (crear `operations` si no existe), crear los issues en orden de dependencias y sustituir `P1`–`P13` por los números reales en este documento.

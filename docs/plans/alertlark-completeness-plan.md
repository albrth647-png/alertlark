# Project Plan: AlertLark — Plan de completitud

> **Nota de estado (2026-12-30):** las menciones a `CONNECTORS_ENABLED=false` o conectores “sin desplegar” son históricas. Estado vigente en [docs/ops/status-clarification-2026-12-30.md](../ops/status-clarification-2026-12-30.md): conectores activos solo en beta cerrada del fundador (`CONNECTORS_ENABLED=true`, MCP/WebMCP apagados, WebMCP sin adaptador real); Web Bot Auth WB-1–WB-4 activos en `workers.dev` (`WEB_BOT_AUTH_ENABLED=true`, well-known verificado el 2026-12-30), WB-5/dominio propio y la integración con jobs del agente pendientes; migraciones `0001`–`0022` aplicadas según documentación operativa del 2026-12-29; P9 diferida y P10–P13 pendientes de evidencia.

**Generated:** 2026-12-25
**Status:** Approved
**Owner:** @albrth647-png
**Plan de remediación relacionado:** [Remediación de auditoría y cierre de lanzamiento](alertlark-remediation-plan.md) (P1–P8 completados; P9 diferida 2026-12-27; P10–P13 pendientes)

## Overview

Plan para llevar a AlertLark de MVP técnico desplegado a producto cobrable, retenido y confiable, sin salir del presupuesto de infraestructura de $0 hasta tener ingresos. Cubre la validación del cobro real, retención multicanal, cobertura JSON/exportación, evidencia con marca y una base de fiabilidad y escala.

## Estado de ejecución (actualizado 2026-12-28)

- **Cobertura técnica actual:** Fases 1–3 implementadas y desplegadas (Fase 0 en ejecución); **31 archivos, 301 tests en verde** (29 archivos/291 en Workers + 2 archivos/10 en Node: 9 de axe y 1 de contrato ruta↔docs); typecheck, lint, format check, `npm audit --omit=dev --audit-level=high` y dry-runs de `alertlark` y `alertlark-paygate` en verde; `PAYMENTS_ENABLED=true` (activado el 2026-12-25 por decisión explícita del fundador; P10/P11 y el pago real de prueba siguen pendientes de evidencia). Fases 1–3 del plan de corrección de código completadas el 2026-12-25 (axe automático + smoke E2E HTTP `E2E-01..08`; rate limiting D1 `RL-01..07`, keyring PayGate y reintentos de webhook configurables; contrato ruta↔docs `ROUTE-01`, scripts de restore/rollback y navegación verificada con Lightpanda 1.0.8), ver `alertlark-code-remediation-plan.md`. Migraciones `0001`–`0013` aplicadas en D1 remota; C1–C5 desplegados en producción el 2026-12-28 (`/health` OK).
- **Remediación de auditoría:** [P1–P8 completados y desplegados](alertlark-remediation-plan.md) (correo de soporte, FR-17, Noise Guard web, Evidence Reports, API keys `al_live_`, limpieza de secreto webhook, retención de waitlist y barrido documental); P3–P7 en commit `fa0d6ee`, desplegado el 2026-12-25.
- **Pendientes humanos/operativos:** P9 (validación de Fase 0: outreach, samples, entrevistas, compromisos, pago real y decisión) está **diferida por decisión del fundador (2026-12-27)**, con trigger aprobado el 2026-12-28 (prototipo de agente/conectores + C6–C18 mínimamente listos, y siempre antes del registro público/escalado; coordinada con P11); el tracker y el registro de entrevistas siguen vacíos y no se marca como completada. P10 checklist legal/fiscal; P11 runbook y pago real de prueba; P12 QA OAuth/navegador real/contraste/teclado y onboarding beta (la parte automática axe + Lightpanda y los E2E HTTP ya están cubiertos); P13 rollback/restore documentado (drill local de restore ejecutado OK y script de inspección/rollback verificado; el rollback real queda como decisión del fundador). `#1` sigue abierto y condicionado a P10, P11 y la revisión legal.
- **Documentación de conectores y Gate 0:** Gate 0 aprobado por el fundador el 2026-12-27 (DIF-1..DIF-7, INV-3, scope expansion, agente lector y conectores). [Discovery](alertlark-connectors-discovery.md), [backlog](alertlark-connectors-backlog.md), [especificación](../specs/alertlark-connectors-implementation-spec.md) e investigaciones en `docs/research/` quedan como referencia; el WIP de conectores vive en la rama `feat/connectors` (C2–C4 implementados localmente, no desplegados, `CONNECTORS_ENABLED=false`, migración `0008` aplicada en D1 remota el 2026-12-28). C1–C5 de Fase 4 están desplegados en producción el 2026-12-28 (`0008`–`0013` aplicadas); el plan vigente es [implementation plan](alertlark-implementation-plan-2026-12-27.md).

## Goals

- Cerrar el pago real de extremo a extremo; `PAYMENTS_ENABLED=true` ya fue activado por decisión del fundador el 2026-12-25, pero falta documentar la evidencia del pago y la revisión legal/fiscal.
- Aumentar la retención con recordatorios de renovación, canales de alerta accesibles y avisos proactivos de salud y pagos.
- Ampliar cobertura y valor con JSONPath, filtros/exportación, Evidence Reports con marca y reportes mensuales programados.
- Reforzar fiabilidad, accesibilidad y escala sin activar servicios pagos antes de tener ingresos.

## System Architecture

```mermaid
flowchart TB
  subgraph Clientes[Clientes]
    Browser[Browser App]
    APIClient[API Client]
    Receiver[Customer Webhook Receiver]
  end

  subgraph Edge[Cloudflare Edge]
    Worker[Main Worker - Hono SSR y REST API]
    Cron[Cron Trigger cada minuto]
    Proxy[PayGate Checkout Proxy]
    Watchdog[GitHub Actions Watchdog]
  end

  subgraph Planificados[Servicios planificados]
    Notify[Notification Service]
    Queue[Queue y Batch Processor]
  end

  subgraph Datos[Datos]
    D1[(D1 SQLite)]
  end

  subgraph Externos[Externos]
    GitHub[GitHub OAuth]
    PayGate[PayGate.to]
    Targets[Target Websites]
    Channels[Email Slack Discord Telegram]
  end

  Browser --> Worker
  APIClient --> Worker
  Worker --> D1
  Cron --> Worker
  Cron -. enqueue .-> Queue
  Queue --> Worker
  Worker --> Targets
  Worker --> GitHub
  Worker --> PayGate
  Browser --> Proxy
  Proxy --> PayGate
  PayGate -->|signed callback| Worker
  Worker --> Receiver
  Worker --> Notify
  Notify --> Channels
  Notify --> D1
  Watchdog -->|health y heartbeat| Worker
  Watchdog -->|abre issue| GitHub
```

## Issue Dependency Graph

```mermaid
flowchart LR
  I1["#1 Pago real y activación E2E"]
  I2["#2 Email transaccional y outbox"]
  I3["#3 Reliability, watchdog, métricas y axe/E2E"]
  I4["#4 Filtros, paginación y exportación"]
  I5["#5 Monitores JSON y JSONPath"]
  I6["#6 Branding y Evidence Report PDF"]
  I7["#7 Biblioteca global Noise Guard"]
  I8["#8 Recordatorios de renovación, avisos y gracia"]
  I9["#9 Canales Slack, Discord, Telegram y email"]
  I10["#10 Alertas proactivas de salud y pagos"]
  I11["#11 Evidence Reports mensuales programados"]
  I12["#12 Cola, lotes y guardrails de escala"]
  LTE["Revisión legal y pago real"]
  EMAIL["Proveedor de email, dominio y DNS"]
  BUDGET["Presupuesto con ingresos"]

  LTE -.-> I1
  EMAIL -.-> I2
  I2 --> I8
  I2 --> I9
  I2 --> I11
  I9 --> I10
  I6 --> I11
  I3 --> I12
  BUDGET -.-> I12
```

**Camino crítico:** #1 → #2 → #8 → #3 → #9 → #10 → #4 → #5 → #6 → #11 → #7 → #12.

## Timeline

```mermaid
gantt
    title AlertLark — Plan de completitud
    dateFormat YYYY-MM-DD
    axisFormat %d/%m
    section Fase 1 - Cobrable y confiable
    #1 Validación E2E de pago y activación :i1, 2026-12-25, 4d
    #2 Email transaccional y outbox :i2, after i1, 8d
    #8 Recordatorios de renovación y gracia :i8, after i2, 4d
    #3 Watchdog, métricas y axe/E2E :i3, after i8, 8d
    section Fase 2 - Retención multicanal
    #9 Canales Slack, Discord, Telegram y email :i9, after i3, 8d
    #10 Alertas proactivas de salud y pagos :i10, after i9, 4d
    section Fase 3 - Cobertura y valor
    #4 Filtros, paginación y exportación :i4, after i10, 4d
    #5 Monitores JSON y JSONPath :i5, after i4, 8d
    #6 Branding y Evidence Report PDF :i6, after i5, 4d
    #11 Evidence Reports mensuales programados :i11, after i6, 4d
    #7 Biblioteca global Noise Guard :i7, after i11, 4d
    section Fase 4 - Escala
    #12 Cola, lotes y guardrails de escala :i12, after i7, 8d
    section Hitos
    M1 Pago real validado :milestone, m1, after i1, 0d
    M2 Fase 1 completa :milestone, m2, after i3, 0d
    M3 Retención multicanal :milestone, m3, after i10, 0d
    M4 Cobertura y evidencia :milestone, m4, after i7, 0d
    M5 Escala preparada :milestone, m5, after i12, 0d
```

**Esfuerzo total:** 68 puntos ≈ 68 días en un carril secuencial (≈ 10 semanas de calendario). Las fechas asumen inicio el 2026-12-25 y un solo carril; #3, #4, #5, #6 y #7 pueden paralelizarse.

### Hitos

- **M1 — Pago real validado:** tras #1; el flag `PAYMENTS_ENABLED=true` ya está activo por decisión del fundador el 2026-12-25, pero la revisión legal y el pago real documentado siguen pendientes.
- **M2 — Fase 1 completa:** tras #3; cobro, avisos de renovación, watchdog y calidad base.
- **M3 — Retención multicanal:** tras #10; alertas en Slack/Discord/Telegram/email y avisos proactivos.
- **M4 — Cobertura y evidencia:** tras #7; JSONPath, exportación, reportes con marca y programados, biblioteca de reglas.
- **M5 — Escala preparada:** tras #12; solo con decisión de presupuesto basada en ingresos.

## Risks & Assumptions

- **#1 depende de humanos:** la revisión legal y el pago real con tarjeta no los puede ejecutar el agente por sí solo; el calendario puede alargarse.
- **#2 depende de infraestructura externa:** cuenta en proveedor de email, dominio y DNS. Si se retrasa, #8, #9 y #11 quedan bloqueadas.
- **#12 no es gratis:** Workers Paid/Queues rompe el presupuesto $0; no se inicia sin ingresos o aprobación explícita del fundador.
- **Modelo de cobro:** sigue siendo prepago de 30 días; PayGate no ofrece cobro recurrente con tarjeta guardada y cada renovación requiere un pago nuevo iniciado por el cliente, aunque la activación sea automática.
- **Fuera de alcance de este plan:** navegador headless, screenshots, IA/MCP, equipos/white-label, app móvil, monitoreo de PDF/Word/Excel/imágenes y cobro recurrente con tarjeta guardada. Requieren discovery, presupuesto y decisión de Fase 5.
- **Estimaciones:** puntos en escala powers-of-two; para el cronograma se asume `1 punto = 1 día` de implementación.
- **Ejecución inline:** los sub-skills `issue-decomposition`, `dependency-mapping` y `timeline-planning` no estaban disponibles por separado en esta sesión; esos pasos se ejecutaron inline. La arquitectura usó `architecture-diagramming`.

## Soporte y contacto

- **Correo de soporte designado por el fundador:** `sopothlark@gmail.com`.
- **Estado del código/configuración y producción (2026-12-25):** `SUPPORT_EMAIL` en `wrangler.toml`, `DEFAULT_SUPPORT_EMAIL` en `src/modules/web/legal.ts`, landing, sample report, dashboard, páginas legales y tests usan `sopothlark@gmail.com`; el correo anterior quedó reemplazado y hay tests que comprueban su ausencia en el HTML público y el dashboard. Worker desplegado (commit `6bdf114`, version `31fa9c52-3f2b-4cb7-9277-2cd8dbf1f651`); verificado en producción que `/`, `/sample-report`, `/terms`, `/privacy` y `/refund-policy` muestran `sopothlark@gmail.com`. Detalle en `docs/plans/alertlark-remediation-plan.md` (P1).
- **Confirmación operativa (2026-12-25):** el fundador confirmó que `sopothlark@gmail.com` recibe el correo de prueba; P1 queda cerrado.

## Issues Created

| Issue | Title                                                                                                                         | Status | Points |
| ----- | ----------------------------------------------------------------------------------------------------------------------------- | ------ | ------ |
| #1    | [Validación E2E de pago real y activación segura de pagos](https://github.com/albrth647-png/alertlark/issues/1)               | Open   | 4      |
| #2    | [Infraestructura de email transaccional y outbox](https://github.com/albrth647-png/alertlark/issues/2)                        | Open   | 8      |
| #3    | [Reliability: heartbeat, watchdog externo, métricas y axe/E2E](https://github.com/albrth647-png/alertlark/issues/3)           | Open   | 8      |
| #4    | [Filtros, búsqueda, paginación y exportación CSV/JSON](https://github.com/albrth647-png/alertlark/issues/4)                   | Open   | 4      |
| #5    | [Monitores JSON y extracción por JSONPath](https://github.com/albrth647-png/alertlark/issues/5)                               | Open   | 8      |
| #6    | [Branding de agencia y Evidence Report imprimible en PDF](https://github.com/albrth647-png/alertlark/issues/6)                | Open   | 4      |
| #7    | [Biblioteca global de reglas Noise Guard e import/export](https://github.com/albrth647-png/alertlark/issues/7)                | Open   | 4      |
| #8    | [Recordatorios de renovación, avisos de pago y periodo de gracia](https://github.com/albrth647-png/alertlark/issues/8)        | Open   | 4      |
| #9    | [Canales de alerta: Slack, Discord, Telegram y email](https://github.com/albrth647-png/alertlark/issues/9)                    | Open   | 8      |
| #10   | [Alertas proactivas de salud, overdue, webhook fallido y pago atascado](https://github.com/albrth647-png/alertlark/issues/10) | Open   | 4      |
| #11   | [Evidence Reports mensuales programados y entrega automática](https://github.com/albrth647-png/alertlark/issues/11)           | Open   | 4      |
| #12   | [Cola, procesamiento por lotes y guardrails de escala](https://github.com/albrth647-png/alertlark/issues/12)                  | Open   | 8      |

**Labels usados:** existentes `enhancement`, `documentation`, `accessibility`; creados `billing`, `retention`, `reliability`.

## Línea en discovery: conectores de aplicaciones

- **Documentos:** [investigación de apps y webs más usadas 2026](../research/alertlark-connectors-apps-2026.md), [catálogo de opciones de monitoreo](../research/alertlark-monitoring-use-cases-2026.md), [precios, redes sociales y APIs](../research/alertlark-connectors-pricing-social-2026.md), [discovery de conectores](alertlark-connectors-discovery.md), [especificación técnica propuesta](../specs/alertlark-connectors-implementation-spec.md) y [backlog propuesto](alertlark-connectors-backlog.md).
- **Estado:** exploración abierta el 2026-12-25; implementación WIP en rama `feat/connectors` (C2–C4), sin despliegue; migración `0008` aplicada en D1 remota el 2026-12-28. Los documentos ampliados incluyen apps como DocuSign, Dropbox/Box, Canva, Pipedrive, Teamwork, Google Analytics/Search Console y las limitaciones/costos de APIs de redes sociales (App Review de Meta, X pay-per-use, TikTok, YouTube, LinkedIn).
- **Alcance:** monitoreo de fuentes autenticadas en apps usadas por agencias y sus clientes, por dos vías: SaaS con OAuth/API/MCP y app propia del cliente con OAuth/API/MCP. Es una línea distinta de #9 (canales de salida).
- **Decisiones cerradas:** proveedores prioritarios aprobados por el fundador el 2026-12-25 (Sheets/Docs/Drive, Notion, Shopify, HubSpot, Jira/Confluence); solo lectura aprobada; MCP aprobado como protocolo de acceso (no IA/LLM) y WebMCP/MCP como fuente funcional pospuestos a la fase de conectores (`CONNECTORS_ENABLED=false`, decisión 2026-12-28; el `CHECK` de `0008` corregida los admite si se prevén).
- **Detalle de implementación pendiente:** reparto de autorización agencia/cliente, límites finos por plan y conector personalizado; `0008` aplicada en D1 remota el 2026-12-28; `CONNECTORS_ENABLED=false`.

## Prioridades P0–P4 del fundador y auditoría de cobertura

- **Documento:** [Prioridades P0–P4 y auditoría de cobertura documental](alertlark-priority-roadmap.md) (registrado el 2026-12-25; no crea issues ni cambios de código).
- **Cobertura actual:** el plan y los issues #1–#12 cubren la mayoría de P0–P3 y todo P4. La auditoría detectó huecos concretos no documentados antes: impuestos/recibos y soporte operativo en el checklist legal, procedimiento de orden de prueba sin abrir pagos al público, expiración real controlada, onboarding con URL de ejemplo/guía de webhook/estado “esperando primer baseline”, recibos básicos y recuperación, evaluación condicional de Stripe/Paddle, diff más inteligente, PDF nativo/marca del cliente, plantillas de reporte/vistas por cliente, webhooks de eventos de cuenta, Noise Guard por cliente, backoff configurable, sharding/concurrencia, watchdog por tasa de error, métricas de verificación/D1/cola, E2E con navegador y staging, rate limiting distribuido, keyring de PayGate y prueba documentada de restore D1.
- **Candidatos `PR-*`:** 17 tareas candidatas con criterios mínimos y 64 puntos preliminares en el documento; **ninguna es issue todavía**. El WIP de conectores permanece con `CONNECTORS_ENABLED=false` y la migración `0008` corregida y aplicada en D1 remota el 2026-12-28; no se despliega ni se marca como cerrado sin evidencia y aprobación.

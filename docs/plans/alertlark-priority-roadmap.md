# AlertLark — Prioridades P0–P4 y auditoría de cobertura documental

**Fecha:** 2026-12-25
**Estado:** Registro de la priorización dada por el fundador. No crea issues nuevos, no aprueba features fuera de alcance y no modifica código, configuración ni migraciones.
**Fuente:** lista priorizada P0–P4 indicada por el fundador el 2026-12-25.
**Documentos relacionados:** [Plan de completitud](alertlark-completeness-plan.md) · [Discovery de conectores](alertlark-connectors-discovery.md) · [Backlog de conectores](alertlark-connectors-backlog.md) · [Especificación técnica de conectores](../specs/alertlark-connectors-implementation-spec.md) · [MEMORY](../../blueprint/MEMORY.md)

## 1. Respuesta corta: ¿ya estaba en los documentos?

**Parcialmente.** El plan de completitud y los issues #1–#12 ya cubren la mayoría de las prioridades a nivel de épica:

- **P0:** #1 cubre revisión legal/entidad, pago real de $5–$10, callback firmado, activación de 30 días, idempotencia, tx única, monto insuficiente y activar `PAYMENTS_ENABLED=true` solo al final.
- **P1:** #2 (email transaccional) y #8 (recordatorios 7 días/1 día/el día del vencimiento, aviso en dashboard, confirmación de pago y periodo de gracia) cubren casi todo; FlatCryptoPay está en Fase 5.
- **P2:** #4 (filtros, búsqueda, paginación y exportación CSV/JSON), #5 (JSON/JSONPath), #6 (marca de agencia y Evidence Report imprimible en PDF) y #7 (Noise Guard global e import/export) cubren la base.
- **P3:** #3 (heartbeat, watchdog externo, métricas y axe/E2E), #12 (cola, lotes y guardrails de escala) y los backups D1 en CI cubren la base.
- **P4:** FR-12, FR-13, FR-14 y la evaluación condicionada de IA están en PRD/PHASES/MEMORY.

**Pero faltaban detalles concretos** que no estaban en el plan, en los issues ni en los runbooks. La auditoría los lista en la sección 4 como candidatos `PR-*` pendientes de convertir en issues si el fundador lo confirma. Los principales son:

- impuestos/recibos y operación real del soporte dentro del checklist legal;
- procedimiento seguro para crear la orden de prueba en producción sin apertura pública de pagos (o evaluar staging);
- criterio explícito de que una orden/callback fallido no activa nada y prueba controlada de expiración real;
- onboarding con URL de ejemplo, guía de webhook y estado “esperando primer baseline”;
- recibos básicos y aviso de recuperación;
- evaluación condicional de Stripe/Paddle si los clientes piden auto-cargo;
- diff más inteligente, PDF nativo/marca del cliente, plantillas de reporte/vistas por cliente y webhooks de eventos de cuenta;
- Noise Guard aplicado explícitamente por cliente;
- reintentos configurables con backoff exponencial, sharding/límites de concurrencia, umbral de tasa de error del watchdog, métricas de verificación/D1;
- E2E real con navegador y staging;
- rate limiting distribuido en waitlist, login y creación de órdenes;
- keyring de PayGate con rotación de key id y fetch de clave pública;
- prueba documentada de restore completo de D1.

> **Regla:** esta lista ordena el trabajo, pero no convierte por sí sola los candidatos `PR-*` en issues ni autoriza features fuera del alcance aprobado (por ejemplo, PDF nativo, Stripe/Paddle o resúmenes con IA). Cada candidato que se apruebe se convierte en issue con criterios de aceptación antes de implementar.

## 2. Lista registrada (Prioridad 0 a 4)

### Prioridad 0 — antes de cobrar de verdad

1. Revisión legal y de entidad/jurisdicción: términos, privacidad, reembolsos, impuestos, soporte real.
2. Pago real de prueba de $5–$10:
   - crear orden en producción con flag temporalmente activo o entorno de staging;
   - pagar con tarjeta;
   - confirmar callback firmado;
   - verificar orden `paid`, plan activo y fechas correctas;
   - verificar que un callback repetido no duplica días;
   - verificar que un webhook/orden fallida no activa nada.
3. Activar `PAYMENTS_ENABLED=true` solo tras lo anterior.
4. Probar expiración real con una orden de prueba o datos controlados.

### Prioridad 1 — conversión y retención

1. Recordatorios de renovación por email o webhook antes/después de vencer.
2. Periodo de gracia corto o aviso previo antes de pausar monitores.
3. Email transaccional para recibos, avisos de pago y recuperación (aunque el login siga por GitHub).
4. Mejor onboarding:
   - sugerir primer monitor con URL de ejemplo;
   - guía de webhook;
   - estado “esperando primer baseline”.
5. Más formas de pago/recurrencia real si los clientes piden auto-cargo: Stripe/Paddle u otro proveedor con suscripciones; o FlatCryptoPay en Fase 5.
6. Facturación/recibos básicos.

### Prioridad 2 — producto

1. JSONPath / monitoreo de APIs y JSON (FR-11 ya planificado).
2. Reglas Noise Guard globales o por cliente, no solo por monitor; importar/exportar reglas.
3. Diff más inteligente:
   - detectar bloques;
   - agrupar cambios;
   - resaltar precio/fecha/versión;
   - evitar ruido de atributos irrelevantes.
4. PDF nativo del Evidence Report y marca del cliente.
5. Plantillas de reporte y vistas por cliente.
6. Exportación CSV/JSON de eventos y entregas.
7. Filtros, búsqueda y paginación en dashboard.
8. Webhooks de salida para más eventos de cuenta (plan vencido, pago recibido, etc.).

### Prioridad 3 — escalabilidad y fiabilidad

1. Cola/Workers Paid para separar chequeos, verificación, webhooks y purga.
2. Procesamiento por lotes y sharding de monitores; límites de concurrencia.
3. Monitor externo del cron y alertas si no corre o aumenta la tasa de error.
4. Observabilidad: métricas de duración, fallos, colas, tasa de verificación, uso D1.
5. Reintentos más configurables y backoff exponencial.
6. Pruebas E2E reales con navegador y staging.
7. Auditoría de accesibilidad con axe y navegador real.
8. Rate limiting distribuido en waitlist, login y creación de órdenes.
9. Keyring de PayGate con soporte de rotación de key id y fetch de clave pública si se justifica.
10. Backups/restore probados: ya hay export D1 en CI y backups manuales; falta probar un restore completo.

### Prioridad 4 — expansión (Fase 5)

- Plan Agency con equipos, roles, workspaces y reportes white-label.
- Magic link y alertas por email.
- FlatCryptoPay u otro proveedor cripto.
- Posible resumen con IA opcional, solo si los clientes lo piden y no distrae del núcleo de evidencia.

## 3. Trazabilidad con lo ya documentado

Leyenda: **Cubierto** = ya está en un issue o documento con criterios; **Parcial** = existe la base pero falta el detalle de la lista; **Nuevo** = no estaba documentado.

### Prioridad 0

| ID   | Ítem de la lista                                                       | Dónde está documentado hoy                                                                                                                                                                                          | Veredicto                                                                                                                                                                                                                                                                                   |
| ---- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P0.1 | Revisión legal, entidad/jurisdicción, términos, privacidad, reembolsos | #1 criterio 1; `blueprint/SECURITY.md` (publicar términos, privacidad y reembolso antes de cobrar); `blueprint/PRD.md` (riesgo de jurisdicción); `phase3/README.md`; páginas `/terms`, `/privacy`, `/refund-policy` | **Parcial:** faltan impuestos/recibos en el checklist y constancia de que el buzón `sopothlark@gmail.com` está operativo; el correo ya está aplicado en `SUPPORT_EMAIL`, código, páginas públicas, dashboard y tests, y desplegado/verificado en producción, pero falta confirmar recepción |
| P0.2 | Impuestos dentro de la revisión legal                                  | No figura en el plan ni en #1; PRD excluye facturación automática del MVP; las órdenes se conservan 7 años                                                                                                          | **Nuevo:** definir tratamiento fiscal (impuestos/VAT, facturas/recibos) y entidad antes de cobrar                                                                                                                                                                                           |
| P0.3 | Crear orden de prueba en producción con flag temporal o staging        | #1 exige pago real; `blueprint/ARCHITECTURE.md` dice que no hay staging separado en el MVP; `PAYMENTS_ENABLED=false` por defecto                                                                                    | **Parcial:** falta procedimiento seguro y reversible para crear la orden de prueba sin abrir pagos al público (flag temporal + allowlist o staging)                                                                                                                                         |
| P0.4 | Pagar con tarjeta y confirmar callback firmado                         | #1 criterios 2–3; `blueprint/SECURITY.md` y FR-9 describen firma RSA-2048, `X-PayGate-Key-Id`, callback fail-closed y prueba visible en `/admin`                                                                    | **Cubierto**                                                                                                                                                                                                                                                                                |
| P0.5 | Verificar orden `paid`, plan activo y fechas correctas                 | #1 criterio 3 (30 días exactos, prueba de callback en `/admin`)                                                                                                                                                     | **Cubierto**                                                                                                                                                                                                                                                                                |
| P0.6 | Callback repetido no duplica días                                      | #1 criterio 4; tests `BILL-*` de idempotencia y extensión única                                                                                                                                                     | **Cubierto**                                                                                                                                                                                                                                                                                |
| P0.7 | Webhook/orden fallida no activa nada                                   | #1 cubre tx reutilizada y monto insuficiente; FR-9 exige firma y validaciones antes de activar                                                                                                                      | **Parcial:** falta criterio explícito de prueba con orden fallida/callback rechazado que confirme que no se activa ni extiende nada                                                                                                                                                         |
| P0.8 | Activar `PAYMENTS_ENABLED=true` solo tras lo anterior                  | #1 criterio 6; `blueprint/MEMORY.md` lo mantiene en `false` hasta pago real y revisión legal                                                                                                                        | **Cubierto**                                                                                                                                                                                                                                                                                |
| P0.9 | Probar expiración real con orden de prueba o datos controlados         | Existen tests automáticos de `expirePlans` y FR-8; #1 no incluye una prueba de expiración real/controlada                                                                                                           | **Nuevo:** añadir prueba controlada de expiración (orden de prueba o datos sembrados) y documentar pausa de monitores, vuelta a Free y revocación de links                                                                                                                                  |

### Prioridad 1

| ID   | Ítem de la lista                                                                                       | Dónde está documentado hoy                                                                                                                                                        | Veredicto                                                                                                                                                                             |
| ---- | ------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P1.1 | Recordatorios de renovación por email o webhook antes/después de vencer                                | #8 (7 días antes, 1 día antes y el día del vencimiento, un solo envío por hito); #2 plantillas de recordatorio y plan vencido; banner en dashboard                                | **Parcial:** cubre email antes/día de vencimiento y aviso posterior de plan vencido; no cubre recordatorio por webhook de cuenta (ver P2.8)                                           |
| P1.2 | Periodo de gracia corto o aviso previo antes de pausar monitores                                       | #8 (gracia configurable por variable, `0` por defecto; banner y copy legal; si expira sin gracia vuelve a Free, pausa monitores y revoca links)                                   | **Cubierto**                                                                                                                                                                          |
| P1.3 | Email transaccional para recibos, avisos de pago y recuperación (login sigue por GitHub)               | #2 (outbox, deduplicación, reintentos, plantillas: pago confirmado, recordatorio, plan vencido, fallo de webhook, reporte disponible); login GitHub en FR-1; magic link en Fase 5 | **Parcial:** faltan recibo/factura básica y un aviso explícito de recuperación (aclarar si es recuperación de pago/plan o de cuenta); no se cambia el login del MVP                   |
| P1.4 | Mejor onboarding: URL de ejemplo, guía de webhook, estado “esperando primer baseline”                  | FR-19 playbooks, FR-10 landing, métrica de éxito “Tiempo hasta el primer monitor” (<2 min) y GTM “first monitor in 2 minutes”                                                     | **Nuevo:** documentar sugerencia de primer monitor con URL de ejemplo, guía de webhook y estado visible “esperando primer baseline” con sus pruebas de UI/accesibilidad               |
| P1.5 | Más formas de pago/recurrencia real si piden auto-cargo: Stripe/Paddle u otro; FlatCryptoPay en Fase 5 | FlatCryptoPay está en Fase 5 (FR-13, `blueprint/PHASES.md`, `blueprint/MEMORY.md`); el cobro recurrente con tarjeta guardada está fuera de alcance en el plan vigente             | **Parcial:** FlatCryptoPay cubierto; Stripe/Paddle u otro proveedor con suscripciones no está documentado; queda como evaluación condicionada a demanda, presupuesto y revisión legal |
| P1.6 | Facturación/recibos básicos                                                                            | No hay tarea; PRD excluye facturación automática del MVP; la política de reembolso y la retención de órdenes (7 años) existen en código/legal                                     | **Nuevo:** definir alcance de recibo/factura básica, datos fiscales y soporte antes de prometerlo                                                                                     |

### Prioridad 2

| ID   | Ítem de la lista                                                                             | Dónde está documentado hoy                                                                                                                                        | Veredicto                                                                                                                                                       |
| ---- | -------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P2.1 | JSONPath / monitoreo de APIs y JSON (FR-11)                                                  | FR-11 en `blueprint/PRD.md`; issue #5 con criterios de aceptación, extracción, salud, tests y límites                                                             | **Cubierto** (issue abierto; FR-11 figura como Later)                                                                                                           |
| P2.2 | Reglas Noise Guard globales o por cliente; importar/exportar reglas                          | Issue #7: plantillas por cuenta, aplicación selectiva, import/export JSON con validación ReDoS, preview y límite de 20 por monitor                                | **Parcial:** cubre globales e import/export; no define explícitamente preselección por `client_label` (“por cliente”)                                           |
| P2.3 | Diff más inteligente (bloques, agrupación, resaltar precio/fecha/versión, ignorar atributos) | FR-4 solo exige diff legible; no hay issue ni requisito con este detalle                                                                                          | **Nuevo:** especificar extracción/diff por bloques, agrupación y resaltado sin LLM, preservando hashes y verificación                                           |
| P2.4 | PDF nativo del Evidence Report y marca del cliente                                           | #6: nombre de agencia configurable y layout de impresión con botón “Print / Save as PDF” (PDF del navegador); marca de cliente/white-label está en Fase 5 (FR-14) | **Parcial/Nuevo:** no hay PDF generado en servidor ni marca del cliente; decidir si basta impresión a PDF o se aprueba PDF nativo con su dependencia/costo      |
| P2.5 | Plantillas de reporte y vistas por cliente                                                   | #6 incluye resumen ejecutivo opcional; #11 reportes mensuales por `client_label`; #4 filtros por `client_label`; no hay plantillas ni vistas dedicadas            | **Nuevo:** definir plantillas (secciones/textos guardados) y vista agrupada por cliente, con payload congelado y cuota                                          |
| P2.6 | Exportación CSV/JSON de eventos y entregas                                                   | Issue #4: exportación CSV y JSON de monitores, eventos y entregas dentro de la retención                                                                          | **Cubierto**                                                                                                                                                    |
| P2.7 | Filtros, búsqueda y paginación en dashboard                                                  | Issue #4: filtros combinados, paginación server-side y búsqueda en título/aceptación; límites de página                                                           | **Cubierto**                                                                                                                                                    |
| P2.8 | Webhooks de salida para más eventos de cuenta (plan vencido, pago recibido, etc.)            | Los webhooks actuales (FR-5) solo emiten `change.detected`, `monitor.degraded`, `monitor.recovered` y `webhook.test`; #2/#8 cubren avisos por email               | **Nuevo:** diseñar eventos de cuenta firmados (plan vencido, pago recibido, etc.) con `event_id`, timestamp, reintentos, log, replay y rotación, sin tokens/PII |

### Prioridad 3

| ID    | Ítem de la lista                                                                   | Dónde está documentado hoy                                                                                                                                                                                            | Veredicto                                                                                                                                                                    |
| ----- | ---------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P3.1  | Cola/Workers Paid para separar chequeos, verificación, webhooks y purga            | Issue #12: abstracción de cola `inline`/`queue`, lotes de chequeos, reintentos y purga, gate de negocio por ingresos; `blueprint/TRD.md` NFR-7                                                                        | **Parcial:** cubre la cola y el gate; no detalla separación explícita de webhooks y verificación ni el costo operativo concreto                                              |
| P3.2  | Procesamiento por lotes y sharding de monitores; límites de concurrencia           | Issue #12: lotes, deduplicación por monitor/tick, prueba de dos ticks concurrentes y recuperación de jobs                                                                                                             | **Parcial/Nuevo:** faltan sharding de monitores y límites de concurrencia explícitos                                                                                         |
| P3.3  | Monitor externo del cron y alertas si no corre o aumenta la tasa de error          | Issue #3: heartbeat, endpoint de diagnóstico y workflow programado que alerta si el heartbeat está viejo; métricas de fallos                                                                                          | **Parcial:** el watchdog por heartbeat está; falta umbral explícito de tasa de error                                                                                         |
| P3.4  | Observabilidad: duración, fallos, colas, tasa de verificación, uso D1              | Issue #3: checks procesados/fallidos, candidatos atascados, callbacks rechazados, entregas fallidas y duración; #12: tamaño de lote, duración y saturación                                                            | **Parcial/Nuevo:** faltan tasa de verificación, uso de D1 y métricas de cola cuando exista la cola                                                                           |
| P3.5  | Reintentos más configurables y backoff exponencial                                 | Hoy los webhooks reintentan hasta 3 intentos con esperas fijas de 1 y 5 min (FR-5 / `notifier`); no hay issue para configurabilidad                                                                                   | **Nuevo:** diseñar backoff exponencial con jitter y topes configurables por cuenta/monitor, con tests y compatibilidad                                                       |
| P3.6  | Pruebas E2E reales con navegador y staging                                         | Issue #3: smoke E2E HTTP y axe en navegador real; `blueprint/ARCHITECTURE.md`: no hay staging separado en el MVP                                                                                                      | **Parcial/Nuevo:** faltan E2E de flujos completos en navegador y definir staging (o entorno aislado equivalente) sin romper el presupuesto $0                                |
| P3.7  | Auditoría de accesibilidad con axe y navegador real                                | Issue #3: revisión axe en landing, dashboard y reporte público sin violaciones críticas; `blueprint/MEMORY.md` lo deja pendiente                                                                                      | **Cubierto** (pendiente de ejecutar)                                                                                                                                         |
| P3.8  | Rate limiting distribuido en waitlist, login y creación de órdenes                 | Solo existe rate limit de login admin; no hay limitador distribuido documentado para waitlist, login de usuario ni creación de órdenes                                                                                | **Nuevo:** diseñar limitación distribuida compatible con Workers/D1 gratis (o borde) y decidir alcance                                                                       |
| P3.9  | Keyring de PayGate con rotación de key id y fetch de clave pública si se justifica | Hoy hay `PAYGATE_PUBLIC_KEY` y `PAYGATE_PUBLIC_KEY_ID` (default `v1`), sin keyring ni rotación; el callback exige el key id configurado                                                                               | **Nuevo:** diseñar keyring por `key_id`, procedimiento de rotación y evaluar fetch de clave pública; mantener fail-closed y tests                                            |
| P3.10 | Backups/restore probados; falta probar restore completo                            | Export D1 en CI semanal y pre-deploy en `.github/workflows/ci.yml`; backups manuales en `backups/`; `phase3/rollback.md` pendiente de prueba real y `phase3/incident-response.md` tiene instrucciones de restauración | **Parcial/Nuevo:** falta ejecutar y documentar un restore completo de D1 (en local/staging) con recuento de filas/hashes y tiempo; no probar sobre producción sin aprobación |

### Prioridad 4

| ID   | Ítem de la lista                                                                                    | Dónde está documentado hoy                                                                                                                                                                                                   | Veredicto                                                                                                                                       |
| ---- | --------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| P4.1 | Plan Agency con equipos, roles, workspaces y reportes white-label                                   | FR-14, plan y límites tentativos en `blueprint/PRD.md`; Fase 5 en `blueprint/PHASES.md`; decisión de aplazarlo en `blueprint/MEMORY.md`                                                                                      | **Cubierto** (Fase 5, sin implementar)                                                                                                          |
| P4.2 | Magic link y alertas por email                                                                      | FR-12; Fase 5; decisión de login GitHub para MVP en `blueprint/MEMORY.md`                                                                                                                                                    | **Cubierto** (Fase 5)                                                                                                                           |
| P4.3 | FlatCryptoPay u otro proveedor cripto                                                               | FR-13; Fase 5; `blueprint/MEMORY.md`; NFR-7 en `blueprint/TRD.md`                                                                                                                                                            | **Cubierto** (Fase 5)                                                                                                                           |
| P4.4 | Posible resumen con IA opcional, solo si los clientes lo piden y no distrae del núcleo de evidencia | `blueprint/PRD.md` lo excluye del MVP; `blueprint/PHASES.md` Fase 5 dice “evaluar con demanda validada: resúmenes con IA, MCP, screenshots y navegador real”; `AGENTS.md`/`blueprint/MEMORY.md` excluyen IA/LLM sin decisión | **Parcial:** la puerta de demanda está; falta dejarlo explícito como “opcional” y condicionado a decisión que actualice `AGENTS.md`/`MEMORY.md` |

## 4. Huecos documentados y candidatos `PR-*`

Los siguientes candidatos **no son issues todavía** y no tienen aprobación de implementación. Puntos en escala powers-of-two, solo como estimación preliminar. Si el fundador los confirma, se convierten en issues con etiquetas `billing`, `retention`, `reliability`, `enhancement` o `documentation` según corresponda.

| ID    | Candidato                                                                                                     | Prioridad | Puntos | Criterio de aceptación mínimo que deberá tener el issue                                                                                                                                                                                                                              |
| ----- | ------------------------------------------------------------------------------------------------------------- | --------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| PR-0A | Checklist legal/fiscal: impuestos, entidad/jurisdicción, términos, privacidad, reembolsos y soporte operativo | P0        | 2      | Checklist firmado con país/entidad, tratamiento de impuestos/recibos, revisión de textos legales, deploy verificado con `sopothlark@gmail.com` en páginas públicas y confirmación de recepción en el buzón                                                                           |
| PR-0B | Procedimiento de orden de prueba y activación mínima                                                          | P0        | 2      | Runbook para crear una orden de $5–$10 con exposición mínima (flag temporal + allowlist de prueba o staging), pagar, verificar callback, y rollback; criterios explícitos para callback duplicado, fallido, tx reutilizada y monto insuficiente; ningún fallo activa o extiende plan |
| PR-0C | Prueba controlada de expiración real                                                                          | P0        | 2      | Con orden de prueba o datos sembrados, verificar vencimiento: vuelta a Free, pausa de monitores sobrantes, revocación de links de evidencia y aviso correspondiente; documentar evidencia redaccionada                                                                               |
| PR-1A | Onboarding: monitor de ejemplo, guía de webhook y estado “esperando primer baseline”                          | P1        | 4      | Sugerencia de primer monitor con URL de ejemplo, guía paso a paso de webhook y estado visible con una prueba/verificación; accesible, sin crear recursos ocultos y respetando límites del plan                                                                                       |
| PR-1B | Recibos básicos y aviso de recuperación                                                                       | P1        | 4      | Definir alcance (recibo/factura simple, datos fiscales) y aclarar “recuperación” (pago/plan/cuenta); plantilla de email y registro asociado; login sigue por GitHub; magic link queda en Fase 5                                                                                      |
| PR-1C | Evaluación condicionada de Stripe/Paddle u otro proveedor con suscripciones                                   | P1        | 4      | Solo si hay demanda de pilotos: documento de decisión con costos/KYC/impuestos/seguridad, presupuesto y migración; no implementar sin aprobación; FlatCryptoPay sigue en Fase 5                                                                                                      |
| PR-2A | Diff más inteligente: bloques, agrupación, resaltado de precio/fecha/versión y supresión de atributos         | P2        | 8      | Extracción/diff determinista sin LLM; agrupar cambios por bloque; resaltar precio/fecha/versión cuando aplique; ignorar atributos volátiles; preservar baseline, candidato, re-chequeo, Noise Guard y tests                                                                          |
| PR-2B | PDF nativo del Evidence Report y marca del cliente                                                            | P2        | 4      | Decidir impresión del navegador vs generación nativa con su costo/dependencia; si se aprueba PDF nativo, renderizar payload congelado sin PII con marca de agencia/cliente; mantener `/r/:token`, expiración y revocación                                                            |
| PR-2C | Plantillas de reporte y vistas por cliente                                                                    | P2        | 4      | Plantillas guardadas por usuario (secciones/orden/texto) y vista agrupada por `client_label`; respetar cuota mensual, payload congelado y expiración; tests de aislamiento                                                                                                           |
| PR-2D | Webhooks de salida para eventos de cuenta                                                                     | P2        | 4      | Eventos como plan vencido o pago recibido firmados con el mismo esquema (timestamp, `event_id`, reintentos, log, replay y rotación) o uno documentado; sin tokens/PII; opt-in por usuario                                                                                            |
| PR-2E | Presets de Noise Guard por cliente                                                                            | P2        | 2      | Aplicar plantillas globales por `client_label` de forma explícita y auditable; conflicto/duplicado informado; respetar máximo de 20 reglas activas por monitor                                                                                                                       |
| PR-3A | Reintentos configurables y backoff exponencial                                                                | P3        | 4      | Backoff exponencial con jitter y límites configurables por cuenta/monitor; topes anti-abuso; compatibilidad con eventos existentes; tests de reintentos y estados finales; documentar defaults                                                                                       |
| PR-3B | E2E con navegador y entorno staging/aislado                                                                   | P3        | 4      | Definir staging o entorno aislado sin costo/riesgo de datos reales; pruebas E2E de login, creación de monitor, reporte y flujo de pago sandbox; CI reproducible; no usar tarjeta real en CI                                                                                          |
| PR-3C | Rate limiting distribuido en waitlist, login y creación de órdenes                                            | P3        | 4      | Diseño bajo presupuesto $0 (D1 atómico/borde/otro), límites por IP/usuario y ventana, respuestas 429 consistentes, tests de abuso; no bloquear usuarios legítimos; documentar decisión                                                                                               |
| PR-3D | Keyring de PayGate con rotación de key id y fetch de clave pública si se justifica                            | P3        | 2      | Soportar varios `key_id` con clave pública vigente/anterior, rotación documentada y fail-closed; evaluar fetch de clave pública; tests de firma con claves válidas/desconocidas y runbook                                                                                            |
| PR-3E | Prueba documentada de restore completo de D1                                                                  | P3        | 2      | Restaurar un export de CI/manual en local/staging, verificar tablas, filas y hashes críticos, medir tiempo y documentar diferencias; actualizar `incident-response.md`; no ejecutar en producción sin aprobación                                                                     |
| PR-3F | Escala: sharding/concurrencia, watchdog por tasa de error y métricas de verificación/D1/cola                  | P3        | 8      | Extender #3/#12: límites de concurrencia y sharding de monitores, umbral de tasa de error en watchdog, métricas de tasa de verificación, uso D1 y cola; gate de presupuesto con ingresos                                                                                             |

**Estimación preliminar de los candidatos:** 64 puntos (P0: 6, P1: 12, P2: 22, P3: 24). No reemplaza la estimación de #1–#12 (68 puntos); es trabajo adicional detectado en la auditoría.

## 5. Orden recomendado y gates

1. **Antes de cobrar (P0):** completar #1 + PR-0A + PR-0B + PR-0C; luego activar `PAYMENTS_ENABLED=true` y registrar evidencia. Nada de P1–P4 bloquea esta secuencia salvo la revisión legal/fiscal.
2. **Conversión y retención (P1):** #2 → #8 → PR-1A y PR-1B; #9/#10/#11 según dependencias de email/dominio. PR-1C solo con demanda real de auto-cargo.
3. **Producto (P2):** #4, #5, #6 y #7 primero; después PR-2A, PR-2C, PR-2D y PR-2E; PR-2B solo si se decide PDF nativo vs impresión del navegador.
4. **Escalabilidad (P3):** #3 y PR-3D/PR-3E antes de crecer; #12, PR-3A, PR-3B, PR-3C y PR-3F con presupuesto/ingresos y decisión explícita antes de Workers Paid o Queues.
5. **Expansión (P4):** solo después de 10 clientes pagando o MRR ≥$250, con decisión registrada en `blueprint/MEMORY.md`; cualquier feature de IA/MCP requiere actualizar la exclusión vigente en `AGENTS.md` y `MEMORY.md`.

## 6. Decisiones pendientes que abre esta lista

| Pregunta                                                                           | Bloquea                                              | Dueño                    |
| ---------------------------------------------------------------------------------- | ---------------------------------------------------- | ------------------------ |
| ¿Qué país/entidad recibirá los pagos y cómo se tratarán impuestos y recibos?       | PR-0A, PR-1B, habilitar pagos                        | Fundador                 |
| ¿Cómo se creará la orden real de prueba: flag temporal + allowlist o staging?      | PR-0B y activación de pagos                          | Fundador                 |
| ¿La expiración controlada se prueba con orden real o datos sembrados?              | PR-0C                                                | Fundador                 |
| ¿“Recuperación” significa aviso de pago/plan o recuperación de cuenta?             | PR-1B                                                | Fundador                 |
| ¿Cuándo se justifica evaluar Stripe/Paddle u otro proveedor con suscripciones?     | PR-1C                                                | Fundador                 |
| ¿Basta “Print / Save as PDF” o se quiere PDF nativo y marca del cliente?           | PR-2B                                                | Fundador                 |
| ¿Los webhooks de eventos de cuenta entran en P2 o se posponen?                     | PR-2D                                                | Fundador                 |
| ¿Qué mecanismo de rate limiting distribuido cabe en $0 (D1/borde)?                 | PR-3C                                                | Fundador + implementador |
| ¿Se necesita keyring/rotación de clave pública de PayGate ya o es suficiente `v1`? | PR-3D                                                | Fundador                 |
| ¿Se crea staging/entorno aislado dentro del presupuesto $0?                        | PR-3B                                                | Fundador                 |
| ¿Se aprueba un resumen con IA opcional?                                            | P4.4 (requiere actualizar `AGENTS.md` y `MEMORY.md`) | Fundador                 |

## 7. Referencias

- [Plan de completitud y issues #1–#12](alertlark-completeness-plan.md)
- [Issues del repositorio](https://github.com/albrth647-png/alertlark/issues)
- [`blueprint/PRD.md`](../../blueprint/PRD.md) · [`blueprint/PHASES.md`](../../blueprint/PHASES.md) · [`blueprint/SECURITY.md`](../../blueprint/SECURITY.md) · [`blueprint/TRD.md`](../../blueprint/TRD.md) · [`blueprint/ARCHITECTURE.md`](../../blueprint/ARCHITECTURE.md)
- [`phase3/rollback.md`](../../phase3/rollback.md) · [`phase3/incident-response.md`](../../phase3/incident-response.md) · [`.github/workflows/ci.yml`](../../.github/workflows/ci.yml)
- [Investigación de conectores de apps 2026](../research/alertlark-connectors-apps-2026.md) · [Discovery de conectores](alertlark-connectors-discovery.md) · [Backlog de conectores](alertlark-connectors-backlog.md)

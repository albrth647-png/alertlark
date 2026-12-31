# Informe técnico de auditoría y cierre — AlertLark (2026-12-30)

**Fecha de corte:** 2026-12-30.  
**Base auditada:** `master` `761b5f2` (fase 5 registrada; tests/docs) y producción desplegada `2fa5759` (deploy manual `52768789672`, 2026-12-30T14:26Z; Worker principal `11af101c-9778-4c84-a1ca-0e58c221b182`, PayGate `f6a991fe-5c07-4f15-937a-a2482be1fabd`).  
**Estado de Fase 7:** **ejecutada en lo técnico/documental; Gate F7 NO cerrado/firmado.** Quedan 32 riesgos abiertos (AUD-19..36 y AUD-39..52) más la decisión AUD-38, remediaciones sin aplicar, verificaciones externas bloqueadas y la firma/aceptación del fundador. Este informe no declara cerrado el programa de auditoría.  
**Documentos relacionados:** [informe ejecutivo](audit-executive-report-2026-12-30.md), [hallazgos F1–F6](audit-findings-2026-12-30.md), [registro de riesgos](audit-risk-register-2026-12-30.md), [plan de remediación](audit-remediation-plan-2026-12-30.md), [aseguramiento continuo](audit-continuous-assurance-2026-12-30.md), [tabletop](tabletop-2026-12-30.md), [plan de auditoría](../plans/alertlark-enterprise-audit-plan-2026-12-30.md).

## 1. Alcance, método y reglas

- **Alcance:** código y configuración de AlertLark (`src/`, `paygate-worker/`, `agent-app/`, scripts, CI/GitHub, Cloudflare Workers/D1/B2, documentación y runbooks), con foco en flujos críticos: auth/sesión, monitor→fetch→webhook, pagos PayGate, conectores/MCP, agente/bóveda/Tauri/Android, Web Bot Auth, Evidence Reports/feeds/exports, operación/continuidad.
- **Método:** Fases F1–F5 en local/offline con D1 local, mocks, claves de prueba y Rust; F3 en producción solo lectura; F6 en local/solo lectura + tabletop de escritorio; F7 con revisión de consistencia, retest automatizado de lo corregido en snapshot limpio del commit auditado, y elaboración de informes/registro/planes.
- **Reglas:** sin pago real (P11), sin deploy, sin cambios de flags/migraciones, sin escrituras `POST/PUT/PATCH/DELETE` en producción, sin leer/imprimir secretos, sin borrar ni tocar cambios ajenos sin commitear. No se inventó evidencia; lo no verificado se declara como tal.
- **Limitación de base:** el árbol de trabajo tenía cambios ajenos sin commitear al corte (probable remediación F5 en curso); **no se auditaron como producción ni se incluyeron en el snapshot de retest**. La documentación F6/F7 propia tampoco estaba commiteada al corte.
- **F0/gobernanza:** no se localizaron charter/RoE ni threat models independientes firmados en el repositorio; el alcance se rige por el plan aprobado y estas reglas, y el análisis por flujo está en las fases/hallazgos. Esa ausencia de artefactos formales independientes se registra como gap de gobernanza/lección aprendida, no como entregable cumplido.

## 2. Resultados por fase

| Fase                            | Resultado                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Evidencia principal                            |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| F1 — local/offline              | `npm run audit:local` 13/13 controles en verde en la pasada base; suite Workers y Node en verde (cifras históricas: 55 archivos/548 tests Workers con 22 `it.fails` F5 y 548 totales; 4 archivos/27 tests Node; tras añadir F6: archivo F6 con 2 `it.fails`)                                                                                                                                                                                                                                 | `docs/ops/audit-findings-2026-12-30.md` §1, §5 |
| F2 — staging local sintético    | 22 migraciones aplicadas limpias en D1 local (39 tablas); restore drill OK; Lightpanda 10/10 rutas públicas locales                                                                                                                                                                                                                                                                                                                                                                          | §2, §5 del informe de hallazgos                |
| F3 — producción solo lectura    | `/health` 200, 22 migraciones/0 pendientes, well-known WBA correcto, cabeceras y rutas protegidas; hallazgos AUD-01..14                                                                                                                                                                                                                                                                                                                                                                      | §3.1–§3.5 del informe de hallazgos             |
| F4 — pagos/PayGate sandbox      | 16 tests adversariales en verde tras corregir AUD-15..18 (7 `it.fails` convertidos a normales); sin pago real ni PCI SAQ A real                                                                                                                                                                                                                                                                                                                                                              | §3.6 y AUD-15..18                              |
| F5 — workstreams especializados | 51 tests adversariales (29 en verde, 22 `it.fails` para AUD-19..36/39..41); `cargo test --offline` 6 passed/0 failed/1 ignored; AUD-19..41                                                                                                                                                                                                                                                                                                                                                   | §3.7 y AUD-19..41                              |
| F6 — resiliencia/continuidad    | `/health` 200, Cron fresco, deploy manual y backup pre-deploy B2 verificados; drill local restore OK; Time Travel info solo lectura; restore/rollback remoto **no ejecutados**; AUD-42..52; H14/H15 confirmadas                                                                                                                                                                                                                                                                              | §3.8, AUD-42..52, `tabletop-2026-12-30.md`     |
| F7 — retest/informe/cierre      | Ejecutada la parte técnica/documental: snapshot limpio `761b5f2`, suite Workers 57 archivos/555 tests (531 passed + 24 expected fail), Node/axe 5 archivos/29 tests, Rust 6 passed/1 ignored y `audit:local` en worktree temporal limpio (13/13 controles `exit=0`); revisión de consistencia (corregido estado obsoleto de AUD-35), registro de riesgos, plan de remediación, aseguramiento continuo y este informe; **Gate F7 pendiente de firma y de remediaciones/retest independiente** | Este documento y entregables F7                |

## 3. Retest técnico F7

### 3.1 Snapshot limpio y comandos

Para evitar mezclar los cambios ajenos del árbol de trabajo, se extrajo el commit `761b5f2` con `git archive HEAD` a `/tmp/opencode/alertlark-f7-761b5f2`, se enlazó `node_modules` del proyecto y se copió `test/audit-phase6-resilience.test.ts` (aún no commiteado) para ejecutarlo en ese snapshot. Para `npm run audit:local` se creó además un worktree Git temporal limpio del mismo commit (`/tmp/opencode/alertlark-f7-wt`, con `.git`, porque `actionlint` necesita repositorio Git y fallaba en el snapshot `git archive` sin `.git` con `no project was found`), con `node_modules` enlazado y la misma copia del test F6.

- `npx vitest run`: **57 archivos passed / 555 tests: 531 passed + 24 expected fail** (231,09 s). Los 24 expected fail son los 22 `it.fails` de `test/audit-phase5-adversarial.test.ts` (AUD-19..36/39..41) y los 2 `it.fails` de `test/audit-phase6-resilience.test.ts` (AUD-42); ninguno se cuenta como control cumplido.
- `npx vitest run --config vitest.a11y.config.ts`: **5 archivos / 29 tests passed** (axe, contrato de rutas, `audit-local.test.ts` y `config-hygiene.test.ts`).
- `cargo test --offline` en `agent-app/vault-core`: **6 passed, 0 failed, 1 ignored** (`calibration_probe`).
- `npm run audit:local` en worktree temporal limpio de `761b5f2`: **13/13 controles `exit=0`, `EXIT:0`** (`lint`, `format:check`, `typecheck`, `knip`, `depcruise`, `madge`, `gitleaks`, `actionlint`, `shellcheck`, `semgrep`, tests Workers 57 archivos/555 con 531 passed + 24 expected fail, tests Node/axe 5 archivos/29 passed y dry-runs de ambos Workers; log local en `/tmp/opencode/f7-audit-local-wt.log`, no versionado).

### 3.2 Interpretación

- El retest de F7 es **técnico y automatizado**, no una revisión independiente externa ni una prueba funcional completa contra producción; los hallazgos corregidos pasan a “corregidos técnicamente” y quedan pendientes de cierre formal/firma.
- AUD-42 sigue abierto: los 2 `it.fails` de `test/audit-phase6-resilience.test.ts` se mantienen como reproducción esperada hasta corregir `onError`; no se cuentan como control cumplido.
- Los 22 `it.fails` de `test/audit-phase5-adversarial.test.ts` siguen documentando AUD-19..36/39..41 abiertos; el retest no los convierte en verdes.
- Cualquier cambio ajeno sin commitear en `src/`/`test/` no fue validado ni auditado en este snapshot.

## 4. Inventario de hallazgos y estado

**Totales:** 52 entradas `AUD-01..52`: **18 corregidos técnicamente/documentalmente** (AUD-01..18), **32 riesgos abiertos**, **1 decisión de producto abierta** (AUD-38) y **1 control positivo** (AUD-37); **0 aceptados formalmente**.  
**Severidades totales:** 7 Alto (3 corregidos: AUD-01..03; 4 abiertos: AUD-23 precondicional MCP, AUD-35, AUD-43, AUD-45), 30 Medio (8 corregidos: AUD-04..08 y AUD-16..18; 22 abiertos, incluido AUD-36 precondicional MCP), 11 Bajo (5 corregidos: AUD-09..12/AUD-15; 6 abiertos: AUD-21/27/31/33/41/46), 4 Informativa (AUD-13 corregido, AUD-14 documentado, AUD-37 control positivo, AUD-38 decisión pendiente).

### 4.1 Altos abiertos (requieren decisión/acción)

| ID     | Descripción breve                                                                                         | Condición actual                                                                                | Bloqueo/acción                                                               |
| ------ | --------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| AUD-23 | SSRF/límites en discovery OAuth MCP; callback sin `server_url`                                            | MCP apagado en producción; riesgo precondicional                                                | Corregir y probar antes de habilitar MCP                                     |
| AUD-35 | Cualquier API key firma cualquier URL; verificación WBA laxa                                              | `requireApiKey` desplegado (AUD-03), pero sin autorización por job/dominio ni RFC 9421 completo | Bloquear uso de WBA con agente/terceros; corregir y retestear                |
| AUD-43 | Restore remoto documentado inviable (PK duplicada); sin restore/Time Travel remoto probado ni RTO/RPO/BIA | Drill local OK; documentación corregida; restore/rollback remoto **no ejecutados**              | Ensayo autorizado en base nueva/Time Travel + rollback + aprobar RTO/RPO/BIA |
| AUD-45 | URL firmada de export D1 en logs públicos de CI (repo público)                                            | URL expirada (1 h); valor no reproducido; logs históricos pendientes de revisión                | Evitar impresión de URL en CI, revisar/limpiar logs y controles              |

### 4.2 Corregidos técnicamente (AUD-01..18)

- **AUD-01/02:** deploy manual sin auto-deploy; backups en B2 privado sin artefactos SQL; evidencia en workflow y runs.
- **AUD-03..05:** WBA con flag+API key, rotación con clave anterior/JWKS dos claves/caché 300 s, logs solo `target_host`; desplegado en `2fa5759` y tests en snapshot.
- **AUD-06..08:** propagación de fallos en `audit-local`, job `static-audit`, endurecimiento GitHub (quedan 2 ajustes de secret scanning desactivados, seguidos en AUD-44).
- **AUD-09..14:** `security.txt`, `robots.txt`/`sitemap.xml`, allowlist en secreto, `/health` mínimo, gate agente alineado, documentación de recibos/`_cf_KV`.
- **AUD-15..18:** keyring seguro, kill switch de pagos en callback, limpieza de PII de órdenes y proxy de checkout endurecido; desplegado en `2fa5759`; `F4-PAY-10..16` en verde.

Su cierre formal queda pendiente de firma/aceptación; no se ejecutaron verificaciones destructivas ni pagos reales para confirmarlos en producción.

## 5. Matriz resumida marco ↔ control ↔ evidencia

| Marco / área                              | Estado             | Evidencia positiva                                                                                | Gaps / no verificado                                                                                                                   |
| ----------------------------------------- | ------------------ | ------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| NIST CSF / SSDF (gobierno, CI, respuesta) | Parcial            | Deploy manual, rama protegida, CI checks/static-audit, documentación de respuesta y SLO           | Runbooks de brecha/continuidad sin validar, bus factor, monitor externo ausente (AUD-50/52)                                            |
| OWASP ASVS L1/L2 (aplicable)              | Parcial / muestreo | Revisión F3–F5, pruebas adversariales, cabeceras/auth/aislamiento, SSRF/ReDoS detectados          | Hallazgos abiertos AUD-21..41; no es certificación ASVS completa                                                                       |
| SAMM                                      | No medido          | Evidencia cualitativa de prácticas de CI/seguridad                                                | Línea base SAMM no evaluada formalmente                                                                                                |
| SLSA / Scorecard / cadena de suministro   | Parcial            | Acciones fijadas por SHA, permisos `read`, sin deploy keys/webhooks, secret scanning activo       | Sin attestations/SBOM/Scorecard formal; `non_provider_patterns`/`validity_checks` off; logs públicos con URL firmada (AUD-45)          |
| PCI DSS / SAQ A                           | No verificado      | Proxy endurecido y tests locales de callback/checkout                                             | Sin verificación contra PayGate real ni alcance SAQ A definido (P10/P11; AUD-51)                                                       |
| RGPD / legal                              | Parcial            | `/terms`, `/privacy`, `/refund-policy`; retención documentada                                     | Legal/exportación omiten conectores/agente/B2/ntfy (AUD-19/20), brecha 72 h y encargados sin validar (AUD-50)                          |
| WCAG 2.2 AA                               | Parcial            | Texto con contraste alto, foco/skip link/targets/reduced motion; axe automatizado sin violaciones | Bordes <3:1, `color-contrast` desactivado en axe, revisión manual/real pendiente (AUD-41; P12)                                         |
| Operación/continuidad                     | Parcial            | `/health`, Cron fresco, drill local restore OK, backup pre-deploy B2, runbooks reescritos         | Restore/rollback remoto no ejecutados, monitor externo ausente, backup semanal bloqueado, RTO/RPO/BIA sin aprobar (AUD-43/44/47/49/50) |
| Privacidad/borrado                        | Parcial            | Borrado de cuenta y limpieza de órdenes (AUD-17 desplegado)                                       | Conectores/B2/usage y exportación del agente incompletos (AUD-19/20)                                                                   |

**Estados:** cumple / parcial / no cumple / no verificado / no aplica. Ningún “parcial” se presenta como certificación o cumplimiento pleno.

## 6. Verificaciones no realizadas y bloqueos externos

- Pago real P11, dashboard/HTML real de PayGate, acción del formulario de tarjeta, firma/rotación contra proveedor y alcance PCI SAQ A.
- Rollback real de Worker, restore remoto D1/Time Travel restore, restore desde B2, configuración real de lifecycle/checksum/rotación B2 y ejecución semanal aprobada de `d1-backup`.
- Monitor externo UptimeRobot real, recepción de alerta, retención efectiva de logs de Workers y error budget medido.
- Dispositivo real/Android/Tauri build, updater firmado real, calibración Argon2id (`calibration_probe`), cuota de jobs y medición 1/10/100 dispositivos.
- Dominio propio/WB-5, integración WBA con jobs (`agent_keys`), revisión legal/fiscal P10 y accesibilidad manual P12.
- Firma/aceptación del fundador de plazos, dueños, riesgo residual y Gate F7; commit/push de la documentación F6/F7 y del test F6.

## 7. Entregables F7 y trazabilidad

1. Informe ejecutivo: [audit-executive-report-2026-12-30.md](audit-executive-report-2026-12-30.md).
2. Informe técnico: este documento.
3. Registro de riesgos: [audit-risk-register-2026-12-30.md](audit-risk-register-2026-12-30.md).
4. Plan de remediación priorizado: [audit-remediation-plan-2026-12-30.md](audit-remediation-plan-2026-12-30.md).
5. Plan de aseguramiento continuo: [audit-continuous-assurance-2026-12-30.md](audit-continuous-assurance-2026-12-30.md).
6. Hallazgos y evidencia F1–F6: [audit-findings-2026-12-30.md](audit-findings-2026-12-30.md), [tabletop](tabletop-2026-12-30.md), runbooks de `docs/ops/`, `phase3/`, `phase5/`.
7. Pruebas de retest: `test/audit-phase6-resilience.test.ts` (2 `it.fails`, abierto AUD-42); `test/audit-phase5-adversarial.test.ts` (22 `it.fails`, abierto AUD-19..36/39..41); suite existente en snapshot limpio.
8. Base y evidencia operativa: commits `761b5f2`/`2fa5759`, run `52768789672`, `/health`, `cron_heartbeat`, backups B2 descritos en el informe de hallazgos (sin valores de secretos).

## 8. Gate F7 — estado y firma

| Requisito Gate F7                                    | Estado 2026-12-30            | Evidencia / pendiente                                                                                                                                        |
| ---------------------------------------------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Informe ejecutivo + técnico emitidos                 | **Sí (borradores técnicos)** | Estos documentos; falta firma                                                                                                                                |
| Hallazgos con estado y evidencia                     | **Parcial**                  | Registro y auditoría completos; 32 riesgos abiertos + AUD-38 decisión de producto sin remediar; 18 corregidos técnicamente/documentalmente sin cierre formal |
| Retest de Críticos/Altos corregidos                  | **Parcial**                  | 3 Altos corregidos con retest técnico en snapshot; 4 Altos abiertos (1 precondicional) sin retest de corrección                                              |
| Aceptación formal del riesgo residual                | **No**                       | Ninguna aceptación registrada; plantilla pendiente de firma del fundador                                                                                     |
| Plan de remediación y aseguramiento continuo         | **Sí (propuesta)**           | Documentos F7; pendiente aprobación y activación                                                                                                             |
| Calendario de retest y controles continuos activados | **No**                       | Fechas propuestas y checklist; monitor externo, backup semanal/restore, etc. sin activar/verificar                                                           |
| Revisión independiente / firmas                      | **No**                       | Pendiente de revisor independiente y firma del fundador                                                                                                      |
| Documentación F6/F7 commiteada                       | **No**                       | Árbol de trabajo sin commit; no se tocaron cambios ajenos                                                                                                    |

**Dictamen:** **Gate F7 parcialmente cumplido; NO aprobado.** La auditoría técnica está documentada y es reproducible, pero el cierre requiere: (1) aprobación del fundador del plan y plazos; (2) remediación + retest de Altos/Medios/Bajos o aceptación temporal escrita; (3) activación/verificación de controles continuos y verificaciones externas; (4) firma de los informes y commit de la documentación. No se recomienda ampliar beta/registro público ni usar WBA con agente mientras AUD-35/43/45 y las precondiciones sigan abiertas.

### Bloque de firma (pendiente)

- Fundador (`albrth647-png`): ____________________ Fecha: __________ Decisión: [ ] aprueba plan y plazos [ ] acepta riesgo residual (anexo) [ ] solicita cambios.
- Revisor independiente (si aplica): ____________________ Fecha: __________ Alcance: ____________________.

## 9. Lecciones aprendidas

1. **El despliegue automático y los backups en artefactos públicos** fueron el riesgo más grave y ya se corrigieron; cualquier cambio futuro de CI debe revisarse como superficie de seguridad, no solo como comodidad.
2. **Documentar “pendiente de deploy” sin actualizar tras el deploy** genera contradicciones operativas (AUD-48); el checklist de deploy debe incluir actualización de versión/run en los documentos de estado.
3. **Los runbooks no probados pueden ser inviables** (restore con `d1 execute --file` falla por PK duplicada); hay que ensayar restore/rollback y medir RTO/RPO, no solo escribirlos.
4. **Los flags apagados no eliminan el riesgo**: MCP/agente tienen hallazgos precondicionales que deben cerrarse antes de activarlos; los `it.fails` son deuda de seguridad visible, no controles cumplidos.
5. **Los logs y el detalle de errores son superficie de fuga** (tokens en `onError`, URL firmada en CI, `target_url` WBA): redactar por defecto y revisar qué imprimen scripts/CI.
6. **La observabilidad y la continuidad requieren verificación real** (monitor externo con alerta probada, backup semanal efectivo, restore remoto, contacto de respaldo); el tabletop de escritorio ayuda a detectar gaps pero no sustituye ensayos.
7. **La documentación legal/privacidad debe acompañar cada superficie nueva** (conectores, agente, B2, ntfy) y el pago real/legal/fiscal debe coordinarse antes de escalar, no después.
8. **Trazabilidad honesta:** separar `master`, árbol de trabajo y producción; usar snapshot limpio para retest y no mezclar cambios ajenos; declarar siempre lo no verificado.
9. **Gobernanza formal:** conviene versionar y firmar charter/RoE, inventario congelado y threat models independientes antes de la próxima ronda; el plan y los informes no sustituyen esos artefactos, aunque cubran su contenido operativo.

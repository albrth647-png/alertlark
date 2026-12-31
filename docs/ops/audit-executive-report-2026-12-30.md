# Informe ejecutivo de auditoría — AlertLark (2026-12-30)

**Para:** fundador (`albrth647-png`). **Fecha de corte:** 2026-12-30. **Presupuesto:** $0.  
**Base auditada:** `master` `761b5f2` (documentación/tests F5) y producción `2fa5759` (deploy manual `52768789672`, 2026-12-30T14:26Z; Worker principal `11af101c-9778-4c84-a1ca-0e58c221b182`, PayGate `f6a991fe-5c07-4f15-937a-a2482be1fabd`).  
**Documentos de detalle:** [informe técnico](audit-technical-report-2026-12-30.md), [hallazgos F1–F6](audit-findings-2026-12-30.md), [registro de riesgos](audit-risk-register-2026-12-30.md), [plan de remediación](audit-remediation-plan-2026-12-30.md), [aseguramiento continuo](audit-continuous-assurance-2026-12-30.md), [tabletop](tabletop-2026-12-30.md).

## 1. Postura en una página

AlertLark completó una auditoría integral en local/offline, staging local, producción en solo lectura y tabletop de escritorio. **Se corrigieron y desplegaron los bloques A, B y C (AUD-01..18)** y se verificaron controles positivos de pagos (tests adversariales), conectores, bóveda Rust, WBA y CI. La base técnica es reproducible y la documentación de hallazgos está al día.

Sin embargo, **el programa de auditoría NO está cerrado**: quedan **32 riesgos abiertos** (AUD-19..36 y AUD-39..52, más AUD-38 como decisión de producto pendiente), de ellos **4 Altos**, incluidas dos brechas de continuidad/seguridad activas o recientes (restore remoto no probado e inviable en el método anterior, URL firmada de export D1 en logs públicos de CI) y el riesgo de WBA sin autorización por job. **Gate F7 no está aprobado**: falta remediar/retestear, validar runbooks/legal, activar controles continuos y firmar la aceptación formal.

**Recomendación:** no ampliar la beta/registro público, no activar MCP ni agente, no usar WBA con agentes y no escalar pagos/planes hasta cerrar los Altos y las precondiciones; ejecutar primero las olas 0 y 1 del plan de remediación (coste $0).

## 2. Qué está bien y qué no

**Fortalezas verificadas**

- CI sin auto-deploy: deploy manual `workflow_dispatch`; backups D1 en B2 privado sin artefactos SQL; `master` protegida y environment `production` con revisor.
- `/health` 200, Cron fresco (`consecutive_failures=0`), 22 migraciones aplicadas/0 pendientes, well-known WBA solo público; `security.txt`, `robots.txt`/`sitemap.xml`.
- Pagos (mocks): 16 tests adversariales en verde (firma, callback fail-closed, idempotencia, PII de órdenes, proxy endurecido); conexión y revocación de conectores con controles; vectores Rust y bóveda con 6 tests en verde; axe automatizado sin violaciones (texto con contraste alto).
- Drill local de restore D1: `RESULT: OK (39 tables and 6 critical hashes match)` (~6 s de restore); Time Travel info consultable en solo lectura (bookmarks desde el 24 dic 2026).
- 18 hallazgos AUD-01..18 corregidos técnicamente con tests/CI/deploy; retest automatizado en snapshot limpio `761b5f2` sin mezclar cambios ajenos.

**Riesgos y brechas abiertas**

- **AUD-43 (Alto):** el procedimiento de restore remoto documentado (`d1 execute --file` sobre base existente) falla por PK duplicada en `d1_migrations`; el restore remoto/Time Travel y el rollback real **no se ejecutaron**. No hay RTO/RPO/BIA aprobados. P13 sigue abierto.
- **AUD-45 (Alto):** los logs públicos del run `52768789672` (repo público) mostraron una URL firmada del export D1 válida 1 h (valor no reproducido; ya expirada). Queda revisar logs históricos y evitar reincidencia.
- **AUD-35 (Alto):** en `master`/producción cualquier API key puede obtener firmas para URLs arbitrarias; la verificación WBA ignora `Signature-Agent`/`alg`/`tag`/ventana y no cubre path/query/método. AUD-03 ya cerró el oráculo anónimo, pero WBA no está listo para agentes/terceros.
- **AUD-23 (Alto precondicional):** SSRF/límites en discovery MCP y callback sin `server_url`; MCP está apagado, pero no debe habilitarse sin corregir.
- **AUD-42 (Medio):** `onError` registra tokens de `/feeds/<token>` y `/exports/<token>` en logs (2 `it.fails` reproducidos).
- **AUD-44/47/49 (Medio):** backup semanal bloqueado por environment/revisor y B2 sin lifecycle/checksum/restore/rotación; PayGate sin `/health` y rollback/smoke no lo verifican; sin monitor externo UptimeRobot, error budget ni retención de logs configurada.
- **AUD-51 (Medio; H15 confirmada):** pagos activos (`PAYMENTS_ENABLED=true`) con P10/P11 abiertos y sin procedimiento operativo validado de reembolso/contracargo/cobro erróneo.
- **AUD-50/52 (Medio):** runbooks de brecha RGPD/72 h, rotación ampliada, comunicación/status page y RTO/RPO incompletos; bus factor único sin contacto de respaldo.
- **AUD-19..41 (F5):** 22 `it.fails` documentan fallos de borrado/legal/exportación, OAuth/conectores, bóveda/agente/ntfy/jobs (precondicionales a flags apagados), criptografía Rust, updater Tauri y contraste WCAG.

## 3. Números clave

- **52 entradas de hallazgo** (AUD-01..52): **7 Alto** (3 corregidos técnicamente; 4 abiertos, 1 precondicional), **30 Medio**, **11 Bajo**, **4 Informativa** (incluye control positivo AUD-37 y decisión de producto AUD-38).
- **18 corregidos técnicamente/documentalmente** (AUD-01..18), **32 riesgos abiertos** (4 Alto, 22 Medio, 6 Bajo), **1 decisión de producto abierta** (AUD-38), **1 control positivo** (AUD-37) y **0 riesgos aceptados formalmente**.
- **Retest F7 (snapshot limpio `761b5f2` + test F6):** suite Workers 57 archivos/555 tests (531 passed + 24 expected fail: 22 F5 + 2 F6), Node/axe/contrato 5 archivos/29 tests passed, Rust 6 passed/1 ignored y `npm run audit:local` en worktree temporal limpio (13/13 controles `exit=0`). No sustituye firma ni revisión independiente.
- **Fases:** F1–F6 ejecutadas; F7 ejecutada en lo técnico/documental; **Gate F7 no aprobado**.

## 4. Decisiones que necesito de ti (fundador)

1. **Aprobar o ajustar** el [plan de remediación](audit-remediation-plan-2026-12-30.md), las fechas/dueños propuestos (Ola 0: 2027-01-08; Ola 1: 2027-01-15/29; Ola 2: antes de ampliar beta o 2027-01-29) y el [plan de aseguramiento continuo](audit-continuous-assurance-2026-12-30.md).
2. **Aprobar el alcance de remediación de código** (no autorizado aún): AUD-42 + AUD-48 quick wins, luego Altos AUD-35/43/45 y precondiciones AUD-23/36, y resto F5. Sin autorización no se toca código de producto.
3. **Definir postura comercial:** mantener beta cerrada con pagos activos solo bajo control mientras P10/P11 y AUD-51 estén abiertos; no registro público/escala hasta cerrar Altos y validar legal/fiscal.
4. **Validar continuidad y brecha:** designar responsable/contacto de respaldo, aprobar RTO/RPO/BIA y validar con asesor el flujo RGPD/72 h y el procedimiento de reembolso/contracargo.
5. **Autorizar ensayos que tocan producción** cuando corresponda: restore remoto/Time Travel en base nueva, rollback real de Worker, monitor externo, revisión de logs históricos de CI y, más adelante, pago real P11 con coordinación previa.
6. **Firmar** el informe y la aceptación formal de riesgo residual (o solicitarme cambios); commitear la documentación F6/F7 propia y `test/audit-phase6-resilience.test.ts` sin arrastrar cambios ajenos.

## 5. Dictamen

- **Gate F7:** parcialmente cumplido; **no firmado**. El informe ejecutivo/técnico, registro de riesgos, plan de remediación y aseguramiento continuo están elaborados; faltan firma, remediaciones/retest, activación de controles y verificaciones externas.
- **Recomendación de riesgo:** **no aceptar** AUD-23/35/43/45 sin corrección o aceptación temporal escrita con mitigaciones; **no ampliar** beta ni activar MCP/agente/WBA-updater hasta cerrar precondiciones; mantener P9 diferida con su trigger y P10–P13 abiertos con fechas aprobadas.
- **Próximo hito propuesto:** revisión de avance el **2027-01-08** (Ola 0: AUD-42/45/49/46/48 + monitor externo), luego **2027-01-15** (brecha/rotación, reembolso, backup/CI/paygate health), **2027-01-29** (restore/rollback real, RTO/RPO/BIA, Ola 2 y continuidad). Fechas pendientes de tu aprobación.

## Anexo — Firma del fundador (pendiente)

He leído el informe ejecutivo, el informe técnico, el registro de riesgos y los planes de remediación/aseguramiento continuo. Mi decisión es:

- [ ] Apruebo el plan de remediación, el plan de aseguramiento continuo y los plazos/dueños propuestos.
- [ ] Acepto temporalmente riesgos residuales (solo los indicados en el Anexo A del registro de riesgos, con fecha de expiración): ____________________.
- [ ] Solicito cambios antes de aprobar: ____________________.

Fundador (`albrth647-png`): ____________________ Fecha: __________

> Regla de honestidad: este informe no inventa evidencia ni cierra P9–P13, Argon2id, accesibilidad manual ni hallazgos abiertos. Lo no verificado se declara como no verificado.

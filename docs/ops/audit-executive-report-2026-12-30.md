# Informe ejecutivo de auditoría — AlertLark (2026-12-30)

**Para:** fundador (`albrth647-png`). **Fecha de corte:** 2026-12-30. **Presupuesto:** $0.  
**Base auditada:** `master` `761b5f2` (documentación/tests F5) y producción `2fa5759` (deploy manual `52768789672`, 2026-12-30T14:26Z; Worker principal `11af101c-9778-4c84-a1ca-0e58c221b182`, PayGate `f6a991fe-5c07-4f15-937a-a2482be1fabd`).  
**Documentos de detalle:** [informe técnico](audit-technical-report-2026-12-30.md), [hallazgos F1–F6](audit-findings-2026-12-30.md), [registro de riesgos](audit-risk-register-2026-12-30.md), [plan de remediación](audit-remediation-plan-2026-12-30.md), [aseguramiento continuo](audit-continuous-assurance-2026-12-30.md), [tabletop](tabletop-2026-12-30.md).

> **Actualización 2026-12-31 (árbol de trabajo + commits `776636c`/`7fe1c88`, sin deploy):** se aplicó la remediación pendiente de F5 y F6: hay **36 hallazgos corregidos técnicamente/documentalmente** (AUD-01..21, 23..26, 28..35, 42, 47 y 48; con residuales en AUD-20 y AUD-35) y **14 riesgos abiertos/parciales** (2 Alto: AUD-43 y AUD-45; 9 Medio: AUD-22/36/39/40/44/49/50/51/52; 3 Bajo: AUD-27/41/46), más AUD-38 como decisión de producto. Suite actual: **57 archivos / 526 tests passed, 0 expected fail**. **Gate F7 sigue NO aprobado/firmado** y los cambios de código no están commiteados ni desplegados (producción sigue en `2fa5759`/`11af101c`/`f6a991fe`). El detalle y los residuales están en [audit-findings §3.10](audit-findings-2026-12-30.md#310-remediación-en-árbol-de-trabajo-2026-12-31); el resto de este informe conserva el corte del 2026-12-30 salvo donde se indica. **Fase 1 (2026-12-31, local, sin deploy):** AUD-44 con sidecar SHA-256 y `scripts/b2-restore-backup.mjs` (4 tests), AUD-45 con `scripts/d1-export-safe.sh` y revisión de 16 runs (solo `52768789672` con URL ya expirada), AUD-46 con `backups/` en `0700`/`0600` y `scripts/backup-hygiene.sh` (2 tests); siguen bloqueados por autorización/decisión el borrado del log histórico, lifecycle/restore B2, restore/rollback remoto, RTO/RPO/BIA y monitor externo ([§3.11](audit-findings-2026-12-30.md#311-remediación-fase-1-2026-12-31-local-sin-deploy)).

## 1. Postura en una página

AlertLark completó una auditoría integral en local/offline, staging local, producción en solo lectura y tabletop de escritorio. **Se corrigieron y desplegaron los bloques A, B y C (AUD-01..18)** y se verificaron controles positivos de pagos (tests adversariales), conectores, bóveda Rust, WBA y CI. La base técnica es reproducible y la documentación de hallazgos está al día.

Sin embargo, **el programa de auditoría NO está cerrado**. Al corte del 2026-12-30 quedaban **32 riesgos abiertos**; **tras la remediación del 2026-12-31 (árbol de trabajo + `7fe1c88`, sin deploy) quedan 14 riesgos abiertos/parciales** (AUD-43 y AUD-45 Altos; AUD-22/36/39/40/44/49/50/51/52 Medios; AUD-27/41/46 Bajos) más AUD-38 como decisión de producto pendiente. Persisten dos brechas de continuidad/seguridad (restore remoto no probado; residual de logs históricos de la URL firmada de CI, ya mitigada en CI) y el residual de WBA sin autorización por job. **Gate F7 no está aprobado**: falta commitear/desplegar los cambios autorizados, cerrar o aceptar los 14 riesgos, validar runbooks/legal, activar controles continuos y firmar la aceptación formal.

**Recomendación:** no ampliar la beta/registro público, no activar MCP ni agente, no usar WBA con agentes y no escalar pagos/planes hasta cerrar los Altos y las precondiciones; ejecutar primero las olas 0 y 1 del plan de remediación (coste $0).

## 2. Qué está bien y qué no

**Fortalezas verificadas**

- CI sin auto-deploy: deploy manual `workflow_dispatch`; backups D1 en B2 privado sin artefactos SQL; `master` protegida y environment `production` con revisor.
- `/health` 200, Cron fresco (`consecutive_failures=0`), 22 migraciones aplicadas/0 pendientes, well-known WBA solo público; `security.txt`, `robots.txt`/`sitemap.xml`.
- Pagos (mocks): 16 tests adversariales en verde (firma, callback fail-closed, idempotencia, PII de órdenes, proxy endurecido); conexión y revocación de conectores con controles; vectores Rust y bóveda con 6 tests en verde; axe automatizado sin violaciones (texto con contraste alto).
- Drill local de restore D1: `RESULT: OK (39 tables and 6 critical hashes match)` (~6 s de restore); Time Travel info consultable en solo lectura (bookmarks desde el 24 dic 2026).
- 18 hallazgos AUD-01..18 corregidos técnicamente con tests/CI/deploy; retest automatizado en snapshot limpio `761b5f2` sin mezclar cambios ajenos.

**Riesgos y brechas abiertas**

- **AUD-43 (Alto, abierto):** el procedimiento de restore remoto documentado (`d1 execute --file` sobre base existente) falla por PK duplicada en `d1_migrations`; el restore remoto/Time Travel y el rollback real **no se ejecutaron**. No hay RTO/RPO/BIA aprobados. P13 sigue abierto.
- **AUD-45 (Alto, mitigado en CI con residual):** los logs públicos del run `52768789672` (repo público) mostraron una URL firmada del export D1 válida 1 h (valor no reproducido; ya expirada). `7fe1c88` redirige `wrangler d1 export ... >/dev/null`; queda revisar logs históricos y confirmar stderr.
- **AUD-22/27/36/39/40/41/44/46/49/50/51/52 (abiertos/parciales):** Shopify callback sin `shop` (AUD-22), `providerEnabled` en revoke web (AUD-27), `aud`/firma JWT en adaptador MCP (AUD-36), Rust vault-core (AUD-39), updater Tauri (AUD-40), revisión manual WCAG P12 (AUD-41), B2 lifecycle/checksum/restore/rotación y backup semanal (AUD-44), backups locales existentes (AUD-46), monitor externo/error budget (AUD-49), runbooks/brecha (AUD-50), reembolso/contracargo con P10/P11 abiertos (AUD-51) y bus factor/continuidad (AUD-52).
- **Cerrados en código el 2026-12-31 (sin deploy):** AUD-19/21/23..26/28..34 (purga de conectores/B2, TOCTOU OAuth, SSRF MCP, cruce de proveedores, refresh/revocación, allowlists fail-closed, custom adapters/ReDoS, bóveda/ntfy/jobs/approvals), AUD-35 con residual (gate `WEB_BOT_AUTH_SIGNING_ENABLED`, `@path`, verificación estricta; faltan autorización por job/rate limit/`agent_keys`), AUD-42 (redacción en `onError`), AUD-47 (PayGate `/health`, rollback y smoke) y AUD-48 (documentación). AUD-20 está corregido parcialmente (faltan 4 colecciones de agente en la exportación y P10).

## 3. Números clave

- **52 entradas de hallazgo** (AUD-01..52): **7 Alto** (3 corregidos técnicamente; 4 abiertos, 1 precondicional), **30 Medio**, **11 Bajo**, **4 Informativa** (incluye control positivo AUD-37 y decisión de producto AUD-38).
- **Al corte (2026-12-30):** 18 corregidos técnicamente/documentalmente (AUD-01..18), 32 riesgos abiertos (4 Alto, 22 Medio, 6 Bajo), 1 decisión de producto abierta (AUD-38), 1 control positivo (AUD-37) y 0 riesgos aceptados formalmente.
- **Actualización 2026-12-31 (commits `5c81bb8`/`bb385d4`/`776636c`/`7fe1c88`, sin deploy):** **36 corregidos técnicamente/documentalmente** (AUD-01..21, 23..26, 28..35, 42, 47 y 48), **14 riesgos abiertos/parciales** (2 Alto: AUD-43/45; 9 Medio: AUD-22/36/39/40/44/49/50/51/52; 3 Bajo: AUD-27/41/46), **1 decisión de producto abierta** (AUD-38), **1 control positivo** (AUD-37) y **0 riesgos aceptados formalmente**.
- **Retest F7 (snapshot limpio `761b5f2` + test F6):** suite Workers 57 archivos/555 tests (531 passed + 24 expected fail: 22 F5 + 2 F6), Node/axe/contrato 5 archivos/29 tests passed, Rust 6 passed/1 ignored y `npm run audit:local` en worktree temporal limpio (13/13 controles `exit=0`). **Suite actual del árbol de trabajo (2026-12-31):** 57 archivos/526 tests passed, 0 expected fail. No sustituye firma ni revisión independiente.
- **Fases:** F1–F6 ejecutadas; F7 ejecutada en lo técnico/documental; **Gate F7 no aprobado**.

## 4. Decisiones que necesito de ti (fundador)

1. **Aprobar o ajustar** el [plan de remediación](audit-remediation-plan-2026-12-30.md), las fechas/dueños propuestos (Ola 0: 2027-01-08; Ola 1: 2027-01-15/29; Ola 2: antes de ampliar beta o 2027-01-29) y el [plan de aseguramiento continuo](audit-continuous-assurance-2026-12-30.md).
2. **Revisar y autorizar el commit/deploy de la remediación ya aplicada en el árbol de trabajo** (2026-12-31): AUD-19..21, 23..26, 28..35, 42, 47 y 48 con residuales en AUD-20/35; quedan por cerrar AUD-22/27/36/39/40/41/43/44/45/46/49/50/51/52 o aceptar temporalmente su riesgo residual.
3. **Definir postura comercial:** mantener beta cerrada con pagos activos solo bajo control mientras P10/P11 y AUD-51 estén abiertos; no registro público/escala hasta cerrar Altos y validar legal/fiscal.
4. **Validar continuidad y brecha:** designar responsable/contacto de respaldo, aprobar RTO/RPO/BIA y validar con asesor el flujo RGPD/72 h y el procedimiento de reembolso/contracargo.
5. **Autorizar ensayos que tocan producción** cuando corresponda: restore remoto/Time Travel en base nueva, rollback real de Worker, monitor externo, revisión de logs históricos de CI y, más adelante, pago real P11 con coordinación previa.
6. **Firmar** el informe y la aceptación formal de riesgo residual (o solicitarme cambios); commitear la documentación F6/F7 propia y `test/audit-phase6-resilience.test.ts` sin arrastrar cambios ajenos.

## 5. Dictamen

- **Gate F7:** parcialmente cumplido; **no firmado**. El informe ejecutivo/técnico, registro de riesgos, plan de remediación y aseguramiento continuo están elaborados y la remediación de código F5/F6 está aplicada en los commits `5c81bb8`/`bb385d4`/`7fe1c88` (sin deploy); faltan firma, push/deploy autorizado, retest independiente, cierre de los 14 riesgos abiertos/parciales, activación de controles y verificaciones externas.
- **Recomendación de riesgo:** **no aceptar** AUD-43/45 ni los residuales de AUD-20/35 sin corrección o aceptación temporal escrita con mitigaciones; **no ampliar** beta ni activar MCP/agente/WBA-updater hasta cerrar precondiciones; mantener P9 diferida con su trigger y P10–P13 abiertos con fechas aprobadas.
- **Próximo hito propuesto:** revisión de avance el **2027-01-08** (Ola 0: AUD-42/45/49/46/48 + monitor externo), luego **2027-01-15** (brecha/rotación, reembolso, backup/CI/paygate health), **2027-01-29** (restore/rollback real, RTO/RPO/BIA, Ola 2 y continuidad). Fechas pendientes de tu aprobación.

## Anexo — Firma del fundador (pendiente)

He leído el informe ejecutivo, el informe técnico, el registro de riesgos y los planes de remediación/aseguramiento continuo. Mi decisión es:

- [ ] Apruebo el plan de remediación, el plan de aseguramiento continuo y los plazos/dueños propuestos.
- [ ] Acepto temporalmente riesgos residuales (solo los indicados en el Anexo A del registro de riesgos, con fecha de expiración): ____________________.
- [ ] Solicito cambios antes de aprobar: ____________________.

Fundador (`albrth647-png`): ____________________ Fecha: __________

> Regla de honestidad: este informe no inventa evidencia ni cierra P9–P13, Argon2id, accesibilidad manual ni hallazgos abiertos. Lo no verificado se declara como no verificado.

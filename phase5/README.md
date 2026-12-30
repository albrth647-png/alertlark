# Fase 5 — Evidencia, operación y cierre (P9–P13)

> **Nota de estado (2026-12-30):** ver [docs/ops/status-clarification-2026-12-30.md](../docs/ops/status-clarification-2026-12-30.md) y [docs/ops/audit-findings-2026-12-30.md](../docs/ops/audit-findings-2026-12-30.md). Los entregables de esta carpeta documentan evidencia parcial/checklists; P9–P13 no se marcan como cerrados sin evidencia humana/real. Los flags vigentes y la aclaración de Web Bot Auth/conectores/MCP prevalecen sobre cualquier referencia histórica. El CI usa deploy manual y backups D1 a B2 privado (AUD-01/02 remediados); AUD-03/04/05 están en `master` pendientes de deploy manual. **Fase 5 de auditoría (2026-12-30):** ejecutada en local/mocks sin tocar producto; AUD-19..36 y AUD-39..41 abiertos (AUD-37 control positivo), incluidos borrado/exportación y páginas legales de conectores/agente/B2/ntfy (AUD-19/20), WBA (AUD-35), bóveda/Tauri/ntfy/jobs (AUD-30..34, 39, 40) y contraste de bordes de la app del agente (AUD-41); detalle en `docs/ops/audit-findings-2026-12-30.md` §3.7 y §4.

**Estado (2026-12-29):** Fase 5 en curso. Los entregables de código ya están en `master`
(Fases 0–4). Esta fase cierra la evidencia operativa, la revisión legal/fiscal, el runbook,
la QA manual y el rollback/restore ejecutado. Los pasos que requieren acción humana
(outreach, entrevistas, pago real, lector de pantalla, 5 beta) quedan documentados como
pendientes con dueño y evidencia esperada; no se marcan como completados sin evidencia real.

## Entregables

| ID  | Entregable                                                                                                                     | Documento                        | Estado                                                     |
| --- | ------------------------------------------------------------------------------------------------------------------------------ | -------------------------------- | ---------------------------------------------------------- |
| P9  | Validación humana Fase 0 (outreach, samples, entrevistas, compromisos, pago real, decisión)                                    | `phase0/` (tracker, interviews)  | Pendiente humano (trigger aprobado 2026-12-28)             |
| P10 | Checklist legal/fiscal, matriz ToS por plataforma (incl. Amazon), páginas legales, decisión en MEMORY.md                       | `phase5/p10-legal-fiscal.md`     | Checklist creado; decisión registrada abajo                |
| P11 | Runbook de operación, pago real de prueba PayGate, verificación activación/extensión 30 días, expiración, recuperación         | `phase5/p11-runbook.md`          | Runbook creado; pago real pendiente humano                 |
| P12 | QA manual OAuth, navegador/contraste/lector de pantalla, WCAG con evidencia, 5 usuarios beta                                   | `phase5/p12-qa-evidence.md`      | Evidencia automatizada OK; humano pendiente                |
| P13 | Rollback/restore documentado y ejecutado (drill local D1, export/restore remoto autorizado, rollback Worker, /health)          | `phase5/p13-rollback-restore.md` | Drill local ejecutado 2026-12-29 (39 tablas, 6 hashes, OK) |
| Cal | Calibración Argon2id en hardware objetivo, cuota diaria de jobs del agente, medición 1/10/100 dispositivos                     | `phase5/calibration.md`          | Plan creado; medición pendiente                            |
| Hyg | Higiene continua: backups D1 semanales + pre-migración, sin tokens en logs, auditoría de dependencias, CI con todos los checks | `phase5/hygiene.md`              | CI verde; gap documentado                                  |

## Evidencia producida en esta sesión

- Drill local D1: `backups/d1-backup-pre-connectors-20261229T231006Z.sql` → 39 tablas y 6 hashes críticos OK, restore 6.7 s, total 11.3 s, `--local` únicamente.
- Auditoría automática WCAG (Chromium 156): 6 rutas públicas + 19 autenticadas, 0 violaciones axe (incl. contraste), skip link presente, 0 paradas de foco sin indicador. Salidas en `docs/qa/evidence/`.

## Decisiones registradas

- Amazon queda fuera de la beta pública hasta el go/no-go escrito de P10 y opt-in explícito del usuario (ya registrado en MEMORY.md 2026-12-28).
- El pago real de prueba con PayGate se coordina con P11 y requiere aprobación explícita del fundador; no se ejecuta sin esa aprobación.
- La calibración Argon2id y la cuota diaria de jobs del agente no se inventan: se miden en hardware objetivo y se registran aquí antes de activar `AGENT_READER_ENABLED`.

## Qué NO se hace en esta fase sin aprobación

- No se ejecuta `wrangler rollback` real (decisión del fundador).
- No se aplica ninguna migración remota nueva.
- No se activa `AGENT_READER_ENABLED` ni `CONNECTORS_ENABLED` para más usuarios.
- No se generan datos ficticios de outreach, entrevistas o beta.

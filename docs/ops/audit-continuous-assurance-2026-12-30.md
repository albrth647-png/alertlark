# Plan de aseguramiento continuo — AlertLark (2026-12-30)

**Estado:** propuesto por la auditoría (Fase 7); requiere aprobación y activación por el fundador. Presupuesto: **$0**.  
**Objetivo:** mantener en el tiempo los controles verificados, detectar regresiones y cerrar brechas sin esperar a una nueva auditoría completa.  
**Base:** [plan de auditoría integral](../plans/alertlark-enterprise-audit-plan-2026-12-30.md) §11, [audit-risk-register-2026-12-30.md](audit-risk-register-2026-12-30.md), [audit-remediation-plan-2026-12-30.md](audit-remediation-plan-2026-12-30.md).

> **Actualización 2026-12-31:** la remediación en commits `5c81bb8`/`bb385d4`/`776636c`/`7fe1c88` deja 36 hallazgos corregidos técnicamente/documentalmente y **14 riesgos abiertos/parciales** (AUD-43/45 Altos), con 57 archivos/526 tests passed y 0 `it.fails`. Las métricas de línea base de abajo son del corte 2026-12-30; el estado vigente está en [audit-findings §3.10](audit-findings-2026-12-30.md#310-remediación-en-árbol-de-trabajo-2026-12-31).

## 1. Calendario de controles

| Frecuencia            | Control                                                                                                                                                                                                                    | Evidencia esperada                                                                                                                         | Estado actual / gap                                                                                                                                   |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cada PR/commit        | Lint, format, typecheck, tests, axe, `audit:local` (knip/depcruise/madge/gitleaks/actionlint/shellcheck/Semgrep), dry-runs de ambos Workers; CI `checks` + `static-audit`; revisión humana/independiente; sin secretos/PII | Checks verdes, run de CI, PR revisado, sin auto-deploy                                                                                     | Parcial: CI existe y rama protegida; falta revisión independiente real en PRs y endurecer secret scanning (`non_provider_patterns`/`validity_checks`) |
| Semanal               | Revisar alertas Dependabot/secret scanning, hallazgos abiertos y logs de producción; confirmar `d1-backup` semanal y acceso/retención B2                                                                                   | Run de backup (aprobado o exitoso), revisión de alertas, actualización del registro de riesgos                                             | Gap AUD-44: backup semanal pendiente de aprobación manual y sin historial semanal verificado; no hay monitor externo                                  |
| Mensual               | Revisión de accesos (GitHub/Cloudflare/B2/PayGate), rotación/vencimiento de secretos y tokens, muestra de entregas webhook/pagos, verificación de SBOM/artefactos                                                          | Inventario de accesos sin valores, rotaciones registradas, muestra de pagos/webhooks, SBOM                                                 | Gap AUD-50/51: matriz de rotación incompleta y sin procedimiento de reembolso/contracargo validado                                                    |
| Trimestral            | Mini threat model de cambios, muestreo ASVS L1/L2, revisión de configuración Cloudflare/GitHub, prueba de alerta externa, restore del backup más reciente y actualización del registro de riesgos                          | Threat model actualizado, muestra ASVS con evidencia, configuración revisada, alerta recibida, restore ejecutado con tiempos/tablas/hashes | Gap AUD-43/49: sin restore remoto probado ni monitor externo; plan de remediación propone primer ensayo 2027-01-29                                    |
| Semestral             | Tabletop de incidentes (fuga, caída, cobro erróneo, compromiso de token), revisión de continuidad/RTO-RPO, proveedores y privacidad                                                                                        | Minuta del tabletop con decisiones/fechas, RTO/RPO revisados, inventario de proveedores/encargados                                         | Primer tabletop de escritorio 2026-12-30; falta sesión con fundador/validación legal y plan de continuidad (AUD-50/52)                                |
| Anual o antes de hito | Repetir auditoría completa; antes de registro público, escala de planes, SOC 2/ISO o clientes empresariales: revisión externa independiente, legal/fiscal y pentest profesional cuando haya presupuesto                    | Informe de auditoría/retest firmado, evidencia legal/fiscal, alcance y presupuesto                                                         | Pendiente de aprobación; presupuesto actual $0                                                                                                        |

## 2. Retest y trazabilidad de hallazgos

- **Cierre de hallazgo:** `abierto` → corrección → test normal en verde (no `it.fails`) → retest documentado → aprobación/aceptación formal; registrar fecha, commit/versión, evidencia redactada y riesgo residual.
- **Retest inmediato:** tras cada corrección de AUD-19..52 y tras cada deploy que toque seguridad/pagos/conectores/agente/WBA.
- **Retest programado:** primera revisión de avance propuesta **2027-01-08** (Ola 0), **2027-01-15** (Ola 1 documental/CI/pagos/brecha) y **2027-01-29** (restore/rollback/BIA/Ola 2); fechas pendientes de aceptación del fundador.
- **Evidencia:** mantener carpeta local fuera de Git para evidencia pesada, con manifiesto SHA-256 y sin secretos/PII/dumps; los documentos del repo solo llevan resumen y enlaces/rutas. No publicar URLs firmadas ni logs crudos.
- **Independencia:** el retest de Altos/Críticos y el cierre de Gate F7 requieren revisión independiente (revisor externo, socio o segunda sesión/agente con contexto limitado) antes de escala pública, SOC 2/ISO o pago real relevante.

## 3. Métricas de seguimiento (sin métricas vanidosas)

| Métrica                              | Definición                                                | Línea base 2026-12-30                                                                                                                                                                                                                                                            | Objetivo                                                          |
| ------------------------------------ | --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Hallazgos abiertos por severidad     | Conteo vigente en registro de riesgos                     | Al corte 2026-12-30: 4 Alto, 22 Medio, 6 Bajo abiertos + AUD-38; 18 corregidos. **Vigente 2026-12-31:** 2 Alto (AUD-43/45), 9 Medio (AUD-22/36/39/40/44/49/50/51/52), 3 Bajo (AUD-27/41/46) abiertos/parciales + AUD-38; 36 corregidos técnicamente/documentalmente (sin deploy) | 0 Alto abierto sin aceptación formal; reducir Medio/Bajo por olas |
| % Críticos/Altos cerrados con retest | Cerrados con evidencia / total Altos                      | Al corte: 3/7 corregidos técnicamente; 4 abiertos. **Vigente 2026-12-31:** 5/7 corregidos técnicamente (AUD-01..03 desplegados; AUD-23/35 en árbol de trabajo con residual en 35); 2 abiertos (AUD-43/45)                                                                        | 100% corregido o aceptado formalmente antes de ampliar beta       |
| Tiempo detección→contención          | Fecha hallazgo a remediación/aceptación                   | No medido aún                                                                                                                                                                                                                                                                    | Registrar por hallazgo; objetivo inicial ≤30 días para Altos      |
| Resultado de restore/rollback        | Último ensayo exitoso y fecha                             | Drill local OK 2026-12-30; remoto/rollback **no ejecutado**                                                                                                                                                                                                                      | Ensayo remoto/rollback documentado y revisado trimestralmente     |
| Alerta externa y tabletop            | Fecha última prueba de alerta/tabletop                    | Sin monitor externo; tabletop escritorio 2026-12-30                                                                                                                                                                                                                              | Alerta probada mensual/trimestral; tabletop semestral             |
| Backups verificados                  | Último backup en B2 con tamaño/checksum y restore probado | Pre-deploy 2026-12-30 en B2; semanal sin ejecución verificada; restore B2 no probado                                                                                                                                                                                             | Job semanal exitoso y restore trimestral                          |

## 4. Disparadores de auditoría extraordinaria / retest urgente

- Cambio de proveedor de pagos o cripto, o activación de pagos reales/P11.
- Activación de agente (`AGENT_READER_ENABLED=true`), MCP/WebMCP o conectores a más usuarios.
- Dominio propio/WBA-5, nueva migración destructiva o cambio de esquema.
- Incidente de seguridad, fuga de datos/tokens, sospecha de acceso no autorizado.
- Apertura de registro público, cambio de planes/precios o exigencia legal/cliente.
- Corrección de un hallazgo Alto/Crítico o cambio en `onError`/logging/signing/backups/CI.

## 5. Responsabilidades

| Rol                                  | Responsabilidad                                                                                                                                                                                    |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fundador (`albrth647-png`)           | Dueño de todos los riesgos y decisiones; aprobar plazos, aceptar riesgo residual, ejecutar acciones que tocan Cloudflare/GitHub/B2/PayGate y firmar informes; mantener calendario y presupuesto $0 |
| Auditor / revisor independiente      | Retest de correcciones, verificación de evidencia, revisión de consistencia y emisión de informe de cierre; no escribe controles de producto                                                       |
| Asesor legal/fiscal (cuando aplique) | Validar P10, brecha RGPD/72 h, retención/encargados y procedimiento de reembolso/contracargo                                                                                                       |

## 6. Activación de controles continuos (checklist)

- [ ] CI en `master` con `checks` + `static-audit` y protección de rama verificada (ya activo; revisar periódicamente).
- [ ] Monitor externo gratuito sobre `/health` con alerta probada (AUD-49).
- [ ] Job `d1-backup` semanal con política aprobada y evidencia de ejecución; lifecycle/checksum/restore B2 (AUD-44).
- [ ] Ensayo remoto de restore/rollback y RTO/RPO/BIA aprobados (AUD-43).
- [ ] Matriz de rotación de secretos y flujo de brecha RGPD validados (AUD-50).
- [ ] Procedimiento de reembolso/contracargo validado y P11 coordinado (AUD-51).
- [ ] Contacto de respaldo/plan de continuidad y status page (AUD-52).
- [x] Todos los `it.fails` convertidos a tests normales (22 F5 + 2 F6; suite actual 57 archivos/526 tests, 0 expected fail el 2026-12-31).
- [ ] Registro de riesgos, plan de remediación y documentación de estado commiteados y revisados (`776636c` commiteó la documentación F6/F7; falta commit de los cambios de código de F5/F6 y de esta actualización).
- [ ] Revisión trimestral/semestral/anual calendarizada en el calendario del fundador.

> Este plan no sustituye la aprobación del fundador ni la verificación independiente; su mera existencia no cierra Gate F7 ni P9–P13.

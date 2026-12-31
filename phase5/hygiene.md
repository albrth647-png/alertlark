# Higiene continua

**Estado de referencia (2026-12-30):** producción ejecuta el Worker principal
`11af101c-9778-4c84-a1ca-0e58c221b182` y PayGate `f6a991fe-5c07-4f15-937a-a2482be1fabd`
(deploy manual `52768789672` sobre `2fa5759`, 2026-12-30T14:26Z). El deploy es manual; los backups
pre-deploy se suben a B2 privado. La revisión F6 abrió AUD-42..52; ver
[audit-findings-2026-12-30.md](../docs/ops/audit-findings-2026-12-30.md) y
[tabletop-2026-12-30.md](../docs/ops/tabletop-2026-12-30.md).
**Actualización 2026-12-31 (incluida Fase 1 local, sin deploy):** en los commits `5c81bb8`/`bb385d4`/`776636c`/`7fe1c88` y la Fase 1 quedan 36 hallazgos corregidos técnicamente/documentalmente y 14 abiertos/parciales (AUD-43/45 Altos); AUD-42 y AUD-47 están corregidos en `7fe1c88`, AUD-45 mitigado en CI con `scripts/d1-export-safe.sh` (residual: log histórico de `52768789672`), AUD-44 con sidecar SHA-256 y `scripts/b2-restore-backup.mjs`, AUD-46 con `backups/` en `0700`/`0600` y `scripts/backup-hygiene.sh`, y AUD-48 corregido documentalmente; suite 57 archivos/526 tests Workers + 6 archivos/36 tests Node, 0 expected fail. Detalle en [audit-findings §3.10](../docs/ops/audit-findings-2026-12-30.md#310-remediación-en-árbol-de-trabajo-2026-12-31) y [§3.11](../docs/ops/audit-findings-2026-12-30.md#311-remediación-fase-1-2026-12-31-local-sin-deploy).

## 1. Backups D1

- Semanal: CI job `d1-backup` (domingos 03:00 UTC, o `workflow_dispatch` sin deploy, solo en
  `refs/heads/master`) exporta D1 y sube el `.sql` a B2 privado con `scripts/b2-upload-backup.mjs`,
  prefijo `d1-backups`.
- Pre-deploy: CI job `deploy` (solo manual por `workflow_dispatch` con `deploy=true` desde `master`)
  exporta D1 y lo sube a B2 privado con prefijo `d1-pre-deploy` antes de desplegar.
- Pre-migración: backup manual antes de cada migración remota (convención
  `backups/d1-backup-pre-<id>-<timestamp>.sql`).
- Nunca subir dumps `.sql` con `actions/upload-artifact` ni versionarlos en Git; los 17 artefactos D1
  antiguos fueron eliminados el 2026-12-30 (AUD-02).
- Secrets de GitHub Actions para B2 (solo nombres): `B2_ENDPOINT`, `B2_REGION`, `B2_BUCKET`,
  `B2_APPLICATION_KEY_ID`, `B2_APPLICATION_KEY`. Nunca se imprimen valores.
- Verificación: `scripts/d1-restore-drill.sh` (local) valida restore completo; el bucket B2 privado se
  verificó el 2026-12-30 (HEAD anónimo 401, listado firmado 200, sonda de subida/borrado OK). El último
  backup pre-deploy (`alertlark-pre-deploy-20261230T142604Z.sql`, 41.695 bytes) se subió correctamente a
  `d1-pre-deploy/alertlark-pre-deploy-20261230T142604Z.sql`.
- **Limitaciones F6 (2026-12-30):**
  - El restore local del backup `backups/alertlark-pre-backfill-20261230T151341Z.sql` pasó con 39 tablas
    y 6 hashes (`RESULT: OK`), pero reaplicar el mismo export sobre una D1 local ya poblada falla por
    `UNIQUE constraint failed: d1_migrations.id`; el restore remoto no se ha ensayado y el procedimiento
    anterior con `d1 execute --remote --file` es inviable (AUD-43; ver `phase3/rollback.md`).
  - El job `d1-backup` usa `environment: production`, que tiene revisor obligatorio; sin aprobación humana
    el backup semanal queda pendiente. No hay evidencia de ejecución semanal exitosa (solo el backup
    pre-deploy del run manual del 2026-12-30) (AUD-44).
  - **Fase 1 (2026-12-31):** `scripts/b2-upload-backup.mjs` sube un sidecar `<key>.sha256` con SHA-256 y
    `scripts/b2-restore-backup.mjs` descarga el objeto, verifica el sidecar (falla si falta salvo
    `--allow-missing-checksum`) y escribe el SQL en `0600`; 4 tests en `test/backup-scripts.test.ts` en verde.
    Siguen pendientes lifecycle/retención en B2, ensayo de restore desde B2, rotación de la application key
    de B2 y la ejecución semanal aprobada (AUD-44). El backup pre-deploy antiguo no tiene sidecar: el
    restore debe usar `--allow-missing-checksum` de forma explícita o volver a subirse con sidecar.
  - `wrangler d1 export` imprime en la salida una URL firmada de descarga válida 1 h; el run público
    `52768789672` la muestra en los logs del paso `Backup D1 before deploy` del repo público (valor no
    reproducido aquí). **Fase 1 (2026-12-31):** `scripts/d1-export-safe.sh` se usa en `d1-backup` y `deploy`;
    captura stdout/stderr, falla si hay URL/enlace firmado, redacta URLs en errores y fija `0600` (2 tests en
    verde). Revisión de los últimos 16 runs de CI: solo `52768789672` contiene la línea de URL firmada
    (1 línea, ya expirada); residual: borrar ese log histórico (requiere autorización) o hacer privado el
    repo (AUD-45 mitigado con residual).
  - **Fase 1 (2026-12-31):** `backups/` quedó en `0700` y los 13 `.sql` en `0600`; `scripts/backup-hygiene.sh`
    fija permisos y aplica retención de 30 días (dry-run por defecto; `--apply` usa `shred -u` si existe y
    conserva siempre el backup más nuevo); 2 tests en `test/backup-scripts.test.ts` en verde. Dry-run del
    2026-12-31: `would remove=0 kept=13`; no se borró ningún backup. Pendiente: cifrado local y aplicar la
    retención cuando venza algún backup (AUD-46 parcial). No publicarlos ni versionarlos.

## 2. Tokens en logs

- Los logs estructurados redactan datos sensibles (tokens, cookies, emails, contenido
  de página) en `src/modules/shared/log.ts` y `safeLogPath` redacta `/r/`, `/feeds/` y `/exports/`.
- **AUD-42 al corte:** `src/app.ts` `onError` solo redactaba `/r/`; los errores no manejados en
  `/feeds/<token>` y `/exports/<token>` registraban el path crudo en `http.unhandled_error`.
  **Actualización 2026-12-31 (`7fe1c88`):** `onError` usa `safeLogPath(c.req.path)`; los 2 tests de
  `test/audit-phase6-resilience.test.ts` son normales y verdes.
- WBA (AUD-05) está desplegado en producción desde el 2026-12-30T14:26Z: `webbotauth.signed` y
  `webbotauth.sign_failed` registran solo `target_host`, sin path ni query string.
- `last_error` guarda solo el nombre de la clase de error, nunca el mensaje.
- Auditoría: revisar `audit_logs` y logs de Cloudflare tras cada deploy. Los logs de Workers no tienen
  retención/exportación configurada en el repo (AUD-49).

## 3. Auditoría de dependencias

- `npm audit --omit=dev --audit-level=high` en CI (job `checks`).
- `npm run audit:local` ejecuta lint, format, typecheck, knip, depcruise, madge,
  gitleaks, actionlint, shellcheck, semgrep, tests y dry-runs.
- Semgrep con `--metrics=off --disable-version-check` (offline).

## 4. CI con todos los checks locales

Estado actual del CI (`.github/workflows/ci.yml`, bloque A del 2026-12-30; revisión F6):

Job `checks`: lint, format:check, typecheck, tests (Workers + axe + contrato + `audit-local`),
npm audit (producción), validación de scripts (`bash -n` incluido `scripts/audit-local.sh` y
`node --check scripts/b2-upload-backup.mjs`), dry-run de ambos Workers, backup D1 semanal en
`schedule` o dispatch sin deploy y pre-deploy manual, deploy solo con `workflow_dispatch`
(`deploy=true`) desde `master` (AUD-01) y smoke `/health`. Los backups van a B2 privado; no
se suben artefactos. **Gaps F6 al corte:** el smoke solo probaba `/health` del Worker principal y no el proxy
PayGate (AUD-47); `d1-backup` queda pendiente de revisor por `environment: production` (AUD-44); la
URL firmada del export se imprimía en los logs públicos (AUD-45). **Actualización 2026-12-31 (Fase 1):**
el smoke comprueba ambos `/health`, PayGate sirve `/health` (AUD-47) y los exports usan `scripts/d1-export-safe.sh`
(AUD-45 mitigado, con residual de borrar el log histórico de `52768789672`); AUD-44 sigue parcial
(checksum/restore implementados; faltan lifecycle, ensayo de restore desde B2, rotación y semanal aprobado).

Job `static-audit` (AUD-07): instala herramientas fijadas (gitleaks 8.30.1, actionlint
1.7.12, semgrep 1.190.0 con pipx; madge 8.0.0 con npx; shellcheck del runner) y ejecuta
knip, depcruise, madge, gitleaks, actionlint, shellcheck y Semgrep
(`--metrics=off --disable-version-check`). `deploy` depende de `checks` y `static-audit`.
Verificado en el run `52735891333` del PR #13 (2026-12-30): `checks` y `static-audit` en verde. El
deploy manual del run `52768789672` (2026-12-30T14:26Z) ejecutó `checks`, `static-audit` y `deploy`, con
backup pre-deploy a B2 y smoke `/health` OK; `d1-backup` quedó omitido por `deploy=true`.

`scripts/audit-local.sh` (AUD-06) ya propaga fallos: cuenta los controles fallidos, sigue
ejecutando los 13 pasos y termina con código 1 si alguno falla. El test
`test/audit-local.test.ts` cubre éxito y fallo con shims en sandbox.

Endurecimiento de GitHub (AUD-08, 2026-12-30): secret scanning, push protection, Dependabot
alerts y security updates activos; `secret_scanning_non_provider_patterns` y
`secret_scanning_validity_checks` siguen `disabled`. `master` protegida con PR obligatorio
(0 aprobaciones en etapa solo-founder), checks `checks` y `static-audit` estrictos,
`enforce_admins`, sin force-push ni borrado; environment `production` con revisor
obligatorio `albrth647-png` y solo ramas protegidas.

## 5. Checklist pre-merge

- [ ] `npm run lint` OK.
- [ ] `npm run format:check` OK.
- [ ] `npm run typecheck` OK.
- [ ] `npm test` OK.
- [ ] `npm run audit:local` OK.
- [ ] Dry-run de ambos Workers OK.
- [ ] Sin secretos en el diff (gitleaks).
- [ ] Backup D1 si hay migración; en CI, backup pre-deploy subido a B2 privado y sin URL firmada en logs.
- [ ] Deploy solo manual (`workflow_dispatch` con `deploy=true` desde `master`).
- [ ] `/health` 200 tras deploy manual y comprobación del proxy PayGate (el smoke de CI ya comprueba el
      `/health` del proxy en `7fe1c88`; pendiente deploy y verificación post-deploy).
- [x] Salida de `wrangler d1 export --remote` suprimida y protegida en CI (`scripts/d1-export-safe.sh` desde
      Fase 1; AUD-45 mitigado, queda borrar el log histórico de `52768789672` o hacer privado el repo).

## 6. Notas de auditoría Fase 5 (2026-12-30)

- **Borrado y retención (AUD-19/20):** al corte el borrado de cuenta no eliminaba `connections`, `oauth_connection_states`, `connector_usage_daily` ni los objetos `agent-vault-backups/<user>/` en B2; la exportación y `/privacy`/`/terms` no cubrían todas las colecciones del agente ni B2/ntfy. **Actualización 2026-12-31 (commits `5c81bb8`/`bb385d4`):** AUD-19 corregido en código (purga conectores/estado/usage y refs B2; test normal en verde); AUD-20 parcial (`/privacy`/`/terms` actualizados y exportación con devices/jobs/snapshots; faltan `agent_vault_metadata`, `agent_approvals`, `agent_ntfy_settings` y `agent_push_subscriptions`, y P10 sigue pendiente). No marcar P10 como cumplido.
- **B2 y backups:** los backups D1 van a B2 privado; el drill local cubre restore de D1, no la purga de backups de bóveda del agente ni lifecycle/rotación de la application key de B2 (pendiente). Ver limitaciones F6 en §1.
- **ntfy/agente/MCP:** `AGENT_READER_ENABLED=false` y MCP/WebMCP apagados en producción; AUD-23/30..34/36 son precondiciones a verificar antes de activarlos (no explotables hoy). **Actualización 2026-12-31:** AUD-23, 30..34 corregidos en `5c81bb8`/`bb385d4` con tests normales en verde; AUD-36 queda parcial (`validateMcpAudience` fail-closed; el adaptador omite la comprobación si `aud` es `null` y `extractTokenAudience` no verifica firma).
- **WBA:** la remediación AUD-03/04/05 está desplegada en producción desde el 2026-12-30T14:26Z. **Actualización 2026-12-31 (commits `5c81bb8`/`bb385d4`):** AUD-35 corregido con residual: gate `WEB_BOT_AUTH_SIGNING_ENABLED=true` (403 si no; no está en `wrangler.toml`), `@path`, verificación estricta de `Signature-Agent`/`alg`/`tag`/ventana; test normal en verde. Queda pendiente autorización por job/dominio, rate limit, `agent_keys` y `@method`/`@query`/body; no activar el flag ni abrir WBA a la beta/agentes hasta entonces.
- **Accesibilidad:** AUD-41: `--border` actualizado en `5c81bb8`/`bb385d4` a `#6b7280` (claro, 4.50–4.83:1) y `#94a3b8` (oscuro, 6.72–7.04:1), ≥3:1; axe jsdom sigue sin `color-contrast` y la revisión manual/real sigue pendiente en P12.

## 7. Notas de auditoría Fase 6 (2026-12-30)

- **AUD-42 (Medio):** al corte, fuga de tokens de `/feeds/` y `/exports/` en `http.unhandled_error`. **Actualización 2026-12-31 (`7fe1c88`):** `onError` usa `safeLogPath`; 2 tests normales en verde (pendiente deploy).
- **AUD-43 (Alto):** restore remoto documentado inviable (`d1 execute --remote --file` → PK duplicada en `d1_migrations`) y sin restore/Time Travel probado; corregir runbooks y ensayar en aislado con autorización.
- **AUD-44 (Medio):** backup semanal bloqueado por environment/revisor, sin lifecycle/retención/checksum/restore desde B2 ni rotación de application key. **Fase 1 (2026-12-31):** sidecar SHA-256 en upload y `scripts/b2-restore-backup.mjs` con verificación y escritura `0600` (4 tests); siguen pendientes lifecycle/retención B2, ensayo de restore desde B2, rotación y semanal aprobado.
- **AUD-45 (Alto):** URL firmada de export D1 en logs públicos de GitHub Actions (run `52768789672`; válida 1 h). **Fase 1 (2026-12-31):** `scripts/d1-export-safe.sh` bloquea y redacta URLs (2 tests); revisados 16 runs y solo `52768789672` contiene la URL (ya expirada); pendiente borrar su log (requiere autorización) o repo privado.
- **AUD-46 (Bajo):** backups locales 0644/0755 con PII sin cifrar y sin retención. **Fase 1 (2026-12-31):** `backups/` en `0700` y 13 `.sql` en `0600`; `scripts/backup-hygiene.sh` con retención 30 días (dry-run por defecto) y 2 tests; dry-run `would remove=0 kept=13`; pendiente cifrado local y aplicar retención cuando venza algún backup.
- **AUD-47 (Medio):** proxy PayGate sin `/health` y smoke/rollback sin verificación del proxy. **Actualización 2026-12-31 (`7fe1c88`):** PayGate sirve `/health`, `worker-rollback.sh` usa la URL del proxy con `--config paygate...` y el smoke de CI comprueba ambos `/health` (pendiente deploy).
- **AUD-48 (Medio):** documentación de estado desactualizada respecto de producción. **Actualización 2026-12-31:** corregida documentalmente (versiones `11af101c`/`f6a991fe`, deploy `52768789672`, `2fa5759`); pendiente commit de esta actualización.
- **AUD-49 (Medio):** observabilidad/SLO no cerrados: sin monitor externo UptimeRobot verificado, logs sin retención configurada en el repo, error budget sin medir y alertas automáticas de pagos/incidentes inexistentes (H14 confirmada).
- **AUD-50 (Medio):** runbooks de incidente/continuidad incompletos: bifurcación RGPD/72 h sin validar, matriz de rotación ampliada sin ensayar, sin RTO/RPO/BIA aprobados ni dueño/fecha y sin comunicación de estado/plantillas validadas; esta pasada añadió borradores mínimos en `phase3/incident-response.md` y el tabletop de 2026-12-30, que no cierran el hallazgo.
- **AUD-51 (Medio):** pagos activos (`PAYMENTS_ENABLED=true`) con P10/P11 abiertos y sin procedimiento operativo validado de reembolso/contracargo/cobro erróneo, plantillas ni prueba con PayGate real (H15 confirmada); ver `phase5/p10-legal-fiscal.md`, `p11-runbook.md` e `incident-response.md` §5.
- **AUD-52 (Medio):** dependencia de un solo fundador (bus factor único), sin contacto de respaldo documentado, sin plan de continuidad y sin status page; ver [tabletop-2026-12-30.md](../docs/ops/tabletop-2026-12-30.md).

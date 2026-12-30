# Higiene continua

## 1. Backups D1

- Semanal: CI job `d1-backup` (domingos 03:00 UTC, o `workflow_dispatch` sin deploy, solo en `refs/heads/master`) exporta D1 y sube el `.sql` a B2 privado con `scripts/b2-upload-backup.mjs`, prefijo `d1-backups`.
- Pre-deploy: CI job `deploy` (solo manual por `workflow_dispatch` con `deploy=true` desde `master`) exporta D1 y lo sube a B2 privado con prefijo `d1-pre-deploy` antes de desplegar.
- Pre-migración: backup manual antes de cada migración remota (convención
  `backups/d1-backup-pre-<id>-<timestamp>.sql`).
- Nunca subir dumps `.sql` con `actions/upload-artifact` ni versionarlos en Git; los 17 artefactos D1 antiguos fueron eliminados el 2026-12-30 (AUD-02).
- Secrets de GitHub Actions para B2 (solo nombres): `B2_ENDPOINT`, `B2_REGION`, `B2_BUCKET`, `B2_APPLICATION_KEY_ID`, `B2_APPLICATION_KEY`. Nunca se imprimen valores.
- Verificación: `scripts/d1-restore-drill.sh` (local) valida restore completo; el bucket B2 privado se verificó el 2026-12-30 (HEAD anónimo 401, listado firmado 200, sonda de subida/borrado OK). Queda revisar lifecycle/retención y rotación de la application key de B2.

## 2. Tokens en logs

- Los logs estructurados redactan datos sensibles (tokens, cookies, emails, contenido
  de página). Verificar en cada release que no aparezcan valores en logs de
  producción (`request_id`, errores 5xx).
- WBA (AUD-05, en `master` pendiente de deploy manual): `webbotauth.signed` y
  `webbotauth.sign_failed` registran solo `target_host`, sin path ni query string.
- `last_error` guarda solo el nombre de la clase de error, nunca el mensaje.
- Auditoría: revisar `audit_logs` y logs de Cloudflare tras cada deploy.

## 3. Auditoría de dependencias

- `npm audit --omit=dev --audit-level=high` en CI (job `checks`).
- `npm run audit:local` ejecuta lint, format, typecheck, knip, depcruise, madge,
  gitleaks, actionlint, shellcheck, semgrep, tests y dry-runs.
- Semgrep con `--metrics=off --disable-version-check` (offline).

## 4. CI con todos los checks locales

Estado actual del CI (`.github/workflows/ci.yml`, bloque A del 2026-12-30):

Job `checks`: lint, format:check, typecheck, tests (Workers + axe + contrato + `audit-local`),
npm audit (producción), validación de scripts (`bash -n` incluido `scripts/audit-local.sh` y
`node --check scripts/b2-upload-backup.mjs`), dry-run de ambos Workers, backup D1 semanal en
`schedule` o dispatch sin deploy y pre-deploy manual, deploy solo con `workflow_dispatch`
(`deploy=true`) desde `master` (AUD-01) y smoke `/health`. Los backups van a B2 privado; no
se suben artefactos.

Job `static-audit` (AUD-07): instala herramientas fijadas (gitleaks 8.30.1, actionlint
1.7.12, semgrep 1.190.0 con pipx; madge 8.0.0 con npx; shellcheck del runner) y ejecuta
knip, depcruise, madge, gitleaks, actionlint, shellcheck y Semgrep
(`--metrics=off --disable-version-check`). `deploy` depende de `checks` y `static-audit`.
Verificado en el run `52735891333` del PR #13 (2026-12-30): `checks` y `static-audit` en verde.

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
- [ ] Backup D1 si hay migración; en CI, backup pre-deploy subido a B2 privado.
- [ ] Deploy solo manual (`workflow_dispatch` con `deploy=true` desde `master`).
- [ ] `/health` 200 tras deploy manual.

## 6. Notas de auditoría Fase 5 (2026-12-30)

- **Borrado y retención (AUD-19/20):** el borrado de cuenta actual no elimina `connections`, `oauth_connection_states`, `connector_usage_daily` ni los objetos `agent-vault-backups/<user>/` en B2; la exportación y `/privacy`/`/terms` no cubren todas las colecciones del agente ni B2/ntfy. Corregir antes de ampliar la beta o cerrar P10; no marcar P10 como cumplido.
- **B2 y backups:** los backups D1 van a B2 privado; el drill local cubre restore de D1, no la purga de backups de bóveda del agente ni lifecycle/rotación de la application key de B2 (pendiente).
- **ntfy/agente/MCP:** `AGENT_READER_ENABLED=false` y MCP/WebMCP apagados en producción; AUD-23/30..34/36 son precondiciones a verificar antes de activarlos (no explotables hoy). AUD-31 incluye topic ntfy débil, `consentAt` no persistido y envío sin timeout.
- **WBA:** producción sigue con el código previo a AUD-03 hasta el deploy manual; AUD-35 (cualquier API key firma cualquier URL, verificación laxa) bloquea usar WBA con el agente o abrir la beta.
- **Accesibilidad:** AUD-41 documenta `--border` de la app del agente con contraste 1.77:1/2.30:1 (<3:1, SC 1.4.11) y axe jsdom sin `color-contrast`; la revisión manual/real sigue pendiente en P12.

## Bloque B de auditoría web (AUD-09..14, 2026-12-30)

- AUD-09: `/.well-known/security.txt` con `Contact`, `Expires`, `Canonical` y `Preferred-Languages`; test en `test/web-hygiene.test.ts`.
- AUD-10: `robots.txt` propio con `Disallow` para `/app`, `/admin`, `/api` y `Sitemap`; `sitemap.xml` con páginas públicas; test en `test/web-hygiene.test.ts`.
- AUD-11: allowlist de conectores movida al secreto de Cloudflare `CONNECTORS_BETA_ALLOWLIST` (`CONNECTORS_BETA_USER_IDS` queda como fallback local); `wrangler.toml` no publica el UUID; tests en `test/config-hygiene.test.ts` y `test/connectors-registry.test.ts`.
- AUD-12: `/health` público mínimo (`ok`, `app`, `db`); detalle de Cron solo en `/admin` y logs; `scripts/worker-rollback.sh` acepta `503` con `db: ok` en la transición; tests `AUD-12` en `test/slo-heartbeat.test.ts` y `test/landing.test.ts`.
- AUD-13: gate del agente alineado a auth primero (401 sin API key; 404 con API key y flag apagado); test en `test/agent-reader.test.ts`.
- AUD-14: `_cf_KV` (tabla interna de Cloudflare) y `/keys/receipts.json` vacío sin `RECEIPT_PRIVATE_KEY` documentados en `docs/ops/status-clarification-2026-12-30.md`.

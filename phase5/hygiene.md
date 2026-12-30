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

Estado actual del CI (`.github/workflows/ci.yml`):

Incluidos: lint, format:check, typecheck, tests (Workers + axe + contrato), npm audit
(producción), validación de scripts (incluido `node --check scripts/b2-upload-backup.mjs`),
dry-run de ambos Workers, backup D1 semanal en `schedule` o dispatch sin deploy y
pre-deploy manual, deploy solo con `workflow_dispatch` (`deploy=true`) desde `master`
(AUD-01) y smoke `/health`. Los backups van a B2 privado; no se suben artefactos.

`scripts/audit-local.sh` tiene el defecto AUD-06 (siempre devuelve exit 0 aunque un control
falle): revisar cada `exit=N` del log, no solo el código de salida global.

Gap conocido: knip, depcruise, madge, gitleaks, actionlint, shellcheck y semgrep se
ejecutan en `scripts/audit-local.sh` pero no en CI, porque requieren herramientas no
instaladas por defecto en el runner de GitHub. Opciones:

1. Añadir un job `audit` que instale las herramientas (gitleaks, semgrep, actionlint,
   shellcheck) y ejecute `audit-local.sh`. Coste: más tiempo de CI.
2. Mantener `audit-local.sh` como gate manual pre-merge y documentar que el CI cubre
   los checks portables.

Decisión pendiente del fundador. Mientras tanto, ejecutar `npm run audit:local` antes
de cada merge a `master`.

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

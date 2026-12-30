# Higiene continua

## 1. Backups D1

- Semanal: CI job `d1-backup` (domingos 03:00 UTC) sube artefacto con retención 30 días.
- Pre-migración: backup manual antes de cada migración remota (convención
  `backups/d1-backup-pre-<id>-<timestamp>.sql`).
- Pre-deploy: CI job `deploy` exporta `d1-pre-deploy-*.sql` antes de desplegar.
- Verificación: `scripts/d1-restore-drill.sh` (local) valida restore completo.

## 2. Tokens en logs

- Los logs estructurados redactan datos sensibles (tokens, cookies, emails, contenido
  de página). Verificar en cada release que no aparezcan valores en logs de
  producción (`request_id`, errores 5xx).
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
(producción), validación de scripts, dry-run de ambos Workers, backup D1 semanal y
pre-deploy, deploy en push a master, smoke `/health`.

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
- [ ] Backup D1 si hay migración.
- [ ] `/health` 200 tras deploy.

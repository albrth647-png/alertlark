# Plan de auditoría completa — AlertLark

> **Histórico (2026-12-30):** plan fechado antes de la activación de conectores y Web Bot Auth; menciona `CONNECTORS_ENABLED=false` y `0008` pendiente. Estado real vigente en [docs/ops/status-clarification-2026-12-30.md](../ops/status-clarification-2026-12-30.md) y plan vigente en [alertlark-enterprise-audit-plan-2026-12-30.md](alertlark-enterprise-audit-plan-2026-12-30.md).

Fecha: 2026-12-26
Rama de trabajo: `feat/connectors`
Alcance: Fases 1–3 implementadas + conectores C4–C6.
Restricciones: no desplegar, no aplicar `migrations/0008_connectors.sql`, mantener `CONNECTORS_ENABLED=false`.

> **Nota histórica (2026-12-28):** plan fechado el 2026-12-26. Desde el 2026-12-27, P9 (validación humana de Fase 0) está **diferida** por decisión del fundador, con trigger aprobado el 2026-12-28 (agente/conectores + C6–C18 mínimamente listos y siempre antes del registro público/escalado); P10–P13 siguen abiertos. Las 12 decisiones de diseño se aprobaron el 2026-12-28 (`blueprint/MEMORY.md`). Estado vigente de ramas, migraciones y C1–C5 en `blueprint/MEMORY.md`; este documento conserva su alcance y sus instrucciones como registro histórico.

## 0. Preparación

- Confirmar rama y commit base: `git status`, `git log -1`.
- Confirmar flags: `CONNECTORS_ENABLED=false`.
- Guardar salidas en `/tmp/alertlark-audit/` como evidencia.
- No modificar código durante la auditoría.

## 1. Inventario y alcance

- Revisar `AGENTS.md`, `README.md`, `blueprint/` y `docs/plans/`.
- Listar rutas, módulos, migraciones, workflows y scripts.
- Confirmar el estado vigente de P9–P13 (al 2026-12-28: P9 diferida con trigger aprobado; P10–P13 abiertos).

## 2. Calidad estática

```bash
npm run lint
npm run format:check
npm run typecheck
./node_modules/.bin/knip --config knip.json
./node_modules/.bin/depcruise src --config .dependency-cruiser.cjs
madge --circular --ts-config ./tsconfig.json src
```

Criterio: 0 errores. Revisar avisos.

## 3. Pruebas y cobertura

```bash
npm test
npx vitest run --coverage
```

- Revisar cobertura en auth, billing, webhooks, checker y conectores.
- Revisar axe/a11y y contrato ruta↔docs.

## 4. Secretos y dependencias

```bash
gitleaks detect --config .gitleaks.toml --no-git --source .
osv-scanner scan --lockfile package-lock.json
npm audit --omit=dev --audit-level=high
```

Criterio: 0 fugas, 0 vulnerabilidades altas/críticas.
Revisar tokens OAuth, cookies, API keys, webhooks, HMAC, SSRF, ReDoS y aislamiento por `user_id`.

## 5. Semgrep

```bash
semgrep scan --config .semgrep.yml .
```

Opcional con red:

```bash
semgrep scan --config auto .
```

## 6. CI/CD y scripts

```bash
actionlint --config-file .github/actionlint.yaml .github/workflows/ci.yml
shellcheck scripts/*.sh
scripts/d1-restore-drill.sh
scripts/worker-rollback.sh
```

Criterio: sin errores. Revisar permisos de Actions, secretos y backups D1.
Confirmar que CI no migra D1.

## 7. Runtime y UI

```bash
npx wrangler deploy --dry-run
npx wrangler deploy --dry-run --config paygate-worker/wrangler.toml
scripts/lightpanda-nav-check.sh
node scripts/lightpanda-click-nav.mjs
```

- Verificar `/health`, `/app/connections`, estados `needs_reauth`/`revoked` y feature gates.
- No desplegar; solo dry-run.

## 8. Documentación y cierre

- Cruzar `AGENTS.md` con herramientas y versiones reales.
- Revisar `blueprint/MEMORY.md`, `blueprint/SCHEMA.md` y `MODULES.md`.
- Verificar que `0008` sigue pendiente (y que se corrige antes de aplicar según la decisión 2026-12-28) y que `CONNECTORS_ENABLED=false` está documentado.
- Clasificar hallazgos: Crítico, Alto, Medio, Bajo.
- Entregar informe con evidencia, archivo/línea, impacto, remediación y reintento.

## Regla final

El auditor no modifica código durante la auditoría. Primero reporta; después se corrige por separado.

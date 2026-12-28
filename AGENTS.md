# AGENTS.md — AlertLark

## Proyecto

**AlertLark** es un micro-SaaS de monitoreo de cambios en páginas web para agencias pequeñas y developers. Posicionamiento: **Know. Verify. Prove.** El usuario crea un monitor con URL, selector CSS opcional, intervalo y webhook; un Worker chequea la página, filtra ruido, **verifica el cambio con un re-chequeo antes de alertar**, detecta monitores degradados y genera **Evidence Reports** compartibles. Los clientes pagan en USD por tarjeta y el dueño recibe USDC en Polygon.

- **Raíz del trabajo:** `/root/ventas`
- **Estado (2026-12-25):** documentación v2 completa (investigación de mercado 2026 + mejoras M1–M8 aprobadas) y plan de remediación P1–P8 ejecutado sobre la rama `master`. **Fase 0 en curso desde el 2026-12-24:** landing pública “Know. Verify. Prove.” desplegada en https://alertlark.relvidra.workers.dev, migraciones `0001`–`0007` aplicadas en D1 remota, waitlist calificada, sample ilustrativo y material operativo en `phase0/`; la validación humana de Fase 0 (P9) fue **diferida por decisión del fundador (2026-12-27)** hasta que el producto esté listo; no bloquea la implementación. Los materiales de `phase0/` se conservan. **Fases 1–4 (C1–C5) implementadas y desplegadas:** Worker principal y proxy `alertlark-paygate` en producción, **29 archivos y 291 tests en verde** (27 archivos/281 en Workers + 2 archivos/10 en Node: axe y contrato ruta↔docs), typecheck/lint/format check y dry-runs de ambos Workers en verde. Fases 1–3 del plan de corrección de código completadas: axe automático, smoke E2E HTTP (`E2E-01..08`), rate limiting D1 (`0006`), keyring de PayGate, reintentos de webhook configurables con backoff exponencial y jitter (`0007`), contrato ruta↔`MODULES.md` (`ROUTE-01`), scripts `d1-restore-drill.sh`, `worker-rollback.sh` y verificación de navegación con Lightpanda (`lightpanda-nav-check.sh`, `lightpanda-click-nav.mjs`); detalle en [docs/plans/alertlark-code-remediation-plan.md](docs/plans/alertlark-code-remediation-plan.md). **P9 diferida** por decisión del fundador (2026-12-27) hasta que el producto esté listo; P10–P13 siguen abiertos (legal/fiscal, pago real, navegador real/contraste, rollback real). **Agente lector:** 16 de 16 huecos operativos cerrados y documentados el 2026-12-27 (`docs/research/agente-lector-huecos-restantes-2026-12-27.md`); el hueco 5 (costo D1 a escala) se cerró con la opción híbrida D1 + Backblaze B2 (sin tarjeta, 10 GB gratis). Incluye GitHub OAuth, monitores/verificación/salud, Webhook DX, Noise Guard, feedback, Evidence Reports, **billing automático PayGate.to** (checkout proxy, callback GET firmado RSA fail-closed, activación/extensión automática de 30 días, `tx_hash` único, reconciliación limitada, tolerancia de tarjeta del 60%), admin de solo lectura, purga, páginas legales, `/app/settings`, eliminación de cuenta, playbooks, endurecimiento SSRF/ReDoS/logs/inmutabilidad y CI con backups D1. **`PAYMENTS_ENABLED=true`** activado por decisión explícita del fundador el 2026-12-25; P10/P11 (`#1`) siguen pendientes de evidencia y el pago real de prueba no se ha ejecutado; `EVIDENCE_REPORTS_ENABLED=true`. **P1–P8 de la remediación completados y desplegados:** P1 aplica `sopothlark@gmail.com` (verificado en producción y recepción confirmada por el fundador el 2026-12-25; commit `6bdf114`); P2 (FR-17) recalcula el baseline desde `candidate_raw_content` al ignorar un candidato pendiente sin emitir `change.detected`; P3 añade Noise Guard web con preview SSR e “Ignore this change” desde el diff (CSRF, aislamiento por `user_id`, 20 reglas, anti-ReDoS); P4 limita el título de Evidence Reports a 120 caracteres y rechaza `period_out_of_retention` fuera de la retención del plan; P5 deja `al_live_` como único prefijo de API key emitido y aceptado (rechaza `al_test_` con 401); P6 elimina el secreto anterior de webhook al vencer la gracia de 24 h y no firma con secretos vencidos; P7 alinea la retención de waitlist a 90 días desde el alta o solicitud de borrado en `SCHEMA.md` y `/privacy`; P3–P7 quedaron en el commit `fa0d6ee`, desplegado el 2026-12-25; P8 completó el barrido documental (docs, flags, CI/CD, interfaces y conteos reales). **Pendientes:** P9 validación humana de Fase 0, P10 checklist legal/fiscal, P11 runbook y pago real de prueba, P12 QA OAuth/navegador/axe/5 beta, P13 rollback/restore documentado. **Investigación adicional (2026-12-27):** `docs/research/alertlark-scope-expansion-deep-research-2026-12-27.md` amplía el alcance (grandes empresas, solo devs, GitHub, Hugging Face, tecnologías avanzadas 2026); propone Web Bot Auth, WebMCP, review queue, SLO, WARC/WACZ, SSO, multi-asientos, i18n y accesibilidad manual; sin cambios de código ni flags. **Conectores:** WIP en rama `feat/connectors` (C2–C4 implementados localmente, no desplegados; `CONNECTORS_ENABLED=false`; migración `0008` no aplicada en D1 remota). Detalle en [README.md](README.md), [phase0/README.md](phase0/README.md), [phase1/README.md](phase1/README.md), [phase2/README.md](phase2/README.md), [phase3/README.md](phase3/README.md) y [docs/plans/alertlark-remediation-plan.md](docs/plans/alertlark-remediation-plan.md).
- **Documentación fuente de verdad:** `blueprint/`
  - `blueprint/PRD.md` — producto, ICP, posicionamiento, planes, requisitos FR-1–FR-19 y métricas.
  - `blueprint/MARKET.md` — investigación competitiva al 2026-12-24, table stakes, dolores, huecos y battlecards.
  - `blueprint/GTM.md` — ICP, narrativa, sample de Evidence Report, waitlist calificada, entrevistas y plan de Fase 0.
  - `blueprint/MEMORY.md` — decisiones, supuestos y preguntas abiertas.
  - `blueprint/PHASES.md` — orden de ejecución, mapa M1–M8 y criterios de salida.
  - `blueprint/ARCHITECTURE.md`, `blueprint/SCHEMA.md`, `blueprint/SECURITY.md`, `blueprint/TRD.md`, `blueprint/MODULES.md`, `blueprint/RULES.md`, `blueprint/DESIGN.md`.
- **Agente lector (documentado, no implementado):** solo lectura en Amazon y todas las webs, sin IA; decisiones aprobadas el 2026-12-27 (Camoucat en PC, Android experimental, PWA push + ntfy, bóveda AES-256-GCM + keychain, recetas en dispositivo, snapshot JSON + `structured_json`); los 16 huecos operativos cerrados (hueco 5 con híbrido D1 + Backblaze B2 sin tarjeta para payloads pesados); flag `AGENT_READER_ENABLED` pendiente; migración aditiva `0009+` pendiente. Ver `docs/research/`.
- **No hay proyecto de videos 3D en este repositorio.** No crear ni reactivar archivos de render, Blender, packs 3D o workflows de video.

## Stack y restricciones

- **Backend:** TypeScript estricto + Hono sobre Cloudflare Workers.
- **Base de datos:** Cloudflare D1 (SQLite). Sin R2 al inicio.
- **Scheduler:** Cloudflare Cron Triggers.
- **Extracción:** `fetch` + HTMLRewriter; sin navegador headless ni GPU; sin LLM/IA, screenshots ni integraciones nativas de chat/email en el MVP. La restricción “sin navegador headless” aplica al Worker/infraestructura de AlertLark; el agente lector documentado (Fase 4+) usa un navegador en el dispositivo del cliente, no en el Worker. **MCP está permitido como protocolo de acceso (no IA/LLM) en la línea de conectores de Fase 4+**, aprobado por el fundador el 2026-12-25.
- **Agente lector (documentado, no implementado):** solo lectura en Amazon y todas las webs; Camoucat en PC; Android experimental; sin IA; 16 huecos cerrados (hueco 5 con D1 + Backblaze B2); flag `AGENT_READER_ENABLED`.
- **Verificación y salud:** candidatos + re-chequeo antes de alertar; `healthy/degraded` con eventos `monitor.degraded` / `monitor.recovered`; baseline solo avanza con verificación o ajuste explícito.
- **Ruido y evidencia:** Noise Guard por reglas/preview/feedback; Evidence Reports congelados con link read-only `/r/:token` (token hasheado, expiración y revocación, sin login ni PII).
- **Auth:** GitHub OAuth en el MVP + sesiones propias hasheadas + API keys. Magic link/email en Fase 5.
- **Pagos:** PayGate.to verificado por el usuario; checkout hospedado con Worker proxy, callback GET firmado RSA y activación/extensión/expiración automática del plan sin intervención manual. Sin cobro recurrente con tarjeta guardada: cada renovación es un pago nuevo de 30 días. FlatCryptoPay en Fase 5. Precios $19 Starter / $49 Pro; sin créditos; retención 7/90/365 días.
- **Alertas:** webhooks HTTP firmados con HMAC-SHA256 sobre `${timestamp}.${rawBody}`, con timestamp, `event_id`, log de entregas, test, replay y rotación con gracia; sin email en el MVP.
- **CI/CD:** GitHub Actions + Wrangler.
- **Presupuesto:** $0 de infraestructura hasta tener ingresos; sin servicios pagos en el MVP.
- **Cuentas del usuario:** GitHub, Cloudflare y wallet USDC Polygon disponibles.
- **Reglas de seguridad:** no guardar datos de tarjeta, no exponer secretos, validar URLs contra SSRF, validar reglas de ruido contra ReDoS, aislar datos por `user_id`, seguir `blueprint/SECURITY.md`.

## Antes de implementar

1. Leer `blueprint/MEMORY.md`, `blueprint/MARKET.md`, `blueprint/GTM.md`, `blueprint/PHASES.md`, `blueprint/PRD.md` y `blueprint/RULES.md`.
2. Respetar límites de plan, retención, cuotas de Evidence Reports y alcance definidos en `blueprint/PRD.md` y `blueprint/SCHEMA.md`.
3. Estado actual: Fases 1–3 implementadas y desplegadas; la Fase 0 sigue activa y su validación humana (P9) está pendiente. No adelantar features de Fase 4–5 ni IA/screenshots sin decisión en `blueprint/MEMORY.md`. El agente lector está documentado pero no implementado (flag `AGENT_READER_ENABLED` pendiente); no adelantarlo sin implementación aprobada. MCP como protocolo de acceso está aprobado (2026-12-25) solo para conectores; no implica IA/LLM.
4. Implementar por fases y verificar criterios de salida; respetar el alcance aprobado y los pendientes P9–P13 del plan de remediación.
5. Actualizar `blueprint/MEMORY.md` cuando cambie una decisión, un supuesto o se resuelva una pregunta abierta.
6. Las migraciones `0001`–`0007` están versionadas y aplicadas en D1 remota; toda migración nueva debe ser aditiva, con backup D1 previo y aplicación manual (CI no migra). El esquema vigente está en `blueprint/SCHEMA.md`.

## Memoria persistente (mnemon)

El proyecto usa `mnemon` para memoria persistente entre sesiones. El binario está instalado globalmente (`mnemon --version`).

### Reglas obligatorias para el agente

1. **Al inicio de cada sesión**, recuperar contexto:
   ```
   mnemon recall "AlertLark"
   ```
2. **Tras una decisión importante** (arquitectura, alcance, precio, pasarela, auth, workflow), guardar:
   ```
   mnemon remember "descripción de la decisión" --cat decision --imp 5 --source agent
   ```
3. **Tras descubrir un problema o limitación**, guardar:
   ```
   mnemon remember "descripción del problema" --cat insight --imp 4 --source agent
   ```
4. **Tras completar una tarea**, guardar un resumen:
   ```
   mnemon remember "resumen de lo hecho" --cat general --imp 4 --source agent
   ```

### Categorías válidas de mnemon

`preference`, `decision`, `fact`, `insight`, `context`, `general`.

No usar `task` ni `problem` como categoría: no son válidas en esta versión de mnemon.

### Notas

- Freebuff ejecuta hooks PreToolUse y PostToolUse. SessionStart/UserPromptSubmit/Stop se ignoran (issue #1834).
- Auto-captura: `.claude/hooks/mnemon/auto-remember.sh` (PostToolUse) guarda un resumen de cada Write/Edit/Bash en mnemon (contexto, imp 2). No captura el chat; solo actividad de herramientas.
- La memoria se recupera manualmente vía `mnemon recall` al inicio de sesión.
- La base de datos está en `~/.mnemon/data/default/mnemon.db`.

## Estructura del código

```
/root/ventas/
├── AGENTS.md
├── README.md
├── blueprint/
├── src/
│   ├── index.ts
│   ├── app.ts
│   └── modules/{web,api,auth,monitors,checker,notifier,evidence,billing,admin,account,shared}/
├── paygate-worker/
├── scripts/ (d1-restore-drill.sh, worker-rollback.sh, lightpanda-nav-check.sh, lightpanda-click-nav.mjs, audit-local.sh)
├── migrations/
├── test/
├── .github/workflows/ci.yml
├── .npmrc
├── wrangler.toml
├── package.json
└── tsconfig.json
```

## Comandos de proyecto

```
npm ci
npm run lint
npm run format:check
npm run typecheck
npm test
npm run audit:local                   # auditoría local offline (sin red)
./node_modules/.bin/wrangler deploy --dry-run
./node_modules/.bin/wrangler deploy --dry-run --config paygate-worker/wrangler.toml
scripts/d1-restore-drill.sh            # drill local de restore D1, sin producción
ALERTLARK_ALLOW_NETWORK=1 scripts/worker-rollback.sh  # online: deployments + /health (rollback con --rollback <id>)
scripts/lightpanda-nav-check.sh        # Lightpanda contra localhost http://127.0.0.1:8787
scripts/lightpanda-nav-check.sh --url https://alertlark.relvidra.workers.dev --allow-remote  # smoke online
node scripts/lightpanda-click-nav.mjs  # clics reales contra localhost por defecto
node scripts/lightpanda-click-nav.mjs --base https://alertlark.relvidra.workers.dev --allow-remote
```

## Herramientas y uso de red

El tooling local está configurado para no usar internet por defecto:

- **Wrangler:** `send_metrics = false` en `wrangler.toml` y `paygate-worker/wrangler.toml`; usar `./node_modules/.bin/wrangler` en scripts/CI en lugar de `npx` para no resolver paquetes. `deploy --dry-run`, `db:migrate:local`, `wrangler dev` y el drill D1 local funcionan offline. `wrangler deploy`, D1 remoto/export y el rollback real son online por naturaleza.
- **npm:** `.npmrc` fija `update-notifier=false`, `audit=false` y `fund=false`. `npm run audit:prod` (`npm audit`) sigue siendo online porque consulta el registry; `npm ci` necesita red o caché completa.
- **`scripts/audit-local.sh` (`npm run audit:local`):** auditoría local offline; ejecuta lint, `format:check`, typecheck, knip, depcruise, madge, gitleaks, actionlint, shellcheck, Semgrep con `--metrics=off --disable-version-check`, `npm test` y dry-runs de ambos Workers con `DO_NOT_TRACK=1 WRANGLER_SEND_METRICS=false`. No ejecuta `npm audit`, `osv-scanner`, deploy ni scripts online.
- **`scripts/d1-restore-drill.sh`:** solo D1 local (`--local --persist-to` temporal), usa el binario local de Wrangler y no llama a la API de Cloudflare; exporta `DO_NOT_TRACK=1` y `WRANGLER_SEND_METRICS=false`.
- **`scripts/worker-rollback.sh`:** online (API Cloudflare y `/health`), bloqueado por defecto; requiere `ALERTLARK_ALLOW_NETWORK=1`. Usa el Wrangler local, desactiva telemetría y solo hace rollback real con `--rollback <id>` explícito.
- **Lightpanda:** `scripts/lightpanda-nav-check.sh` y `scripts/lightpanda-click-nav.mjs` apuntan por defecto a `http://127.0.0.1:8787` (requiere `wrangler dev` local). Las URLs no loopback se rechazan salvo `--allow-remote` o `ALERTLARK_ALLOW_NETWORK=1`.
- **Online explícito:** `npm ci` sin caché, `npm audit`/`audit:prod`, `osv-scanner` sin base offline (para offline, sembrar la BD con `--download-offline-databases` y ejecutar con `--offline`), `wrangler deploy`, D1 remoto/export, `worker-rollback.sh` con `ALERTLARK_ALLOW_NETWORK=1`, Lightpanda remoto con `--allow-remote` y CI/GitHub Actions.

## Herramientas de auditoría instaladas (Termux Debian, sin root)

Instaladas y verificadas el 2026-12-26 en `$HOME/.local/bin` y `$HOME/.local/share/alertlark-tools`:

- `pipx` 1.22.0
- `semgrep` 1.190.0
- `go` 1.27.5 (usar `go version`)
- `gitleaks` 8.30.1
- `osv-scanner` 2.8.1
- `actionlint` 1.7.12
- `shellcheck` 0.12.0
- `jq` 1.8.2
- `madge` 8.0.0 (aislado en `$HOME/.local/share/alertlark-tools`)
- `knip` 6.58.0 (devDependency del proyecto)
- `dependency-cruiser` (`depcruise`) 18.9.1 (devDependency del proyecto)
- `@vitest/coverage-istanbul` 4.1.12 (devDependency del proyecto)

Uso de red: `osv-scanner` y `npm audit` consultan internet por defecto; `semgrep` debe invocarse con `--metrics=off --disable-version-check` para uso offline (ya aplicado en `scripts/audit-local.sh`).

`PATH` incluye `$HOME/.local/bin` y `$HOME/.local/go/bin` en `~/.bashrc`.

La rama de trabajo y CI es `master`. Las dependencias ya se instalan y los checks se ejecutan con los comandos de `blueprint/RULES.md`. Nota verificada el 2026-12-24: se usa `@cloudflare/vitest-plugin@^1.13.2` (reemplazo de `@cloudflare/vitest-pool-workers`, deprecado y con un `workerd` que daba Bus error en este entorno), `vitest@^4.1.0` y `typescript@^6.0.3` (`typescript-eslint@8.77.0` exige `typescript <6.1.0`). `vitest.config.ts` limita los tests a `test/**/*.test.ts` para no descubrir tests de `.claude/skills` o `.agents/skills`.

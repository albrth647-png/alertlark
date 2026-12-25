# AGENTS.md — AlertLark

## Proyecto

**AlertLark** es un micro-SaaS de monitoreo de cambios en páginas web para agencias pequeñas y developers. Posicionamiento: **Know. Verify. Prove.** El usuario crea un monitor con URL, selector CSS opcional, intervalo y webhook; un Worker chequea la página, filtra ruido, **verifica el cambio con un re-chequeo antes de alertar**, detecta monitores degradados y genera **Evidence Reports** compartibles. Los clientes pagan en USD por tarjeta y el dueño recibe USDC en Polygon.

- **Raíz del trabajo:** `/root/ventas`
- **Estado:** documentación v2 completa (investigación de mercado 2026 + mejoras M1–M8 aprobadas). **Fase 0 en curso desde el 2026-12-24** por pedido del fundador: landing pública “Know. Verify. Prove.” desplegada en https://alertlark.relvidra.workers.dev, migración `0001_init.sql` aplicada en D1 remota, waitlist calificada, sample ilustrativo de Evidence Report, 12 tests y material operativo en `phase0/`. Outreach, entrevistas, samples manuales, pago de prueba y decisión están pendientes. **Fase 1 completa y desplegada desde el 2026-12-24:** `phase1-auth`, `phase1-monitors`, `phase1-api`, `phase1-checker` y `phase1-webhook-dx` (94 tests en verde; migraciones `0002_oauth_states.sql` y `0003_phase1_schema.sql` aplicadas en D1 remota; Worker desplegado en https://alertlark.relvidra.workers.dev, health OK). Incluye Webhook DX completo (test, replay, rotación con gracia de 24 h, log visible y payload del contrato), rebaseline manual, diff legible, extracción sin `script`/`style`/`noscript`/`template`, dashboard con candidatos/overdue/eventos/entregas y deploy en CI. Secrets de GitHub Actions (`CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`) verificados en el repositorio el 2026-12-25. Detalle en `phase1/README.md`. **Fase 2 completa y desplegada desde el 2026-12-25:** Noise Guard, feedback, Evidence Reports, **billing automático PayGate.to** (checkout proxy, callback GET firmado RSA fail-closed, activación/extensión automática de 30 días, `tx_hash` único, reconciliación de respaldo limitada, regla de liquidación con tarjeta del 60% según docs oficiales), admin de solo lectura, purga por retención, legal pages, `/app/settings`, eliminación de cuenta, auditoría, playbooks, landing/sample actualizados y accesibilidad; **209 tests en verde en 16 archivos**. Migraciones `0003`, `0004_phase3_integrity.sql` y `0005_automatic_billing.sql` aplicadas en D1 remota; Worker principal y `alertlark-paygate` desplegados con `PAYMENTS_ENABLED=false` (health OK, callback fail-closed 403). Secretos de Worker (`ADMIN_TOKEN`, PayGate), `PAYGATE_CHECKOUT_DOMAIN` y secretos de GitHub Actions verificados; pendiente confirmar callback URL en GitHub OAuth App, pago real de prueba, onboarding de 5 beta y axe en navegador real. Detalle en `phase2/README.md`. **Fase 3 aplicada en remoto:** endurecimiento SSRF/ReDoS/logs/request-id/inmutabilidad D1, migración `0004` aplicada, diagnóstico admin, pruebas adversariales, latencia/load y CI con backup D1; runbooks en `phase3/`. Pendiente prueba real de rollback. **Remediación 2026-12-25 desplegada (commit `6bdf114`, Worker version `31fa9c52-3f2b-4cb7-9277-2cd8dbf1f651`):** P1 aplica `sopothlark@gmail.com` en `SUPPORT_EMAIL`, `DEFAULT_SUPPORT_EMAIL`, landing, sample report, dashboard, páginas legales y tests, verificado en producción y con recepción confirmada por el fundador el 2026-12-25; P2 (FR-17) recalcula baseline desde `candidate_raw_content` al usar “Ignore this change” con candidato pendiente, mantiene el CRUD normal de reglas desde el baseline, marca el candidato `superseded` con `resolved_at`, actualiza hashes/baseline, audita y no emite `change.detected`. **P3 implementado y verificado en local (2026-12-25; commit y push en `master`, deploy pendiente):** detalle del monitor con diff del candidato y formulario accesible “Ignore this change”; preview SSR del texto normalizado/filtrado vía `POST /app/monitors/:id/ignore/preview` y `POST /app/monitors/:id/rules/preview` reutilizando `previewRules` sin JS inline; confirmación vía `POST /app/monitors/:id/ignore` que crea `ignore_line_contains`, ejecuta el recálculo P2 y muestra “Rule saved. Baseline adjusted without an alert.”; CSRF global, aislamiento por `user_id`, `assertRuleCanBeCreated` compartido (20 reglas activas, duplicados y anti-ReDoS), tests `P3-01..07` y ausencia de `change.detected`. **P4 implementado y verificado en local (2026-12-25; commit y push en `master`, deploy pendiente):** Evidence Reports limita el título a 120 caracteres (120 aceptado, 121 rechazado con `invalid_report` 400), valida `period_start` contra `limits.retentionDays` (Starter 90 días, Pro 365 días), rechaza periodos anteriores con `period_out_of_retention` (API 422 y error en formulario web), mantiene el periodo invertido como `invalid_report` y no cambia `EVIDENCE_REPORTS_ENABLED` ni la cuota mensual; tests `P4-01..04`. **P5 implementado y verificado en local (2026-12-25; commit y push en `master`, deploy pendiente):** `createApiKey` solo emite `al_live_` y `authenticateApiKey` solo acepta `al_live_`; claves `al_test_` reciben 401 sin actualizar `last_used_at`; blueprint (FR-7, SCHEMA, SECURITY y MODULES) describe solo `al_live_`; test `P5-01`. **P6 implementado y verificado en local (2026-12-25; commit y push en `master`, deploy pendiente):** `signAndSend` solo firma con `X-AlertLark-Signature-Previous` si la gracia de 24 h sigue vigente; `cleanupExpiredWebhookSecrets` se ejecuta en cada tick del scheduler y pone ambas columnas del secreto anterior en `NULL` al vencer sin afectar monitores sin rotación ni secretos vigentes; tests `P6-01..02`. **P7 implementado y verificado en local (2026-12-25; commit y push en `master`, deploy pendiente):** retención de waitlist en `blueprint/SCHEMA.md` y `/privacy` como “90 días desde el alta o solicitud de borrado”; la purga de 90 días se mantiene y la eliminación de cuenta sigue borrando la waitlist; test `P7-01` y `BILL-10`. Total **16 archivos, 209 tests en verde**. Fases 4–5 no iniciadas.
- **Documentación fuente de verdad:** `blueprint/`
  - `blueprint/PRD.md` — producto, ICP, posicionamiento, planes, requisitos FR-1–FR-19 y métricas.
  - `blueprint/MARKET.md` — investigación competitiva al 2026-12-24, table stakes, dolores, huecos y battlecards.
  - `blueprint/GTM.md` — ICP, narrativa, sample de Evidence Report, waitlist calificada, entrevistas y plan de Fase 0.
  - `blueprint/MEMORY.md` — decisiones, supuestos y preguntas abiertas.
  - `blueprint/PHASES.md` — orden de ejecución, mapa M1–M8 y criterios de salida.
  - `blueprint/ARCHITECTURE.md`, `blueprint/SCHEMA.md`, `blueprint/SECURITY.md`, `blueprint/TRD.md`, `blueprint/MODULES.md`, `blueprint/RULES.md`, `blueprint/DESIGN.md`.
- **No hay proyecto de videos 3D en este repositorio.** No crear ni reactivar archivos de render, Blender, packs 3D o workflows de video.

## Stack y restricciones

- **Backend:** TypeScript estricto + Hono sobre Cloudflare Workers.
- **Base de datos:** Cloudflare D1 (SQLite). Sin R2 al inicio.
- **Scheduler:** Cloudflare Cron Triggers.
- **Extracción:** `fetch` + HTMLRewriter; sin navegador headless ni GPU; sin LLM/IA, MCP, screenshots ni integraciones nativas de chat/email en el MVP.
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
3. No construir Fase 1–2 hasta que el fundador cierre Fase 0 y pida ejecutar. La Fase 0 está activa (ver `phase0/README.md`).
4. Implementar por fases y verificar criterios de salida; no adelantar features de Fase 5 ni IA/MCP/screenshots sin decisión en `blueprint/MEMORY.md`.
5. Actualizar `blueprint/MEMORY.md` cuando cambie una decisión, un supuesto o se resuelva una pregunta abierta.
6. `migrations/0001_init.sql` es el esqueleto de Fase 0 con la tabla `waitlist` calificada; al iniciar Fase 1 debe reflejar todas las tablas de `blueprint/SCHEMA.md` (o añadir `0002_verified_evidence.sql` si `0001` ya se aplicó en remoto).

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

## Estructura prevista del código (cuando se implemente)

```
/root/ventas/
├── AGENTS.md
├── README.md
├── blueprint/
├── src/
│   ├── index.ts
│   ├── app.ts
│   └── modules/{web,api,auth,monitors,scheduler,checker,notifier,evidence,billing,admin,shared}/
├── migrations/
├── test/
├── .github/workflows/ci.yml
├── wrangler.toml
├── package.json
└── tsconfig.json
```

## Comandos de proyecto (definidos en blueprint/RULES.md)

```
npm ci
npm run lint
npm run format:check
npm run typecheck
npm test
npx wrangler deploy --dry-run
```

Durante la Fase 0 las dependencias ya se instalan y los checks se ejecutan con los comandos de `blueprint/RULES.md`. Nota verificada el 2026-12-24: se usa `@cloudflare/vitest-plugin@^1.13.2` (reemplazo de `@cloudflare/vitest-pool-workers`, deprecado y con un `workerd` que daba Bus error en este entorno), `vitest@^4.1.0` y `typescript@^6.0.3` (`typescript-eslint@8.77.0` exige `typescript <6.1.0`). `vitest.config.ts` limita los tests a `test/**/*.test.ts` para no descubrir tests de `.claude/skills` o `.agents/skills`.

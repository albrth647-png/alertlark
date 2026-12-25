# Rules — AlertLark

## Código

- **Lenguaje y versión:** TypeScript estricto (`strict: true`), Node.js 26 LTS para tooling, Wrangler y Hono en versiones estables fijadas en `package.json`; runtime Cloudflare Workers. Versiones verificadas en npm el 2026-12-23: Hono 5.0.5, Wrangler 4.177.0, TypeScript 7.1.2, Zod 4.6.7; el entorno local tiene Node v26.15.0 y npm 11.21.3. **Corrección 2026-12-24:** se usa `@cloudflare/vitest-plugin@^1.13.2` (el paquete `@cloudflare/vitest-pool-workers` quedó deprecado y su `workerd` 1.20260815.1 daba Bus error en este entorno), con peer `vitest@^4.1.0` (Vitest 5.1.2 produce ERESOLVE) y `typescript-eslint@8.77.0` exige `typescript <6.1.0` (TypeScript 7.1.2 produce ERESOLVE); `package.json` fija `vitest@^4.1.0` y `typescript@^6.0.3`. Dependencias instaladas, `vitest.config.ts` limitado a `test/**/*.test.ts` y checks ejecutados.
- **Formato y lint:** ESLint + Prettier; comandos `npm run lint` y `npm run format:check`.
- **Typecheck:** `npm run typecheck` con `tsc --noEmit`.
- **Estructura del proyecto:**
  - `src/index.ts` y `src/app.ts` (router y handlers)
  - `src/modules/{web,api,auth,monitors,checker,notifier,evidence,billing,admin,account,shared}/` — el planificador (`runScheduled`, `runScheduledTick`) vive en `checker`; no hay módulo `scheduler` separado
  - `paygate-worker/` (Worker proxy de checkout)
  - `migrations/` (SQL versionado)
  - `test/` (unitarias e integración con Workers y tests Node de axe/contrato)
  - `scripts/` (`d1-restore-drill.sh`, `worker-rollback.sh`, `lightpanda-nav-check.sh`, `lightpanda-click-nav.mjs`)
  - `.github/workflows/ci.yml`
  - `wrangler.toml` (bindings D1, Cron y variables no secretas)
- **Convenciones distintas al default:** IDs con prefijo (`usr_`, `mon_`, `evt_`, `ord_`, `snap_`, `cand_`, `rule_`, `fb_`, `rep_`, `dlv_`, `key_`); fechas en D1 como epoch ms UTC y en API como ISO 8601 UTC; errores JSON con forma `{ error: { code, message } }`; imports relativos dentro de módulos (no hay alias `@/` en `tsconfig.json`); plantillas HTML SSR con `escapeHtml` sin JS inline.
- **Dependencias:** mínimas; Hono, Zod y utilidades de test; cualquier dependencia nueva requiere justificación en el PR y pasar `npm audit --omit=dev`.
- **Alcance del MVP:** seguir [PRD.md](PRD.md) y [MODULES.md](MODULES.md). No añadir LLM/IA, MCP, screenshots, navegador headless, canales nativos, white-label ni monitoreo Amazon sin decisión en [MEMORY.md](MEMORY.md).

## Testing

- **Comando:** `npm test` ejecuta dos suites: `vitest run` (Workers con `@cloudflare/vitest-plugin`, archivos `test/**/*.test.ts` excepto `test/a11y/` y `test/route-contract.test.ts`) y `vitest run --config vitest.a11y.config.ts` (Node: `test/a11y/**/*.test.ts` con jsdom + axe-core y `test/route-contract.test.ts`). Comandos separados: `npm run test:workers` y `npm run test:a11y`.
- **Qué debe testearse:**
  - `checker`: extracción por selector CSS, fallback a body, normalización, hash, diff, selector inexistente, extracción vacía/encogida, fallo de red/HTTP y JSON inválido (cuando aplique).
  - `checker` verificación: cambio → candidato `pending` sin evento; re-chequeo coincidente → snapshot `verified_change` + `change.detected`; vuelta al baseline → `transient`; tercer valor → `superseded`; 3 fallos → `expired`; `verify_enabled=0` confirma en el primer chequeo.
  - `checker` salud: transición `healthy→degraded` por fallo estructural/2 fallos de red, evento único, `degraded→healthy` con `monitor.recovered`, baseline intacto y `rebaseline` manual.
  - `checker` Noise Guard: reglas literales y regex, preview, recálculo de baseline sin `change.detected`, límite de 20 reglas, rechazo de regex inválida/peligrosa para ReDoS y texto acotado.
  - `shared`: `validatePublicUrl` rechaza localhost, IPs privadas, metadata cloud, esquemas no HTTP(S) y credenciales en URL; `fetchPage` valida cada redirección con `redirect: 'manual'` y máximo de saltos; `validateRulePattern`; `getPlanLimits`; `escapeHtml`.
  - `auth`: callback OAuth con `state` válido/inválido, creación de sesión, logout, API key hasheada `al_live_` (y rechazo de `al_test_` con 401) y revocación.
  - `monitors`: CRUD, `client_label`, `verify_enabled`/`verify_delay_seconds`, aislamiento por `user_id`, límites por plan, pausa/borrado, CRUD de reglas, preview, “Ignore this change” y feedback.
  - `notifier`: firma HMAC-SHA256 sobre `${timestamp}.${rawBody}`, headers de timestamp/event id/kind, entrega 2xx, reintentos con backoff exponencial y jitter determinista (`webhookRetryDelayMs`), intentos configurables por monitor (1–3, default 3; `RT-01..05`), base de espera 10–3600 s (default 60, tope 6 h), estado `failed` al agotar intentos, `webhook_deliveries`, test, replay con mismo `event_id`, rotación con doble firma 24 h y limpieza del secreto anterior vencido (`cleanupExpiredWebhookSecrets`).
  - `rate-limit`: `RL-01..07` cubren 429 con `Retry-After` y headers `RateLimit-*` en waitlist (JSON y formulario), login, creación de órdenes y API v1, aislamiento por IP/usuario, contador compartido entre instancias, limpieza de buckets vencidos y que los usuarios legítimos dentro del límite no se bloquean; la clave se guarda como SHA-256 sin IP ni user id en claro.
  - `evidence`: creación congelada, cuota por plan, token de 256 bits solo hasheado, expiración/revocación, `/r/:token` sin login con headers `noindex/no-store/no-referrer`, sin PII, render con 0 cambios, título máximo 120 caracteres, `period_out_of_retention` fuera de la retención del plan y reporte válido aunque se purguen eventos; bajar a Free revoca links.
  - `billing`: transiciones de orden, callback RSA firmado fail-closed, activación/extensión automática de 30 días, `tx_hash` único global, tolerancia del 60% para tarjeta, reconciliación limitada, rechazo de pago duplicado o sin `tx_hash`, expiración, pausa de monitores sobrantes, revocación de links y `purgeExpiredData` conserva el baseline vigente.
  - `checker` (planificador): `runScheduledTick` procesa lotes pequeños; fallo de un monitor no detiene el lote; selección de candidatos/reintentos; doble ejecución sin duplicar snapshot/evento; purga diaria por retención; limpieza de secretos vencidos.
  - `a11y` (NFR-4): axe-core sobre landing, sample report, dashboard, reporte público, páginas legales y página de auth; falla con violaciones `critical`/`serious`; la regla `color-contrast` queda desactivada en jsdom (sin layout) y se verifica en la revisión de navegador (P12); un test de control confirma que axe detecta una violación real (`image-alt`).
  - `e2e` (E2E-01..E2E-08): smoke HTTP de páginas públicas, redirecciones de rutas protegidas, recorrido completo monitor → chequeo → alerta → Evidence Report → vista pública → revocación, login OAuth y logout, edición/pausa/reanudación/borrado de monitor, Noise Guard con preview e ignore sin `change.detected`, ciclo de API keys en settings, login/diagnóstico admin y creación de orden con callback PayGate firmado.
  - `route-contract` (`ROUTE-01`, suite Node): compara las rutas registradas en `src/app.ts` (`app.routes`) con la sección “Contrato de rutas HTTP” de `blueprint/MODULES.md` y falla ante cualquier drift en ambos sentidos.
  - `PHASES`: carga básica de 100 monitores simulados y presupuesto de CPU/escrituras; suite actual **21 archivos, 242 tests** (19 archivos/232 en Workers + 2 archivos/10 en Node: 9 de axe y 1 de contrato).
  - `scripts/` (verificación operativa, no forma parte de `npm test`): `scripts/d1-restore-drill.sh` restaura el export más reciente de `backups/` en D1 local (`--local --persist-to` temporal), compara conteos de 17 tablas y hashes SHA-256 de 6 tablas críticas contra SQLite en memoria e imprime tiempos sin tocar producción; `scripts/worker-rollback.sh` lista deployments y comprueba `/health` (rollback real solo con `--rollback <id>` explícito); `scripts/lightpanda-nav-check.sh` verifica rutas con Lightpanda; `node scripts/lightpanda-click-nav.mjs` recorre enlaces y logout con clics reales en Lightpanda. Verificación 2026-12-25: drill OK (17 tablas/6 hashes), inspección de rollback OK (`/health` 200), Lightpanda 1.0.8 OK (10 rutas públicas en producción, 9 autenticadas locales y 13 pasos de clic autenticados + 8 públicos).
- **Checks obligatorios antes de merge:** `npm ci`, `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm test`, `npm audit --omit=dev --audit-level=high`, chequeo de sintaxis de `scripts/` (`bash -n` y `node --check`) y dry-runs de ambos Workers (`npx wrangler deploy --dry-run` y con `--config paygate-worker/wrangler.toml`); CI debe pasar en verde.

## Seguridad

- **Manejo de secretos:** secretos solo en Cloudflare Worker Secrets y GitHub Actions Secrets; prohibido commitear `.dev.vars`, tokens, wallets o exports de D1; `.gitignore` cubre `.dev.vars`, `.wrangler/`, `node_modules/` y `*.sql` de exports locales.
- **Datos personales en logs:** no registrar cookies, tokens, API keys, emails completos, URLs con tokens de evidencia ni contenido de páginas; usar IDs internos y logs estructurados.
- **Validación de entrada:** Zod en todos los endpoints; límites de longitud; validación de URL pública antes de guardar o hacer fetch; validación de reglas de ruido contra ReDoS; consultas D1 siempre parametrizadas.
- **Aislamiento:** toda consulta de usuario filtra por `user_id`; la única lectura pública de datos es `GET /r/:token` con token hasheado, vigente y no revocado; el payload público no incluye email, `github_login` ni IDs internos.
- **Auditoría de dependencias:** `npm audit --omit=dev` en CI; no usar dependencias sin mantenimiento para auth, criptografía o HTTP.
- **Cabeceras y cookies:** aplicar cabeceras de [SECURITY.md](SECURITY.md); cookies de sesión `HttpOnly`, `Secure`, `SameSite=Lax`; `/r/:token` con `Referrer-Policy: no-referrer`, `X-Robots-Tag: noindex, nofollow` y `Cache-Control: no-store`.

## Cambios

- **Ramas y merge:** rama por cambio con prefijo `feat/`, `fix/` o `docs/` y descripción corta en kebab-case; PR a `master`; `master` protegida con checks obligatorios; el fundador puede auto-aprobar en etapa solo-founder, pero sin saltar CI.
- **Alcance del PR:** un objetivo por PR; no mezclar refactor amplio con feature; migraciones D1 incluidas en el mismo PR que las usa.
- **Referencia a requisitos:** cada PR describe los IDs `FR-n`/`NFR-n` que implementa o modifica y cómo se verificó su criterio de aceptación.
- **Definición de terminado:** criterio de aceptación cumplido con test o verificación manual documentada; CI verde; documentación afectada actualizada; sin secretos ni datos personales en diffs; deploy verificado en producción si aplica.
- **Cuándo actualizar MEMORY:** al tomar una decisión de arquitectura, cambiar alcance/precio/pasarela, descubrir un problema bloqueante o resolver una pregunta abierta; registrar fecha, decisión y alternativa rechazada.

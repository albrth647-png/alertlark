# Hallazgos de auditoría — fases 1 a 5 (local, staging local, producción solo lectura, pagos en sandbox local y workstreams especializados)

**Fecha:** 2026-12-30  
**Estado:** documento de evidencia y hallazgos de las fases 1–5; las secciones 1–3 y los hallazgos AUD-01..14 describen el estado observado durante las pasadas 1–3 (producción solo lectura). La remediación posterior de AUD-01..05 aprobada por el fundador el 2026-12-30 se registra en [§3.5](#35-remediación-posterior-aprobada-2026-12-30). La **fase 4 (pagos/PayGate en sandbox local con mocks y claves de prueba)** se ejecutó después, sin pago real ni escrituras en producción; sus resultados están en §3.6 y los hallazgos AUD-15..18 en §4. La **fase 5 (workstreams especializados: conectores/MCP, agente/bóveda/Tauri/Android, WBA/RFC 9421, privacidad/legal y accesibilidad WCAG 2.2 AA)** se ejecutó el 2026-12-30 en local/offline con D1 local, mocks y pruebas Rust, sin dispositivo real, Tauri real, Android real, dominio propio, pago real ni escrituras en producción; sus resultados están en §3.7 y los hallazgos AUD-19..41 en §4. El código/CI corregido está en `master` pendiente de despliegue manual para WBA; el bloque A (AUD-06..08) se corrigió el 2026-12-30 (`scripts/audit-local.sh`, job `static-audit` de CI y endurecimiento de GitHub), el bloque B (AUD-09..14) se corrigió el 2026-12-30 (`security.txt`, `robots.txt`/`sitemap.xml`, allowlist en el secreto de Cloudflare `CONNECTORS_BETA_ALLOWLIST`, `/health` público mínimo con detalle en `/admin`, gate del agente alineado a auth→401 y documentación de recibos/`_cf_KV`) y el bloque C (AUD-15..18) se corrigió el 2026-12-30 en `master` pendiente de deploy manual (`F4-PAY-10..16` en verde); AUD-19..41 de la fase 5 siguen abiertos.  
**Alcance ejecutado:** fases 1 (auditoría local/offline), 2 (staging local sintético), 3 (producción solo lectura), 4 (pagos/PayGate en sandbox local con mocks/fixtures RSA) y 5 (revisión estática y pruebas adversariales de conectores/MCP, agente/bóveda/Tauri/Android, WBA, privacidad/legal y accesibilidad) del [plan de auditoría integral](../plans/alertlark-enterprise-audit-plan-2026-12-30.md).  
**Fuera de alcance en la pasada original:** pago real (P11), verificación contra el dashboard/API real de PayGate, dispositivo real/Android/Tauri real, fase 6 (accesibilidad manual y operación), cambios de flags o migraciones y cambios en producción. Las correcciones AUD-01..05 se aplicaron después con aprobación explícita del fundador, sin desplegar la remediación WBA ni tocar pagos/apps; F5 no aplicó cambios de código de producto.

> **Regla de honestidad:** los resultados negativos y las limitaciones se documentan tal cual. Los riesgos se priorizan por impacto real actual, no por etiquetas aspiracionales. No se leyeron ni imprimieron valores de secretos. No se hicieron llamadas `POST/PUT/PATCH/DELETE` contra producción para no salir del modo solo lectura; las pruebas de escritura se hicieron únicamente en la D1 local temporal.

## Resumen ejecutivo

- **Fase 1 (local/offline):** los 13 controles de `npm run audit:local` terminaron con `exit=0`; **53 archivos / 477 tests** de Workers y **3 archivos / 25 tests** de Node (axe + contrato de rutas) en verde (cifra de la pasada 1, antes de añadir la prueba de Fase 4); dry-runs de ambos Workers correctos. **Suite final tras Fase 4:** 54 archivos / 497 tests de Workers (490 passed + 7 expected fail) y 3 archivos / 25 tests de Node (tras el bloque A del 2026-12-30: 4 archivos / 27 tests con `test/audit-local.test.ts`); `lint`, `format:check`, `typecheck` y dry-runs OK.
- **Fase 2 (staging local):** las 22 migraciones (`0001`–`0022`) se aplicaron limpias sobre D1 local vacía (39 tablas); el restore drill del backup pre-connectors pasó con 39 tablas y 6 hashes OK; Lightpanda pasó 10/10 rutas públicas locales tras sembrar `cron_heartbeat`.
- **Fase 3 (producción solo lectura):** `/health` respondió 200 con Cron fresco, D1 remoto con 22 migraciones aplicadas y 0 pendientes, well-known WBA con una única clave pública Ed25519, cabeceras de seguridad consistentes y rutas protegidas respondiendo 401/302/404 correctamente.
- **Fase 4 (pagos/PayGate en sandbox local):** `test/payments-adversarial.test.ts` cubre 16 pruebas adversariales con mocks locales y claves RSA de prueba: **16 en verde** tras corregir AUD-15..18 el 2026-12-30 en `master` (pendiente de deploy manual; los 7 `it.fails` pasaron a tests normales). Se confirmaron canonicalización exacta de firma, rechazo fail-closed sin escrituras, matriz de callback, aislamiento de órdenes, reconciliación limitada y validación de checkout; se abrieron y quedaron corregidos el 2026-12-30 **AUD-15** (key id reservado provoca 500), **AUD-16** (`PAYMENTS_ENABLED=false` no bloquea callback), **AUD-17** (email retenido en `orders.checkout_url` tras borrado de cuenta) y **AUD-18** (proxy de checkout abierto/CORS/cabeceras/variantes de `domain`). No hubo pago real ni escrituras en producción; el alcance PCI SAQ A no se verificó contra PayGate (P10/P11 abiertos).
- **Fase 5 (workstreams especializados, local/offline):** `test/audit-phase5-adversarial.test.ts` añade **51 pruebas adversariales** (29 en verde y 22 en `it.fails` que documentan AUD-19..21, AUD-23..26 y AUD-28..36; AUD-22/27/38 se observaron sin `it.fails` y AUD-39..41 son revisión estática/Rust) sobre D1 local y mocks; `cargo test --offline` en `agent-app/vault-core` dejó **6 pruebas en verde y 1 ignorada** (`calibration_probe`). Se confirmaron **AUD-19/20** (borrado/exportación/legal incompletos para conectores, agente, B2 y ntfy), **AUD-21..29** (OAuth state TOCTOU, Shopify, MCP SSRF/sin `config_json`, cruce de proveedores, rotación/reactivación de tokens, allowlists fail-open, revoke sin beta gate, escritura/override de headers en custom adapters y bypass de ReDoS), **AUD-30..34** (bóveda/metadata, ntfy, lifecycle de jobs/leases y number matching sin binding de dispositivo/dirección), **AUD-35/36** (WBA como oráculo para cualquier API key, verificación laxa y audiencia MCP fail-open), **AUD-38** (alta manual de proveedores OAuth como `api_key`, decisión pendiente), **AUD-39** (AAD/zeroize/versión en bóveda Rust), **AUD-40** (updater Tauri sin endpoint de manifiesto y clave fuera del repo, no verificable offline) y **AUD-41** (contraste de borde de input <3:1 y contraste desactivado en axe/jsdom). Los controles positivos de keyring/cifrado/revocación quedan en AUD-37/§5. Producción sigue en `db75140d`/`45f2cbdc` y `AGENT_READER_ENABLED=false`; MCP sigue apagado.
- **Hallazgo más grave durante la fase 3:** el repositorio de GitHub es **público** y publica **17 artefactos de backup D1 sin expirar**; además, el flujo de CI **despliega automáticamente a producción en cada push a `master`**, sin protección del environment `production`. Esto provocó un **despliegue real no planificado** durante la auditoría al pushear el commit de formato `d93acd2` (ver AUD-01 y AUD-02).

## 1. Fase 1 — auditoría local/offline

Comando ejecutado: `npm run audit:local` (log local en `/tmp/opencode/audit-local-final-20261230.log`, no versionado).

| Control                   | Resultado                                                                   |
| ------------------------- | --------------------------------------------------------------------------- |
| ESLint                    | `exit=0`                                                                    |
| Prettier `format:check`   | `exit=0` tras formatear dos documentos nuevos                               |
| TypeScript `tsc --noEmit` | `exit=0`                                                                    |
| knip                      | `exit=0`                                                                    |
| dependency-cruiser        | 111 módulos, 344 dependencias, sin violaciones                              |
| madge                     | sin dependencias circulares                                                 |
| gitleaks                  | 357 MB escaneados, 0 fugas                                                  |
| actionlint                | `exit=0`                                                                    |
| shellcheck                | `exit=0`                                                                    |
| Semgrep                   | 1 regla, 122 archivos, 0 hallazgos                                          |
| Tests Workers             | 53 archivos / 477 tests en verde                                            |
| Tests Node (axe + rutas)  | 3 archivos / 25 tests en verde (bloque A 2026-12-30: 4 archivos / 27 tests) |
| Dry-run Worker principal  | OK (1641.47 KiB / 295.62 KiB gzip; bindings esperados)                      |
| Dry-run PayGate           | OK (3.39 KiB / 1.33 KiB gzip; binding `PAYGATE_CHECKOUT_DOMAIN`)            |

**Defecto de herramienta confirmado:** `scripts/audit-local.sh` define `run()` con `return 0` fijo tras ejecutar cada comando, por lo que el script **siempre termina con código 0** aunque un control falle. En esta pasada se comprobó manualmente que los 13 pasos tenían `exit=0` en el log. Ver AUD-06.

## 2. Fase 2 — staging local sintético

| Prueba                                              | Resultado                                                                                                                         |
| --------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Migraciones locales desde cero                      | `0001`–`0022` aplicadas con `wrangler d1 migrations apply DB --local`; 39 tablas                                                  |
| Tablas críticas presentes                           | `agent_keys`, `agent_jobs`, `connections`, `change_feed_tokens`, `receipt_anchors`, `cron_heartbeat`                              |
| Restore drill local (`scripts/d1-restore-drill.sh`) | Backup `backups/d1-backup-pre-connectors-20261229T231006Z.sql`: 39 tablas y 6 hashes OK                                           |
| Smoke local con `wrangler dev` + Lightpanda         | **10/10** rutas públicas OK (`/`, `/sample-report`, `/terms`, `/privacy`, `/refund-policy`, `/admin`, `/health`, assets, favicon) |

**Observación de QA local:** en una D1 recién migrada, `/health` devuelve 503 `health.cron_stale` hasta que exista un tick de Cron o se siembre `cron_heartbeat`. El timestamp se guarda en **milisegundos** (`Date.now()`), no en segundos; sembrarlo en segundos produjo `age_seconds` de ~1.796.799.343. Conviene documentarlo en runbooks/QA local.

## 3. Fase 3 — producción solo lectura

### 3.1 Superficie HTTP pública y cabeceras

Base: `https://alertlark.relvidra.workers.dev`.

| Ruta / sonda                                                                                                                 | Resultado observado                                                                                        |
| ---------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `GET /`                                                                                                                      | 200 HTML                                                                                                   |
| `GET /health`                                                                                                                | 200 JSON: `ok:true`, `db:"ok"`, Cron fresco (`age_seconds` ~54 s, `stale:false`, 0 fallos)                 |
| `GET /.well-known/http-message-signatures-directory`                                                                         | 200 `application/http-message-signatures-directory+json`; una clave `OKP` Ed25519 con `key_ops:["verify"]` |
| `GET /keys/receipts.json`                                                                                                    | 200 `{"keys":[]}` (sin clave de firma de recibos configurada)                                              |
| `GET /sample-report`, `/terms`, `/privacy`, `/refund-policy`, `/admin`                                                       | 200                                                                                                        |
| `GET /robots.txt`                                                                                                            | 200; solo comentarios `content-signal` de Cloudflare, sin directivas propias ni `Sitemap`                  |
| `GET /.well-known/security.txt`                                                                                              | **404**                                                                                                    |
| `GET /api/v1/monitors`                                                                                                       | 401 JSON                                                                                                   |
| `GET /app` y subrutas `/app/playbooks`, `/app/recipes`, `/app/certificates`, `/app/clients`, `/app/exports`, `/app/settings` | 302 a `/`                                                                                                  |
| `GET /r/<token-inexistente>`                                                                                                 | 404 HTML con `cache-control: no-store` y `x-robots-tag: noindex, nofollow, noarchive`                      |
| `GET /feeds/<token-inexistente>`, `/exports/<token-inexistente>`                                                             | 404 texto plano                                                                                            |
| `GET /api/v1/agent/jobs`                                                                                                     | 401 (auth antes del gate de flag; ver AUD-13)                                                              |
| `GET /auth/github`                                                                                                           | 302 al flujo OAuth de GitHub (no se siguió el flujo)                                                       |

**Verificado positivo:** HSTS (`max-age=31536000; includeSubDomains`), CSP restrictiva (`default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; form-action 'self'; base-uri 'self'; frame-ancestors 'none'`), `Cross-Origin-Opener-Policy: same-origin`, `Permissions-Policy` restrictiva, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY` y `Cache-Control: no-store` en `/health`, `/api/*`, `/admin`, páginas de error y reportes. Las cookies de sesión/admin están configuradas en código con `HttpOnly; Secure; SameSite=Lax/Strict`.

### 3.2 Cloudflare Workers, D1 y secretos (nombres, sin valores)

| Elemento                                 | Estado verificado                                                                                                                                                                                                                            |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Worker principal                         | Deployment `16222617-6f43-47b7-8559-04fec19eab5c`, versión `db75140d-8f84-42bc-bfbf-765514eed814`, creado `2026-12-30T02:34:07Z`, 100 % de tráfico                                                                                           |
| PayGate proxy                            | Deployment `649efd62-e97b-4906-9dcb-118eeb6bce26`, versión `45f2cbdc-52dd-4e47-aa3d-2e9d3ea0054b`, creado `2026-12-30T02:34:12Z`, 100 % de tráfico                                                                                           |
| Origen del despliegue actual             | Run de CI `52663622991`, commit `d93acd2` (push a `master`) — ver AUD-01                                                                                                                                                                     |
| Versiones anteriores                     | Principal `2f7c7c2f-5073-47e8-8277-83f094c5f308` (`2026-12-29T23:10:51Z`); PayGate `3ccf2c0b-7ea3-42c9-b571-57001a3455d6` (`2026-12-29T13:22:17Z`)                                                                                           |
| D1 `alertlark-db`                        | 22 migraciones aplicadas, **0 pendientes**, 40 tablas (39 de migraciones + `_cf_KV` interno de Cloudflare); tamaño 651.264 bytes                                                                                                             |
| Conteos agregados D1                     | `users`: 1; `sessions`: 6; `orders`: 2; `monitors`: 0; `events`: 0; `evidence_reports`: 0; `waitlist`: 0; `connections`: 0; `agent_jobs`: 0; `agent_keys`: 0                                                                                 |
| Secretos Worker principal (solo nombres) | `ADMIN_TOKEN`, `BETA_ALLOWLIST`, `CONNECTOR_TOKEN_KEY`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `PAYGATE_API_ENDPOINT`, `PAYGATE_PUBLIC_KEY`, `PAYGATE_WALLET_ADDRESS`, `WEB_BOT_AUTH_KEY_ID`, `WEB_BOT_AUTH_PRIVATE_KEY`                |
| Secretos PayGate (solo nombres)          | `PAYGATE_API_ENDPOINT`                                                                                                                                                                                                                       |
| Secretos esperados no configurados       | `WEB_BOT_AUTH_KEY_ID_PREVIOUS` (rotación WBA incompleta); `CONNECTOR_*_CLIENT_ID`/`_SECRET` de OAuth (documentado como pendiente); `AGENT_VAPID_*`, `B2_*`, `RECEIPT_*` (agente apagado/recibos sin clave); coherente con los flags actuales |

### 3.3 GitHub y cadena de suministro

| Aspecto                                   | Estado verificado                                                                                                                                                                                                      |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Repositorio `albrth647-png/alertlark`     | **Público** (`private:false`, `visibility:"public"`), rama por defecto `master`, solo colaborador `albrth647-png`, 0 deploy keys, 0 webhooks                                                                           |
| Protección de rama `master`               | **No protegida** (`404 Branch not protected`)                                                                                                                                                                          |
| Environment `production`                  | Existe, **sin reglas de protección** (`protection_rules: []`, sin branch policy)                                                                                                                                       |
| Permisos por defecto del token de Actions | `read` (positivo)                                                                                                                                                                                                      |
| Acciones del workflow                     | Fijadas por SHA de commit (positivo)                                                                                                                                                                                   |
| Seguridad del repositorio                 | **Desactivados**: secret scanning, push protection, non-provider patterns, validity checks y Dependabot security updates                                                                                               |
| Workflow activo                           | Solo `CI` (`.github/workflows/ci.yml`); en push a `master` ejecuta `checks` y luego `deploy`                                                                                                                           |
| Artefactos                                | **17 artefactos sin expirar** (16 `d1-pre-deploy-*` + 1 `d1-backup-*`), 77.940 bytes totales, creados entre `2026-12-25` y `2026-12-30T02:34:03Z`; retención 30 días                                                   |
| Contenido de artefactos                   | El workflow ejecuta `wrangler d1 export alertlark-db --remote --output backups/*.sql` y sube el SQL completo con `actions/upload-artifact`                                                                             |
| Acceso a artefactos                       | Listado visible sin autenticación vía API pública de GitHub; descarga anónima devolvió 401; descarga con token del propietario devolvió 302 (redirección a almacenamiento). No se descargó ni inspeccionó el contenido |
| CI ejecutado el 2026-12-30                | Run `52663622991` sobre `d93acd2`: `checks` OK, `deploy` OK; run `52661527963` sobre `853b3e9`: falló `format:check` y el deploy quedó saltado                                                                         |

**Observación positiva:** el repo no tiene backups SQL versionados en Git (`git ls-files backups` vacío), gitleaks no encontró fugas y los commits no exponen emails personales.

### 3.4 Web Bot Auth en producción (código desplegado y exposición)

- `WEB_BOT_AUTH_ENABLED=true` en `wrangler.toml` y el well-known público responde 200 con una única clave pública Ed25519 (`kid` `voWkIb49YHGNd82khQ6tR0UIY5Y4TEiC_vgrKN9xaDQ`), `key_ops:["verify"]`, `alg:"EdDSA"`. No se expone material privado.
- La ruta `POST /api/v1/web-bot-auth/sign` está montada en `src/app.ts:257` sin middleware de autenticación y el test `WB4-05` (`test/webbotauth-api.test.ts:83`) confirma que devuelve firmas 200 para cualquier `target_url` HTTPS. No se envió un `POST` real a producción para respetar el modo solo lectura; la exposición se confirma por código desplegado + flag activo + test.
- `src/modules/webbotauth/service.ts` no importa la clave privada anterior (`importPrivateKey(env, false)` devuelve `null` porque `raw` es `null` en esa rama) y el well-known solo publica la clave actual; además se sirve con `Cache-Control: public, max-age=86400`.
- `src/modules/webbotauth/routes.ts` registra `target_url` completo en los eventos `webbotauth.signed` y `webbotauth.sign_failed`.

### 3.5 Remediación posterior aprobada (2026-12-30)

El fundador aprobó aplicar las cinco decisiones recomendadas para AUD-01..05 y, el 2026-12-30, el bloque A (AUD-06..08). Estado de ejecución (sin desplegar la remediación WBA en producción):

| Hallazgo                                      | Estado 2026-12-30                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Evidencia                                                                                                                                  |
| --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| AUD-01 — auto-deploy                          | **Corregido y publicado en CI (`fac15f9`).** `deploy` solo corre por `workflow_dispatch` con `inputs.deploy == true` y `refs/heads/master`; `d1-backup` solo corre en `schedule` o `workflow_dispatch` sin deploy y `refs/heads/master`; se aceptan las versiones `db75140d`/`45f2cbdc` sin rollback. El run de push `52674833580` terminó en verde con solo `checks` (`d1-backup` y `deploy` omitidos). `master` y el environment `production` siguen sin reglas de protección (AUD-08).                                                                                                                                                    | `.github/workflows/ci.yml`; `actionlint`; `gh secret list` (solo nombres).                                                                 |
| AUD-02 — backups en artefactos públicos       | **Contención y corrección completadas.** Los 17 artefactos D1 fueron eliminados (`total_count: 0`, `unexpired: 0`); el workflow ya no usa `actions/upload-artifact` para `.sql`; backups semanales y pre-deploy se suben a B2 privado con `scripts/b2-upload-backup.mjs` (prefijos `d1-backups` y `d1-pre-deploy`); los 5 secrets `B2_*` están configurados en GitHub Actions (solo nombres). Bucket verificado privado (`anonymous HEAD` 401; listado firmado 200 con 0 objetos); sonda de 37 bytes subida y eliminada. El repositorio sigue siendo público; quedan por revisar lifecycle/retención y rotación de la application key de B2. | `.github/workflows/ci.yml`, `scripts/b2-upload-backup.mjs`, API de artefactos de GitHub, prueba de sonda B2 con `b2DeleteObject`.          |
| AUD-03 — firma WBA sin autenticación          | **Corregido en `master` (pendiente de deploy manual).** `POST /api/v1/web-bot-auth/sign` exige `requireWebBotAuthEnabled` + `requireApiKey`; con el flag apagado devuelve 404 antes de autenticar y sin API key devuelve 401. La autorización por job, el rate limit específico y la vinculación con `agent_keys` siguen pendientes. Producción mantiene el código desplegado anterior hasta el deploy manual.                                                                                                                                                                                                                               | `src/app.ts`, `src/modules/webbotauth/routes.ts`, `test/webbotauth-api.test.ts`.                                                           |
| AUD-04 — rotación WBA incompleta y caché 24 h | **Corregido en `master` y documentado (pendiente de deploy manual).** `service.ts` importa `WEB_BOT_AUTH_PRIVATE_KEY_PREVIOUS` cuando `current=false` y el JWKS publica la clave anterior mientras esté configurada; `Cache-Control` del well-known pasa de `max-age=86400` a `max-age=300`; procedimiento de rotación documentado en el plan E12 §8.1. No se rota la clave actual ni se configura `WEB_BOT_AUTH_PRIVATE_KEY_PREVIOUS` en producción ahora.                                                                                                                                                                                  | `src/modules/webbotauth/service.ts`, `src/modules/shared/env.ts`, `src/modules/webbotauth/routes.ts`, `test/webbotauth.test.ts`, plan E12. |
| AUD-05 — logs WBA con `target_url` completo   | **Corregido en `master` (pendiente de deploy manual).** `webbotauth.signed` y `webbotauth.sign_failed` registran solo `target_host` (host, sin path ni query string).                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | `src/modules/webbotauth/routes.ts`, `test/webbotauth-api.test.ts`.                                                                         |
| AUD-06 — propagación de fallos                | **Corregido en `master` (2026-12-30).** `scripts/audit-local.sh` cuenta fallos por control, sigue ejecutando los 13 pasos y termina con código 1 si alguno falla; test `test/audit-local.test.ts` (2 tests Node en sandbox con shims) cubre éxito y fallo.                                                                                                                                                                                                                                                                                                                                                                                   | `scripts/audit-local.sh`, `test/audit-local.test.ts`, `vitest.a11y.config.ts`.                                                             |
| AUD-07 — cobertura de CI                      | **Corregido en `master` (2026-12-30).** Nuevo job `static-audit` en CI con herramientas fijadas (gitleaks 8.30.1, actionlint 1.7.12, semgrep 1.190.0 vía pipx, madge 8.0.0 vía npx y shellcheck del runner) que ejecuta knip, depcruise, madge, gitleaks, actionlint, shellcheck y Semgrep; `deploy` depende de `checks` y `static-audit` y `bash -n` incluye `scripts/audit-local.sh`. Verificado localmente (`actionlint`, `shellcheck`, `knip`, `prettier`, `eslint`, `typecheck` y `npm run audit:local` 13/13) y en CI: el job `static-audit` pasó en el PR #13 (run `52735891333`).                                                    | `.github/workflows/ci.yml`, `test/audit-local.test.ts`.                                                                                    |
| AUD-08 — endurecimiento de GitHub             | **Corregido en GitHub (2026-12-30).** Activados secret scanning, push protection, Dependabot alerts y security updates; `secret_scanning_non_provider_patterns` y `secret_scanning_validity_checks` siguen `disabled` (el PATCH no los habilita). `master` protegida: PR obligatorio con 0 aprobaciones (cuenta solo-founder), checks `checks` y `static-audit` estrictos, `enforce_admins`, sin force-push ni borrado; environment `production` con revisor obligatorio `albrth647-png` y solo ramas protegidas. Verificado con `gh api`.                                                                                                   | Configuración de GitHub (`gh api repos/albrth647-png/alertlark`).                                                                          |
| AUD-09..18                                    | **AUD-09..14 corregidos en `master` (2026-12-30, bloque B; pendiente de deploy manual):** `security.txt`, `robots.txt`+`sitemap.xml`, allowlist en secreto de Cloudflare `CONNECTORS_BETA_ALLOWLIST`, `/health` mínimo con detalle en `/admin`, gate del agente alineado y recibos/`_cf_KV` documentados. **AUD-15..18 corregidos en `master` (2026-12-30, bloque C; pendiente de deploy manual):** keyring seguro, kill switch de pagos en callback, limpieza de `checkout_url`/`ipn_token` al borrar cuenta y proxy de checkout endurecido. **AUD-19..41 abiertos** (fase 5).                                                              | Secciones 4 y 7.                                                                                                                           |

### 3.6 Fase 4 — pagos y PayGate en sandbox local

**Alcance y método:** revisión estática de `src/modules/billing/{paygate,service,reconcile}.ts`, `src/modules/web/billing.ts`, `src/modules/api/billing.ts`, `paygate-worker/index.ts`, `src/modules/account/{service,data-export}.ts`, `src/modules/web/{admin,legal}.ts`, `test/{billing,paygate-worker,paygate-fixtures}.ts`, `phase5/{p10-legal-fiscal,p11-runbook}.md` y `blueprint/SCHEMA.md`; ejecución de `test/payments-adversarial.test.ts` con `npx vitest run test/payments-adversarial.test.ts` sobre D1 local/miniflare, `Fetcher` mock y par RSA de prueba (`test/paygate-fixtures.ts`). **Sin llamadas a PayGate real, sin pago real (P11), sin `POST/PUT/PATCH/DELETE` contra producción y sin leer secretos.** Resultado original del archivo: **16 tests: 9 en verde y 7 en `it.fails`** que codificaban el comportamiento deseado de AUD-15..18; tras el bloque C (2026-12-30, pendiente de deploy manual) los 7 `it.fails` son tests normales y los 16 están en verde. Con este archivo, la suite completa quedó en **54 archivos / 497 tests de Workers (490 passed + 7 expected fail)** y 3/25 Node; `npm run lint`, `npm run format:check`, `npm run typecheck` y los dry-runs de ambos Workers pasaron en verde.

**Tabla 3.6.1 — Callback, activación, aislamiento y PII**

| Prueba / control                                          | Esperado                                                                                                                                                                                                       | Observado                                                                                                                                         | Evidencia                                     |
| --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| Firma y canonicalización                                  | Firma RSA sobre URL registrada + query exacta; query reordenada, parámetro extra, key id con formato inválido o firma inválida sobre orden desconocida → 403 sin escrituras ni audit                           | 403; orden `pending`, `tx_hash` NULL y audit sin cambios                                                                                          | F4-PAY-01                                     |
| Key id reservado (`__proto__`, `constructor`, `toString`) | 403 fail-closed                                                                                                                                                                                                | Corregido (bloque C): 403 fail-closed con key id reservado; sin escrituras                                                                        | F4-PAY-09 y F4-PAY-10 en verde; **AUD-15**    |
| Matriz de callback                                        | 60 % exacto (`11.40`/`19.00`), 6 decimales y espacios → 200; por debajo del 60 % (`11.399999`), `1e2`, negativo, `+`, 7 decimales o 13 dígitos → 422; tx corta/address distinta → 400; mayúsculas normalizadas | Coincide; `tx_hash` en minúsculas, orden `paid` y usuario `starter` solo en pagos aceptados                                                       | F4-PAY-02 (13 casos) y BILL-04 (idempotencia) |
| Cuenta borrada                                            | Callback válido no debe activar una cuenta eliminada                                                                                                                                                           | 409; orden `pending`, `tx_hash` NULL, usuario `free` y `deleted_at` mantenido                                                                     | F4-PAY-03                                     |
| Kill switch `PAYMENTS_ENABLED=false`                      | El runbook promete desactivar checkout y activación de planes; el callback no debe activar                                                                                                                     | Corregido (bloque C): el checkout se oculta/bloquea, `reconcilePendingOrders` se omite y un callback firmado válido recibe **503 sin escrituras** | F4-PAY-11 en verde; **AUD-16**                |
| Plan/precio/CSRF/aislamiento                              | `plan=enterprise` → 400; monto/parámetros extra ignorados; `plan=pro&plan=starter` usa el primero; `Origin` ajeno o `Sec-Fetch-Site: cross-site` → 403; usuario B no ve órdenes de A                           | Coincide; sin cabeceras de navegador el POST devuelve 303 (clientes no navegador; auth/CSRF de API aparte)                                        | F4-PAY-04                                     |
| Logs y audit sin PII                                      | Logs de aplicación sin email, tx hash, order id ni cookie; metadata de audit sin email                                                                                                                         | Coincide en los flujos probados                                                                                                                   | F4-PAY-05                                     |
| Borrado de cuenta y retención de órdenes                  | `/privacy` promete eliminar datos personales en ≤30 días conservando órdenes mínimas sin datos de tarjeta; `checkout_url` no debe retener email                                                                | Corregido (bloque C): `users.email` pasa a NULL y `orders.checkout_url`/`ipn_token` se limpian; las órdenes se retienen 3–7 años sin email        | F4-PAY-12 en verde; **AUD-17**                |
| Reconciliación de respaldo                                | Solo órdenes `pending` con antigüedad mínima (2 min), máximo 8 intentos y espaciado de 10 min; prueba `paid` inválida rechazada y auditada                                                                     | 10 ticks → 8 llamadas, queda `pending`/`reconcile_attempts=8`; `unsupported_coin` → `order.status_rejected` auditado, 0 activadas                 | F4-PAY-06                                     |
| Validación de respuesta de checkout                       | JSON roto, address inválida o inyección `&domain=evil` en address → 502 `paygate_error`; `ipn_token` inválido → null; URL con checkout domain configurado y `domain` forzado                                   | Coincide                                                                                                                                          | F4-PAY-07                                     |

**Nota de negocio:** el umbral de liquidación con tarjeta del 60 % y la conservación de Pro al comprar Starter están documentados en `blueprint/MEMORY.md`, `blueprint/PRD.md` y `/terms`; se registran como riesgo de negocio aceptado, no como bug.

**Tabla 3.6.2 — Worker proxy `alertlark-paygate`**

| Prueba / control          | Esperado                                                                                                                                                             | Observado                                                                                                                                                                                     | Evidencia                                  |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| Normalización de `domain` | Eliminar `domain` en cualquier variante y añadir solo el dominio de checkout; `/process-payment.php` elimina `domain` sin añadir; `PGTO-IPCountry` con fallback `XX` | Corregido (bloque C): elimina `domain`, variantes de mayúsculas/percent-encoding, duplicados, `domain[]` y `domain%00`; fuerza el checkout domain y `/process-payment.php` queda sin `domain` | F4-PAY-08 y F4-PAY-15 en verde; **AUD-18** |
| Rutas y métodos           | Solo páginas/métodos necesarios del checkout hospedado                                                                                                               | Corregido (bloque C): permitlist `/pay.php` y `/process-payment.php` con GET/HEAD; el resto devuelve 404/405 sin reenviar                                                                     | F4-PAY-13 en verde; **AUD-18**             |
| Cabeceras reenviadas      | No reenviar credenciales del cliente                                                                                                                                 | Corregido (bloque C): elimina `cookie`, `authorization`, `x-forwarded-*` y cabeceras hop-by-hop; también retira `Set-Cookie` de las respuestas                                                | F4-PAY-14 en verde; **AUD-18**             |
| CORS, caché y errores     | Sin CORS comodín innecesario; `no-store` también en redirecciones; errores upstream ocultos                                                                          | Corregido (bloque C): 4xx/5xx se ocultan como 404/502; respuestas 2xx/3xx con `Cache-Control: no-store` y sin `Access-Control-Allow-Origin: *`                                                | F4-PAY-16 en verde; **AUD-18**             |

**PCI DSS / SAQ A y límites de verificación:** por código, AlertLark no renderiza formulario de tarjeta, no embebe iframe/scripts de PayGate en `/app/billing` (CSP `default-src 'self'`), enlaza al checkout con `target="_blank"` y el esquema no tiene columnas de PAN/CVV/vencimiento. Sin embargo, el checkout se sirve a través del proxy bajo dominio de AlertLark (`alertlark-paygate.relvidra.workers.dev`) y el proxy reenvía cualquier método/cuerpo, incluido `/process-payment.php`. **Si el formulario real de PayGate hace POST a una URL relativa bajo el dominio del proxy, los datos de tarjeta transitarían por el Worker de AlertLark**, lo que podría cambiar el alcance de SAQ A a SAQ A-EP/SAQ D. No se inspeccionó el HTML/acción real de PayGate en esta pasada offline; debe confirmarse con PayGate y asesor PCI antes de asumir SAQ A. P10 (legal/fiscal) y P11 (pago real) siguen abiertos; tampoco se verificó el dashboard de PayGate, su configuración de firma/rotación ni el pago real, ni la aplicabilidad de SAQ A contra el proveedor.

### 3.7 Fase 5 — workstreams especializados (conectores/MCP, agente/bóveda/Tauri/Android, WBA, privacidad/legal y accesibilidad)

**Alcance y método:** revisión estática dirigida de `src/modules/web/{connections,legal}.ts`, `src/modules/connectors/{service,registry,oauth-config,mcp-oauth,oauth,adapters,source-config,conditions,crypto}.ts`, `src/modules/connectors/providers/{custom_api,custom_oauth}.ts`, `src/modules/agent/{approvals,jobs,ntfy,vault-backup,cascade,routes,snapshots}.ts`, `src/modules/account/{service,data-export}.ts`, `src/modules/webbotauth/{signing,routes}.ts`, `src/app.ts`, `agent-app/vault-core/src/vault.rs`, `agent-app/src-tauri/{tauri.conf.json,src/lib.rs,src/keychain.rs,capabilities/default.json}`, `agent-app/ui/{index.html,styles.css,app.js}` y `agent-app/mobile/{index.html,styles.css,mobile.js}`; revisión de `docs/specs/alertlark-number-matching-spec.md`, `docs/qa/agent-app-wcag-2-2-aa.md` y tests existentes; ejecución de `test/audit-phase5-adversarial.test.ts` sobre D1 local/miniflare con mocks de `fetch`/B2 y claves de prueba; `cargo test --offline` en `agent-app/vault-core`; cálculo estático de ratios de contraste de los colores CSS de la app del agente. **Sin dispositivo real, Tauri/Android real, dominio propio, pago real, lectura de secretos ni `POST/PUT/PATCH/DELETE` contra producción; no se modificó código de producto.** Los tests `it.fails` documentan el comportamiento seguro deseado y deben convertirse en tests normales al corregir cada hallazgo.

**Tabla 3.7.1 — Resultados por workstream**

| Workstream                                                            | Observado / evidencia                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Hallazgos                                                              |
| --------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Borrado de cuenta, exportación y legal                                | `deleteAccount` conserva filas de `connections`/`oauth_connection_states` (y usage) y no borra objetos B2 de backups de bóveda; `deleteAgentDataForUser` elimina metadata pero no objetos B2; `/privacy` y `/terms` omiten conectores, agente, Backblaze B2 y ntfy; la exportación incluye conectores/usage pero omite todas las colecciones del agente                                                                                                                                                                                                                                                                                                                                            | AUD-19, AUD-20                                                         |
| Conectores OAuth y tokens                                             | `consumeOAuthState` devuelve la fila aunque el `UPDATE` condicional cambie 0 filas; Shopify acepta `shop=evil.example` en start y falla en callback sin `shop`; `connection_id` de otro proveedor se acepta y sobrescribe tokens; refresh sella con versión antigua, no actualiza `token_key_version` y reactiva una conexión revocada; allowlists vacías y provider `fake`/desconocido permiten todo; revoke web ignora allowlist; `custom_api`/`custom_oauth` permiten métodos de escritura y override de `Authorization`; regex `(a\|aa)+$` y `((a+))+$` se evalúan; alta manual de proveedor OAuth como `api_key`                                                                              | AUD-21, AUD-22, AUD-24, AUD-25, AUD-26, AUD-27, AUD-28, AUD-29, AUD-38 |
| MCP (apagado en producción)                                           | Discovery OAuth de MCP llama a `http://169.254.169.254` sin `validatePublicUrl`, `redirect:'manual'` ni `signal`; callback crea la conexión con `config_json = NULL` (sin `server_url`); `validateMcpAudience(null, ...)` devuelve `true` y `extractTokenAudience` decodifica JWT sin verificar firma                                                                                                                                                                                                                                                                                                                                                                                              | AUD-23, AUD-36 (precondición: habilitar MCP)                           |
| Agente, bóveda, ntfy y number matching (`AGENT_READER_ENABLED=false`) | Metadata de bóveda acepta `backup_ref` ajeno y `kdf_params` fuera de rango; upload de backup acepta cualquier objeto JSON; ntfy acepta topic débil de 16 `a`, devuelve `consentAt` nuevo sin persistirlo y envía sin timeout; `completeAgentJob` funciona sin lease y sobre jobs `paused`, y acepta `is_baseline`/`captured_at` del cliente; lease expirado fija el job al dispositivo anterior y `releaseAgentJobLease` acepta leases expirados; `normalizeApprovalCode(' 123456 ')` devuelve `null` y la verificación no liga dispositivo/dirección; Rust: vectores NIST/RFC 9106 en verde, DEK zeroize, pero sin AAD en wrap/payload, zeroize incompleto de KEK/plaintext y versión no validada | AUD-30, AUD-31, AUD-32, AUD-33, AUD-34, AUD-39                         |
| WBA / RFC 9421                                                        | Cualquier API key ordinaria firma cualquier URL HTTPS con identidad del operador; `verifySignature` ignora `Signature-Agent` del header, acepta `alg="none"`/`tag="anything"` y ventana arbitraria; `signRequest` solo cubre `@authority` y `signature-agent` (no path/método/query/body)                                                                                                                                                                                                                                                                                                                                                                                                          | AUD-35                                                                 |
| Tauri/Android/updater                                                 | CSP restrictiva y capability `core:default`; Android etiquetado experimental con límites FGS y checksum; `tauri.conf.json` mantiene `pubkey` placeholder (documentado como inyección fuera de repo), `createUpdaterArtifacts=true` y endpoint `/agent-updater/...` inexistente en `src/app.ts`; no se pudo compilar Tauri real offline                                                                                                                                                                                                                                                                                                                                                             | AUD-40                                                                 |
| Accesibilidad WCAG 2.2 AA                                             | Texto con ratios altos (calculados 8.06–16.62 en claro y 8.87–16.62 en oscuro), foco visible, skip link, targets 44 px, reduced motion; pero borde de input `--border` da 1.77:1 (claro) y 2.30:1 (oscuro) <3:1 para 1.4.11; axe en jsdom desactiva `color-contrast` y la auditoría manual/real sigue pendiente                                                                                                                                                                                                                                                                                                                                                                                    | AUD-41                                                                 |
| Controles positivos (AUD-37)                                          | `parseKeyringFromEnv` recupera la clave v1; `getOAuthConfig('notion', ...)` con client id; `revokeConnection` limpia tokens, pasa a `revoked` y desactiva monitores dependientes; pruebas Rust de vectores criptográficos y round-trip; well-known WBA solo público; CSP/capabilities mínimas                                                                                                                                                                                                                                                                                                                                                                                                      | §5                                                                     |

**Resultado del archivo F5:** **51 tests: 29 en verde y 22 en `it.fails`** (archivo en verde; un `it.fails` fallará si se corrige el bug y obligará a actualizar la prueba). `cargo test --offline` en `agent-app/vault-core`: **6 passed, 0 failed, 1 ignored** (`calibration_probe`, calibración pendiente). Los 13 pasos de `npm run audit:local`/suite completa se reejecutaron tras F5 (ver §5). Los `it.fails` **no** son controles cumplidos.

**No verificado / bloqueos explícitos:** dispositivo real/Android/Tauri build y firma/updater; integración Web Bot Auth con jobs del agente y dominio propio (WB-5); pago real/P11 y PCI SAQ A contra PayGate real; calibración Argon2id/cuota de jobs/1-10-100 dispositivos; revisión humana con lector de pantalla/zoom/alto contraste y contraste real en navegador/Tauri (P12). MCP y agente están apagados en producción (`CONNECTORS_PROVIDERS` no incluye `mcp`; `AGENT_READER_ENABLED=false`), por lo que los hallazgos MCP/agente son precondicionales a su activación; los de conectores OAuth aplican a la beta cerrada actual (solo fundador).

## 4. Hallazgos priorizados

### AUD-01 — Alto — Auto-deploy a producción sin aprobación; despliegue real durante la auditoría

**Estado (2026-12-30):** corregido en CI y publicado (`fac15f9`, AUD-01 de §3.5); auto-deploy eliminado, deploy manual y versiones actuales aceptadas sin rollback. Run de push `52674833580` verificado en verde sin job `deploy`; rama `master` y environment `production` protegidos el 2026-12-30 (AUD-08).

**Evidencia:**

- `.github/workflows/ci.yml` tiene el job `deploy` con `if: github.event_name == 'push' && github.ref == 'refs/heads/master'`, `needs: checks`, `environment: production`; el environment no tiene reglas de protección y `master` no tiene protección de rama.
- Al pushear el commit de documentación `d93acd2` (2026-12-30T02:32Z) se disparó el run `52663622991`, que ejecutó backup D1, `wrangler deploy` principal, `wrangler deploy` de PayGate y smoke test.
- El Worker principal quedó en la versión `db75140d-8f84-42bc-bfbf-765514eed814` a las `02:34:07Z` y PayGate en `45f2cbdc-52dd-4e47-aa3d-2e9d3ea0054b` a las `02:34:12Z`.
- El commit `7c03d2c` (cambios de código en playbooks/radar/fetch, `2026-12-30T02:16:42Z`) es ancestro de `d93acd2`, por lo que **esos cambios de código pasaron a producción** con el push de formato. Antes de esto, la versión principal desplegada era `2f7c7c2f` (`2026-12-29T23:10:51Z`).
- No se hizo rollback ni cambio manual posterior. `/health` siguió respondiendo 200 después del despliegue. `AGENTS.md` y la aclaración de estado aún citan las versiones anteriores.

**Impacto:** cualquier push a `master` (incluido un cambio solo de documentación o un commit accidental) despliega código a producción sin revisión ni aprobación humana; se pierde la separación cambio/aprobación/despliegue y se crean backups D1 adicionales en cada deploy. En esta sesión ocurrió un cambio no autorizado de producción por este mecanismo.

**Recomendación:** añadir reglas de protección al environment `production` (revisores obligatorios y branch policy), proteger `master`, y separar el deploy de los pushes de documentación (por ejemplo `workflow_dispatch` o etiqueta manual tras aprobación). Documentar el procedimiento de rollback y verificar que el backup pre-deploy sea accesible sin publicarlo.

### AUD-02 — Alto — Backups D1 completos subidos como artefactos en repositorio público

**Estado (2026-12-30):** contención completada (17 artefactos borrados) y CI migrado a B2 privado con secrets configurados y sonda verificada (§3.5). Quedan revisión de lifecycle/rotación B2; el endurecimiento del repositorio se aplicó en AUD-08.

**Evidencia:**

- Repo público `albrth647-png/alertlark`; workflow `d1-backup` (schedule/domingo y `workflow_dispatch`) y job `deploy` exportan la base completa con `wrangler d1 export alertlark-db --remote` y suben el `.sql` con `actions/upload-artifact` (retención 30 días).
- API pública de GitHub lista **17 artefactos no expirados**: 16 `d1-pre-deploy-*` y 1 `d1-backup-*`, 77.940 bytes totales; el más reciente es `d1-pre-deploy-52663622991` (`2026-12-30T02:34:03Z`).
- La descarga anónima del artefacto devolvió 401; con token del propietario devolvió 302. No se descargó el contenido. En un repo público, el modelo de permisos de GitHub concede lectura a cualquier cuenta autenticada; conviene tratarlo como exposición pública potencial hasta verificar la política de artefactos para usuarios externos.
- La D1 contiene datos personales y de facturación: 1 usuario, 6 sesiones y 2 órdenes (aunque hoy no hay monitores, eventos ni reportes).

**Impacto:** exposición potencial de datos personales/facturación y de todo el esquema; riesgo RGPD/confidencialidad. Aunque el volumen actual es pequeño, el mecanismo escala con la beta y los backups semanales.

**Recomendación:** borrar los artefactos existentes; dejar de subir dumps SQL a `upload-artifact`; moverlos a almacenamiento privado (R2/B2/otro bucket con acceso restringido) o hacer el repo privado; reducir retención y añadir cifrado/gestión de acceso; verificar si hubo descargas no autorizadas (si GitHub lo permite) y documentar el tratamiento.

### AUD-03 — Alto — `POST /api/v1/web-bot-auth/sign` es un oráculo de firma sin autenticación

**Estado (2026-12-30):** corregido en `master` con flag + API key obligatoria (§3.5); pendiente de deploy manual. La autorización por job y el rate limit específico siguen pendientes.

**Evidencia:**

- `src/app.ts:257` monta `app.post('/api/v1/web-bot-auth/sign', handleWebBotAuthSignApi)` sin middleware `requireApiKey`/sesión/CSRF.
- `test/webbotauth-api.test.ts:83` (`WB4-05`) espera 200 y cabeceras firmadas con un `POST` sin credenciales para `https://example.com/page`.
- `WEB_BOT_AUTH_ENABLED=true`; el well-known público confirma que el Worker tiene clave activa. El código desplegado incluye la ruta.

**Impacto:** cualquiera puede obtener firmas RFC 9421 válidas con la identidad `Signature-Agent` de AlertLark para cualquier URL HTTPS, sin autorización por job, sin rate limit específico y sin vínculo con `agent_keys`. Es abusable como oráculo de firma y contradice el modelo Opción A (clave del operador para jobs autorizados). No se probó con un POST real en producción para mantener el modo solo lectura, pero el riesgo es directo por código y test.

**Recomendación:** deshabilitar la ruta pública hasta tener integración con jobs, o exigir API key + autorización por job + rate limiting + auditoría; añadir restricciones de destino si aplica.

### AUD-04 — Medio — Rotación de clave WBA incompleta y caché del well-known de 24 h

**Estado (2026-12-30):** corregido en `master` y documentado con procedimiento de rotación (§3.5); pendiente de deploy manual. No se rota la clave actual.

**Evidencia:** `src/modules/webbotauth/service.ts` devuelve `null` en `importPrivateKey(env, false)`; `getWebBotAuthJwks` solo publica la clave actual aunque exista `WEB_BOT_AUTH_KEY_ID_PREVIOUS`; producción no tiene `WEB_BOT_AUTH_KEY_ID_PREVIOUS` configurado; el well-known se sirve con `Cache-Control: public, max-age=86400`.

**Impacto:** una rotación planificada de la clave Ed25519 deja de funcionar o invalida firmas en clientes con caché de 24 h; no hay transición con doble clave publicada.

**Recomendación:** implementar importación de clave privada anterior y publicación temporal de ambas claves; acortar caché o versionar el well-known durante rotaciones; documentar y probar el procedimiento de rotación antes de usarlo.

### AUD-05 — Medio — Logs de WBA registran `target_url` completo

**Estado (2026-12-30):** corregido en `master` para registrar solo `target_host` (§3.5); pendiente de deploy manual.

**Evidencia:** `src/modules/webbotauth/routes.ts` registra `target_url: targetUrl` en `webbotauth.signed` y `webbotauth.sign_failed`.

**Impacto:** las URLs objetivo pueden incluir tokens, parámetros de negocio o datos personales; quedan en logs de Cloudflare sin minimización.

**Recomendación:** registrar solo origen/host, ruta normalizada o hash; nunca query string; revisar retención y acceso a logs.

### AUD-06 — Medio — `scripts/audit-local.sh` no propaga fallos

**Estado (2026-12-30):** corregido en `master` (§3.5); `run()` cuenta fallos y `finish()` devuelve 1 si alguno falló; test `test/audit-local.test.ts` (2 tests Node) en verde.

**Evidencia:** `run()` ejecuta `"$@"`, guarda `status`, imprime `exit=$status` y hace `return 0` siempre; el script no acumula errores ni termina con código distinto de 0 si un control falla.

**Impacto:** falsos verdes en automatización local/CI si alguien confía en el código de salida; el log sí contiene `exit=N`, pero el comando global devuelve 0.

**Recomendación:** devolver el estado real y acumular fallos entre pasos; añadir prueba del script o ejecutarlo en CI con verificación explícita de códigos.

### AUD-07 — Medio — Cobertura de CI inferior a `audit:local`

**Estado (2026-12-30):** corregido en `master` (§3.5) con el job `static-audit`; verificado en el run `52735891333` del PR #13 (checks y static-audit en verde; d1-backup y deploy omitidos en PR).

**Evidencia:** CI ejecuta lint, format, typecheck, tests, `npm audit --omit=dev --audit-level=high`, sintaxis de scripts y dry-runs; no ejecuta knip, dependency-cruiser, madge, gitleaks, actionlint, shellcheck ni Semgrep.

**Impacto:** regresiones de dependencias circulares, código muerto, fugas de secretos o análisis estático pueden pasar el gate de CI aunque `audit:local` las detecte localmente.

**Recomendación:** incorporar al workflow al menos gitleaks, shellcheck, actionlint, knip y Semgrep (con `--metrics=off --disable-version-check`), o documentar el riesgo residual y ejecutar `audit:local` como gate pre-push.

### AUD-08 — Medio — Endurecimiento del repositorio público desactivado

**Estado (2026-12-30):** corregido en GitHub (§3.5): secret scanning, push protection, Dependabot alerts/security updates, protección de `master` y del environment `production`; `secret_scanning_non_provider_patterns` y `secret_scanning_validity_checks` siguen `disabled`.

**Evidencia:** configuración de GitHub: secret scanning, push protection, non-provider patterns, validity checks y Dependabot security updates en `disabled`; sin protección de rama.

**Impacto:** si se introduce un secreto o dependencia vulnerable, no hay detección/bloqueo automático; combinado con AUD-01 aumenta el riesgo de cambio no revisado.

**Recomendación:** activar secret scanning y push protection, Dependabot alerts/security updates y protección de rama; revisar permisos de Actions y mantener las acciones fijadas por SHA (ya están fijadas).

### AUD-09 — Bajo — Falta `/.well-known/security.txt`

**Estado:** Corregido en `master` (2026-12-30, bloque B; pendiente de deploy manual): `GET /.well-known/security.txt` sirve `Contact`, `Expires`, `Canonical` y `Preferred-Languages`; test en `test/web-hygiene.test.ts`.

**Evidencia:** `GET /.well-known/security.txt` devuelve 404; no hay ruta estática equivalente en `src/`.

**Impacto:** no hay canal formal de divulgación de vulnerabilidades (RFC 9116); señal de madurez baja para auditores y clientes.

**Recomendación:** publicar `security.txt` con `Contact` (por ejemplo `mailto:sopothlark@gmail.com`), `Expires`, `Canonical` y `Policy` cuando exista; enlazarlo desde la web si aplica.

### AUD-10 — Bajo — `robots.txt` sin directivas propias ni `Sitemap`

**Estado:** Corregido en `master` (2026-12-30, bloque B; pendiente de deploy manual): `GET /robots.txt` con `Disallow` para `/app`, `/admin` y `/api` más `Sitemap`; `GET /sitemap.xml` con páginas públicas; test en `test/web-hygiene.test.ts`.

**Evidencia:** `/robots.txt` devuelve solo comentarios de `content-signal` de Cloudflare, sin `User-agent`, `Disallow` ni `Sitemap`.

**Impacto:** rastreadores no reciben guía explícita sobre `/app`, `/admin`, `/api` o rutas privadas; no es un control de acceso, pero mejora la higiene de indexación.

**Recomendación:** servir un `robots.txt` de la aplicación con directivas y `Sitemap` si se publica uno; opcional para el MVP.

### AUD-11 — Bajo — UUID de la cuenta fundadora en configuración pública

**Estado:** Corregido en `master` y Cloudflare (2026-12-30, bloque B): allowlist movida al secreto `CONNECTORS_BETA_ALLOWLIST`; `wrangler.toml` ya no publica el UUID; `CONNECTORS_BETA_USER_IDS` queda como nombre legacy local; tests en `test/config-hygiene.test.ts` y `test/connectors-registry.test.ts`.

**Evidencia:** `wrangler.toml` (repo público) incluye `CONNECTORS_BETA_USER_IDS = "usr_0669e96f-2e81-4bab-a8cf-b94a601fd089"`.

**Impacto:** no es un secreto, pero asocia públicamente la beta al identificador de la cuenta fundadora y facilita reconocimiento. El correo de soporte también es público y es intencional.

**Recomendación:** valorar mover la allowlist a variable/secret de entorno o aceptar el riesgo documentado; no usar identificadores como control de seguridad por sí solos.

### AUD-12 — Bajo — `/health` expone detalles internos del Cron

**Estado:** Corregido en `master` (2026-12-30, bloque B; pendiente de deploy manual): `/health` público devuelve solo `{ ok, app, db }`; el detalle de Cron queda en `/admin` y logs; runbook, SLO y `scripts/worker-rollback.sh` actualizados.

**Evidencia:** `/health` devuelve `cron.last_tick_at`, `last_success_at`, `age_seconds`, `consecutive_failures`, `last_error` y `stale_after_seconds`. `cronErrorLabel` solo guarda el nombre de la clase de error truncado a 80 caracteres (no stack ni mensaje), por lo que el riesgo actual es bajo.

**Impacto:** información de reconocimiento sobre la operación interna; el campo `last_error` podría filtrar nombres de clases en fallos futuros.

**Recomendación:** mantener un `/health` público mínimo y mover el detalle de Cron a un endpoint autenticado/admin, o aceptar y documentar el riesgo.

### AUD-13 — Informativa/Bajo — Inconsistencia documental en gate del agente

**Estado:** Alineado en `master` (2026-12-30, bloque B): orden seguro `requireApiKey` → 401 sin API key, 404 con API key válida y flag apagado; tests y documentación alineados (sin cambiar middleware).

**Evidencia:** con `AGENT_READER_ENABLED=false`, `GET /api/v1/agent/jobs` sin credenciales devuelve **401** (porque `requireApiKey` se ejecuta antes de `requireAgentReader`), mientras que la documentación indica que las rutas del agente devuelven 404 con el flag apagado. Con credenciales válidas el gate debería devolver 404.

**Impacto:** no es un problema de seguridad (negar por autenticación primero es correcto); es una discrepancia de contrato/documentación.

**Recomendación:** alinear tests/documentación con el orden real de middlewares o mover el gate de flag antes de auth si se quiere el 404 uniforme.

### AUD-14 — Informativa — Recibos sin clave configurada y tabla interna remota

**Estado:** Documentado en `docs/ops/status-clarification-2026-12-30.md` (2026-12-30, bloque B): `_cf_KV` es tabla interna de Cloudflare (no viene de migraciones) y `/keys/receipts.json` devuelve `{"keys":[]}` porque `RECEIPT_PRIVATE_KEY` no está configurada.

**Evidencia:** `/keys/receipts.json` devuelve `{"keys":[]}` porque no hay `RECEIPT_PRIVATE_KEY` configurada; D1 remoto tiene `_cf_KV`, tabla interna de Cloudflare que no existe en la D1 local y no procede de migraciones. Las 22 migraciones están aplicadas y no hay pendientes.

**Impacto:** ninguno inmediato; `_cf_KV` no es deriva de esquema y `/keys/receipts.json` es coherente con no tener firma de recibos activa.

**Recomendación:** documentar ambos en el inventario operativo para evitar falsos positivos en próximas auditorías.

### AUD-15 — Bajo — Key id reservado (`__proto__`) provoca un 500 no manejado en el callback

**Estado:** corregido en `master` el 2026-12-30 (bloque C, pendiente de deploy manual); `F4-PAY-10` convertido a test normal. Remediación: keyring con `Object.create(null)`, comprobación `hasOwnProperty`/`typeof === 'string'` y rechazo de key ids reservados en configuración y verificación (403).

**Evidencia:**

- `src/modules/billing/paygate.ts` construye `publicKeys` como objeto plano en `getPayGateConfig` y `verifyPayGateSignatureWithKeyring` resuelve `const pem = publicKeys[normalizedId]`; el regex `/^[A-Za-z0-9._-]{1,32}$/` admite `__proto__`, `constructor` y `toString`.
- Con `x-paygate-key-id: __proto__` (o `constructor`/`toString`), `pem` es una propiedad heredada de `Object.prototype` (truthy, no string) y `pemToDer` lanza `TypeError`; `src/app.ts` lo captura en `onError`, registra `http.unhandled_error` y devuelve **500** en lugar del 403 fail-closed documentado.
- `F4-PAY-09` verifica en verde que no hay bypass de autenticación ni escrituras de orden/plan/audit; `F4-PAY-10` (entonces `it.fails`, hoy test normal en verde) codifica el 403 esperado.

**Impacto:** no se observó bypass de firma ni activación fraudulenta; el atacante solo consigue respuestas 500 y ruido en logs de error en un endpoint público. Es una desviación del contrato fail-closed y una fragilidad de implementación que puede enmascarar otros fallos.

**Recomendación:** usar `Map`, `Object.create(null)` o `Object.hasOwn(publicKeys, normalizedId)` con comprobación `typeof pem === 'string'`; rechazar key ids reservados también en configuración; convertir `F4-PAY-10` a test normal al corregir.

### AUD-16 — Medio — `PAYMENTS_ENABLED=false` no bloquea la activación por callback firmado

**Estado:** corregido en `master` el 2026-12-30 (bloque C, pendiente de deploy manual); `F4-PAY-11` convertido a test normal. Remediación: `handlePayGateCallback` comprueba `paymentsEnabled` tras validar la firma y devuelve 503 con `no-store` sin escrituras; runbook actualizado (`phase5/p11-runbook.md`).

**Evidencia:**

- `src/modules/web/billing.ts` comprueba `paymentsEnabled(c.env.PAYMENTS_ENABLED)` en `handleBillingPage` y `handleCreateOrder`, pero `handlePayGateCallback` no lo comprueba: con configuración PayGate válida y firma RSA válida, devuelve 200 y llama a `applyPayGateCallback`.
- `src/modules/checker/index.ts` solo obtiene `getPayGateConfig` cuando `paymentsEnabled(env.PAYMENTS_ENABLED)` es true, por lo que con el flag apagado se omite la reconciliación; el callback sigue activando/extendiendo planes.
- `phase5/p11-runbook.md` define el flag como “Desactiva checkout y activación de planes”.
- `F4-PAY-11` (entonces `it.fails`, hoy test normal en verde): con `PAYMENTS_ENABLED=false` y callback firmado válido, la respuesta era 200, la orden pasaba a `paid` y el usuario a `starter`.

**Impacto:** el kill switch operativo de pagos no cumple su función principal ante un incidente (abuso, error de precio, problema del proveedor): los callbacks válidos de PayGate siguen activando o extendiendo planes. No es un bypass directo para un atacante sin la clave RSA de PayGate, y en producción el flag está en `true`; el riesgo se materializa al usarlo como control de incidentes.

**Recomendación:** comprobar `paymentsEnabled` en `handlePayGateCallback` antes de aplicar el callback (403/503 sin escrituras, con `no-store`) o separar explícitamente flags de checkout y activación si se quiere permitir pagos ya iniciados; alinear runbook, pruebas y reconciliación. Mientras no se corrija, el runbook advierte que el flag no detiene callbacks firmados.

### AUD-17 — Medio — El email del comprador permanece en `orders.checkout_url` tras borrar la cuenta

**Estado:** corregido en `master` el 2026-12-30 (bloque C, pendiente de deploy manual); `F4-PAY-12` convertido a test normal. Remediación: `deleteAccount` limpia `checkout_url` e `ipn_token` de las órdenes del usuario y conserva los campos contables mínimos; no se ejecutó backfill de las órdenes existentes en producción (requiere backup y aprobación explícita).

**Evidencia:**

- `createPayGateCheckout` construye la URL `.../pay.php?...&email=${encodeURIComponent(email)}&...` y `createOrder` la guarda en `orders.checkout_url`.
- `src/modules/account/service.ts` (`deleteAccount`) anonimiza `users` (`email = NULL`, `github_login = 'deleted-user'`), revoca sesiones/API keys y borra monitores, reportes, snapshots y esperas, pero no modifica `orders`; el test existente `SET-*` confirma que la orden permanece `pending`.
- `blueprint/SCHEMA.md` y `/privacy` retienen `orders` al menos 3 años (objetivo 7) sin datos de tarjeta; `/privacy` promete eliminar datos personales en ≤30 días conservando solo órdenes y audit mínimos. `purgeExpiredData` no limpia `orders`.
- `F4-PAY-12` (entonces `it.fails`, hoy test normal en verde): tras `deleteAccount`, `checkout_url` conservaba `email=<email>`; las dos órdenes existentes en producción no se tocaron en esta auditoría ni en el bloque C (no se hizo backfill).

**Impacto:** un dato personal (email) queda almacenado durante años después del borrado de cuenta, en contradicción con la política de privacidad y la minimización; también puede persistir en backups D1. No es visible públicamente tras el borrado (la cuenta eliminada no inicia sesión y el admin es de solo lectura), pero afecta derechos de supresión y coherencia legal (P10).

**Recomendación:** al borrar la cuenta, limpiar o redactar `checkout_url` (por ejemplo `NULL` o URL sin `email`) y valorar limpiar `ipn_token` de órdenes pendientes, conservando los campos contables mínimos (`id`, plan, monto, proveedor, `provider_order_id`, `tx_hash`, fechas). Alinear `/privacy`/`SCHEMA.md`; si se aprueba, backfill puntual de órdenes existentes con backup previo.

### AUD-18 — Medio — Proxy de checkout sin allowlist, reenvía credenciales, CORS comodín y filtro de `domain` incompleto

**Estado:** corregido en `master` el 2026-12-30 (bloque C, pendiente de deploy manual); `F4-PAY-13`..`F4-PAY-16` convertidos a tests normales. Remediación: allowlist `/pay.php` y `/process-payment.php` con GET/HEAD (404/405 para el resto), eliminación de `cookie`/`authorization`/`x-forwarded-*`/hop-by-hop y `Set-Cookie` en respuestas, sin `Access-Control-Allow-Origin: *`, normalización de `domain` (mayúsculas, percent-encoding, duplicados, `[]`, `%00`) y `no-store` en 2xx/3xx.

**Evidencia (`paygate-worker/index.ts`):**

- `forwardedPath = targetBase + incoming.pathname` reenvía cualquier ruta, y `handlePayGateProxy` reenvía cualquier método y body; una sonda con `POST /control/wallet.php` llegó al upstream simulado. El host destino es fijo (`PAYGATE_API_ENDPOINT`), no se observó escape a otro host/SSRF.
- Copia todas las cabeceras de la petición salvo `host`: `cookie` y `authorization` del cliente se reenvían al upstream; las respuestas `Set-Cookie` también pasan.
- En respuestas 2xx añade `Access-Control-Allow-Origin: *` y `Cache-Control: no-store`; los 4xx/5xx se ocultan como 404/502, pero los 3xx se devuelven tal cual sin `no-store` ni ACAO.
- `encodeRawQuery` solo elimina la clave cuyo nombre decodificado es exactamente `domain` (case-insensitive); `domain%5B%5D` (`domain[]`) y `domain%00` no se eliminan y llegan al upstream. El efecto real en PayGate no se verificó sin red/P11.
- `F4-PAY-13`..`F4-PAY-16` (entonces `it.fails`, hoy tests normales en verde) documentan allowlist, eliminación de credenciales, variantes malformadas y CORS/caché. Los comportamientos seguros de `domain` exacto/case/percent-encoded y `/process-payment.php` están cubiertos en verde por `F4-PAY-08`.

**Impacto:** el Worker público actúa como relay no autenticado hacia cualquier ruta del endpoint de PayGate (incluidas rutas de control no destinadas al navegador), reenvía cookies/credenciales del cliente a un tercero, permite lectura de respuestas proxeadas desde cualquier origen por CORS comodín y deja pasar variantes de `domain` capaces de confundir la normalización. No se confirmó impacto directo sobre cuentas/órdenes de AlertLark; el riesgo es de abuso del proxy, fuga de cabeceras y endurecimiento incompleto.

**Recomendación:** allowlist explícita de rutas y métodos del checkout hospedado (empezando por `/pay.php` y `/process-payment.php` según el flujo real verificado), rechazar el resto; eliminar `cookie`, `authorization`, `x-forwarded-*` y cabeceras hop-by-hop antes de reenviar; retirar el ACAO comodín o restringirlo al origen exacto si realmente se necesita; rechazar/normalizar variantes malformadas de `domain` sin romper la query cruda válida; añadir `no-store` a 3xx y sanear `Set-Cookie`/`Location`. Verificar el flujo real de PayGate y el alcance PCI (ver §3.6).

### AUD-19 — Medio — Borrado de cuenta incompleto para conectores y backups de bóveda en B2

**Estado:** abierto (Fase 5, 2026-12-30); sin remediación aplicada.

**Evidencia:**

- `deleteAccount` (`src/modules/account/service.ts`) anonimiza `users`, revoca sesiones/API keys, borra monitores/reportes y filas `agent_*`, y elimina objetos B2 referenciados por `agent_snapshots.structured_ref` cuando recibe `env`; no borra `connections`, `oauth_connection_states` ni `connector_usage_daily`, y no enumera ni elimina los objetos `agent-vault-backups/<user>/<device>/<backup>.json` referenciados por `agent_vault_metadata.backup_ref`.
- `deleteAgentDataForUser` (`src/modules/agent/cascade.ts`) borra las filas D1 del agente y los objetos `structured_ref`, pero no borra los backups de bóveda (el test observa 0 llamadas `DELETE` a B2).
- `test/audit-phase5-adversarial.test.ts` (AUD-19): dos pruebas observadas en verde y un `it.fails` que codifica la purga deseada de filas de conectores/estado/usage y `DELETE` a `agent-vault-backups`.

**Impacto:** tras el borrado de cuenta permanecen tokens cifrados de terceros, estados OAuth y objetos cifrados de bóveda en B2; contradice la promesa de purga de `/privacy` y amplía la retención de secretos más allá de la vida de la cuenta. Los tokens están cifrados con el keyring, pero un compromiso futuro de la clave permitiría recuperarlos; el impacto es de privacidad, minimización y retención.

**Recomendación:** ampliar `deleteAccount`/`deleteAgentDataForUser` para borrar las tablas de conectores del usuario (respetando FKs/orden y auditando), listar/borrar por prefijo los objetos `agent-vault-backups/<user>/` (paginado, reintentos y fallo observable sin bloquear el borrado) y actualizar los tests/observabilidad; convertir el `it.fails` en test normal.

### AUD-20 — Medio — Páginas legales y exportación de datos no cubren conectores, agente, B2 ni ntfy

**Estado:** abierto (Fase 5, 2026-12-30); sin remediación aplicada; revisión legal P10 pendiente.

**Evidencia:**

- `renderPrivacyPage`/`renderTermsPage` (`src/modules/web/legal.ts`) no mencionan conectores, la app del agente, Backblaze B2 ni ntfy como tratamiento/subencargado; el test observado comprueba la ausencia de `backblaze`, `ntfy` y `connector` en `/privacy` y de `backblaze`/`connector` en `/terms`.
- `buildDataExport` (`src/modules/account/data-export.ts`) incluye `connections` y `connector_usage_daily`, pero omite todas las colecciones del agente (`agent_devices`, `agent_jobs`, `agent_snapshots`, `agent_vault_metadata`, `agent_approvals`, `agent_ntfy_settings`, `agent_push_subscriptions`).
- `test/audit-phase5-adversarial.test.ts` (AUD-20): dos pruebas observadas y dos `it.fails` (divulgación legal y exportación de dispositivos/jobs/snapshots).

**Impacto:** la política de privacidad y los términos describen un tratamiento menor que el real (tokens de conectores, datos del agente, backups cifrados en B2, notificaciones ntfy), y la exportación no permite ejercer el derecho de acceso/portabilidad sobre los datos del agente. Es una brecha de transparencia y RGPD (P10), no una fuga directa.

**Recomendación:** consensuar con la revisión legal P10 el inventario de datos, finalidades, retención, subencargados (Cloudflare, GitHub, PayGate, Backblaze B2, ntfy) y transferencias; actualizar `/privacy` y `/terms`; añadir a la exportación las colecciones del agente y probar el derecho de acceso/borrado de extremo a extremo (`it.fails` → tests normales).

### AUD-21 — Bajo — Carrera de un solo uso en `consumeOAuthState` (TOCTOU)

**Estado:** abierto (Fase 5, 2026-12-30); sin remediación aplicada.

**Evidencia:**

- `consumeOAuthState` (`src/modules/connectors/service.ts`) hace `SELECT` de la fila, comprueba `used_at`/`expires_at`, ejecuta `UPDATE ... SET used_at = ? WHERE state_hash = ? AND used_at IS NULL` y devuelve la fila sin comprobar `meta.changes`.
- El test observado inyecta un D1 falso cuyo `UPDATE` cambia 0 filas y aun así devuelve la fila; `it.fails` `AUD-21 desired` espera rechazo cuando la actualización condicional pierde la carrera.

**Impacto:** en una carrera muy estrecha, dos callbacks concurrentes con el mismo `state` podrían superar la comprobación de un solo uso. Mitigaciones actuales: PKCE, código de autorización de un solo uso en el proveedor y estado con expiración; no se demostró canje doble ni escalada de privilegios. Es una desviación del invariante de estado de un solo uso.

**Recomendación:** exigir `meta.changes === 1` (o usar `UPDATE ... RETURNING` / transacción) antes de devolver la fila; si pierde la carrera devolver `null`/error y auditar. Convertir el `it.fails` en test normal.

### AUD-22 — Medio — OAuth de Shopify acepta un host arbitrario y el callback sin `shop` falla

**Estado:** abierto (Fase 5, 2026-12-30); sin remediación aplicada.

**Evidencia:**

- `handleStartConnectionWeb` (`src/modules/web/connections.ts`) pasa `shop` del formulario a `getOAuthConfig(provider, c.env, shop)` sin validar el dominio `.myshopify.com`; con `shop=evil.example` responde 302 hacia el host indicado con `client_id`, `redirect_uri` y `state` (test observado).
- El callback sin `shop` llama a `getOAuthConfig` sin el parámetro de tienda y devuelve 303 `provider_not_configured` (test observado), por lo que el flujo Shopify no completa la configuración si el callback no reconstruye la tienda desde el estado/consulta.
- No hay un `it.fails` específico para AUD-22 en F5; los dos tests observados documentan el comportamiento actual.

**Impacto:** redirección abierta a un host arbitrario en un flujo OAuth autenticado (phishing y posible fuga de `state`/`client_id` al host malicioso) y flujo legítimo de Shopify roto sin `shop` en callback. No se demostró canje de código contra AlertLark por un tercero.

**Recomendación:** validar `shop` con el mismo regex de `source_config` (`^[a-z0-9][a-z0-9-]*\.myshopify\.com$`) antes de construir la URL; guardar la tienda validada en el estado OAuth (`server_url`/config) y usarla en el callback; rechazar hosts no permitidos y añadir tests de start/callback.

### AUD-23 — Alto (precondición: habilitar MCP) — Discovery OAuth MCP con SSRF y peticiones sin límites; callback sin `server_url`

**Estado:** abierto (Fase 5, 2026-12-30); sin remediación aplicada. **MCP está apagado en la beta actual** (`CONNECTORS_PROVIDERS` no lo incluye y `providerEnabled` lo desactiva por defecto); el hallazgo es precondicional a su habilitación.

**Evidencia:**

- `fetchJson`/`discoverProtectedResource`/`discoverAuthorizationServer` (`src/modules/connectors/mcp-oauth.ts`) llaman al `fetcher` con `GET` y `Accept: application/json` sin `validatePublicUrl`, sin `redirect: 'manual'`, sin `AbortSignal`/timeout y sin límite de tamaño/respuesta; el descubrimiento puede devolver `authorization_servers`/endpoints privados (`http://169.254.169.254` en el test observado) y el flujo los sigue.
- El callback MCP crea la conexión con `config_json = NULL` y no persiste `server_url`, aunque el estado lo contiene; el adaptador no puede resolver el endpoint MCP.
- `test/audit-phase5-adversarial.test.ts` (AUD-23): dos pruebas observadas (discovery a URL privada y callback sin `config_json`) y un `it.fails` que espera rechazo SSRF y peticiones acotadas.

**Impacto:** al habilitar MCP, SSRF hacia metadata/red interna desde el Worker, agotamiento de recursos por respuestas colgadas/grandes y conexiones MCP inutilizables por falta de `server_url`. Con MCP apagado no es explotable desde producción.

**Recomendación:** validar con `validatePublicUrl` toda URL de discovery/autorización/token/revocación (incluidas redirecciones manuales y DNS/rebinding), imponer timeout `AbortController`, límites de tamaño y número de saltos, guardar `server_url` validado en `config_json` y cubrir todo con tests; convertir el `it.fails` en normal al habilitar MCP.

### AUD-24 — Medio — `connection_id` de otro proveedor aceptado en start/callback

**Estado:** abierto (Fase 5, 2026-12-30); sin remediación aplicada.

**Evidencia:**

- `handleStartConnectionWeb` guarda `connection_id` del formulario en el estado OAuth sin comprobar que la conexión pertenezca al usuario y al mismo proveedor; el test observado inicia Stripe con `connection_id` de una conexión de otro proveedor.
- El callback sobrescribe tokens/configuración de esa conexión de otro proveedor y, si el objetivo no existe, redirige con éxito ignorándolo (dos tests observados). Los `it.fails` `AUD-24 desired` esperan rechazo en start y callback, y error visible si falta el objetivo.

**Impacto:** corrupción de integridad entre proveedores (una conexión Notion puede recibir tokens de Stripe, etc.) y mensajes de éxito engañosos; requiere sesión del propio usuario y códigos OAuth legítimos del proveedor, por lo que no se observó acceso entre usuarios.

**Recomendación:** validar propiedad y `provider` de `connection_id` al crear el estado y al consumirlo; rechazar cruce de proveedor, devolver error si el objetivo no existe y actualizar solo conexiones del proveedor correcto. Convertir los `it.fails` en tests normales.

### AUD-25 — Medio — Refresh sella con versión de clave antigua y reactiva conexiones revocadas

**Estado:** abierto (Fase 5, 2026-12-30); sin remediación aplicada.

**Evidencia:**

- `updateConnectionTokens` (`src/modules/connectors/service.ts`) usa `existing.token_key_version` para `sealSecret` y el `UPDATE` no modifica `token_key_version`; el refresh de `getValidAccessToken` pasa por esta función, por lo que tras rotar el keyring los tokens renovados siguen sellados con la versión anterior.
- El mismo `UPDATE` fija `status = ?` (el refresh envía `'active'`) y `revoked_at = NULL` sin impedir actualizar una conexión revocada; los tests observados confirman el sellado con versión antigua y la reactivación de una conexión `revoked` con token nuevo. Los dos `it.fails` `AUD-25 desired` esperan versión actual y rechazo de conexiones revocadas.

**Impacto:** la rotación de claves de conectores no se completa para tokens renovados (riesgo de indisponibilidad al retirar la versión vieja) y una conexión revocada puede volver a `active` con credenciales nuevas si llega un refresh/callback, contradiciendo la revocación.

**Recomendación:** sellar con la versión vigente del keyring, persistir `token_key_version`, rechazar actualizaciones sobre conexiones `revoked` (o exigir reautorización explícita) y no limpiar `revoked_at` en refresh; añadir tests de rotación v1→v2 y de revocación. Convertir los `it.fails` en tests normales.

### AUD-26 — Medio — Allowlists vacías y proveedor `fake`/IDs desconocidos fallan abiertos

**Estado:** abierto (Fase 5, 2026-12-30); sin remediación aplicada. La configuración actual de producción tiene allowlists no vacías, por lo que `fake` no está habilitado hoy; el riesgo es de configuración por defecto y defensa en profundidad.

**Evidencia:**

- `connectorsBetaAllowed` y `agentReaderBetaAllowed` devuelven `true` si la allowlist está vacía; `providerAllowedByAllowlist` también devuelve `true` con lista vacía.
- `providerEnabled` devuelve `true` para cualquier ID desconocido mientras `CONNECTORS_ENABLED=true` y la allowlist esté vacía (salvo el apagado explícito de MCP/WebMCP); `PROVIDERS` incluye `fake` (`authType: 'api_key'`). El test observado confirma allowlists vacías y `providerEnabled('fake') === true`; el `it.fails` `AUD-26 desired` espera fallo cerrado para conectores y agente.

**Impacto:** un entorno o despliegue al que le falte la variable de allowlist habilita todos los usuarios/proveedores y acepta IDs arbitrarios (incluido `fake`), ampliando la superficie de la beta cerrada; en producción actual las allowlists están definidas, pero el valor por defecto no es seguro.

**Recomendación:** fallo cerrado con allowlist vacía (si se quiere “todos”, usar un valor explícito `*`), validar que el proveedor exista en el registro y retirar `fake` del catálogo de producción o aislarlo tras un flag de test; añadir tests de configuración vacía/desconocida. Convertir el `it.fails` en test normal.

### AUD-27 — Bajo — Revoke web ignora la allowlist beta y `providerEnabled`

**Estado:** abierto (Fase 5, 2026-12-30); sin remediación aplicada.

**Evidencia:**

- `handleRevokeConnectionWeb` (`src/modules/web/connections.ts`) exige sesión y llama a `revokeConnection` pero no comprueba `connectorsBetaAllowed` ni `providerEnabled(provider)`; el test observado revoca una conexión de un usuario fuera de la allowlist. En cambio, el endpoint/API directo `revokeConnection` limpia tokens y desactiva monitores dependientes (control positivo AUD-37).

**Impacto:** un usuario retirado de la allowlist beta conserva la capacidad de revocar sus propias conexiones; no permite crear ni leer datos y el efecto es destructivo solo sobre su propia cuenta, por lo que el impacto es bajo; es una inconsistencia de gate.

**Recomendación:** decidir si revocar debe estar siempre permitido (documentarlo) o aplicar el mismo gate beta/proveedor en la ruta web; como mínimo comprobar `providerEnabled` de forma coherente y añadir test.

### AUD-28 — Medio — `custom_api` permite escritura y ambos adaptadores custom permiten override de `Authorization`

**Estado:** abierto (Fase 5, 2026-12-30); sin remediación aplicada.

**Evidencia:**

- `customApiAdapter.getSnapshot` (`src/modules/connectors/providers/custom_api.ts`) toma `method` de `config`, envía `body` si no es `GET` y copia `config.headers`; solo añade `Authorization: Bearer <token>` si no existe una cabecera `authorization`, por lo que el config puede sustituirla. El test observado envía `DELETE` con body/headers y confirma que `validateSourceConfig('custom_api', ... method: DELETE)` no lanza.
- `customOauthAdapter.getSnapshot` (`src/modules/connectors/providers/custom_oauth.ts`) fija primero `Authorization: Bearer <token>` y luego copia `config.headers`, de modo que un `Authorization` del config sobrescribe el token almacenado (cubierto también en el `it.fails` `AUD-28 desired`).
- El `it.fails` espera rechazo de métodos de escritura y de override de `Authorization` en ambos adaptadores.

**Impacto:** se rompe la garantía de conectores solo lectura (una comprobación de monitor puede ejecutar `DELETE`/escrituras en la API del cliente) y el config puede sustituir la credencial que el Worker debería imponer; el `source_config` lo controla el dueño del monitor, por lo que no se observó escalada entre usuarios, pero sí riesgo de efectos destructivos, confusión de auditoría y contrato incumplido.

**Recomendación:** permitir solo `GET`/`HEAD`, rechazar `body` y cabeceras sensibles (`authorization`, `cookie`, `host`, hop-by-hop) en config, establecer siempre la cabecera de autorización desde el token del Worker después de las cabeceras de config y validar el método en `validateSourceConfig`; tests para `custom_api` y `custom_oauth`. Convertir el `it.fails` en test normal.

### AUD-29 — Medio — `isReDoSSafe` deja pasar cuantificadores anidados/alternancia (ReDoS)

**Estado:** abierto (Fase 5, 2026-12-30); sin remediación aplicada.

**Evidencia:**

- `isReDoSSafe` (`src/modules/connectors/conditions.ts`) solo rechaza el patrón de un grupo con cuantificador seguido de cuantificador y `(...|...)*`; los patrones `(a|aa)+$` y `((a+))+$` pasan la heurística y se evalúan con `RegExp.test` (test observado `triggered: true`).
- El `it.fails` `AUD-29 desired` espera que ambos patrones se rechacen/no se evalúen. El límite de entrada es 10.000 caracteres, pero el backtracking costoso puede agotar CPU del Worker.

**Impacto:** un usuario autenticado con permiso para crear reglas/condiciones puede provocar consumo de CPU y timeouts en el Worker (DoS de la instancia/cola), afectando a otros trabajos según concurrencia; no hay ejecución de código ni fuga de datos.

**Recomendación:** sustituir la heurística por un validador conservador (rechazar cualquier alternancia dentro de grupos cuantificados, grupos anidados con cuantificadores, superlativos y cuantificadores anidados) o usar un motor lineal tipo RE2; añadir pruebas de estrés con patrones maliciosos y medir tiempo; convertir el `it.fails` en test normal.

### AUD-30 — Medio — Metadata de bóveda sin validar `backup_ref`/KDF y backup sin esquema de envelope

**Estado:** abierto (Fase 5, 2026-12-30); sin remediación aplicada.

**Evidencia:**

- `handleAgentVaultMetadataApi` (`src/modules/agent/routes.ts`) valida `backup_ref` solo por regex de caracteres y lo guarda; acepta `agent-vault-backups/usr_other/dev_other/backup.json` de otro usuario y `kdf_params` con valores arbitrarios (`memory_kib: 999999999`, `iterations: 0`, `parallelism: 0`, `version: 99`), sin rangos ni verificación de propiedad. El test observado obtiene 201; el `it.fails` espera 400.
- `uploadAgentVaultBackup` (`src/modules/agent/vault-backup.ts`) solo comprueba JSON objeto y tamaño ≤512 KB; acepta `{"not":"an-envelope"}` como backup válido (test observado); el `it.fails` espera validación de la forma del envelope cifrado.

**Impacto:** un dispositivo/usuario puede apuntar metadata a un objeto B2 ajeno (ambigüedad de propiedad y riesgo en futuras lecturas/borrados), fijar parámetros KDF que consuman memoria excesiva al desbloquear en el cliente y almacenar backups que no son envelopes válidos. El Worker no ve secretos en claro y no se encontró ruta GET de descarga; el impacto es integridad/disponibilidad y claridad de tenencia.

**Recomendación:** derivar `backup_ref` en servidor a partir del usuario/dispositivo/backup autorizado o validar el prefijo `agent-vault-backups/<userId>/`, limitar `kdf_params` a rangos/documento de `vault-core` (memoria, iteraciones, paralelismo, versión) y validar el esquema del envelope (version, salt/nonce/hex, wrapped DEK keychain/recovery, payload, tamaños) al subir; tests con `it.fails` convertidos.

### AUD-31 — Bajo — ntfy acepta topics débiles, no devuelve el `consentAt` persistido y envía sin timeout

**Estado:** abierto (Fase 5, 2026-12-30); sin remediación aplicada.

**Evidencia:**

- `isValidNtfyTopic` (`src/modules/agent/ntfy.ts`) solo comprueba longitud 16–64 y alfabeto; acepta `aaaaaaaaaaaaaaaa` aunque el generador use 24 bytes aleatorios. El test observado lo guarda con `enabled: true`; el `it.fails` espera rechazo.
- `saveNtfySettings` usa `COALESCE(agent_ntfy_settings.consent_at, excluded.consent_at)` en D1 pero devuelve `consentAt: now`; tras guardar con 1000 y luego 2000, la base conserva 1000 y la función devuelve 2000 (test observado).
- `sendNtfyNotice` hace `fetcher(...)` sin `signal`/timeout (el test observado confirma `signal` indefinido; el `it.fails` añade la expectativa de señal definida).

**Impacto:** un topic adivinable permite a terceros suscribirse a avisos genéricos (sin PII ni contenido de página, según el diseño); el `consentAt` inconsistente dificulta auditoría/consentimiento; la ausencia de timeout puede retener peticiones del Worker.

**Recomendación:** exigir topics generados con alta entropía (prefijo `alertlark-` + base64url de 24 bytes o comprobar diversidad mínima), devolver el `consent_at` leído de D1/RETURNING, y añadir `AbortController` con timeout y límite de respuesta a `sendNtfyNotice`; tests.

### AUD-32 — Medio — `completeAgentJob` funciona sin lease, sobre jobs `paused` y acepta baseline/captured_at del cliente

**Estado:** abierto (Fase 5, 2026-12-30); sin remediación aplicada. **`AGENT_READER_ENABLED=false` en producción**, por lo que es precondicional a la activación del agente.

**Evidencia:**

- `completeAgentJob` (`src/modules/agent/jobs.ts`) solo valida el lease si `input.leaseId` está presente; sin lease acepta completar el job. Además solo rechaza `done`/`failed`, no `paused`.
- El snapshot usa `isBaseline: input.isBaseline === true` y `capturedAt: input.capturedAt ?? now` del cliente; el test observado completa sin lease, con `deviceId: dev_attacker`, y guarda `is_baseline = 1, captured_at = 1`; también completa un job `paused`. Dos `it.fails` esperan lease activo, rechazo de `paused` y baseline/captured_at derivados del servidor.

**Impacto:** al activar el agente, una API key del usuario podría cerrar jobs sin lease, forzar un baseline falso o fechas arbitrarias y manipular la retención (el baseline activo no se purga), afectando la integridad de snapshots y Evidence Reports derivados.

**Recomendación:** exigir lease activo no expirado del mismo dispositivo para completar (o un flujo explícito distinto), rechazar jobs `paused`/no leasables, calcular `is_baseline` en servidor (primer snapshot o regla de baseline) y usar el reloj del servidor para `captured_at`; tests convertidos.

### AUD-33 — Bajo — Lease expirado fija el job al dispositivo anterior y `release` acepta leases expirados

**Estado:** abierto (Fase 5, 2026-12-30); sin remediación aplicada. Precondicional a `AGENT_READER_ENABLED=true`.

**Evidencia:**

- `leaseAgentJob` rechaza con `job_assigned_other_device` si `job.device_id` existe y difiere del solicitante, sin comprobar si el lease asociado expiró; tras expirar, otro dispositivo no puede re-leasear el job (test observado). El `it.fails` espera re-lease correcto tras expiración.
- `releaseAgentJobLease` selecciona el lease sin `expires_at > now`, por lo que acepta un lease expirado y devuelve el job a `pending` (test observado); el `it.fails` espera `false` y estado intacto.

**Impacto:** jobs atascados asignados a un dispositivo que ya no está activo (disponibilidad del agente) y mutaciones de estado sobre leases caducados; sin impacto de confidencialidad.

**Recomendación:** considerar expirado un lease para liberar la asignación y permitir re-lease atómico a otro dispositivo; condicionar `release` a `expires_at > now`, limpiar `device_id`/estado de forma coherente y cubrir con tests. Convertir los `it.fails` en normales.

### AUD-34 — Medio — Number matching: espacios no normalizados y verificación sin vínculo de dispositivo/dirección

**Estado:** abierto (Fase 5, 2026-12-30); sin remediación aplicada. Precondicional a `AGENT_READER_ENABLED=true`.

**Evidencia:**

- `normalizeApprovalCode` (`src/modules/agent/approvals.ts`) aplica `/^\d+$/` antes de `trim()`, por lo que `' 123456 '` devuelve `null` (test observado); el `it.fails` espera `'123456'`.
- `createAgentApproval` guarda `device_id` y `direction`, pero `VerifyAgentApprovalInput`/`verifyAgentApproval` no reciben ni validan dispositivo/dirección y el `UPDATE` final solo condiciona `used_at IS NULL AND expires_at > ?` (no revalida `attempts < max_attempts` ni el binding). La spec E10 exige código ligado a `job_id`, `user_id` y `device_id`; el test `E10-01` existente cubre límite secuencial de 5 intentos, rate limits 10/10 min, TTL 5 min y single-use.
- `it.fails` `AUD-34 desired` espera `trim` y rechazo con dispositivo/dirección incorrectos, aceptación con los correctos.

**Impacto:** fricción para códigos con espacios y, al activar el agente, posibilidad de consumir una aprobación desde un contexto de dispositivo/dirección no previsto o de que una carrera concurrente supere el tope de intentos (el UPDATE no incluye `attempts < max_attempts`). Mitigado por TTL, rate limit y single-use; no se observó bypass completo en pruebas secuenciales.

**Recomendación:** normalizar con `trim()` antes del regex, incluir `deviceId` y `direction` en la verificación y en el `SELECT`/`UPDATE` condicional con `attempts < max_attempts`, y actualizar la spec/API si el endpoint debe recibirlos; pruebas de contexto incorrecto y concurrencia. Convertir el `it.fails` en normal.

### AUD-35 — Alto — Web Bot Auth: cualquier API key firma cualquier URL y la verificación ignora `Signature-Agent`, `alg`/`tag` y ventana

**Estado:** abierto (Fase 5, 2026-12-30); sin remediación aplicada. **En producción sigue desplegado el código anterior a AUD-03** (oráculo sin autenticación) hasta el deploy manual; este hallazgo describe `master` ya con `requireApiKey`.

**Evidencia:**

- `POST /api/v1/web-bot-auth/sign` (`src/app.ts`, `src/modules/webbotauth/routes.ts`) exige API key pero no autoriza operador, job, dominio destino ni propósito; el test observado con una API key ordinaria firma `https://victim.example/private?token=abc` y obtiene 200. El `it.fails` espera 403 sin autorización de operador/job.
- `signRequest` (`src/modules/webbotauth/signing.ts`) solo cubre `@authority` y `signature-agent`; no firma método, path, query ni body, por lo que esas partes pueden alterarse sin romper la firma. El `it.fails` espera al menos `@path` o `@target-uri`.
- `verifySignature` construye la base con `signatureAgentUrl` recibido como argumento, no con `headers['Signature-Agent']`: un header `Signature-Agent` alterado a `https://evil.example` sigue verificando `true` (test observado; el `it.fails` espera `false`). Acepta `alg="none"` y `tag="anything"` si la firma criptográfica es válida, y una ventana de 1 h (el test observado verifica a los 30 min con `expires=created+3600`; el `it.fails` espera rechazo fuera de ventana y de parámetros no permitidos).
- El `it.fails` cubre además la expectativa de rechazo de firma no autorizada.

**Impacto:** en `master`, cualquier cliente con una API key de AlertLark puede obtener firmas con la identidad del operador para URLs arbitrarias (suplantación ante sitios que confíen en el directorio WBA), y las firmas no ligan path/query/método; la verificación es demasiado laxa para confiar en `Signature-Agent`/parámetros. No se encontró integración de autorización por job todavía (WB-5/integración pendiente). Es un bloqueo para usar WBA con el agente; no desplegar la ruta de firma con acceso general sin corregir.

**Recomendación:** autorizar la firma por operador/job/dominio permitido (con `agent_keys`/capability por job, rate limit y auditoría), incluir componentes RFC 9421 suficientes (`@method`, `@path`, `@query`/`@target-uri`, body digest si aplica), verificar estrictamente `alg="ed25519"`, `tag="web-bot-auth"`, `keyid` contra el JWKS, `Signature-Agent` del header y ventana corta con protección de replay; pruebas de manipulación de path/query/método, header, alg/tag/ventana y clave rotada. Convertir el `it.fails` en normal.

### AUD-36 — Medio (precondición: habilitar MCP) — Audiencia MCP fail-open y JWT decodificado sin verificar firma

**Estado:** abierto (Fase 5, 2026-12-30); sin remediación aplicada. Precondicional a habilitar MCP (`CONNECTORS_MCP_ENABLED`/allowlist), hoy apagado.

**Evidencia:**

- `validateMcpAudience(null, 'https://mcp.example/mcp')` y `undefined` devuelven `true` (fail-open) en `src/modules/connectors/mcp-oauth.ts`; el test observado lo confirma y el `it.fails` espera `false`.
- `extractTokenAudience` decodifica el payload del JWT en base64url sin verificar la firma (test observado con `alg: "none"` devuelve `null` para payload sin `aud`; un token con `aud` falsificado sería aceptado).

**Impacto:** al habilitar MCP, un token sin `aud` o con `aud` manipulado podría superar la comprobación de audiencia del recurso; el adaptador solo comprueba `aud` si existe. El riesgo se materializa al activar MCP, no en la beta actual.

**Recomendación:** fallo cerrado si falta `aud` o el token no puede validarse, verificar firma/`iss`/`exp`/`nbf`/`aud` contra el emisor descubierto/JWKS o introspección, rechazar `alg: none` y tokens opacos no verificables; tests.

### AUD-37 — Informativa — Controles positivos verificados en Fase 5 (no es un hallazgo)

**Estado:** informativo.

- `parseKeyringFromEnv` recupera la clave v1 y `getOAuthConfig('notion', ...)` devuelve configuración con client id; `revokeConnection` limpia tokens (`access_token_enc`/`refresh_token_enc`/`client_secret_enc`), marca `revoked` y desactiva monitores dependientes (tests observados de AUD-37).
- `agent-app/vault-core`: `cargo test --offline` deja **6 pruebas en verde, 0 fallidas y 1 ignorada** (`calibration_probe`): vectores NIST/RFC 9106, round-trip AES-256-GCM/Argon2id y recovery; DEK zeroize tras uso.
- `tauri.conf.json` tiene CSP explícita restrictiva y capabilities mínimas (`core:default`); el well-known WBA público expone solo clave pública `verify`; la UI/Android está etiquetada experimental y sin promesa de vigilancia continua.

### AUD-38 — Informativa/Bajo — Alta manual de proveedores OAuth como `api_key` (decisión de producto pendiente)

**Estado:** abierto como decisión de producto (Fase 5, 2026-12-30); no confirmado como vulnerabilidad; sin remediación aplicada.

**Evidencia:** `handleCreateConnectionWeb` (`src/modules/web/connections.ts`) fuerza `authType: 'api_key'` para cualquier proveedor que no sea `custom_api`/`custom_oauth`, incluidos OAuth como Notion; el formulario muestra “Access token (optional for OAuth providers)”. El test observado crea una conexión `notion` con token pegado y obtiene `auth_type = api_key`, `status = active` sin configurar `CONNECTOR_NOTION_CLIENT_ID`.

**Impacto/decisión:** permite usar el token manual como alternativa a OAuth (sin client IDs/secretos), útil para beta, pero puede confundir el estado de autorización, saltarse scopes OAuth y ampliar la superficie si no es intencional. No se observó escalada; el token lo aporta el propio usuario.

**Recomendación:** confirmar si es un modo soportado; si no, restringir el alta manual a proveedores `api_key`/`custom_*` y mostrar OAuth solo con su flujo; si se mantiene, documentarlo y ajustar etiqueta/auth_type/adaptadores y pruebas.

### AUD-39 — Medio — Endurecimiento criptográfico pendiente en `vault-core` (AAD, zeroize y versión)

**Estado:** abierto (Fase 5, 2026-12-30); sin remediación aplicada. Revisión estática + `cargo test --offline`; no se modificó el código Rust.

**Evidencia (`agent-app/vault-core/src/vault.rs`):**

- AES-256-GCM con nonce aleatorio de 12 bytes, Argon2id v0x13, recovery code de 20 bytes/160 bits en hex, passphrase mínima de 12 caracteres y DEK zeroize tras uso; vectores y round-trip en verde.
- No se usa AAD en `wrap_key`/`unwrap_key` ni en `encrypt_payload`/`decrypt_payload`, y `derive_recovery_kek` llama a Argon2 con `associated_data = None`: `version`, `salt`, `kdf_params`, propósito (keychain/recovery/payload) y contexto del vault no quedan autenticados; `VaultEnvelope.version` no se valida en `unlock_*`/`seal_*`.
- El `Vec<u8>` plano de `unwrap_key`/`decrypt_payload` no se zeroiza y las KEK (keychain/recovery) no se zeroizan tras derivar/usar; solo se zeroiza el DEK y el password de recuperación.

**Impacto:** manipulación/misbinding de campos del envelope (por ejemplo cambiar versión/salt/KDF o mezclar wrapped DEK/payload entre contextos) no se detecta por AES-GCM, y material clave puede permanecer en memoria del proceso. El riesgo es local/offline en la app de escritorio, no una exposición remota. La calibración Argon2id sigue pendiente (`calibration_probe` ignorada).

**Recomendación:** usar AAD que ligue versión, propósito, usuario/dispositivo/vault y parámetros; validar `version` al desbloquear/sellar; zeroizar plaintexts y KEKs con `Zeroizing`/`zeroize`; añadir pruebas de tamper de versión/AAD y documentar la calibración.

### AUD-40 — Medio — Updater Tauri sin endpoint de manifiesto en el Worker y pubkey fuera del repo (no verificable offline)

**Estado:** abierto / no verificable offline (Fase 5, 2026-12-30); sin cambios en Tauri.

**Evidencia:**

- `agent-app/src-tauri/tauri.conf.json` declara `updater.pubkey = "REPLACE_WITH_OUT_OF_REPO_UPDATER_PUBLIC_KEY"`, `createUpdaterArtifacts: true` y endpoint `https://alertlark.relvidra.workers.dev/agent-updater/{{target}}/{{arch}}/{{current_version}}`; `agent-app/README.md` documenta que el marcador es intencional y que la clave pública/privada real se inyecta y respalda fuera del repo; `test/a11y/agent-app.test.ts` (`E8-05`) espera el marcador.
- No existe ruta `/agent-updater/...` ni handler de manifiesto en `src/app.ts`/`src/` (búsqueda estática), por lo que un cliente con el updater habilitado no puede descargar actualizaciones del endpoint configurado.
- No se compiló la app Tauri real ni se probó el updater firmado en este entorno offline (faltan toolchain/desktop); CSP y capabilities mínimas se revisaron estáticamente.

**Impacto:** la cadena de actualización no está completa: no hay endpoint de manifiesto/artefactos y la verificación de firma no se pudo ejecutar; un build con el placeholder no verificará actualizaciones. No hay evidencia de compromiso ni de clave privada en el repo (correcto).

**Recomendación:** implementar el endpoint de manifiesto firmado (versiones, notas, URL de artefacto, política de versión mínima) con artefactos firmados fuera del repo, o desactivar explícitamente el updater hasta que exista; añadir comprobación de build que falle si queda el placeholder en un release y prueba real de actualización firmada en Windows/macOS/Linux antes de beta.

### AUD-41 — Bajo — Contraste de bordes de UI del agente <3:1 y axe con `color-contrast` desactivado

**Estado:** abierto (Fase 5, 2026-12-30); sin remediación aplicada; revisión manual/real pendiente (P12).

**Evidencia:**

- Cálculo estático de tokens CSS (`agent-app/ui/styles.css` y `agent-app/mobile/styles.css`, mismos colores): `--border` `#b8c4d0` sobre `--surface` `#ffffff` = **1.77:1** (y 1.65:1 sobre `--bg` `#f5f7fa`); en oscuro `#4a5b6c` sobre `#18222d` = **2.30:1** (2.58:1 sobre `#0f1720`), por debajo de 3:1 para límites de componentes UI (WCAG 2.2 SC 1.4.11) en `section` e `input`.
- Contraste de texto alto: 8.06–16.62:1 en claro y 8.87–16.62:1 en oscuro; foco visible, skip link, objetivos de 44 px y `prefers-reduced-motion` presentes. `test/a11y/agent-app.test.ts` ejecuta axe en jsdom con `color-contrast` desactivado y `docs/qa/agent-app-wcag-2-2-aa.md` ya declara el contraste real y la revisión manual como pendientes.

**Impacto:** incumplimiento de un criterio WCAG 2.2 AA de percepción no textual en la app del agente (bordes de campos/secciones poco visibles); no afecta a seguridad ni a datos, y no se detectaron otros fallos críticos/serios en la revisión estática.

**Recomendación:** ajustar `--border` en claro/oscuro hasta ≥3:1 frente a superficie/fondo, ejecutar contraste real en navegador/Tauri y completar la checklist manual (teclado, zoom 200/400 %, lector de pantalla, alto contraste) en P12; actualizar `docs/qa/agent-app-wcag-2-2-aa.md` con evidencia.

## 5. Controles positivos verificados

- 13/13 pasos de `audit:local` con `exit=0` en la pasada inicial y **reejecutado completo tras Fase 5** (`lint`, `format:check`, `typecheck`, `knip`, `depcruise`, `madge`, `gitleaks`, `actionlint`, `shellcheck`, `semgrep`, tests y dry-runs de ambos Workers; 13/13 `exit=0`); 53/53 archivos y 477/477 tests de Workers en la pasada 1 (tras añadir Fase 4: 54/54 archivos y 497 tests: 490 passed + 7 expected fail; tras añadir Fase 5: **55/55 archivos y 548 tests: 519 passed + 29 expected fail**); 3/3 archivos y 25/25 tests de Node en la pasada 1 (con el bloque A del 2026-12-30: 4/4 archivos y 27/27 tests Node en verde); gitleaks/semgrep sin hallazgos; `lint`, `format:check`, `typecheck` y dry-runs de ambos Workers reejecutados tras Fase 5 con `exit=0`.
- Restore drill local con 39 tablas y 6 hashes críticos coincidentes; migraciones locales y remotas alineadas (0 pendientes).
- Cabeceras de seguridad consistentes en rutas HTML, API, salud, admin y errores; `no-store` en respuestas sensibles; cookies con `HttpOnly; Secure; SameSite`.
- Well-known WBA público solo con clave pública Ed25519 `verify`; sin material privado.
- Rutas privadas y tokens inexistentes devuelven 401/302/404 esperados; reportes 404 con `noindex`.
- Repo sin backups SQL versionados; sin deploy keys ni webhooks; solo colaborador propietario; acciones de CI fijadas por SHA; permisos de token de Actions en `read`.
- Secretos de producción presentes con nombres coherentes (sin leer valores); PayGate solo usa `PAYGATE_API_ENDPOINT` además de su variable pública de checkout.
- `/health` en producción 200 con Cron fresco y 0 fallos consecutivos.
- Fase 4: canonicalización exacta de firma, fail-closed sin escrituras, matriz de callback (incluido umbral 60 % y normalización), rechazo tras borrado de cuenta, aislamiento de órdenes, logs/audit sin email/tx/cookie, reconciliación limitada a 8 intentos y validación de checkout/proxy `domain` exacto cubiertos en verde (`F4-PAY-01..09`). Tras el bloque C (2026-12-30, pendiente de deploy manual), `F4-PAY-10..16` también están en verde como tests normales.
- Fase 5: `test/audit-phase5-adversarial.test.ts` (51 tests: 29 en verde y 22 `it.fails` que documentan AUD-19..36/AUD-39..41; ninguno se cuenta como control cumplido); `cargo test --offline` en `agent-app/vault-core` con 6 pruebas en verde, 0 fallidas y 1 ignorada (`calibration_probe`); controles positivos de keyring/OAuth config/revoke, aislamiento del well-known WBA, CSP/capabilities Tauri y vectores Rust (AUD-37).

## 6. Limitaciones y notas de método

- No se ejecutaron `POST/PUT/PATCH/DELETE` contra producción; la exposición de `POST /api/v1/web-bot-auth/sign` se documenta por código/test/flag y no por una firma real en producción.
- No se descargó el contenido de los artefactos de backup; la afirmación sobre datos se basa en el workflow (`wrangler d1 export`) y no en inspección del SQL.
- La descarga anónima de artifact devolvió 401 y la descarga con token del propietario 302; no se probó con una cuenta de terceros.
- La sonda `GET /auth/github` devolvió 302 y el código de `beginGithubAuth` inserta un estado OAuth efímero en D1; fue una navegación de sonda, sin completar login ni modificar datos de usuario. No se repitió.
- No se inspeccionaron ajustes de WAF, Bot Management, zonas DNS ni facturación de Cloudflare; el alcance fue Workers/D1/secretos mediante comandos de solo lectura.
- No se leyó el contenido de tablas con PII; solo conteos agregados.
- Los archivos de evidencia temporal están en `/tmp/opencode/audit-prod-20261230/` (fuera del repo) y no se versionan. No contienen valores de secretos.
- La pasada original de auditoría solo cambió documentación y no tocó producción. La remediación posterior aprobada el 2026-12-30 (AUD-01..05, §3.5) se preparó en commits sobre `master`; el primer push debe incluir el workflow ya corregido para no disparar un deploy. La remediación WBA no está desplegada en producción hasta que se ejecute un `workflow_dispatch` manual con `deploy=true` desde `master`. El bloque A (AUD-06..08) se ejecutó el 2026-12-30: `npm run audit:local` completo terminó con `exit=0` (13/13 controles, incluido depcruise, madge, gitleaks, semgrep, tests y dry-runs); tests Node 4/27 en verde, `actionlint`, `shellcheck`, `knip`, `prettier`, `eslint` y `typecheck` en verde; el job `static-audit` de CI pasó en el run `52735891333` del PR #13. En GitHub, `secret_scanning_non_provider_patterns` y `secret_scanning_validity_checks` siguen en `disabled` tras el PATCH.
- **Fase 4 solo con mocks locales:** no se llamó a PayGate real, no se usó el sandbox del proveedor (no confirmado), no se ejecutó pago real (P11) ni se inspeccionó su dashboard, su HTML real, la acción del formulario de tarjeta, la configuración de firma/rotación ni sus obligaciones PCI/SAQ A. El efecto real de `domain%5B%5D`/`domain%00` en PayGate y la aplicabilidad de SAQ A al proxy quedan como **no verificados**; no se leyeron secretos ni se hicieron escrituras en producción.
- Los 7 tests que documentaban AUD-15..18 con `it.fails` se convirtieron en tests normales al corregir el bloque C el 2026-12-30 (pendiente de deploy manual); el comportamiento contra PayGate real y el alcance PCI SAQ A siguen sin verificar.
- **Fase 5 solo local/mocks:** la revisión de conectores/MCP, agente/bóveda/Tauri/Android, WBA/RFC 9421, privacidad/legal y accesibilidad se hizo con D1 local, `fetch` simulado y claves de prueba; no se usó dispositivo real, Tauri/Android compilado, dominio propio ni ningún endpoint de producción con escrituras. No se leyeron valores de secretos, no se cambiaron flags ni migraciones y no se tocó código de producto. Los 22 `it.fails` de `test/audit-phase5-adversarial.test.ts` documentan AUD-19..21, AUD-23..26 y AUD-28..36 y **no** son controles cumplidos; el test pasará a fallar cuando se corrija cada hallazgo, momento en que debe convertirse en test normal. AUD-22/27/38 se observaron sin `it.fails`; AUD-39..41 son hallazgos de revisión estática/Rust sin prueba adversarial dinámica.
- **Alcance condicionado por flags:** `AGENT_READER_ENABLED=false` y MCP/WebMCP apagados en producción. Por ello AUD-23 (SSRF en discovery MCP), AUD-30..34 (metadata/backup de bóveda, ntfy, jobs/approvals) y AUD-36 (audiencia MCP fail-open) son **precondiciones a verificar antes de activar** esas superficies; no son explotables hoy desde producción. Los hallazgos de OAuth/custom de conectores (AUD-21/22/24/25/26/27/28/29/38) aplican a la beta cerrada actual (solo fundador) y deben cerrarse antes de ampliarla. AUD-35 describe `master` con `requireApiKey`; producción sigue con el código anterior a AUD-03 hasta el deploy manual y tampoco debe abrirse a más usuarios/agentes sin la autorización por job.
- **No verificable offline:** build/ejecución real de Tauri 2 y del updater firmado, APK/checksum Android, calibración de Argon2id (`calibration_probe` ignorado), dominio propio/Cloudflare Verified Bots (WB-5), contraste real en navegador/Tauri y revisión manual WCAG (P12), revisión legal/fiscal externa (P10) y pago real (P11). `cargo test --offline` en `agent-app/vault-core` dejó 6 pruebas en verde, 0 fallidas y 1 ignorada.

## 7. Próximos pasos sugeridos

1. **AUD-01/AUD-02:** hecho lo aprobado (deploy manual, artefactos borrados, B2 privado y secrets). Rama `master` y environment `production` protegidos el 2026-12-30 (AUD-08); queda revisar lifecycle/rotación de la application key de B2 y los dos ajustes de secret scanning que siguen desactivados.
2. **AUD-03/04/05:** correcciones en `master` con tests; decidir y ejecutar el deploy manual de la remediación WBA cuando se quiera llevar a producción. Mantener pendiente la autorización por job/rate limit y la integración con `agent_keys` antes de usar WBA con el agente (ver AUD-35).
3. AUD-06/07/08 corregidos el 2026-12-30 (bloque A); el job `static-audit` pasó en CI en el run `52735891333` (PR #13).
4. AUD-09..14 corregidos el 2026-12-30 (bloque B): `security.txt`, `robots.txt`+`sitemap.xml`, allowlist en secreto `CONNECTORS_BETA_ALLOWLIST`, `/health` mínimo, gate del agente alineado y recibos/`_cf_KV` documentados.
5. AUD-15..18 corregidos el 2026-12-30 (bloque C, pendiente de deploy manual): keyring seguro con key ids reservados rechazados (403), `PAYMENTS_ENABLED=false` bloquea el callback (503 sin escrituras), borrado de cuenta limpia `checkout_url`/`ipn_token`, proxy con allowlist `/pay.php` y `/process-payment.php`, sin credenciales reenviadas, sin CORS comodín, `domain` normalizado y `no-store` en 3xx; `F4-PAY-10..16` en verde. Queda valorar el backfill de órdenes existentes en producción con backup previo (no ejecutado).
6. **Aprobar y corregir Fase 5 (AUD-19..41):** priorizar AUD-35 (autorización de firma WBA por operador/job/dominio, componentes RFC 9421 completos, verificación de `Signature-Agent`/`alg`/`tag`/ventana/JWKS), AUD-23 y AUD-36 antes de habilitar MCP, y AUD-19/20 (purga de conectores/backups B2 y transparencia/exportación legal) antes de ampliar la beta. Después el resto (OAuth Shopify/state/refresh/custom/ReDoS, bóveda y jobs/approvals, ntfy, vault-core AAD/zeroize/version, updater/endpoint y contraste WCAG). Convertir cada `it.fails` en test normal con su corrección y documentar riesgo residual/aceptación.
7. **P10/P11 y PCI:** confirmar con PayGate/asesor el flujo real de checkout, la acción del formulario de tarjeta, el alcance SAQ A frente al proxy y los requisitos legales/fiscales; ejecutar el pago real de prueba solo con aprobación explícita y coordinación previa, registrando evidencia. P9 mantiene su trigger aprobado.
8. **Fases 6–7:** ejecutar resiliencia/operación (SLO, alerta externa, runbooks/tabletop, rollback/restore real) y retest/cierre del informe solo con autorización explícita. No marcar P9–P13, Argon2id ni accesibilidad manual como cerrados sin evidencia reproducible.

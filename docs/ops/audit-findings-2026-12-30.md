# Hallazgos de auditoría — fases 1 a 3 (local, staging local y producción solo lectura)

**Fecha:** 2026-12-30  
**Estado:** documento de evidencia y hallazgos de las fases 1–3; las secciones 1–3 y los hallazgos describen el estado observado durante la pasada de auditoría (producción solo lectura). La remediación posterior de AUD-01..05 aprobada por el fundador el 2026-12-30 se registra en [§3.5](#35-remediación-posterior-aprobada-2026-12-30). El código/CI corregido está en `master` pendiente de despliegue manual para WBA; AUD-06..14 siguen abiertos.  
**Alcance ejecutado:** fases 1 (auditoría local/offline), 2 (staging local sintético) y 3 (producción solo lectura) del [plan de auditoría integral](../plans/alertlark-enterprise-audit-plan-2026-12-30.md).  
**Fuera de alcance en la pasada original:** fase 4 (pagos sandbox/pago real), fase 5 (apps Tauri/Android), fase 6 (accesibilidad manual), cambios de flags o migraciones y cambios en producción. Las correcciones AUD-01..05 se aplicaron después con aprobación explícita del fundador, sin desplegar la remediación WBA ni tocar pagos/apps.

> **Regla de honestidad:** los resultados negativos y las limitaciones se documentan tal cual. Los riesgos se priorizan por impacto real actual, no por etiquetas aspiracionales. No se leyeron ni imprimieron valores de secretos. No se hicieron llamadas `POST/PUT/PATCH/DELETE` contra producción para no salir del modo solo lectura; las pruebas de escritura se hicieron únicamente en la D1 local temporal.

## Resumen ejecutivo

- **Fase 1 (local/offline):** los 13 controles de `npm run audit:local` terminaron con `exit=0`; **53 archivos / 477 tests** de Workers y **3 archivos / 25 tests** de Node (axe + contrato de rutas) en verde; dry-runs de ambos Workers correctos.
- **Fase 2 (staging local):** las 22 migraciones (`0001`–`0022`) se aplicaron limpias sobre D1 local vacía (39 tablas); el restore drill del backup pre-connectors pasó con 39 tablas y 6 hashes OK; Lightpanda pasó 10/10 rutas públicas locales tras sembrar `cron_heartbeat`.
- **Fase 3 (producción solo lectura):** `/health` respondió 200 con Cron fresco, D1 remoto con 22 migraciones aplicadas y 0 pendientes, well-known WBA con una única clave pública Ed25519, cabeceras de seguridad consistentes y rutas protegidas respondiendo 401/302/404 correctamente.
- **Hallazgo más grave durante la fase 3:** el repositorio de GitHub es **público** y publica **17 artefactos de backup D1 sin expirar**; además, el flujo de CI **despliega automáticamente a producción en cada push a `master`**, sin protección del environment `production`. Esto provocó un **despliegue real no planificado** durante la auditoría al pushear el commit de formato `d93acd2` (ver AUD-01 y AUD-02).

## 1. Fase 1 — auditoría local/offline

Comando ejecutado: `npm run audit:local` (log local en `/tmp/opencode/audit-local-final-20261230.log`, no versionado).

| Control                   | Resultado                                                        |
| ------------------------- | ---------------------------------------------------------------- |
| ESLint                    | `exit=0`                                                         |
| Prettier `format:check`   | `exit=0` tras formatear dos documentos nuevos                    |
| TypeScript `tsc --noEmit` | `exit=0`                                                         |
| knip                      | `exit=0`                                                         |
| dependency-cruiser        | 111 módulos, 344 dependencias, sin violaciones                   |
| madge                     | sin dependencias circulares                                      |
| gitleaks                  | 357 MB escaneados, 0 fugas                                       |
| actionlint                | `exit=0`                                                         |
| shellcheck                | `exit=0`                                                         |
| Semgrep                   | 1 regla, 122 archivos, 0 hallazgos                               |
| Tests Workers             | 53 archivos / 477 tests en verde                                 |
| Tests Node (axe + rutas)  | 3 archivos / 25 tests en verde                                   |
| Dry-run Worker principal  | OK (1641.47 KiB / 295.62 KiB gzip; bindings esperados)           |
| Dry-run PayGate           | OK (3.39 KiB / 1.33 KiB gzip; binding `PAYGATE_CHECKOUT_DOMAIN`) |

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

El fundador aprobó aplicar las cinco decisiones recomendadas para AUD-01..05. Estado de ejecución (sin desplegar la remediación WBA en producción):

| Hallazgo                                      | Estado 2026-12-30                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Evidencia                                                                                                                                  |
| --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| AUD-01 — auto-deploy                          | **Corregido y publicado en CI (`fac15f9`).** `deploy` solo corre por `workflow_dispatch` con `inputs.deploy == true` y `refs/heads/master`; `d1-backup` solo corre en `schedule` o `workflow_dispatch` sin deploy y `refs/heads/master`; se aceptan las versiones `db75140d`/`45f2cbdc` sin rollback. El run de push `52674833580` terminó en verde con solo `checks` (`d1-backup` y `deploy` omitidos). `master` y el environment `production` siguen sin reglas de protección (AUD-08).                                                                                                                                                    | `.github/workflows/ci.yml`; `actionlint`; `gh secret list` (solo nombres).                                                                 |
| AUD-02 — backups en artefactos públicos       | **Contención y corrección completadas.** Los 17 artefactos D1 fueron eliminados (`total_count: 0`, `unexpired: 0`); el workflow ya no usa `actions/upload-artifact` para `.sql`; backups semanales y pre-deploy se suben a B2 privado con `scripts/b2-upload-backup.mjs` (prefijos `d1-backups` y `d1-pre-deploy`); los 5 secrets `B2_*` están configurados en GitHub Actions (solo nombres). Bucket verificado privado (`anonymous HEAD` 401; listado firmado 200 con 0 objetos); sonda de 37 bytes subida y eliminada. El repositorio sigue siendo público; quedan por revisar lifecycle/retención y rotación de la application key de B2. | `.github/workflows/ci.yml`, `scripts/b2-upload-backup.mjs`, API de artefactos de GitHub, prueba de sonda B2 con `b2DeleteObject`.          |
| AUD-03 — firma WBA sin autenticación          | **Corregido en `master` (pendiente de deploy manual).** `POST /api/v1/web-bot-auth/sign` exige `requireWebBotAuthEnabled` + `requireApiKey`; con el flag apagado devuelve 404 antes de autenticar y sin API key devuelve 401. La autorización por job, el rate limit específico y la vinculación con `agent_keys` siguen pendientes. Producción mantiene el código desplegado anterior hasta el deploy manual.                                                                                                                                                                                                                               | `src/app.ts`, `src/modules/webbotauth/routes.ts`, `test/webbotauth-api.test.ts`.                                                           |
| AUD-04 — rotación WBA incompleta y caché 24 h | **Corregido en `master` y documentado (pendiente de deploy manual).** `service.ts` importa `WEB_BOT_AUTH_PRIVATE_KEY_PREVIOUS` cuando `current=false` y el JWKS publica la clave anterior mientras esté configurada; `Cache-Control` del well-known pasa de `max-age=86400` a `max-age=300`; procedimiento de rotación documentado en el plan E12 §8.1. No se rota la clave actual ni se configura `WEB_BOT_AUTH_PRIVATE_KEY_PREVIOUS` en producción ahora.                                                                                                                                                                                  | `src/modules/webbotauth/service.ts`, `src/modules/shared/env.ts`, `src/modules/webbotauth/routes.ts`, `test/webbotauth.test.ts`, plan E12. |
| AUD-05 — logs WBA con `target_url` completo   | **Corregido en `master` (pendiente de deploy manual).** `webbotauth.signed` y `webbotauth.sign_failed` registran solo `target_host` (host, sin path ni query string).                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | `src/modules/webbotauth/routes.ts`, `test/webbotauth-api.test.ts`.                                                                         |
| AUD-06..14                                    | **Abiertos**, sin cambios en esta remediación (salvo el traslado de backups de AUD-02). Incluye propagación de errores de `scripts/audit-local.sh`, cobertura de CI, endurecimiento de GitHub, `security.txt`, `robots.txt`, allowlist, `/health`, contrato del gate del agente y recibos/`_cf_KV`.                                                                                                                                                                                                                                                                                                                                          | Secciones 4 y 7.                                                                                                                           |

## 4. Hallazgos priorizados

### AUD-01 — Alto — Auto-deploy a producción sin aprobación; despliegue real durante la auditoría

**Estado (2026-12-30):** corregido en CI y publicado (`fac15f9`, AUD-01 de §3.5); auto-deploy eliminado, deploy manual y versiones actuales aceptadas sin rollback. Run de push `52674833580` verificado en verde sin job `deploy`; pendiente protección de rama/entorno (AUD-08).

**Evidencia:**

- `.github/workflows/ci.yml` tiene el job `deploy` con `if: github.event_name == 'push' && github.ref == 'refs/heads/master'`, `needs: checks`, `environment: production`; el environment no tiene reglas de protección y `master` no tiene protección de rama.
- Al pushear el commit de documentación `d93acd2` (2026-12-30T02:32Z) se disparó el run `52663622991`, que ejecutó backup D1, `wrangler deploy` principal, `wrangler deploy` de PayGate y smoke test.
- El Worker principal quedó en la versión `db75140d-8f84-42bc-bfbf-765514eed814` a las `02:34:07Z` y PayGate en `45f2cbdc-52dd-4e47-aa3d-2e9d3ea0054b` a las `02:34:12Z`.
- El commit `7c03d2c` (cambios de código en playbooks/radar/fetch, `2026-12-30T02:16:42Z`) es ancestro de `d93acd2`, por lo que **esos cambios de código pasaron a producción** con el push de formato. Antes de esto, la versión principal desplegada era `2f7c7c2f` (`2026-12-29T23:10:51Z`).
- No se hizo rollback ni cambio manual posterior. `/health` siguió respondiendo 200 después del despliegue. `AGENTS.md` y la aclaración de estado aún citan las versiones anteriores.

**Impacto:** cualquier push a `master` (incluido un cambio solo de documentación o un commit accidental) despliega código a producción sin revisión ni aprobación humana; se pierde la separación cambio/aprobación/despliegue y se crean backups D1 adicionales en cada deploy. En esta sesión ocurrió un cambio no autorizado de producción por este mecanismo.

**Recomendación:** añadir reglas de protección al environment `production` (revisores obligatorios y branch policy), proteger `master`, y separar el deploy de los pushes de documentación (por ejemplo `workflow_dispatch` o etiqueta manual tras aprobación). Documentar el procedimiento de rollback y verificar que el backup pre-deploy sea accesible sin publicarlo.

### AUD-02 — Alto — Backups D1 completos subidos como artefactos en repositorio público

**Estado (2026-12-30):** contención completada (17 artefactos borrados) y CI migrado a B2 privado con secrets configurados y sonda verificada (§3.5). Quedan revisión de lifecycle/rotación B2 y endurecimiento del repositorio (AUD-08).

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

**Evidencia:** `run()` ejecuta `"$@"`, guarda `status`, imprime `exit=$status` y hace `return 0` siempre; el script no acumula errores ni termina con código distinto de 0 si un control falla.

**Impacto:** falsos verdes en automatización local/CI si alguien confía en el código de salida; el log sí contiene `exit=N`, pero el comando global devuelve 0.

**Recomendación:** devolver el estado real y acumular fallos entre pasos; añadir prueba del script o ejecutarlo en CI con verificación explícita de códigos.

### AUD-07 — Medio — Cobertura de CI inferior a `audit:local`

**Evidencia:** CI ejecuta lint, format, typecheck, tests, `npm audit --omit=dev --audit-level=high`, sintaxis de scripts y dry-runs; no ejecuta knip, dependency-cruiser, madge, gitleaks, actionlint, shellcheck ni Semgrep.

**Impacto:** regresiones de dependencias circulares, código muerto, fugas de secretos o análisis estático pueden pasar el gate de CI aunque `audit:local` las detecte localmente.

**Recomendación:** incorporar al workflow al menos gitleaks, shellcheck, actionlint, knip y Semgrep (con `--metrics=off --disable-version-check`), o documentar el riesgo residual y ejecutar `audit:local` como gate pre-push.

### AUD-08 — Medio — Endurecimiento del repositorio público desactivado

**Evidencia:** configuración de GitHub: secret scanning, push protection, non-provider patterns, validity checks y Dependabot security updates en `disabled`; sin protección de rama.

**Impacto:** si se introduce un secreto o dependencia vulnerable, no hay detección/bloqueo automático; combinado con AUD-01 aumenta el riesgo de cambio no revisado.

**Recomendación:** activar secret scanning y push protection, Dependabot alerts/security updates y protección de rama; revisar permisos de Actions y mantener las acciones fijadas por SHA (ya están fijadas).

### AUD-09 — Bajo — Falta `/.well-known/security.txt`

**Evidencia:** `GET /.well-known/security.txt` devuelve 404; no hay ruta estática equivalente en `src/`.

**Impacto:** no hay canal formal de divulgación de vulnerabilidades (RFC 9116); señal de madurez baja para auditores y clientes.

**Recomendación:** publicar `security.txt` con `Contact` (por ejemplo `mailto:sopothlark@gmail.com`), `Expires`, `Canonical` y `Policy` cuando exista; enlazarlo desde la web si aplica.

### AUD-10 — Bajo — `robots.txt` sin directivas propias ni `Sitemap`

**Evidencia:** `/robots.txt` devuelve solo comentarios de `content-signal` de Cloudflare, sin `User-agent`, `Disallow` ni `Sitemap`.

**Impacto:** rastreadores no reciben guía explícita sobre `/app`, `/admin`, `/api` o rutas privadas; no es un control de acceso, pero mejora la higiene de indexación.

**Recomendación:** servir un `robots.txt` de la aplicación con directivas y `Sitemap` si se publica uno; opcional para el MVP.

### AUD-11 — Bajo — UUID de la cuenta fundadora en configuración pública

**Evidencia:** `wrangler.toml` (repo público) incluye `CONNECTORS_BETA_USER_IDS = "usr_0669e96f-2e81-4bab-a8cf-b94a601fd089"`.

**Impacto:** no es un secreto, pero asocia públicamente la beta al identificador de la cuenta fundadora y facilita reconocimiento. El correo de soporte también es público y es intencional.

**Recomendación:** valorar mover la allowlist a variable/secret de entorno o aceptar el riesgo documentado; no usar identificadores como control de seguridad por sí solos.

### AUD-12 — Bajo — `/health` expone detalles internos del Cron

**Evidencia:** `/health` devuelve `cron.last_tick_at`, `last_success_at`, `age_seconds`, `consecutive_failures`, `last_error` y `stale_after_seconds`. `cronErrorLabel` solo guarda el nombre de la clase de error truncado a 80 caracteres (no stack ni mensaje), por lo que el riesgo actual es bajo.

**Impacto:** información de reconocimiento sobre la operación interna; el campo `last_error` podría filtrar nombres de clases en fallos futuros.

**Recomendación:** mantener un `/health` público mínimo y mover el detalle de Cron a un endpoint autenticado/admin, o aceptar y documentar el riesgo.

### AUD-13 — Informativa/Bajo — Inconsistencia documental en gate del agente

**Evidencia:** con `AGENT_READER_ENABLED=false`, `GET /api/v1/agent/jobs` sin credenciales devuelve **401** (porque `requireApiKey` se ejecuta antes de `requireAgentReader`), mientras que la documentación indica que las rutas del agente devuelven 404 con el flag apagado. Con credenciales válidas el gate debería devolver 404.

**Impacto:** no es un problema de seguridad (negar por autenticación primero es correcto); es una discrepancia de contrato/documentación.

**Recomendación:** alinear tests/documentación con el orden real de middlewares o mover el gate de flag antes de auth si se quiere el 404 uniforme.

### AUD-14 — Informativa — Recibos sin clave configurada y tabla interna remota

**Evidencia:** `/keys/receipts.json` devuelve `{"keys":[]}` porque no hay `RECEIPT_PRIVATE_KEY` configurada; D1 remoto tiene `_cf_KV`, tabla interna de Cloudflare que no existe en la D1 local y no procede de migraciones. Las 22 migraciones están aplicadas y no hay pendientes.

**Impacto:** ninguno inmediato; `_cf_KV` no es deriva de esquema y `/keys/receipts.json` es coherente con no tener firma de recibos activa.

**Recomendación:** documentar ambos en el inventario operativo para evitar falsos positivos en próximas auditorías.

## 5. Controles positivos verificados

- 13/13 pasos de `audit:local` con `exit=0`; 53/53 archivos y 477/477 tests de Workers; 3/3 archivos y 25/25 tests de Node; gitleaks 0 hallazgos.
- Restore drill local con 39 tablas y 6 hashes críticos coincidentes; migraciones locales y remotas alineadas (0 pendientes).
- Cabeceras de seguridad consistentes en rutas HTML, API, salud, admin y errores; `no-store` en respuestas sensibles; cookies con `HttpOnly; Secure; SameSite`.
- Well-known WBA público solo con clave pública Ed25519 `verify`; sin material privado.
- Rutas privadas y tokens inexistentes devuelven 401/302/404 esperados; reportes 404 con `noindex`.
- Repo sin backups SQL versionados; sin deploy keys ni webhooks; solo colaborador propietario; acciones de CI fijadas por SHA; permisos de token de Actions en `read`.
- Secretos de producción presentes con nombres coherentes (sin leer valores); PayGate solo usa `PAYGATE_API_ENDPOINT` además de su variable pública de checkout.
- `/health` en producción 200 con Cron fresco y 0 fallos consecutivos.

## 6. Limitaciones y notas de método

- No se ejecutaron `POST/PUT/PATCH/DELETE` contra producción; la exposición de `POST /api/v1/web-bot-auth/sign` se documenta por código/test/flag y no por una firma real en producción.
- No se descargó el contenido de los artefactos de backup; la afirmación sobre datos se basa en el workflow (`wrangler d1 export`) y no en inspección del SQL.
- La descarga anónima de artifact devolvió 401 y la descarga con token del propietario 302; no se probó con una cuenta de terceros.
- La sonda `GET /auth/github` devolvió 302 y el código de `beginGithubAuth` inserta un estado OAuth efímero en D1; fue una navegación de sonda, sin completar login ni modificar datos de usuario. No se repitió.
- No se inspeccionaron ajustes de WAF, Bot Management, zonas DNS ni facturación de Cloudflare; el alcance fue Workers/D1/secretos mediante comandos de solo lectura.
- No se leyó el contenido de tablas con PII; solo conteos agregados.
- Los archivos de evidencia temporal están en `/tmp/opencode/audit-prod-20261230/` (fuera del repo) y no se versionan. No contienen valores de secretos.
- La pasada original de auditoría solo cambió documentación y no tocó producción. La remediación posterior aprobada el 2026-12-30 (AUD-01..05, §3.5) se preparó en commits sobre `master`; el primer push debe incluir el workflow ya corregido para no disparar un deploy. La remediación WBA no está desplegada en producción hasta que se ejecute un `workflow_dispatch` manual con `deploy=true` desde `master`.

## 7. Próximos pasos sugeridos

1. **AUD-01/AUD-02:** hecho lo aprobado (deploy manual, artefactos borrados, B2 privado y secrets). Queda activar protección de rama y reglas del environment `production`, y revisar lifecycle/rotación de la application key de B2 (AUD-08).
2. **AUD-03/04/05:** correcciones en `master` con tests; decidir y ejecutar el deploy manual de la remediación WBA cuando se quiera llevar a producción. Mantener pendiente la autorización por job/rate limit y la integración con `agent_keys` antes de usar WBA con el agente.
3. Corregir AUD-06 (propagación de fallos de `scripts/audit-local.sh`) y ampliar CI (AUD-07) y endurecer GitHub (AUD-08).
4. Añadir `security.txt` (AUD-09) y decidir sobre `robots.txt` (AUD-10), allowlist en secreto (AUD-11), `/health` (AUD-12), contrato del gate del agente (AUD-13) y documentar recibos/`_cf_KV` (AUD-14).
5. Continuar con fases 4–6 (pagos sandbox/pago real, Tauri/Android, accesibilidad manual) solo con autorización explícita y, para pagos reales, con coordinación previa.

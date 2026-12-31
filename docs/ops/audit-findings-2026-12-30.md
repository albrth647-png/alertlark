# Hallazgos y cierre de auditoría — AlertLark (fases 1–7)

**Fecha:** 2026-12-30 (actualizado 2026-12-31)  
**Estado:** documento de evidencia y hallazgos de las fases 1–7; las secciones 1–3 y los hallazgos AUD-01..14 describen el estado observado durante las pasadas 1–3 (producción solo lectura). La remediación posterior de AUD-01..05 aprobada por el fundador el 2026-12-30 se registra en [§3.5](#35-remediación-posterior-aprobada-2026-12-30). La **fase 4 (pagos/PayGate en sandbox local con mocks y claves de prueba)** se ejecutó después, sin pago real ni escrituras en producción; sus resultados están en §3.6 y los hallazgos AUD-15..18 en §4. La **fase 5 (workstreams especializados: conectores/MCP, agente/bóveda/Tauri/Android, WBA/RFC 9421, privacidad/legal y accesibilidad WCAG 2.2 AA)** se ejecutó el 2026-12-30 en local/offline con D1 local, mocks y pruebas Rust, sin dispositivo real, Tauri real, Android real, dominio propio, pago real ni escrituras en producción; sus resultados están en §3.7 y los hallazgos AUD-19..41 en §4. La **fase 6 (resiliencia, operación y continuidad)** se ejecutó el 2026-12-30 en local/offline, solo lectura en producción y tabletop de escritorio, sin cambios de código de producto ni escrituras en producción; sus resultados están en §3.8 y los hallazgos AUD-42..52 en §4. La **fase 7 (retest, informes y cierre)** se ejecutó el 2026-12-30 en local/solo lectura sobre un snapshot limpio del commit auditado `761b5f2`, sin incluir los cambios ajenos sin commitear del árbol de trabajo; sus resultados están en §3.9 y los entregables enlazados allí. **Gate F7 parcialmente cumplido y NO aprobado/firmado** (faltan remediaciones/retest de AUD-19..52, verificaciones externas, activación de controles y firma del fundador). El bloque A (AUD-06..08) se corrigió el 2026-12-30 (`scripts/audit-local.sh`, job `static-audit` de CI y endurecimiento de GitHub), los bloques B y C (AUD-09..18) se corrigieron el 2026-12-30 (`security.txt`, `robots.txt`/`sitemap.xml`, allowlist en el secreto de Cloudflare `CONNECTORS_BETA_ALLOWLIST`, `/health` público mínimo con detalle en `/admin`, gate del agente alineado a auth→401, documentación de recibos/`_cf_KV`, keyring seguro, kill switch de pagos en callback, limpieza de PII de órdenes y proxy de checkout endurecido; `F4-PAY-10..16` en verde) y el deploy manual `52768789672` sobre `2fa5759` (2026-12-30T14:26Z) puso en producción el Worker principal `11af101c-9778-4c84-a1ca-0e58c221b182` y PayGate `f6a991fe-5c07-4f15-937a-a2482be1fabd`, incluyendo AUD-03..05 y AUD-09..18. **Actualización 2026-12-31:** la remediación de AUD-19..41 y AUD-42/47/48 ya está aplicada en los commits locales `5c81bb8` (código/tests), `bb385d4` (documentación), `776636c` y `7fe1c88`, **sin desplegar a producción** (producción sigue en `11af101c`/`f6a991fe`, `2fa5759`). Quedan **36 hallazgos corregidos técnicamente/documentalmente** (AUD-01..21, 23..26, 28..35, 42, 47 y 48), **1 control positivo** (AUD-37), **1 decisión de producto** (AUD-38) y **14 riesgos abiertos/parciales** (2 Alto: AUD-43 y AUD-45; 9 Medio: AUD-22, 36, 39, 40, 44, 49, 50, 51 y 52; 3 Bajo: AUD-27, 41 y 46), con **0 riesgos aceptados formalmente**. Suite actual: **57 archivos / 526 tests en verde, 0 expected fail** (los 22 tests de F5 y los 2 de F6 son normales). Detalle y residuales en [§3.10](#310-remediación-en-árbol-de-trabajo-2026-12-31). **Gate F7 sigue NO aprobado/firmado.**  
**Alcance ejecutado:** fases 1 (auditoría local/offline), 2 (staging local sintético), 3 (producción solo lectura), 4 (pagos/PayGate en sandbox local con mocks/fixtures RSA), 5 (revisión estática y pruebas adversariales de conectores/MCP, agente/bóveda/Tauri/Android, WBA, privacidad/legal y accesibilidad), 6 (resiliencia, operación y continuidad: SLO, `/health`, Cron, backups, restore drill, Time Travel info, rollback, runbooks y tabletop) y 7 (retest/informes/cierre técnico-documental sobre snapshot limpio de `761b5f2`) del [plan de auditoría integral](../plans/alertlark-enterprise-audit-plan-2026-12-30.md).  
**Fuera de alcance:** pago real (P11), verificación contra el dashboard/API real de PayGate, dispositivo real/Android/Tauri real, accesibilidad manual (P12), rollback real de Worker, restore remoto/Time Travel restore, configuración real de UptimeRobot, revisión independiente externa, cambios de flags o migraciones y cambios en producción. Las correcciones AUD-01..18 se aplicaron antes con aprobación explícita del fundador y se desplegaron el 2026-12-30T14:26Z; F5 y F6 no aplicaron cambios de código de producto.

> **Regla de honestidad:** los resultados negativos y las limitaciones se documentan tal cual. Los riesgos se priorizan por impacto real actual, no por etiquetas aspiracionales. No se leyeron ni imprimieron valores de secretos. No se hicieron llamadas `POST/PUT/PATCH/DELETE` contra producción para no salir del modo solo lectura; las pruebas de escritura se hicieron únicamente en la D1 local temporal.

## Resumen ejecutivo

- **Actualización 2026-12-31 (commits `5c81bb8`/`bb385d4`/`776636c`/`7fe1c88`):** se aplicó la remediación pendiente de F5 y F6: AUD-19, 21, 23..26, 28..34 y 42/47/48 quedan corregidos técnicamente; AUD-20 y AUD-35 con residuales; AUD-22/27/36/41/46 parciales; se convirtieron los 22 `it.fails` de F5 y los 2 de F6 en tests normales; la suite queda en **57 archivos / 526 tests passed (0 expected fail)**. El conteo vigente es **36 corregidos técnicamente/documentalmente**, **14 riesgos abiertos/parciales** (AUD-43/45 Altos) + AUD-38 decisión de producto, **0 aceptados formalmente**; **sin deploy** (código en `5c81bb8`, docs en `bb385d4`). Ver §3.10.
- **Fase 1 (local/offline):** los 13 controles de `npm run audit:local` terminaron con `exit=0`; **53 archivos / 477 tests** de Workers y **3 archivos / 25 tests** de Node (axe + contrato de rutas) en verde (cifra de la pasada 1, antes de añadir la prueba de Fase 4); dry-runs de ambos Workers correctos. **Suite final tras Fase 4:** 54 archivos / 497 tests de Workers (490 passed + 7 expected fail) y 3 archivos / 25 tests de Node (tras el bloque A del 2026-12-30: 4 archivos / 27 tests con `test/audit-local.test.ts`); `lint`, `format:check`, `typecheck` y dry-runs OK.
- **Fase 2 (staging local):** las 22 migraciones (`0001`–`0022`) se aplicaron limpias sobre D1 local vacía (39 tablas); el restore drill del backup pre-connectors pasó con 39 tablas y 6 hashes OK; Lightpanda pasó 10/10 rutas públicas locales tras sembrar `cron_heartbeat`.
- **Fase 3 (producción solo lectura):** `/health` respondió 200 con Cron fresco, D1 remoto con 22 migraciones aplicadas y 0 pendientes, well-known WBA con una única clave pública Ed25519, cabeceras de seguridad consistentes y rutas protegidas respondiendo 401/302/404 correctamente.
- **Fase 4 (pagos/PayGate en sandbox local):** `test/payments-adversarial.test.ts` cubre 16 pruebas adversariales con mocks locales y claves RSA de prueba: **16 en verde** tras corregir AUD-15..18 el 2026-12-30 y desplegarlos en producción desde las 14:26Z (`52768789672`, `2fa5759`; los 7 `it.fails` pasaron a tests normales). Se confirmaron canonicalización exacta de firma, rechazo fail-closed sin escrituras, matriz de callback, aislamiento de órdenes, reconciliación limitada y validación de checkout; se abrieron y quedaron corregidos el 2026-12-30 **AUD-15** (key id reservado provoca 500), **AUD-16** (`PAYMENTS_ENABLED=false` no bloquea callback), **AUD-17** (email retenido en `orders.checkout_url` tras borrado de cuenta) y **AUD-18** (proxy de checkout abierto/CORS/cabeceras/variantes de `domain`). No hubo pago real ni escrituras en producción; el alcance PCI SAQ A no se verificó contra PayGate (P10/P11 abiertos).
- **Fase 5 (workstreams especializados, local/offline):** `test/audit-phase5-adversarial.test.ts` añade **51 pruebas adversariales** (29 en verde y 22 en `it.fails` que documentan AUD-19..21, AUD-23..26 y AUD-28..36; AUD-22/27/38 se observaron sin `it.fails` y AUD-39..41 son revisión estática/Rust) sobre D1 local y mocks; `cargo test --offline` en `agent-app/vault-core` dejó **6 pruebas en verde y 1 ignorada** (`calibration_probe`). Se confirmaron **AUD-19/20** (borrado/exportación/legal incompletos para conectores, agente, B2 y ntfy), **AUD-21..29** (OAuth state TOCTOU, Shopify, MCP SSRF/sin `config_json`, cruce de proveedores, rotación/reactivación de tokens, allowlists fail-open, revoke sin beta gate, escritura/override de headers en custom adapters y bypass de ReDoS), **AUD-30..34** (bóveda/metadata, ntfy, lifecycle de jobs/leases y number matching sin binding de dispositivo/dirección), **AUD-35/36** (WBA como oráculo para cualquier API key, verificación laxa y audiencia MCP fail-open), **AUD-38** (alta manual de proveedores OAuth como `api_key`, decisión pendiente), **AUD-39** (AAD/zeroize/versión en bóveda Rust), **AUD-40** (updater Tauri sin endpoint de manifiesto y clave fuera del repo, no verificable offline) y **AUD-41** (contraste de borde de input <3:1 y contraste desactivado en axe/jsdom). Los controles positivos de keyring/cifrado/revocación quedan en AUD-37/§5. Producción fue actualizada después por el deploy manual `52768789672` sobre `2fa5759` (principal `11af101c`, PayGate `f6a991fe`); `AGENT_READER_ENABLED=false` y MCP siguen apagados. **Actualización 2026-12-31:** la remediación F5 en el árbol de trabajo convierte los 22 `it.fails` en tests normales verdes y deja parciales AUD-22/27/36 y abiertos AUD-38/39/40/41; ver §3.10.
- **Fase 6 (resiliencia, operación y continuidad; local/solo lectura/tabletop):** producción verificada en solo lectura: `/health` 200 (`ok`, `app`, `db`), `cron_heartbeat` fresco (`consecutive_failures=0`, `last_error=null`), 22 migraciones aplicadas/0 pendientes, 39 tablas, backup pre-deploy de 41.695 bytes en B2 privado y deploy manual `52768789672` (`2fa5759`) que ya incluye AUD-03..18. Drill local de restore D1 **OK** (`39 tables and 6 critical hashes match`; restore 5967–6967 ms; total 10871 ms), pero reaplicar el mismo export sobre una D1 local ya poblada falla por `UNIQUE constraint failed: d1_migrations.id`; el procedimiento `d1 execute --remote --file` de los runbooks anteriores era inviable y quedó corregido. `wrangler d1 time-travel info` (solo lectura) devolvió bookmarks del 24–30 dic 2026; **restore remoto/Time Travel restore y rollback real no se ejecutaron** (P13 sigue abierto). Se creó `test/audit-phase6-resilience.test.ts` (2 `it.fails` para fuga de tokens en `onError`) y `docs/ops/tabletop-2026-12-30.md`; se confirmaron **H14** (sin monitor UptimeRobot verificado, sin error budget ni retención de logs configurada) y **H15** (pagos activos con P10/P11 abiertos y sin procedimiento operativo validado de reembolso/contracargo). Se abrieron **AUD-42..52**: tokens `/feeds/`/`/exports/` sin redactar en `onError`, restore remoto documentado inviable/sin probar, backup semanal bloqueado por environment/revisor y B2 sin lifecycle/checksum/restore, URL firmada del export D1 en logs públicos de CI (repo público), backups locales 0644 con PII, PayGate sin `/health`/smoke, documentación de versión obsoleta (corregida en esta pasada documental sin commit), observabilidad/SLO/alerta externa sin cerrar, runbooks incompletos, pagos activos sin runbook de reembolso validado y bus factor único. No se ejecutó la suite completa tras F6 por haber cambios ajenos sin commitear en el árbol de trabajo (no auditados); la prueba nueva se ejecutó de forma focalizada. En F7 se ejecutó la suite completa en un snapshot limpio de `761b5f2` (ver §3.9). **Actualización 2026-12-31:** AUD-42 y AUD-47 se corrigieron en el commit `7fe1c88` (los 2 tests de F6 son normales y verdes); los cambios de CI/F5 están en el árbol de trabajo (`776636c`/`7fe1c88` + 48 archivos sin commitear), sin deploy.
- **Fase 7 (retest, informes y cierre; local/solo lectura):** ejecutada en su parte técnica/documental sobre un snapshot limpio del commit auditado `761b5f2` en `/tmp/opencode/alertlark-f7-761b5f2` (sin cambios ajenos sin commitear). Retest: `npx vitest run` 57 archivos / 555 tests (531 passed + 24 expected fail), `vitest.a11y.config.ts` 5 archivos / 29 tests en verde, `cargo test --offline` 6 passed/1 ignored y `npm run audit:local` en worktree temporal limpio 13/13 controles `exit=0` (§3.9). Se revisó la consistencia documental (corregido el estado obsoleto de AUD-35), se emitieron informe ejecutivo, informe técnico, registro de riesgos, plan de remediación y plan de aseguramiento continuo. **Gate F7 parcialmente cumplido y NO aprobado/firmado:** 36 hallazgos corregidos técnicamente/documentalmente pendientes de cierre formal (AUD-01..21, 23..26, 28..35, 42, 47 y 48 tras la remediación del 2026-12-31; §3.10), **14 riesgos abiertos/parciales** (AUD-43/45 Altos) + AUD-38 decisión de producto, 0 riesgos aceptados formalmente, sin revisión independiente externa; la documentación F6/F7 ya está commiteada (`776636c`) y la remediación de código está en los commits `5c81bb8`/`bb385d4`/`7fe1c88`, sin deploy.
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

El fundador aprobó aplicar las cinco decisiones recomendadas para AUD-01..05 y, el 2026-12-30, el bloque A (AUD-06..08). El deploy manual `52768789672` sobre `2fa5759` (2026-12-30T14:26Z) desplegó después AUD-03..05 y AUD-09..18 (`11af101c`/`f6a991fe`; ver §3.8 y AUD-48). Estado de ejecución:

| Hallazgo                                      | Estado 2026-12-30                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Evidencia                                                                                                                                  |
| --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| AUD-01 — auto-deploy                          | **Corregido y publicado en CI (`fac15f9`).** `deploy` solo corre por `workflow_dispatch` con `inputs.deploy == true` y `refs/heads/master`; `d1-backup` solo corre en `schedule` o `workflow_dispatch` sin deploy y `refs/heads/master`; se aceptan las versiones `db75140d`/`45f2cbdc` sin rollback. El run de push `52674833580` terminó en verde con solo `checks` (`d1-backup` y `deploy` omitidos). `master` y el environment `production` siguen sin reglas de protección (AUD-08).                                                                                                                                                                                                                               | `.github/workflows/ci.yml`; `actionlint`; `gh secret list` (solo nombres).                                                                 |
| AUD-02 — backups en artefactos públicos       | **Contención y corrección completadas.** Los 17 artefactos D1 fueron eliminados (`total_count: 0`, `unexpired: 0`); el workflow ya no usa `actions/upload-artifact` para `.sql`; backups semanales y pre-deploy se suben a B2 privado con `scripts/b2-upload-backup.mjs` (prefijos `d1-backups` y `d1-pre-deploy`); los 5 secrets `B2_*` están configurados en GitHub Actions (solo nombres). Bucket verificado privado (`anonymous HEAD` 401; listado firmado 200 con 0 objetos); sonda de 37 bytes subida y eliminada. El repositorio sigue siendo público; quedan por revisar lifecycle/retención y rotación de la application key de B2.                                                                            | `.github/workflows/ci.yml`, `scripts/b2-upload-backup.mjs`, API de artefactos de GitHub, prueba de sonda B2 con `b2DeleteObject`.          |
| AUD-03 — firma WBA sin autenticación          | **Corregido y desplegado en producción el 2026-12-30T14:26Z (`52768789672`, `2fa5759`).** `POST /api/v1/web-bot-auth/sign` exige `requireWebBotAuthEnabled` + `requireApiKey`; con el flag apagado devuelve 404 antes de autenticar y sin API key devuelve 401. **Actualización 2026-12-31 (árbol de trabajo, sin commit ni deploy):** la ruta exige además `WEB_BOT_AUTH_SIGNING_ENABLED === 'true'`; si no está configurado devuelve **403** (`Operator authorization is required to sign.`), por lo que una API key ordinaria ya no obtiene firmas. La autorización por job, el rate limit específico y la vinculación con `agent_keys` siguen pendientes.                                                           | `src/app.ts`, `src/modules/webbotauth/routes.ts`, `test/webbotauth-api.test.ts`.                                                           |
| AUD-04 — rotación WBA incompleta y caché 24 h | **Corregido y desplegado en producción el 2026-12-30T14:26Z (`52768789672`, `2fa5759`).** `service.ts` importa `WEB_BOT_AUTH_PRIVATE_KEY_PREVIOUS` cuando `current=false` y el JWKS publica la clave anterior mientras esté configurada; `Cache-Control` del well-known pasa de `max-age=86400` a `max-age=300`; procedimiento de rotación documentado en el plan E12 §8.1. No se rota la clave actual ni se configura `WEB_BOT_AUTH_PRIVATE_KEY_PREVIOUS` en producción ahora.                                                                                                                                                                                                                                         | `src/modules/webbotauth/service.ts`, `src/modules/shared/env.ts`, `src/modules/webbotauth/routes.ts`, `test/webbotauth.test.ts`, plan E12. |
| AUD-05 — logs WBA con `target_url` completo   | **Corregido y desplegado en producción el 2026-12-30T14:26Z (`52768789672`, `2fa5759`).** `webbotauth.signed` y `webbotauth.sign_failed` registran solo `target_host` (host, sin path ni query string).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | `src/modules/webbotauth/routes.ts`, `test/webbotauth-api.test.ts`.                                                                         |
| AUD-06 — propagación de fallos                | **Corregido en `master` (2026-12-30).** `scripts/audit-local.sh` cuenta fallos por control, sigue ejecutando los 13 pasos y termina con código 1 si alguno falla; test `test/audit-local.test.ts` (2 tests Node en sandbox con shims) cubre éxito y fallo.                                                                                                                                                                                                                                                                                                                                                                                                                                                              | `scripts/audit-local.sh`, `test/audit-local.test.ts`, `vitest.a11y.config.ts`.                                                             |
| AUD-07 — cobertura de CI                      | **Corregido en `master` (2026-12-30).** Nuevo job `static-audit` en CI con herramientas fijadas (gitleaks 8.30.1, actionlint 1.7.12, semgrep 1.190.0 vía pipx, madge 8.0.0 vía npx y shellcheck del runner) que ejecuta knip, depcruise, madge, gitleaks, actionlint, shellcheck y Semgrep; `deploy` depende de `checks` y `static-audit` y `bash -n` incluye `scripts/audit-local.sh`. Verificado localmente (`actionlint`, `shellcheck`, `knip`, `prettier`, `eslint`, `typecheck` y `npm run audit:local` 13/13) y en CI: el job `static-audit` pasó en el PR #13 (run `52735891333`).                                                                                                                               | `.github/workflows/ci.yml`, `test/audit-local.test.ts`.                                                                                    |
| AUD-08 — endurecimiento de GitHub             | **Corregido en GitHub (2026-12-30).** Activados secret scanning, push protection, Dependabot alerts y security updates; `secret_scanning_non_provider_patterns` y `secret_scanning_validity_checks` siguen `disabled` (el PATCH no los habilita). `master` protegida: PR obligatorio con 0 aprobaciones (cuenta solo-founder), checks `checks` y `static-audit` estrictos, `enforce_admins`, sin force-push ni borrado; environment `production` con revisor obligatorio `albrth647-png` y solo ramas protegidas. Verificado con `gh api`.                                                                                                                                                                              | Configuración de GitHub (`gh api repos/albrth647-png/alertlark`).                                                                          |
| AUD-09..18                                    | **AUD-09..14 corregidos y desplegados en producción el 2026-12-30T14:26Z (`52768789672`, `2fa5759`, bloque B):** `security.txt`, `robots.txt`+`sitemap.xml`, allowlist en secreto de Cloudflare `CONNECTORS_BETA_ALLOWLIST`, `/health` mínimo con detalle en `/admin`, gate del agente alineado y recibos/`_cf_KV` documentados. **AUD-15..18 corregidos y desplegados el 2026-12-30T14:26Z (bloque C):** keyring seguro, kill switch de pagos en callback, limpieza de `checkout_url`/`ipn_token` al borrar cuenta y proxy de checkout endurecido. **AUD-19..48 (actualización 2026-12-31):** remediación en árbol de trabajo + `7fe1c88` (ver §3.10); AUD-22/27/36/39/40/41 y AUD-43..52 siguen abiertos o parciales. | Secciones 4 y 7.                                                                                                                           |

### 3.6 Fase 4 — pagos y PayGate en sandbox local

**Alcance y método:** revisión estática de `src/modules/billing/{paygate,service,reconcile}.ts`, `src/modules/web/billing.ts`, `src/modules/api/billing.ts`, `paygate-worker/index.ts`, `src/modules/account/{service,data-export}.ts`, `src/modules/web/{admin,legal}.ts`, `test/{billing,paygate-worker,paygate-fixtures}.ts`, `phase5/{p10-legal-fiscal,p11-runbook}.md` y `blueprint/SCHEMA.md`; ejecución de `test/payments-adversarial.test.ts` con `npx vitest run test/payments-adversarial.test.ts` sobre D1 local/miniflare, `Fetcher` mock y par RSA de prueba (`test/paygate-fixtures.ts`). **Sin llamadas a PayGate real, sin pago real (P11), sin `POST/PUT/PATCH/DELETE` contra producción y sin leer secretos.** Resultado original del archivo: **16 tests: 9 en verde y 7 en `it.fails`** que codificaban el comportamiento deseado de AUD-15..18; tras el bloque C (2026-12-30, desplegado en producción desde las 14:26Z) los 7 `it.fails` son tests normales y los 16 están en verde. Con este archivo, la suite completa quedó en **54 archivos / 497 tests de Workers (490 passed + 7 expected fail)** y 3/25 Node; `npm run lint`, `npm run format:check`, `npm run typecheck` y los dry-runs de ambos Workers pasaron en verde.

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

**Resultado del archivo F5 al corte (2026-12-30):** **51 tests: 29 en verde y 22 en `it.fails`** (archivo en verde; un `it.fails` fallará si se corrige el bug y obligará a actualizar la prueba). **Actualización 2026-12-31:** el archivo quedó con **22 tests normales en verde** (se eliminaron los 29 tests observados y los 22 `it.fails` se convirtieron en tests normales al corregir AUD-19..36); la suite completa quedó en **57 archivos / 526 tests passed, 0 expected fail**. `cargo test --offline` en `agent-app/vault-core`: **6 passed, 0 failed, 1 ignored** (`calibration_probe`, calibración pendiente; sin cambios en Rust). Los 13 pasos de `npm run audit:local` se reejecutaron tras F5 (ver §5). Los `it.fails` **no** son controles cumplidos.

**No verificado / bloqueos explícitos:** dispositivo real/Android/Tauri build y firma/updater; integración Web Bot Auth con jobs del agente y dominio propio (WB-5); pago real/P11 y PCI SAQ A contra PayGate real; calibración Argon2id/cuota de jobs/1-10-100 dispositivos; revisión humana con lector de pantalla/zoom/alto contraste y contraste real en navegador/Tauri (P12). MCP y agente están apagados en producción (`CONNECTORS_PROVIDERS` no incluye `mcp`; `AGENT_READER_ENABLED=false`), por lo que los hallazgos MCP/agente son precondicionales a su activación; los de conectores OAuth aplican a la beta cerrada actual (solo fundador).

### 3.8 Fase 6 — resiliencia, operación y continuidad (2026-12-30)

**Alcance y método:** revisión estática de `.github/workflows/ci.yml`, `scripts/{d1-restore-drill,worker-rollback,b2-upload-backup}.sh/mjs`, `src/app.ts`, `src/modules/shared/http.ts`, `wrangler.toml`, `paygate-worker/wrangler.toml`, `phase3/{incident-response,rollback}.md`, `phase5/{hygiene,p10-legal-fiscal,p11-runbook,p13-rollback-restore}.md` y `docs/ops/`; comprobaciones de **solo lectura** contra producción (`/health`, `wrangler deployments list`, `wrangler d1 info`, `wrangler d1 time-travel info`, consulta de `cron_heartbeat`, `gh run view --log` del run de deploy); drill local de restore D1 con `backups/alertlark-pre-backfill-20261230T151341Z.sql` sobre almacenamiento local temporal; inspección de metadatos de backups locales y de la configuración de GitHub (secrets solo por nombre, environment y run `schedule` histórico); tabletop de escritorio documentado en [tabletop-2026-12-30.md](tabletop-2026-12-30.md); prueba adversarial nueva `test/audit-phase6-resilience.test.ts` (2 `it.fails`, AUD-42). **Sin cambios de código de producto, flags, migraciones, escrituras en producción, rollback real, restore remoto/Time Travel restore, dispositivo real, dominio propio, pago real ni lectura de secretos.** No se ejecutó la suite completa tras F6 porque el árbol de trabajo contiene cambios ajenos sin commitear (probable remediación F5); la prueba nueva se ejecutó de forma focalizada (`npx vitest run test/audit-phase6-resilience.test.ts` → 1 archivo, 2 expected fail; archivo en verde). En F7 se ejecutó la suite completa y `audit:local` sobre un snapshot limpio de `761b5f2` (§3.9).

**Tabla 3.8.1 — Resultados por área**

| Área                            | Observado / evidencia                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Hallazgos                               |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| Producción y versión desplegada | Deploy manual `52768789672` sobre `master` `2fa5759` (2026-12-30T14:26Z): Worker principal `11af101c-9778-4c84-a1ca-0e58c221b182` y PayGate `f6a991fe-5c07-4f15-937a-a2482be1fabd`; backup pre-deploy `alertlark-pre-deploy-20261230T142604Z.sql` (41.695 bytes) en B2 privado; `/health` 200 `{ok:true,app:"AlertLark",db:"ok"}`; `cron_heartbeat` fresco (`consecutive_failures=0`, `last_error=null`); D1 remota con 22 migraciones aplicadas/0 pendientes, 39 tablas y 651.264 bytes. Varios documentos de estado seguían citando `db75140d`/`45f2cbdc` y “pendiente de deploy manual”.                                                                                                                                                                                                                                                                                                                                                                                                                         | AUD-48                                  |
| Backups, restore y Time Travel  | Drill local con `backups/alertlark-pre-backfill-20261230T151341Z.sql`: `RESULT: OK (39 tables and 6 critical hashes match)`, restore 5967–6967 ms, total 10871 ms, solo `--local`. Reaplicar el mismo export sobre una D1 local ya poblada falla con `UNIQUE constraint failed: d1_migrations.id`; el procedimiento `wrangler d1 execute --remote --file` de los runbooks anteriores era inviable y se corrigió en `phase3/rollback.md` y `phase5/p13-rollback-restore.md` (usar Time Travel o base nueva/importación gestionada). `wrangler d1 time-travel info` (solo lectura) devolvió bookmarks desde el 24–30 dic 2026 (BD creada `2026-12-24T09:56:49.430Z`), falló para el 23 dic y anotó el bookmark actual `0000001e-00000284-00005151-c107f1f3a4cb1c298c90b5f62ddd71c4`; **restore remoto/Time Travel restore y rollback real no ejecutados**; retención 7/30 días no observable aún. 13 backups locales (347.184 bytes) con PII, permisos 0644 (dir 0755), sin cifrar, sin retención, ignorados por Git. | AUD-43, AUD-46                          |
| CI, B2 y GitHub                 | `d1-backup` semanal (domingos 03:00 UTC) usa `environment: production` con revisor obligatorio, sin ejecución semanal verificada; único run `schedule` histórico `52089234772` (2026-12-27, anterior a los backups a B2). Secrets solo por nombre (`B2_*`, `CLOUDFLARE_*`). Sin lifecycle/checksum/restore automatizado desde B2 ni rotación documentada de la application key. Logs públicos del run `52768789672` muestran una URL firmada del export D1 válida 1 h (repositorio público; valor no reproducido). El smoke del deploy solo consulta `/health` del Worker principal.                                                                                                                                                                                                                                                                                                                                                                                                                                | AUD-44, AUD-45                          |
| Rollback y PayGate              | `paygate-worker` no tiene ruta `/health` (404 `Payment page unavailable`); `scripts/worker-rollback.sh` usa por defecto `WORKER_URL=https://alertlark.relvidra.workers.dev` aunque se pase `--config paygate-worker/wrangler.toml` (falso positivo con health principal o 404 con URL del proxy); el smoke de CI no verifica el PayGate. **Actualización 2026-12-31:** corregido en código en `7fe1c88` (PayGate `/health`, URL del proxy en `worker-rollback.sh` y smoke de CI para ambos Workers); pendiente deploy.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | AUD-47                                  |
| Observabilidad, SLO y alertas   | `/health` público mínimo comprueba D1 y Cron stale (`SLO_CRON_STALE_SECONDS=600`, 503 si vencido/sin fila) con detalle solo en `/admin`; no hay cuenta/monitor UptimeRobot ni otra alerta externa configurada/verificada, no hay error budget medido ni retención de logs configurada en el repo; `runScheduled` procesa monitores en serie sin lock distribuido (no se observó solapamiento).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | AUD-49 (H14 confirmada)                 |
| Runbooks y tabletop             | Se actualizaron `phase3/incident-response.md` (rotación ampliada, brecha RGPD/72 h, pagos/reembolsos, comunicación), `phase3/rollback.md`, `phase5/{hygiene,p11-runbook,p13-rollback-restore}.md`, `docs/ops/slo.md` y `docs/ops/cron-alert-runbook.md`; se creó `docs/ops/tabletop-2026-12-30.md` con escenarios de fuga, caída de Worker/D1/Cron y cobro erróneo. Faltan validación legal/plantillas/contacto con autoridad, matriz de rotación ensayada, RTO/RPO/BIA aprobados, status page/contacto de respaldo y procedimiento operativo de reembolso/contracargo. `PAYMENTS_ENABLED=true` con P10/P11 abiertos.                                                                                                                                                                                                                                                                                                                                                                                               | AUD-50, AUD-51 (H15 confirmada), AUD-52 |
| Fuga de tokens en errores       | `src/app.ts` `onError` redacta solo `/r/` y registra `c.req.path` crudo para `/feeds/<token>` y `/exports/<token>`; `safeLogPath` de `src/modules/shared/http.ts` sí redacta los tres. `test/audit-phase6-resilience.test.ts` (2 `it.fails` al corte) reproduce la fuga de tokens en `http.unhandled_error`. **Actualización 2026-12-31:** corregido en `7fe1c88` con `safeLogPath`; 2 tests normales en verde.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | AUD-42                                  |

**Resultado del archivo F6 al corte (2026-12-30):** **2 tests en `it.fails`** (archivo en verde; ninguno se cuenta como control cumplido). **Actualización 2026-12-31:** AUD-42 se corrigió en `7fe1c88` (`onError` usa `safeLogPath`); los 2 tests son normales y verdes. AUD-47 también se corrigió en `7fe1c88` (`/health` en PayGate, URL del proxy en `worker-rollback.sh`, smoke de CI para ambos Workers), sin desplegar a producción. El restore drill local quedó en verde, pero rollback/restore remoto/Time Travel restore, monitor externo y validación humana de runbooks/F6 siguen pendientes. P13 permanece abierto. **No se modificó código de producto en F6**; solo se actualizó documentación y se añadió la prueba F6.

**No verificado / bloqueos explícitos:** rollback real de Worker (`scripts/worker-rollback.sh --rollback`), restore remoto D1/Time Travel restore, lifecycle/checksum/restore B2 y rotación de application key, ejecución semanal de `d1-backup` con aprobación de revisor, configuración real de UptimeRobot o monitor externo, retención efectiva de logs de Workers, error budget, aceptación del fundador de fechas/dueños/RTO-RPO-BIA, validación legal de brecha RGPD y procedimiento de reembolso, y pago real P11. No se leyeron secretos ni se hicieron escrituras en producción.

### 3.9 Fase 7 — retest, informes y cierre (2026-12-30)

**Alcance y método:** revisión de consistencia de los documentos de estado/hallazgos; extracción de un snapshot limpio del commit auditado `761b5f2` con `git archive HEAD` en `/tmp/opencode/alertlark-f7-761b5f2` (sin los cambios ajenos sin commitear del árbol de trabajo), enlace simbólico a `node_modules` y copia de `test/audit-phase6-resilience.test.ts` (aún no commiteado) para el retest automatizado. Para `audit:local` se usó un worktree Git temporal limpio del mismo commit (con `.git`, porque el snapshot `git archive` sin `.git` hizo fallar `actionlint` por `no project was found`, un artefacto del entorno y no del repositorio). **Sin cambios de código de producto, flags, migraciones, escrituras en producción, pago real, rollback real ni restore remoto; no se tocaron los cambios ajenos ni se hizo commit/push.**

**Retest técnico (snapshot limpio `761b5f2` + test F6):**

- `npx vitest run`: **57 archivos passed / 555 tests: 531 passed + 24 expected fail** (duración 231,09 s). Los 24 expected fail corresponden a los 22 `it.fails` de AUD-19..36/39..41 (`test/audit-phase5-adversarial.test.ts`) y a los 2 `it.fails` de AUD-42 (`test/audit-phase6-resilience.test.ts`); ninguno se cuenta como control cumplido.
- `npx vitest run --config vitest.a11y.config.ts`: **5 archivos / 29 tests passed** (axe, contrato de rutas, `audit-local.test.ts` y `config-hygiene.test.ts`).
- `cargo test --offline` en `agent-app/vault-core`: **6 passed, 0 failed, 1 ignored** (`calibration_probe`).
- `npm run audit:local` en worktree temporal limpio de `761b5f2`: **13/13 controles `exit=0`** (`lint`, `format:check`, `typecheck`, `knip`, `depcruise`, `madge`, `gitleaks`, `actionlint`, `shellcheck`, `semgrep`, tests Workers 57 archivos/555 con 531 passed + 24 expected fail, tests Node/axe 5 archivos/29 passed, y dry-runs de ambos Workers; `EXIT:0`, log local en `/tmp/opencode/f7-audit-local-wt.log`, no versionado).

**Revisión de consistencia y entregables:** se corrigió el estado obsoleto de AUD-35 sobre producción (ya se ejecuta `2fa5759` con `requireApiKey` desde el 2026-12-30T14:26Z; la autorización por job/dominio y verificación estricta siguen abiertas). Se elaboraron y enlazaron: [informe ejecutivo](audit-executive-report-2026-12-30.md), [informe técnico](audit-technical-report-2026-12-30.md), [registro de riesgos](audit-risk-register-2026-12-30.md), [plan de remediación priorizado](audit-remediation-plan-2026-12-30.md) y [plan de aseguramiento continuo](audit-continuous-assurance-2026-12-30.md); se actualizaron el plan de auditoría (§6.4), `blueprint/MEMORY.md`, `AGENTS.md`, `README.md`, `docs/ops/status-clarification-2026-12-30.md` y `phase5/README.md`.

**Estado de hallazgos al corte (2026-12-30):** 52 entradas AUD-01..52; **7 Alto** (3 corregidos técnicamente: AUD-01..03; 4 abiertos: AUD-23 precondicional MCP, AUD-35, AUD-43, AUD-45), **30 Medio** (8 corregidos: AUD-04..08 y AUD-16..18; 22 abiertos), **11 Bajo** (5 corregidos: AUD-09..12 y AUD-15; 6 abiertos: AUD-21/27/31/33/41/46), **4 Informativa** (AUD-13 corregido, AUD-14 documentado, AUD-37 control positivo, AUD-38 decisión de producto abierta). En total: **18 corregidos técnicamente/documentalmente** pendientes de cierre formal, **32 riesgos abiertos** + 1 decisión de producto, y **0 riesgos aceptados formalmente**. **Actualización 2026-12-31:** tras la remediación en árbol de trabajo + `7fe1c88`: **36 corregidos técnicamente/documentalmente** (AUD-01..21, 23..26, 28..35, 42, 47 y 48), **14 riesgos abiertos/parciales** (AUD-43/45 Altos; AUD-22/36/39/40/44/49/50/51/52 Medios; AUD-27/41/46 Bajos), **1 decisión de producto** (AUD-38), **1 control positivo** (AUD-37) y **0 aceptados formalmente**; ver §3.10.

**Gate F7:** **parcialmente cumplido; no aprobado/firmado.** Entregables emitidos como propuestas; faltan aprobación/firma del fundador, remediación/retest de AUD-19..52 o aceptación temporal escrita, activación/verificación de controles continuos y verificaciones externas, revisión independiente y commit de la documentación F6/F7 propia. Este retest es técnico y automatizado, no una revisión independiente externa.

### 3.10 Remediación en árbol de trabajo (2026-12-31)

**Método:** verificación del estado real del repositorio tras el commit `776636c` (entregables F6/F7 y `continuity.md`), el commit `7fe1c88` (AUD-42/47 y partes de CI de AUD-45/46) y los cambios sin commitear del árbol de trabajo (48 archivos: código de F5/F6, tests y documentación). Se ejecutaron `npx vitest run` (**57 archivos / 526 tests passed, 0 expected fail**) y `npm run audit:local` (13/13 controles, ver §5); no se desplegó nada y producción sigue en `2fa5759` (`11af101c`/`f6a991fe`). El árbol de trabajo no estaba commiteado al redactar esta actualización; los cambios de código de F5/F6 no están en producción.

**Commit posterior (2026-12-31):** los 48 archivos antes sin commitear se registraron en `5c81bb8` (código/tests) y `bb385d4` (documentación); las menciones a «árbol de trabajo» y «sin commit ni deploy» en esta sección y en el resto del documento se refieren a esos commits locales, y siguen sin deploy.

**Conteo vigente (2026-12-31):** 52 entradas AUD-01..52; **36 corregidos técnicamente/documentalmente** (AUD-01..21, 23..26, 28..35, 42, 47 y 48), **1 control positivo** (AUD-37), **1 decisión de producto abierta** (AUD-38), **14 riesgos abiertos/parciales** (2 Alto: AUD-43/45; 9 Medio: AUD-22/36/39/40/44/49/50/51/52; 3 Bajo: AUD-27/41/46) y **0 riesgos aceptados formalmente**. Ningún `it.fails` queda en la suite.

**Tabla 3.10.1 — Estado y evidencia por hallazgo (AUD-19..52)**

| Hallazgo | Estado 2026-12-31                                              | Evidencia / residual                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| -------- | -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AUD-19   | **Cerrado en código** (árbol de trabajo, sin commit ni deploy) | `deleteAccount` y `collectAgentStructuredRefs` purgan `connections`, `oauth_connection_states`, `connector_usage_daily` y refs `agent-vault-backups` en B2; test `AUD-19 desired` normal en verde. Residuo: commit/deploy y verificación funcional en producción.                                                                                                                                                                                                                              |
| AUD-20   | **Corregido parcialmente** (árbol de trabajo; test verde)      | `/privacy` y `/terms` mencionan conectores, Backblaze B2 y ntfy; la exportación añade `agent_devices`, `agent_jobs` y `agent_snapshots`; tests `AUD-20 desired` normales en verde. Residuo: faltan `agent_vault_metadata`, `agent_approvals`, `agent_ntfy_settings` y `agent_push_subscriptions` en la exportación; revisión legal P10 pendiente.                                                                                                                                              |
| AUD-21   | **Cerrado en código**                                          | `consumeOAuthState` devuelve `null` si el `UPDATE` condicional cambia 0 filas; test normal en verde.                                                                                                                                                                                                                                                                                                                                                                                           |
| AUD-22   | **Parcial**                                                    | `oauth-config.ts` valida `^[a-z0-9][a-z0-9-]*\.myshopify\.com$` en start; el callback sigue llamando `getOAuthConfig(provider, env)` sin `shop` y devuelve `provider_not_configured` (el estado no guarda la tienda). Pendiente persistir/validar `shop` en estado y test de callback.                                                                                                                                                                                                         |
| AUD-23   | **Cerrado en código** (precondición MCP apagado)               | `mcp-oauth.ts` valida URLs públicas, timeout 10 s, sin redirects, límite 256 KB; `oauth-config.ts` valida endpoints; callback persiste `server_url` en `config_json`; test normal en verde.                                                                                                                                                                                                                                                                                                    |
| AUD-24   | **Cerrado en código**                                          | Start y callback rechazan `connection_id` de otro proveedor/usuario; tests normales en verde.                                                                                                                                                                                                                                                                                                                                                                                                  |
| AUD-25   | **Cerrado en código**                                          | `updateConnectionTokens` usa la versión más alta del keyring, actualiza `token_key_version` y devuelve `null` si la conexión está revocada; tests normales en verde.                                                                                                                                                                                                                                                                                                                           |
| AUD-26   | **Cerrado en código**                                          | Allowlists vacías de conectores, beta y proveedores fallan cerradas; allowlist de agente vacía falla cerrada (con `*` explícito para todos); test normal en verde.                                                                                                                                                                                                                                                                                                                             |
| AUD-27   | **Parcial**                                                    | `handleRevokeConnectionWeb` comprueba `connectorsBetaAllowed`; sigue sin comprobar `providerEnabled`. Pendiente decidir/documentar y test.                                                                                                                                                                                                                                                                                                                                                     |
| AUD-28   | **Cerrado en código**                                          | `custom_api`/`custom_oauth` rechazan métodos de escritura (solo GET/HEAD) y cabeceras sensibles (`authorization`, `cookie`, `host`, `content-length`); `validateSourceConfig` valida `method`; test normal en verde.                                                                                                                                                                                                                                                                           |
| AUD-29   | **Cerrado en código**                                          | `isReDoSSafe` rechaza grupos de alternancia cuantificados y grupos anidados con cuantificador; test normal en verde.                                                                                                                                                                                                                                                                                                                                                                           |
| AUD-30   | **Cerrado en código** (precondición agente apagado)            | Metadata valida prefijo del `backup_ref` propio y rangos KDF (iterations/parallelism/version=19); upload valida `version` numérico y objeto `envelope`; tests normales en verde.                                                                                                                                                                                                                                                                                                               |
| AUD-31   | **Cerrado en código**                                          | ntfy exige topics con ≥4 caracteres distintos, persiste/devuelve el `consentAt` real y envía con timeout de 10 s; test normal en verde.                                                                                                                                                                                                                                                                                                                                                        |
| AUD-32   | **Cerrado en código**                                          | `completeAgentJob` exige lease activo, rechaza jobs `paused`, deriva `is_baseline` y `captured_at` en servidor; tests normales en verde.                                                                                                                                                                                                                                                                                                                                                       |
| AUD-33   | **Cerrado en código**                                          | Un job puede re-leasearse a otro dispositivo tras expirar el lease; `releaseAgentJobLease` ignora leases expirados y no cambia el estado; tests normales en verde.                                                                                                                                                                                                                                                                                                                             |
| AUD-34   | **Cerrado en código**                                          | `normalizeApprovalCode` recorta espacios; `verifyAgentApproval` liga `deviceId`/`direction` y no reutiliza intentos agotados; test normal en verde.                                                                                                                                                                                                                                                                                                                                            |
| AUD-35   | **Cerrado en código con residual** (árbol de trabajo)          | La API exige además `WEB_BOT_AUTH_SIGNING_ENABLED=true` (403 si no; no está en `wrangler.toml`), `signRequest` cubre `@authority`, `@path` y `signature-agent`, y `verifySignature` exige `Signature-Agent` del header, `alg="ed25519"`, `tag="web-bot-auth"`, ventana `created`/`expires` y `@path`; test normal en verde. Residual: autorización por job/dominio, rate limit, `agent_keys` y componentes `@method`/`@query`/body pendientes; no activar el flag en producción hasta decidir. |
| AUD-36   | **Parcial** (precondición MCP apagado)                         | `validateMcpAudience(null/undefined)` devuelve `false` y test normal en verde; `adapters.ts` sigue omitiendo la comprobación si `aud` es `null` y `extractTokenAudience` decodifica el JWT sin verificar firma.                                                                                                                                                                                                                                                                                |
| AUD-37   | **Control positivo**                                           | Sin cambios; `cargo test --offline` 6 passed / 1 ignored (`calibration_probe`).                                                                                                                                                                                                                                                                                                                                                                                                                |
| AUD-38   | **Decisión de producto abierta**                               | `handleCreateConnectionWeb` sigue aceptando proveedores OAuth como `api_key`; sin decisión documentada.                                                                                                                                                                                                                                                                                                                                                                                        |
| AUD-39   | **Abierto**                                                    | `agent-app/vault-core` sin cambios (sin AAD en wrap/payload, zeroize incompleto, versión no validada); 6 passed / 1 ignored.                                                                                                                                                                                                                                                                                                                                                                   |
| AUD-40   | **Abierto / no verificable offline**                           | `agent-app/src-tauri/tauri.conf.json` mantiene `pubkey` placeholder y endpoint `/agent-updater/...` inexistente en `src/app.ts`.                                                                                                                                                                                                                                                                                                                                                               |
| AUD-41   | **Parcial**                                                    | `--border` actualizado a `#6b7280` (claro, 4.50–4.83:1 sobre bg/surface) y `#94a3b8` (oscuro, 6.72–7.04:1), ambos ≥3:1; axe en jsdom sigue con `color-contrast` desactivado y la revisión manual/real P12 sigue pendiente.                                                                                                                                                                                                                                                                     |
| AUD-42   | **Cerrado en código** (commit `7fe1c88`; sin deploy)           | `src/app.ts` `onError` usa `safeLogPath(c.req.path)`; los 2 tests de `test/audit-phase6-resilience.test.ts` son normales y verdes.                                                                                                                                                                                                                                                                                                                                                             |
| AUD-43   | **Abierto**                                                    | Solo se añadió `umask 077` a `scripts/d1-restore-drill.sh`; restore remoto/Time Travel restore y rollback real no ejecutados; RTO/RPO/BIA sin aprobar; P13 abierto.                                                                                                                                                                                                                                                                                                                            |
| AUD-44   | **Parcial (B2)**                                               | `scripts/b2-upload-backup.mjs` guarda sidecar `.sha256`; nuevo `scripts/b2-restore-backup.mjs` verifica checksum y escribe `0600` (tests `AUD-44` en verde). Pendiente: lifecycle/retención B2, ensayo restore desde B2, rotación de application key y ejecución semanal aprobada.                                                                                                                                                                                                             |
| AUD-45   | **Mitigado en CI; residual de logs históricos**                | `scripts/d1-export-safe.sh` captura la salida del export, falla si contiene URL/enlace firmado, redacta URLs en errores y fija `0600` (`d1-backup` y `deploy`); tests `AUD-45` en verde. Revisados 16 runs: solo `52768789672` contiene la URL firmada (ya expirada); pendiente borrar su log (requiere autorización) o hacer privado el repo.                                                                                                                                                 |
| AUD-46   | **Parcial (higiene local)**                                    | `backups/` en `0700` y los 13 `.sql` en `0600`; `scripts/backup-hygiene.sh` aplica permisos y retención de 30 días (dry-run por defecto; `--apply` con `shred -u` si existe y conserva el más nuevo); tests `AUD-46` en verde. Dry-run: `would remove=0 kept=13`. Pendiente: cifrado local y aplicar retención cuando venzan backups.                                                                                                                                                          |
| AUD-47   | **Cerrado en código** (commit `7fe1c88`; sin deploy)           | `paygate-worker/index.ts` sirve `/health` 200 `{ok:true,app:"alertlark-paygate"}` con `no-store`; `scripts/worker-rollback.sh` usa la URL del proxy con `--config paygate...`; el smoke de CI comprueba ambos `/health`.                                                                                                                                                                                                                                                                       |
| AUD-48   | **Cerrado documentalmente** (commit `bb385d4`)                 | Documentos de estado actualizados a `11af101c`/`f6a991fe` (deploy `52768789672`, `2fa5759`); no se modificó producción.                                                                                                                                                                                                                                                                                                                                                                        |
| AUD-49   | **Abierto**                                                    | Sin monitor externo, error budget ni retención de logs configurada (H14 confirmada).                                                                                                                                                                                                                                                                                                                                                                                                           |
| AUD-50   | **Abierto**                                                    | Runbooks actualizados, pendientes de validación legal/externa y aprobación (AUD-50).                                                                                                                                                                                                                                                                                                                                                                                                           |
| AUD-51   | **Abierto**                                                    | `PAYMENTS_ENABLED=true` con P10/P11 abiertos; sin pago real ni procedimiento de reembolso/contracargo validado (H15 confirmada). Nota de continuidad corregida: `PAYMENTS_ENABLED=false` sí bloquea callbacks firmados con 503 sin escrituras.                                                                                                                                                                                                                                                 |
| AUD-52   | **Abierto**                                                    | Bus factor único y sin contacto de respaldo/status page.                                                                                                                                                                                                                                                                                                                                                                                                                                       |

**Residuales a cerrar antes de ampliar beta/registro:** autorización y rate limit de WBA por job (`agent_keys`), columnas de agente restantes en la exportación y revisión legal P10 (AUD-20), `shop` de Shopify en el callback (AUD-22), `providerEnabled` en revoke web (AUD-27), verificación de firma/`aud` de tokens MCP (AUD-36), Rust vault-core (AUD-39), updater Tauri (AUD-40), auditoría manual WCAG P12 (AUD-41), restore/rollback remoto y RTO/RPO/BIA (AUD-43), B2 lifecycle/checksum/restore/rotación (AUD-44), revisión de logs históricos de CI (AUD-45), backups locales existentes (AUD-46) y operación/continuidad (AUD-49..52). Los cambios de código de F5/F6 están commiteados (`5c81bb8`) y las docs (`bb385d4`), sin desplegar; el cierre formal requiere deploy autorizado, retest y firma.

### 3.11 Remediación Fase 1 (2026-12-31, local; sin deploy)

**Commits locales:** `f0799fb` (scripts, tests y CI) y `7eaa7c0` (documentación); sin push ni deploy. Sin cambios en producción. Se completó la parte local de AUD-44/45/46 y quedaron documentados los bloqueos externos de AUD-43/44/45/46/49:

- **AUD-46 (parcial, higiene local):** `backups/` quedó en `0700` y los 13 `.sql` en `0600` (`stat` verificado); se añadió `scripts/backup-hygiene.sh` (permisos, retención de 30 días con dry-run por defecto, `--apply` con `shred -u` si existe y conservando siempre el backup más nuevo) y 2 tests Node en `test/backup-scripts.test.ts`. Dry-run del 2026-12-31: `would remove=0 kept=13`. Pendiente: cifrado local y aplicar retención cuando haya backups >30 días; no se borró ninguno.
- **AUD-45 (mitigado en CI, residual de logs históricos):** nuevo `scripts/d1-export-safe.sh`, usado por los jobs `d1-backup` y `deploy`, captura la salida de `wrangler d1 export`, falla si contiene URL/enlace firmado, redacta URLs en errores y fija `0600`; 2 tests `AUD-45` en verde. Revisión de los últimos 16 runs de CI (solo lectura, sin imprimir valores): solo `52768789672` contiene la línea de URL firmada (1 línea); la URL expiró a la hora y no quedan URLs vigentes. Pendiente: borrar/expirar el log histórico de ese run (acción destructiva en GitHub; requiere autorización) o hacer privado el repo.
- **AUD-44 (parcial, B2):** `scripts/b2-upload-backup.mjs` guarda un sidecar `<key>.sha256` con SHA-256; nuevo `scripts/b2-restore-backup.mjs` descarga, verifica el sidecar, rechaza si falta (salvo `--allow-missing-checksum`) y escribe con `0600`; 4 tests `AUD-44` en verde. Pendiente (requiere B2/credenciales): lifecycle/retención en el bucket, ensayo de restore desde B2, rotación de la application key, política del job semanal y aprobación de revisor.
- **AUD-43 / AUD-49:** sin cambios de producción; restore/rollback remoto, RTO/RPO/BIA y monitor externo UptimeRobot requieren autorización/decisión del fundador y acceso externo.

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

**Estado (2026-12-30; actualizado 2026-12-31):** corregido en `master` con flag + API key obligatoria y desplegado en producción el 2026-12-30T14:26Z (§3.5). **En el árbol de trabajo (2026-12-31, sin commit ni deploy)** la ruta exige además `WEB_BOT_AUTH_SIGNING_ENABLED === 'true'`; si no está configurado devuelve **403** (`Operator authorization is required to sign.`), por lo que una API key ordinaria no obtiene firmas. `WEB_BOT_AUTH_SIGNING_ENABLED` no está definido en `wrangler.toml` ni en producción. La autorización por job y el rate limit específico siguen pendientes.

**Evidencia:**

- `src/app.ts:257` monta `app.post('/api/v1/web-bot-auth/sign', handleWebBotAuthSignApi)` sin middleware `requireApiKey`/sesión/CSRF en el snapshot auditado; el estado posterior añade `requireWebBotAuthEnabled` + `requireApiKey` y la gate `WEB_BOT_AUTH_SIGNING_ENABLED` en `handleWebBotAuthSignApi` (`src/modules/webbotauth/routes.ts`).
- `test/webbotauth-api.test.ts:83` (`WB4-05`) espera 200 y cabeceras firmadas con un `POST` sin credenciales para `https://example.com/page`.
- `WEB_BOT_AUTH_ENABLED=true`; el well-known público confirma que el Worker tiene clave activa. El código desplegado incluye la ruta.

**Impacto:** cualquiera puede obtener firmas RFC 9421 válidas con la identidad `Signature-Agent` de AlertLark para cualquier URL HTTPS, sin autorización por job, sin rate limit específico y sin vínculo con `agent_keys`. Es abusable como oráculo de firma y contradice el modelo Opción A (clave del operador para jobs autorizados). No se probó con un POST real en producción para mantener el modo solo lectura, pero el riesgo es directo por código y test.

**Recomendación:** deshabilitar la ruta pública hasta tener integración con jobs, o exigir API key + autorización por job + rate limiting + auditoría; añadir restricciones de destino si aplica.

### AUD-04 — Medio — Rotación de clave WBA incompleta y caché del well-known de 24 h

**Estado (2026-12-30):** corregido en `master`, documentado con procedimiento de rotación y desplegado en producción el 2026-12-30T14:26Z (§3.5). No se rota la clave actual.

**Evidencia:** `src/modules/webbotauth/service.ts` devuelve `null` en `importPrivateKey(env, false)`; `getWebBotAuthJwks` solo publica la clave actual aunque exista `WEB_BOT_AUTH_KEY_ID_PREVIOUS`; producción no tiene `WEB_BOT_AUTH_KEY_ID_PREVIOUS` configurado; el well-known se sirve con `Cache-Control: public, max-age=86400`.

**Impacto:** una rotación planificada de la clave Ed25519 deja de funcionar o invalida firmas en clientes con caché de 24 h; no hay transición con doble clave publicada.

**Recomendación:** implementar importación de clave privada anterior y publicación temporal de ambas claves; acortar caché o versionar el well-known durante rotaciones; documentar y probar el procedimiento de rotación antes de usarlo.

### AUD-05 — Medio — Logs de WBA registran `target_url` completo

**Estado (2026-12-30):** corregido en `master` para registrar solo `target_host` y desplegado en producción el 2026-12-30T14:26Z (§3.5).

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

**Estado:** Corregido en `master` (2026-12-30, bloque B) y desplegado en producción el 2026-12-30T14:26Z: `GET /.well-known/security.txt` sirve `Contact`, `Expires`, `Canonical` y `Preferred-Languages`; test en `test/web-hygiene.test.ts`.

**Evidencia:** `GET /.well-known/security.txt` devuelve 404; no hay ruta estática equivalente en `src/`.

**Impacto:** no hay canal formal de divulgación de vulnerabilidades (RFC 9116); señal de madurez baja para auditores y clientes.

**Recomendación:** publicar `security.txt` con `Contact` (por ejemplo `mailto:sopothlark@gmail.com`), `Expires`, `Canonical` y `Policy` cuando exista; enlazarlo desde la web si aplica.

### AUD-10 — Bajo — `robots.txt` sin directivas propias ni `Sitemap`

**Estado:** Corregido en `master` (2026-12-30, bloque B) y desplegado en producción el 2026-12-30T14:26Z: `GET /robots.txt` con `Disallow` para `/app`, `/admin` y `/api` más `Sitemap`; `GET /sitemap.xml` con páginas públicas; test en `test/web-hygiene.test.ts`.

**Evidencia:** `/robots.txt` devuelve solo comentarios de `content-signal` de Cloudflare, sin `User-agent`, `Disallow` ni `Sitemap`.

**Impacto:** rastreadores no reciben guía explícita sobre `/app`, `/admin`, `/api` o rutas privadas; no es un control de acceso, pero mejora la higiene de indexación.

**Recomendación:** servir un `robots.txt` de la aplicación con directivas y `Sitemap` si se publica uno; opcional para el MVP.

### AUD-11 — Bajo — UUID de la cuenta fundadora en configuración pública

**Estado:** Corregido en `master` y Cloudflare (2026-12-30, bloque B): allowlist movida al secreto `CONNECTORS_BETA_ALLOWLIST`; `wrangler.toml` ya no publica el UUID; `CONNECTORS_BETA_USER_IDS` queda como nombre legacy local; tests en `test/config-hygiene.test.ts` y `test/connectors-registry.test.ts`.

**Evidencia:** `wrangler.toml` (repo público) incluye `CONNECTORS_BETA_USER_IDS = "usr_0669e96f-2e81-4bab-a8cf-b94a601fd089"`.

**Impacto:** no es un secreto, pero asocia públicamente la beta al identificador de la cuenta fundadora y facilita reconocimiento. El correo de soporte también es público y es intencional.

**Recomendación:** valorar mover la allowlist a variable/secret de entorno o aceptar el riesgo documentado; no usar identificadores como control de seguridad por sí solos.

### AUD-12 — Bajo — `/health` expone detalles internos del Cron

**Estado:** Corregido en `master` (2026-12-30, bloque B) y desplegado en producción el 2026-12-30T14:26Z: `/health` público devuelve solo `{ ok, app, db }`; el detalle de Cron queda en `/admin` y logs; runbook, SLO y `scripts/worker-rollback.sh` actualizados.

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

**Estado:** corregido en `master` el 2026-12-30 y desplegado en producción el 2026-12-30T14:26Z (bloque C); `F4-PAY-10` convertido a test normal. Remediación: keyring con `Object.create(null)`, comprobación `hasOwnProperty`/`typeof === 'string'` y rechazo de key ids reservados en configuración y verificación (403).

**Evidencia:**

- `src/modules/billing/paygate.ts` construye `publicKeys` como objeto plano en `getPayGateConfig` y `verifyPayGateSignatureWithKeyring` resuelve `const pem = publicKeys[normalizedId]`; el regex `/^[A-Za-z0-9._-]{1,32}$/` admite `__proto__`, `constructor` y `toString`.
- Con `x-paygate-key-id: __proto__` (o `constructor`/`toString`), `pem` es una propiedad heredada de `Object.prototype` (truthy, no string) y `pemToDer` lanza `TypeError`; `src/app.ts` lo captura en `onError`, registra `http.unhandled_error` y devuelve **500** en lugar del 403 fail-closed documentado.
- `F4-PAY-09` verifica en verde que no hay bypass de autenticación ni escrituras de orden/plan/audit; `F4-PAY-10` (entonces `it.fails`, hoy test normal en verde) codifica el 403 esperado.

**Impacto:** no se observó bypass de firma ni activación fraudulenta; el atacante solo consigue respuestas 500 y ruido en logs de error en un endpoint público. Es una desviación del contrato fail-closed y una fragilidad de implementación que puede enmascarar otros fallos.

**Recomendación:** usar `Map`, `Object.create(null)` o `Object.hasOwn(publicKeys, normalizedId)` con comprobación `typeof pem === 'string'`; rechazar key ids reservados también en configuración; convertir `F4-PAY-10` a test normal al corregir.

### AUD-16 — Medio — `PAYMENTS_ENABLED=false` no bloquea la activación por callback firmado

**Estado:** corregido en `master` el 2026-12-30 y desplegado en producción el 2026-12-30T14:26Z (bloque C); `F4-PAY-11` convertido a test normal. Remediación: `handlePayGateCallback` comprueba `paymentsEnabled` tras validar la firma y devuelve 503 con `no-store` sin escrituras; runbook actualizado (`phase5/p11-runbook.md`).

**Evidencia:**

- `src/modules/web/billing.ts` comprueba `paymentsEnabled(c.env.PAYMENTS_ENABLED)` en `handleBillingPage` y `handleCreateOrder`, pero `handlePayGateCallback` no lo comprueba: con configuración PayGate válida y firma RSA válida, devuelve 200 y llama a `applyPayGateCallback`.
- `src/modules/checker/index.ts` solo obtiene `getPayGateConfig` cuando `paymentsEnabled(env.PAYMENTS_ENABLED)` es true, por lo que con el flag apagado se omite la reconciliación; el callback sigue activando/extendiendo planes.
- `phase5/p11-runbook.md` define el flag como “Desactiva checkout y activación de planes”.
- `F4-PAY-11` (entonces `it.fails`, hoy test normal en verde): con `PAYMENTS_ENABLED=false` y callback firmado válido, la respuesta era 200, la orden pasaba a `paid` y el usuario a `starter`.

**Impacto:** el kill switch operativo de pagos no cumple su función principal ante un incidente (abuso, error de precio, problema del proveedor): los callbacks válidos de PayGate siguen activando o extendiendo planes. No es un bypass directo para un atacante sin la clave RSA de PayGate, y en producción el flag está en `true`; el riesgo se materializa al usarlo como control de incidentes.

**Recomendación:** comprobar `paymentsEnabled` en `handlePayGateCallback` antes de aplicar el callback (403/503 sin escrituras, con `no-store`) o separar explícitamente flags de checkout y activación si se quiere permitir pagos ya iniciados; alinear runbook, pruebas y reconciliación. Mientras no se corrija, el runbook advierte que el flag no detiene callbacks firmados.

### AUD-17 — Medio — El email del comprador permanece en `orders.checkout_url` tras borrar la cuenta

**Estado:** corregido en `master` el 2026-12-30 y desplegado en producción el 2026-12-30T14:26Z (bloque C); `F4-PAY-12` convertido a test normal. Remediación: `deleteAccount` limpia `checkout_url` e `ipn_token` de las órdenes del usuario y conserva los campos contables mínimos; no se ejecutó backfill de las órdenes existentes en producción (requiere backup y aprobación explícita).

**Evidencia:**

- `createPayGateCheckout` construye la URL `.../pay.php?...&email=${encodeURIComponent(email)}&...` y `createOrder` la guarda en `orders.checkout_url`.
- `src/modules/account/service.ts` (`deleteAccount`) anonimiza `users` (`email = NULL`, `github_login = 'deleted-user'`), revoca sesiones/API keys y borra monitores, reportes, snapshots y esperas, pero no modifica `orders`; el test existente `SET-*` confirma que la orden permanece `pending`.
- `blueprint/SCHEMA.md` y `/privacy` retienen `orders` al menos 3 años (objetivo 7) sin datos de tarjeta; `/privacy` promete eliminar datos personales en ≤30 días conservando solo órdenes y audit mínimos. `purgeExpiredData` no limpia `orders`.
- `F4-PAY-12` (entonces `it.fails`, hoy test normal en verde): tras `deleteAccount`, `checkout_url` conservaba `email=<email>`; las dos órdenes existentes en producción no se tocaron en esta auditoría ni en el bloque C (no se hizo backfill).

**Impacto:** un dato personal (email) queda almacenado durante años después del borrado de cuenta, en contradicción con la política de privacidad y la minimización; también puede persistir en backups D1. No es visible públicamente tras el borrado (la cuenta eliminada no inicia sesión y el admin es de solo lectura), pero afecta derechos de supresión y coherencia legal (P10).

**Recomendación:** al borrar la cuenta, limpiar o redactar `checkout_url` (por ejemplo `NULL` o URL sin `email`) y valorar limpiar `ipn_token` de órdenes pendientes, conservando los campos contables mínimos (`id`, plan, monto, proveedor, `provider_order_id`, `tx_hash`, fechas). Alinear `/privacy`/`SCHEMA.md`; si se aprueba, backfill puntual de órdenes existentes con backup previo.

### AUD-18 — Medio — Proxy de checkout sin allowlist, reenvía credenciales, CORS comodín y filtro de `domain` incompleto

**Estado:** corregido en `master` el 2026-12-30 y desplegado en producción el 2026-12-30T14:26Z (bloque C); `F4-PAY-13`..`F4-PAY-16` convertidos a tests normales. Remediación: allowlist `/pay.php` y `/process-payment.php` con GET/HEAD (404/405 para el resto), eliminación de `cookie`/`authorization`/`x-forwarded-*`/hop-by-hop y `Set-Cookie` en respuestas, sin `Access-Control-Allow-Origin: *`, normalización de `domain` (mayúsculas, percent-encoding, duplicados, `[]`, `%00`) y `no-store` en 2xx/3xx.

**Evidencia (`paygate-worker/index.ts`):**

- `forwardedPath = targetBase + incoming.pathname` reenvía cualquier ruta, y `handlePayGateProxy` reenvía cualquier método y body; una sonda con `POST /control/wallet.php` llegó al upstream simulado. El host destino es fijo (`PAYGATE_API_ENDPOINT`), no se observó escape a otro host/SSRF.
- Copia todas las cabeceras de la petición salvo `host`: `cookie` y `authorization` del cliente se reenvían al upstream; las respuestas `Set-Cookie` también pasan.
- En respuestas 2xx añade `Access-Control-Allow-Origin: *` y `Cache-Control: no-store`; los 4xx/5xx se ocultan como 404/502, pero los 3xx se devuelven tal cual sin `no-store` ni ACAO.
- `encodeRawQuery` solo elimina la clave cuyo nombre decodificado es exactamente `domain` (case-insensitive); `domain%5B%5D` (`domain[]`) y `domain%00` no se eliminan y llegan al upstream. El efecto real en PayGate no se verificó sin red/P11.
- `F4-PAY-13`..`F4-PAY-16` (entonces `it.fails`, hoy tests normales en verde) documentan allowlist, eliminación de credenciales, variantes malformadas y CORS/caché. Los comportamientos seguros de `domain` exacto/case/percent-encoded y `/process-payment.php` están cubiertos en verde por `F4-PAY-08`.

**Impacto:** el Worker público actúa como relay no autenticado hacia cualquier ruta del endpoint de PayGate (incluidas rutas de control no destinadas al navegador), reenvía cookies/credenciales del cliente a un tercero, permite lectura de respuestas proxeadas desde cualquier origen por CORS comodín y deja pasar variantes de `domain` capaces de confundir la normalización. No se confirmó impacto directo sobre cuentas/órdenes de AlertLark; el riesgo es de abuso del proxy, fuga de cabeceras y endurecimiento incompleto.

**Recomendación:** allowlist explícita de rutas y métodos del checkout hospedado (empezando por `/pay.php` y `/process-payment.php` según el flujo real verificado), rechazar el resto; eliminar `cookie`, `authorization`, `x-forwarded-*` y cabeceras hop-by-hop antes de reenviar; retirar el ACAO comodín o restringirlo al origen exacto si realmente se necesita; rechazar/normalizar variantes malformadas de `domain` sin romper la query cruda válida; añadir `no-store` a 3xx y sanear `Set-Cookie`/`Location`. Verificar el flujo real de PayGate y el alcance PCI (ver §3.6).

### AUD-19 — Medio — Borrado de cuenta incompleto para conectores y backups de bóveda en B2

**Estado:** cerrado en código (árbol de trabajo, sin commit ni deploy; 2026-12-31). `deleteAccount` (`src/modules/account/service.ts`) y `collectAgentStructuredRefs` (`src/modules/agent/cascade.ts`) recogen y borran las referencias de `agent-vault-backups` y eliminan `connections`, `oauth_connection_states` y `connector_usage_daily`; el test `AUD-19 desired` de `test/audit-phase5-adversarial.test.ts` es un test normal en verde. Residuo: commit, deploy y verificación funcional en producción.

**Evidencia:**

- `deleteAccount` (`src/modules/account/service.ts`) anonimiza `users`, revoca sesiones/API keys, borra monitores/reportes y filas `agent_*`, y elimina objetos B2 referenciados por `agent_snapshots.structured_ref` cuando recibe `env`; no borra `connections`, `oauth_connection_states` ni `connector_usage_daily`, y no enumera ni elimina los objetos `agent-vault-backups/<user>/<device>/<backup>.json` referenciados por `agent_vault_metadata.backup_ref`.
- `deleteAgentDataForUser` (`src/modules/agent/cascade.ts`) borra las filas D1 del agente y los objetos `structured_ref`, pero no borra los backups de bóveda (el test observa 0 llamadas `DELETE` a B2).
- `test/audit-phase5-adversarial.test.ts` (AUD-19): dos pruebas observadas en verde y un `it.fails` que codifica la purga deseada de filas de conectores/estado/usage y `DELETE` a `agent-vault-backups`.

**Impacto:** tras el borrado de cuenta permanecen tokens cifrados de terceros, estados OAuth y objetos cifrados de bóveda en B2; contradice la promesa de purga de `/privacy` y amplía la retención de secretos más allá de la vida de la cuenta. Los tokens están cifrados con el keyring, pero un compromiso futuro de la clave permitiría recuperarlos; el impacto es de privacidad, minimización y retención.

**Recomendación:** ampliar `deleteAccount`/`deleteAgentDataForUser` para borrar las tablas de conectores del usuario (respetando FKs/orden y auditando), listar/borrar por prefijo los objetos `agent-vault-backups/<user>/` (paginado, reintentos y fallo observable sin bloquear el borrado) y actualizar los tests/observabilidad; convertir el `it.fails` en test normal.

### AUD-20 — Medio — Páginas legales y exportación de datos no cubren conectores, agente, B2 ni ntfy

**Estado:** corregido parcialmente en código (árbol de trabajo, sin commit ni deploy; 2026-12-31; tests normales en verde). `/privacy` y `/terms` mencionan conectores, Backblaze B2 y ntfy; `buildDataExport` añade `agent_devices`, `agent_jobs` y `agent_snapshots`. Residuo: faltan `agent_vault_metadata`, `agent_approvals`, `agent_ntfy_settings` y `agent_push_subscriptions` en la exportación, y la revisión legal P10 sigue pendiente.

**Evidencia:**

- `renderPrivacyPage`/`renderTermsPage` (`src/modules/web/legal.ts`) no mencionan conectores, la app del agente, Backblaze B2 ni ntfy como tratamiento/subencargado; el test observado comprueba la ausencia de `backblaze`, `ntfy` y `connector` en `/privacy` y de `backblaze`/`connector` en `/terms`.
- `buildDataExport` (`src/modules/account/data-export.ts`) incluye `connections` y `connector_usage_daily`, pero omite todas las colecciones del agente (`agent_devices`, `agent_jobs`, `agent_snapshots`, `agent_vault_metadata`, `agent_approvals`, `agent_ntfy_settings`, `agent_push_subscriptions`).
- `test/audit-phase5-adversarial.test.ts` (AUD-20): dos pruebas observadas y dos `it.fails` (divulgación legal y exportación de dispositivos/jobs/snapshots).

**Impacto:** la política de privacidad y los términos describen un tratamiento menor que el real (tokens de conectores, datos del agente, backups cifrados en B2, notificaciones ntfy), y la exportación no permite ejercer el derecho de acceso/portabilidad sobre los datos del agente. Es una brecha de transparencia y RGPD (P10), no una fuga directa.

**Recomendación:** consensuar con la revisión legal P10 el inventario de datos, finalidades, retención, subencargados (Cloudflare, GitHub, PayGate, Backblaze B2, ntfy) y transferencias; actualizar `/privacy` y `/terms`; añadir a la exportación las colecciones del agente y probar el derecho de acceso/borrado de extremo a extremo (`it.fails` → tests normales).

### AUD-21 — Bajo — Carrera de un solo uso en `consumeOAuthState` (TOCTOU)

**Estado:** cerrado en código (árbol de trabajo, sin commit ni deploy; 2026-12-31). `consumeOAuthState` devuelve `null` si el `UPDATE` condicional cambia 0 filas; el test `AUD-21 desired` es un test normal en verde.

**Evidencia:**

- `consumeOAuthState` (`src/modules/connectors/service.ts`) hace `SELECT` de la fila, comprueba `used_at`/`expires_at`, ejecuta `UPDATE ... SET used_at = ? WHERE state_hash = ? AND used_at IS NULL` y devuelve la fila sin comprobar `meta.changes`.
- El test observado inyecta un D1 falso cuyo `UPDATE` cambia 0 filas y aun así devuelve la fila; `it.fails` `AUD-21 desired` espera rechazo cuando la actualización condicional pierde la carrera.

**Impacto:** en una carrera muy estrecha, dos callbacks concurrentes con el mismo `state` podrían superar la comprobación de un solo uso. Mitigaciones actuales: PKCE, código de autorización de un solo uso en el proveedor y estado con expiración; no se demostró canje doble ni escalada de privilegios. Es una desviación del invariante de estado de un solo uso.

**Recomendación:** exigir `meta.changes === 1` (o usar `UPDATE ... RETURNING` / transacción) antes de devolver la fila; si pierde la carrera devolver `null`/error y auditar. Convertir el `it.fails` en test normal.

### AUD-22 — Medio — OAuth de Shopify acepta un host arbitrario y el callback sin `shop` falla

**Estado:** parcial (árbol de trabajo; 2026-12-31). `src/modules/connectors/oauth-config.ts` valida el host con `^[a-z0-9][a-z0-9-]*\.myshopify\.com$` antes de construir la URL (rechaza `shop=evil.example`). El callback sigue llamando a `getOAuthConfig(provider, env)` sin `shop`, por lo que devuelve `provider_not_configured`; el estado OAuth no guarda la tienda. Pendiente persistir/validar `shop` en el estado, usarlo en el callback y añadir tests de start/callback.

**Evidencia:**

- `handleStartConnectionWeb` (`src/modules/web/connections.ts`) pasa `shop` del formulario a `getOAuthConfig(provider, c.env, shop)` sin validar el dominio `.myshopify.com`; con `shop=evil.example` responde 302 hacia el host indicado con `client_id`, `redirect_uri` y `state` (test observado).
- El callback sin `shop` llama a `getOAuthConfig` sin el parámetro de tienda y devuelve 303 `provider_not_configured` (test observado), por lo que el flujo Shopify no completa la configuración si el callback no reconstruye la tienda desde el estado/consulta.
- No hay un `it.fails` específico para AUD-22 en F5; los dos tests observados documentan el comportamiento actual.

**Impacto:** redirección abierta a un host arbitrario en un flujo OAuth autenticado (phishing y posible fuga de `state`/`client_id` al host malicioso) y flujo legítimo de Shopify roto sin `shop` en callback. No se demostró canje de código contra AlertLark por un tercero.

**Recomendación:** validar `shop` con el mismo regex de `source_config` (`^[a-z0-9][a-z0-9-]*\.myshopify\.com$`) antes de construir la URL; guardar la tienda validada en el estado OAuth (`server_url`/config) y usarla en el callback; rechazar hosts no permitidos y añadir tests de start/callback.

### AUD-23 — Alto (precondición: habilitar MCP) — Discovery OAuth MCP con SSRF y peticiones sin límites; callback sin `server_url`

**Estado:** cerrado en código (árbol de trabajo, sin commit ni deploy; 2026-12-31; precondición MCP apagado). `mcp-oauth.ts` valida URLs públicas con `validatePublicUrl`, usa `redirect: 'manual'`, timeout de 10 s y límite de 256 KB; `oauth-config.ts` valida endpoints de autorización/token/revocación; el callback persiste `server_url` en `config_json`; el test `AUD-23 desired` es normal en verde. **MCP está apagado en la beta actual** (`CONNECTORS_PROVIDERS` no lo incluye y `providerEnabled` lo desactiva por defecto); el hallazgo es precondicional a su habilitación.

**Evidencia:**

- `fetchJson`/`discoverProtectedResource`/`discoverAuthorizationServer` (`src/modules/connectors/mcp-oauth.ts`) llaman al `fetcher` con `GET` y `Accept: application/json` sin `validatePublicUrl`, sin `redirect: 'manual'`, sin `AbortSignal`/timeout y sin límite de tamaño/respuesta; el descubrimiento puede devolver `authorization_servers`/endpoints privados (`http://169.254.169.254` en el test observado) y el flujo los sigue.
- El callback MCP crea la conexión con `config_json = NULL` y no persiste `server_url`, aunque el estado lo contiene; el adaptador no puede resolver el endpoint MCP.
- `test/audit-phase5-adversarial.test.ts` (AUD-23): dos pruebas observadas (discovery a URL privada y callback sin `config_json`) y un `it.fails` que espera rechazo SSRF y peticiones acotadas.

**Impacto:** al habilitar MCP, SSRF hacia metadata/red interna desde el Worker, agotamiento de recursos por respuestas colgadas/grandes y conexiones MCP inutilizables por falta de `server_url`. Con MCP apagado no es explotable desde producción.

**Recomendación:** validar con `validatePublicUrl` toda URL de discovery/autorización/token/revocación (incluidas redirecciones manuales y DNS/rebinding), imponer timeout `AbortController`, límites de tamaño y número de saltos, guardar `server_url` validado en `config_json` y cubrir todo con tests; convertir el `it.fails` en normal al habilitar MCP.

### AUD-24 — Medio — `connection_id` de otro proveedor aceptado en start/callback

**Estado:** cerrado en código (árbol de trabajo; 2026-12-31). Start y callback rechazan un `connection_id` que no pertenece al usuario o a otro proveedor (`invalid_connection`); los tests `AUD-24 desired` son normales en verde.

**Evidencia:**

- `handleStartConnectionWeb` guarda `connection_id` del formulario en el estado OAuth sin comprobar que la conexión pertenezca al usuario y al mismo proveedor; el test observado inicia Stripe con `connection_id` de una conexión de otro proveedor.
- El callback sobrescribe tokens/configuración de esa conexión de otro proveedor y, si el objetivo no existe, redirige con éxito ignorándolo (dos tests observados). Los `it.fails` `AUD-24 desired` esperan rechazo en start y callback, y error visible si falta el objetivo.

**Impacto:** corrupción de integridad entre proveedores (una conexión Notion puede recibir tokens de Stripe, etc.) y mensajes de éxito engañosos; requiere sesión del propio usuario y códigos OAuth legítimos del proveedor, por lo que no se observó acceso entre usuarios.

**Recomendación:** validar propiedad y `provider` de `connection_id` al crear el estado y al consumirlo; rechazar cruce de proveedor, devolver error si el objetivo no existe y actualizar solo conexiones del proveedor correcto. Convertir los `it.fails` en tests normales.

### AUD-25 — Medio — Refresh sella con versión de clave antigua y reactiva conexiones revocadas

**Estado:** cerrado en código (árbol de trabajo; 2026-12-31). `updateConnectionTokens` usa la versión más alta del keyring, actualiza `token_key_version` y devuelve `null` si la conexión está revocada; los tests `AUD-25 desired` son normales en verde.

**Evidencia:**

- `updateConnectionTokens` (`src/modules/connectors/service.ts`) usa `existing.token_key_version` para `sealSecret` y el `UPDATE` no modifica `token_key_version`; el refresh de `getValidAccessToken` pasa por esta función, por lo que tras rotar el keyring los tokens renovados siguen sellados con la versión anterior.
- El mismo `UPDATE` fija `status = ?` (el refresh envía `'active'`) y `revoked_at = NULL` sin impedir actualizar una conexión revocada; los tests observados confirman el sellado con versión antigua y la reactivación de una conexión `revoked` con token nuevo. Los dos `it.fails` `AUD-25 desired` esperan versión actual y rechazo de conexiones revocadas.

**Impacto:** la rotación de claves de conectores no se completa para tokens renovados (riesgo de indisponibilidad al retirar la versión vieja) y una conexión revocada puede volver a `active` con credenciales nuevas si llega un refresh/callback, contradiciendo la revocación.

**Recomendación:** sellar con la versión vigente del keyring, persistir `token_key_version`, rechazar actualizaciones sobre conexiones `revoked` (o exigir reautorización explícita) y no limpiar `revoked_at` en refresh; añadir tests de rotación v1→v2 y de revocación. Convertir los `it.fails` en tests normales.

### AUD-26 — Medio — Allowlists vacías y proveedor `fake`/IDs desconocidos fallan abiertos

**Estado:** cerrado en código (árbol de trabajo; 2026-12-31). Las allowlists vacías de conectores, beta y proveedores fallan cerradas; la del agente también falla cerrada (solo `*` explícito habilita a todos); el test `AUD-26 desired` es normal en verde. La configuración actual de producción tiene allowlists no vacías, por lo que `fake` no está habilitado hoy.

**Evidencia:**

- `connectorsBetaAllowed` y `agentReaderBetaAllowed` devuelven `true` si la allowlist está vacía; `providerAllowedByAllowlist` también devuelve `true` con lista vacía.
- `providerEnabled` devuelve `true` para cualquier ID desconocido mientras `CONNECTORS_ENABLED=true` y la allowlist esté vacía (salvo el apagado explícito de MCP/WebMCP); `PROVIDERS` incluye `fake` (`authType: 'api_key'`). El test observado confirma allowlists vacías y `providerEnabled('fake') === true`; el `it.fails` `AUD-26 desired` espera fallo cerrado para conectores y agente.

**Impacto:** un entorno o despliegue al que le falte la variable de allowlist habilita todos los usuarios/proveedores y acepta IDs arbitrarios (incluido `fake`), ampliando la superficie de la beta cerrada; en producción actual las allowlists están definidas, pero el valor por defecto no es seguro.

**Recomendación:** fallo cerrado con allowlist vacía (si se quiere “todos”, usar un valor explícito `*`), validar que el proveedor exista en el registro y retirar `fake` del catálogo de producción o aislarlo tras un flag de test; añadir tests de configuración vacía/desconocida. Convertir el `it.fails` en test normal.

### AUD-27 — Bajo — Revoke web ignora la allowlist beta y `providerEnabled`

**Estado:** parcial (árbol de trabajo; 2026-12-31). `handleRevokeConnectionWeb` comprueba `connectorsBetaAllowed` y redirige con `connectors_disabled` fuera de la beta; sigue sin comprobar `providerEnabled`. Pendiente decidir/documentar si revocar debe permitirse y aplicar el gate de proveedor de forma coherente.

**Evidencia:**

- `handleRevokeConnectionWeb` (`src/modules/web/connections.ts`) exige sesión y llama a `revokeConnection` pero no comprueba `connectorsBetaAllowed` ni `providerEnabled(provider)`; el test observado revoca una conexión de un usuario fuera de la allowlist. En cambio, el endpoint/API directo `revokeConnection` limpia tokens y desactiva monitores dependientes (control positivo AUD-37).

**Impacto:** un usuario retirado de la allowlist beta conserva la capacidad de revocar sus propias conexiones; no permite crear ni leer datos y el efecto es destructivo solo sobre su propia cuenta, por lo que el impacto es bajo; es una inconsistencia de gate.

**Recomendación:** decidir si revocar debe estar siempre permitido (documentarlo) o aplicar el mismo gate beta/proveedor en la ruta web; como mínimo comprobar `providerEnabled` de forma coherente y añadir test.

### AUD-28 — Medio — `custom_api` permite escritura y ambos adaptadores custom permiten override de `Authorization`

**Estado:** cerrado en código (árbol de trabajo; 2026-12-31). `custom_api` y `custom_oauth` rechazan métodos de escritura (solo GET/HEAD) y cabeceras sensibles (`authorization`, `cookie`, `host`, `content-length`); `validateSourceConfig` valida `method`; el test `AUD-28 desired` es normal en verde.

**Evidencia:**

- `customApiAdapter.getSnapshot` (`src/modules/connectors/providers/custom_api.ts`) toma `method` de `config`, envía `body` si no es `GET` y copia `config.headers`; solo añade `Authorization: Bearer <token>` si no existe una cabecera `authorization`, por lo que el config puede sustituirla. El test observado envía `DELETE` con body/headers y confirma que `validateSourceConfig('custom_api', ... method: DELETE)` no lanza.
- `customOauthAdapter.getSnapshot` (`src/modules/connectors/providers/custom_oauth.ts`) fija primero `Authorization: Bearer <token>` y luego copia `config.headers`, de modo que un `Authorization` del config sobrescribe el token almacenado (cubierto también en el `it.fails` `AUD-28 desired`).
- El `it.fails` espera rechazo de métodos de escritura y de override de `Authorization` en ambos adaptadores.

**Impacto:** se rompe la garantía de conectores solo lectura (una comprobación de monitor puede ejecutar `DELETE`/escrituras en la API del cliente) y el config puede sustituir la credencial que el Worker debería imponer; el `source_config` lo controla el dueño del monitor, por lo que no se observó escalada entre usuarios, pero sí riesgo de efectos destructivos, confusión de auditoría y contrato incumplido.

**Recomendación:** permitir solo `GET`/`HEAD`, rechazar `body` y cabeceras sensibles (`authorization`, `cookie`, `host`, hop-by-hop) en config, establecer siempre la cabecera de autorización desde el token del Worker después de las cabeceras de config y validar el método en `validateSourceConfig`; tests para `custom_api` y `custom_oauth`. Convertir el `it.fails` en test normal.

### AUD-29 — Medio — `isReDoSSafe` deja pasar cuantificadores anidados/alternancia (ReDoS)

**Estado:** cerrado en código (árbol de trabajo; 2026-12-31). `isReDoSSafe` rechaza grupos de alternancia cuantificados (`(a|aa)+$`) y grupos anidados con cuantificador (`((a+))+$`); el test `AUD-29 desired` es normal en verde.

**Evidencia:**

- `isReDoSSafe` (`src/modules/connectors/conditions.ts`) solo rechaza el patrón de un grupo con cuantificador seguido de cuantificador y `(...|...)*`; los patrones `(a|aa)+$` y `((a+))+$` pasan la heurística y se evalúan con `RegExp.test` (test observado `triggered: true`).
- El `it.fails` `AUD-29 desired` espera que ambos patrones se rechacen/no se evalúen. El límite de entrada es 10.000 caracteres, pero el backtracking costoso puede agotar CPU del Worker.

**Impacto:** un usuario autenticado con permiso para crear reglas/condiciones puede provocar consumo de CPU y timeouts en el Worker (DoS de la instancia/cola), afectando a otros trabajos según concurrencia; no hay ejecución de código ni fuga de datos.

**Recomendación:** sustituir la heurística por un validador conservador (rechazar cualquier alternancia dentro de grupos cuantificados, grupos anidados con cuantificadores, superlativos y cuantificadores anidados) o usar un motor lineal tipo RE2; añadir pruebas de estrés con patrones maliciosos y medir tiempo; convertir el `it.fails` en test normal.

### AUD-30 — Medio — Metadata de bóveda sin validar `backup_ref`/KDF y backup sin esquema de envelope

**Estado:** cerrado en código (árbol de trabajo; 2026-12-31; precondición agente apagado). La metadata valida que `backup_ref` empiece por `agent-vault-backups/<userId>/` y los rangos KDF (iterations/parallelism/version=19); `uploadAgentVaultBackup` valida `version` numérico y objeto `envelope`; los tests `AUD-30 desired` son normales en verde.

**Evidencia:**

- `handleAgentVaultMetadataApi` (`src/modules/agent/routes.ts`) valida `backup_ref` solo por regex de caracteres y lo guarda; acepta `agent-vault-backups/usr_other/dev_other/backup.json` de otro usuario y `kdf_params` con valores arbitrarios (`memory_kib: 999999999`, `iterations: 0`, `parallelism: 0`, `version: 99`), sin rangos ni verificación de propiedad. El test observado obtiene 201; el `it.fails` espera 400.
- `uploadAgentVaultBackup` (`src/modules/agent/vault-backup.ts`) solo comprueba JSON objeto y tamaño ≤512 KB; acepta `{"not":"an-envelope"}` como backup válido (test observado); el `it.fails` espera validación de la forma del envelope cifrado.

**Impacto:** un dispositivo/usuario puede apuntar metadata a un objeto B2 ajeno (ambigüedad de propiedad y riesgo en futuras lecturas/borrados), fijar parámetros KDF que consuman memoria excesiva al desbloquear en el cliente y almacenar backups que no son envelopes válidos. El Worker no ve secretos en claro y no se encontró ruta GET de descarga; el impacto es integridad/disponibilidad y claridad de tenencia.

**Recomendación:** derivar `backup_ref` en servidor a partir del usuario/dispositivo/backup autorizado o validar el prefijo `agent-vault-backups/<userId>/`, limitar `kdf_params` a rangos/documento de `vault-core` (memoria, iteraciones, paralelismo, versión) y validar el esquema del envelope (version, salt/nonce/hex, wrapped DEK keychain/recovery, payload, tamaños) al subir; tests con `it.fails` convertidos.

### AUD-31 — Bajo — ntfy acepta topics débiles, no devuelve el `consentAt` persistido y envía sin timeout

**Estado:** cerrado en código (árbol de trabajo; 2026-12-31; precondición agente apagado). `isValidNtfyTopic` exige ≥4 caracteres distintos, `saveNtfySettings` persiste y devuelve el `consentAt` real y `sendNtfyNotice` usa timeout de 10 s; el test `AUD-31 desired` es normal en verde.

**Evidencia:**

- `isValidNtfyTopic` (`src/modules/agent/ntfy.ts`) solo comprueba longitud 16–64 y alfabeto; acepta `aaaaaaaaaaaaaaaa` aunque el generador use 24 bytes aleatorios. El test observado lo guarda con `enabled: true`; el `it.fails` espera rechazo.
- `saveNtfySettings` usa `COALESCE(agent_ntfy_settings.consent_at, excluded.consent_at)` en D1 pero devuelve `consentAt: now`; tras guardar con 1000 y luego 2000, la base conserva 1000 y la función devuelve 2000 (test observado).
- `sendNtfyNotice` hace `fetcher(...)` sin `signal`/timeout (el test observado confirma `signal` indefinido; el `it.fails` añade la expectativa de señal definida).

**Impacto:** un topic adivinable permite a terceros suscribirse a avisos genéricos (sin PII ni contenido de página, según el diseño); el `consentAt` inconsistente dificulta auditoría/consentimiento; la ausencia de timeout puede retener peticiones del Worker.

**Recomendación:** exigir topics generados con alta entropía (prefijo `alertlark-` + base64url de 24 bytes o comprobar diversidad mínima), devolver el `consent_at` leído de D1/RETURNING, y añadir `AbortController` con timeout y límite de respuesta a `sendNtfyNotice`; tests.

### AUD-32 — Medio — `completeAgentJob` funciona sin lease, sobre jobs `paused` y acepta baseline/captured_at del cliente

**Estado:** cerrado en código (árbol de trabajo; 2026-12-31; precondición agente apagado). `completeAgentJob` exige lease activo, rechaza jobs `paused`, deriva `is_baseline` (primer snapshot) y `captured_at` en servidor; los tests `AUD-32 desired` son normales en verde. **`AGENT_READER_ENABLED=false` en producción.**

**Evidencia:**

- `completeAgentJob` (`src/modules/agent/jobs.ts`) solo valida el lease si `input.leaseId` está presente; sin lease acepta completar el job. Además solo rechaza `done`/`failed`, no `paused`.
- El snapshot usa `isBaseline: input.isBaseline === true` y `capturedAt: input.capturedAt ?? now` del cliente; el test observado completa sin lease, con `deviceId: dev_attacker`, y guarda `is_baseline = 1, captured_at = 1`; también completa un job `paused`. Dos `it.fails` esperan lease activo, rechazo de `paused` y baseline/captured_at derivados del servidor.

**Impacto:** al activar el agente, una API key del usuario podría cerrar jobs sin lease, forzar un baseline falso o fechas arbitrarias y manipular la retención (el baseline activo no se purga), afectando la integridad de snapshots y Evidence Reports derivados.

**Recomendación:** exigir lease activo no expirado del mismo dispositivo para completar (o un flujo explícito distinto), rechazar jobs `paused`/no leasables, calcular `is_baseline` en servidor (primer snapshot o regla de baseline) y usar el reloj del servidor para `captured_at`; tests convertidos.

### AUD-33 — Bajo — Lease expirado fija el job al dispositivo anterior y `release` acepta leases expirados

**Estado:** cerrado en código (árbol de trabajo; 2026-12-31; precondición agente apagado). Un job puede re-leasearse a otro dispositivo si el lease expiró; `releaseAgentJobLease` ignora leases expirados y no cambia el estado; los tests `AUD-33 desired` son normales en verde.

**Evidencia:**

- `leaseAgentJob` rechaza con `job_assigned_other_device` si `job.device_id` existe y difiere del solicitante, sin comprobar si el lease asociado expiró; tras expirar, otro dispositivo no puede re-leasear el job (test observado). El `it.fails` espera re-lease correcto tras expiración.
- `releaseAgentJobLease` selecciona el lease sin `expires_at > now`, por lo que acepta un lease expirado y devuelve el job a `pending` (test observado); el `it.fails` espera `false` y estado intacto.

**Impacto:** jobs atascados asignados a un dispositivo que ya no está activo (disponibilidad del agente) y mutaciones de estado sobre leases caducados; sin impacto de confidencialidad.

**Recomendación:** considerar expirado un lease para liberar la asignación y permitir re-lease atómico a otro dispositivo; condicionar `release` a `expires_at > now`, limpiar `device_id`/estado de forma coherente y cubrir con tests. Convertir los `it.fails` en normales.

### AUD-34 — Medio — Number matching: espacios no normalizados y verificación sin vínculo de dispositivo/dirección

**Estado:** cerrado en código (árbol de trabajo; 2026-12-31; precondición agente apagado). `normalizeApprovalCode` recorta espacios; `verifyAgentApproval` liga `deviceId`/`direction` (403 `approval_context_mismatch`) y no reutiliza intentos agotados; el test `AUD-34 desired` es normal en verde.

**Evidencia:**

- `normalizeApprovalCode` (`src/modules/agent/approvals.ts`) aplica `/^\d+$/` antes de `trim()`, por lo que `' 123456 '` devuelve `null` (test observado); el `it.fails` espera `'123456'`.
- `createAgentApproval` guarda `device_id` y `direction`, pero `VerifyAgentApprovalInput`/`verifyAgentApproval` no reciben ni validan dispositivo/dirección y el `UPDATE` final solo condiciona `used_at IS NULL AND expires_at > ?` (no revalida `attempts < max_attempts` ni el binding). La spec E10 exige código ligado a `job_id`, `user_id` y `device_id`; el test `E10-01` existente cubre límite secuencial de 5 intentos, rate limits 10/10 min, TTL 5 min y single-use.
- `it.fails` `AUD-34 desired` espera `trim` y rechazo con dispositivo/dirección incorrectos, aceptación con los correctos.

**Impacto:** fricción para códigos con espacios y, al activar el agente, posibilidad de consumir una aprobación desde un contexto de dispositivo/dirección no previsto o de que una carrera concurrente supere el tope de intentos (el UPDATE no incluye `attempts < max_attempts`). Mitigado por TTL, rate limit y single-use; no se observó bypass completo en pruebas secuenciales.

**Recomendación:** normalizar con `trim()` antes del regex, incluir `deviceId` y `direction` en la verificación y en el `SELECT`/`UPDATE` condicional con `attempts < max_attempts`, y actualizar la spec/API si el endpoint debe recibirlos; pruebas de contexto incorrecto y concurrencia. Convertir el `it.fails` en normal.

### AUD-35 — Alto — Web Bot Auth: cualquier API key firma cualquier URL y la verificación ignora `Signature-Agent`, `alg`/`tag` y ventana

**Estado:** cerrado en código con residual (árbol de trabajo, sin commit ni deploy; 2026-12-31). **En producción está desplegado `2fa5759` con `requireApiKey` desde el 2026-12-30T14:26Z**, por lo que el oráculo sin autenticación de AUD-03 ya no está expuesto. En el árbol de trabajo la API exige además `WEB_BOT_AUTH_SIGNING_ENABLED=true` (403 si no; no está en `wrangler.toml`), `signRequest` cubre `@authority`, `@path` y `signature-agent`, y `verifySignature` exige `Signature-Agent` del header, `alg="ed25519"`, `tag="web-bot-auth"`, ventana `created`/`expires` y `@path`; el test `AUD-35 desired` es normal en verde. Residual: autorización por job/dominio, rate limit, `agent_keys` y componentes `@method`/`@query`/body pendientes; no activar `WEB_BOT_AUTH_SIGNING_ENABLED` en producción hasta decidir.

**Evidencia:**

- `POST /api/v1/web-bot-auth/sign` (`src/app.ts`, `src/modules/webbotauth/routes.ts`) exige API key pero no autoriza operador, job, dominio destino ni propósito; el test observado con una API key ordinaria firma `https://victim.example/private?token=abc` y obtiene 200. El `it.fails` espera 403 sin autorización de operador/job.
- `signRequest` (`src/modules/webbotauth/signing.ts`) solo cubre `@authority` y `signature-agent`; no firma método, path, query ni body, por lo que esas partes pueden alterarse sin romper la firma. El `it.fails` espera al menos `@path` o `@target-uri`.
- `verifySignature` construye la base con `signatureAgentUrl` recibido como argumento, no con `headers['Signature-Agent']`: un header `Signature-Agent` alterado a `https://evil.example` sigue verificando `true` (test observado; el `it.fails` espera `false`). Acepta `alg="none"` y `tag="anything"` si la firma criptográfica es válida, y una ventana de 1 h (el test observado verifica a los 30 min con `expires=created+3600`; el `it.fails` espera rechazo fuera de ventana y de parámetros no permitidos).
- El `it.fails` cubre además la expectativa de rechazo de firma no autorizada.

**Impacto:** en `master`, cualquier cliente con una API key de AlertLark puede obtener firmas con la identidad del operador para URLs arbitrarias (suplantación ante sitios que confíen en el directorio WBA), y las firmas no ligan path/query/método; la verificación es demasiado laxa para confiar en `Signature-Agent`/parámetros. No se encontró integración de autorización por job todavía (WB-5/integración pendiente). Es un bloqueo para usar WBA con el agente; no desplegar la ruta de firma con acceso general sin corregir.

**Recomendación:** autorizar la firma por operador/job/dominio permitido (con `agent_keys`/capability por job, rate limit y auditoría), incluir componentes RFC 9421 suficientes (`@method`, `@path`, `@query`/`@target-uri`, body digest si aplica), verificar estrictamente `alg="ed25519"`, `tag="web-bot-auth"`, `keyid` contra el JWKS, `Signature-Agent` del header y ventana corta con protección de replay; pruebas de manipulación de path/query/método, header, alg/tag/ventana y clave rotada. Convertir el `it.fails` en normal.

### AUD-36 — Medio (precondición: habilitar MCP) — Audiencia MCP fail-open y JWT decodificado sin verificar firma

**Estado:** parcial (árbol de trabajo; 2026-12-31; precondición MCP apagado). `validateMcpAudience(null/undefined)` devuelve `false` y el test `AUD-36 desired` es normal en verde; `src/modules/connectors/adapters.ts` sigue omitiendo la comprobación si `aud` es `null` y `extractTokenAudience` decodifica el JWT sin verificar firma. Pendiente fallar cerrado en el adaptador y verificar firma/`iss`/`exp`/`nbf`/`aud` contra JWKS.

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

**Estado:** abierto como decisión de producto (Fase 5, 2026-12-30); no confirmado como vulnerabilidad; sin cambios el 2026-12-31 (`handleCreateConnectionWeb` sigue forzando `api_key` para proveedores no `custom_*`).

**Evidencia:** `handleCreateConnectionWeb` (`src/modules/web/connections.ts`) fuerza `authType: 'api_key'` para cualquier proveedor que no sea `custom_api`/`custom_oauth`, incluidos OAuth como Notion; el formulario muestra “Access token (optional for OAuth providers)”. El test observado crea una conexión `notion` con token pegado y obtiene `auth_type = api_key`, `status = active` sin configurar `CONNECTOR_NOTION_CLIENT_ID`.

**Impacto/decisión:** permite usar el token manual como alternativa a OAuth (sin client IDs/secretos), útil para beta, pero puede confundir el estado de autorización, saltarse scopes OAuth y ampliar la superficie si no es intencional. No se observó escalada; el token lo aporta el propio usuario.

**Recomendación:** confirmar si es un modo soportado; si no, restringir el alta manual a proveedores `api_key`/`custom_*` y mostrar OAuth solo con su flujo; si se mantiene, documentarlo y ajustar etiqueta/auth_type/adaptadores y pruebas.

### AUD-39 — Medio — Endurecimiento criptográfico pendiente en `vault-core` (AAD, zeroize y versión)

**Estado:** abierto (Fase 5, 2026-12-30; confirmado 2026-12-31); sin remediación aplicada. `agent-app/vault-core` no tiene cambios en el árbol de trabajo; `cargo test --offline` sigue en 6 passed / 1 ignored (`calibration_probe`).

**Evidencia (`agent-app/vault-core/src/vault.rs`):**

- AES-256-GCM con nonce aleatorio de 12 bytes, Argon2id v0x13, recovery code de 20 bytes/160 bits en hex, passphrase mínima de 12 caracteres y DEK zeroize tras uso; vectores y round-trip en verde.
- No se usa AAD en `wrap_key`/`unwrap_key` ni en `encrypt_payload`/`decrypt_payload`, y `derive_recovery_kek` llama a Argon2 con `associated_data = None`: `version`, `salt`, `kdf_params`, propósito (keychain/recovery/payload) y contexto del vault no quedan autenticados; `VaultEnvelope.version` no se valida en `unlock_*`/`seal_*`.
- El `Vec<u8>` plano de `unwrap_key`/`decrypt_payload` no se zeroiza y las KEK (keychain/recovery) no se zeroizan tras derivar/usar; solo se zeroiza el DEK y el password de recuperación.

**Impacto:** manipulación/misbinding de campos del envelope (por ejemplo cambiar versión/salt/KDF o mezclar wrapped DEK/payload entre contextos) no se detecta por AES-GCM, y material clave puede permanecer en memoria del proceso. El riesgo es local/offline en la app de escritorio, no una exposición remota. La calibración Argon2id sigue pendiente (`calibration_probe` ignorada).

**Recomendación:** usar AAD que ligue versión, propósito, usuario/dispositivo/vault y parámetros; validar `version` al desbloquear/sellar; zeroizar plaintexts y KEKs con `Zeroizing`/`zeroize`; añadir pruebas de tamper de versión/AAD y documentar la calibración.

### AUD-40 — Medio — Updater Tauri sin endpoint de manifiesto en el Worker y pubkey fuera del repo (no verificable offline)

**Estado:** abierto / no verificable offline (Fase 5, 2026-12-30; confirmado 2026-12-31); sin cambios en Tauri (`tauri.conf.json` mantiene el placeholder de `pubkey` y el endpoint `/agent-updater/...` sigue inexistente en `src/app.ts`).

**Evidencia:**

- `agent-app/src-tauri/tauri.conf.json` declara `updater.pubkey = "REPLACE_WITH_OUT_OF_REPO_UPDATER_PUBLIC_KEY"`, `createUpdaterArtifacts: true` y endpoint `https://alertlark.relvidra.workers.dev/agent-updater/{{target}}/{{arch}}/{{current_version}}`; `agent-app/README.md` documenta que el marcador es intencional y que la clave pública/privada real se inyecta y respalda fuera del repo; `test/a11y/agent-app.test.ts` (`E8-05`) espera el marcador.
- No existe ruta `/agent-updater/...` ni handler de manifiesto en `src/app.ts`/`src/` (búsqueda estática), por lo que un cliente con el updater habilitado no puede descargar actualizaciones del endpoint configurado.
- No se compiló la app Tauri real ni se probó el updater firmado en este entorno offline (faltan toolchain/desktop); CSP y capabilities mínimas se revisaron estáticamente.

**Impacto:** la cadena de actualización no está completa: no hay endpoint de manifiesto/artefactos y la verificación de firma no se pudo ejecutar; un build con el placeholder no verificará actualizaciones. No hay evidencia de compromiso ni de clave privada en el repo (correcto).

**Recomendación:** implementar el endpoint de manifiesto firmado (versiones, notas, URL de artefacto, política de versión mínima) con artefactos firmados fuera del repo, o desactivar explícitamente el updater hasta que exista; añadir comprobación de build que falle si queda el placeholder en un release y prueba real de actualización firmada en Windows/macOS/Linux antes de beta.

### AUD-41 — Bajo — Contraste de bordes de UI del agente <3:1 y axe con `color-contrast` desactivado

**Estado:** parcial (árbol de trabajo; 2026-12-31). `agent-app/ui/styles.css` y `agent-app/mobile/styles.css` cambian `--border` a `#6b7280` en claro (4.50:1 sobre `--bg` y 4.83:1 sobre `--surface`) y `#94a3b8` en oscuro (6.72–7.04:1), ambos ≥3:1. Residual: `test/a11y/*.test.ts` sigue desactivando `color-contrast` en jsdom (limitación de jsdom) y la revisión manual/real P12 sigue pendiente.

**Evidencia:**

- Cálculo estático de tokens CSS (`agent-app/ui/styles.css` y `agent-app/mobile/styles.css`, mismos colores): `--border` `#b8c4d0` sobre `--surface` `#ffffff` = **1.77:1** (y 1.65:1 sobre `--bg` `#f5f7fa`); en oscuro `#4a5b6c` sobre `#18222d` = **2.30:1** (2.58:1 sobre `#0f1720`), por debajo de 3:1 para límites de componentes UI (WCAG 2.2 SC 1.4.11) en `section` e `input`.
- Contraste de texto alto: 8.06–16.62:1 en claro y 8.87–16.62:1 en oscuro; foco visible, skip link, objetivos de 44 px y `prefers-reduced-motion` presentes. `test/a11y/agent-app.test.ts` ejecuta axe en jsdom con `color-contrast` desactivado y `docs/qa/agent-app-wcag-2-2-aa.md` ya declara el contraste real y la revisión manual como pendientes.

**Impacto:** incumplimiento de un criterio WCAG 2.2 AA de percepción no textual en la app del agente (bordes de campos/secciones poco visibles); no afecta a seguridad ni a datos, y no se detectaron otros fallos críticos/serios en la revisión estática.

**Recomendación:** ajustar `--border` en claro/oscuro hasta ≥3:1 frente a superficie/fondo, ejecutar contraste real en navegador/Tauri y completar la checklist manual (teclado, zoom 200/400 %, lector de pantalla, alto contraste) en P12; actualizar `docs/qa/agent-app-wcag-2-2-aa.md` con evidencia.

### AUD-42 — Medio — `onError` registra tokens de `/feeds/<token>` y `/exports/<token>` sin redactar

**Estado:** cerrado en código (commit `7fe1c88`, 2026-12-31; sin deploy). `src/app.ts` `onError` usa `safeLogPath(c.req.path)` y los 2 tests de `test/audit-phase6-resilience.test.ts` son normales y verdes.

**Evidencia:**

- `src/app.ts` `onError` (~455–460) redacta únicamente rutas `/r/`; para el resto registra `c.req.path` sin pasar por `safeLogPath` (que sí redacta `/r/`, `/feeds/<token>` y `/exports/<token>` en `src/modules/shared/http.ts`).
- Un error no manejado en `GET /feeds/<token>.atom` o `GET /exports/<token>.wacz` emite `http.unhandled_error` con el token completo en el log.
- `npx vitest run test/audit-phase6-resilience.test.ts`: **1 archivo, 2 tests en `it.fails`** (archivo en verde).

**Impacto:** fuga de tokens secretos de feeds/exportaciones a Cloudflare Workers Logs (y a cualquier exportación de logs o consola), suficiente para acceder a contenido compartido sin autenticación si el log se expone o se conserva.

**Recomendación:** usar `safeLogPath(c.req.path)` (o redactar la ruta con el mismo helper) en `onError`; convertir los 2 `it.fails` en tests normales; revisar otros puntos que registren `c.req.path`/URL sin `safeLogPath`.

### AUD-43 — Alto — Restore remoto documentado inviable (`d1_migrations` PK duplicada) y sin restore probado ni RTO/RPO/BIA

**Estado:** abierto (Fase 6, 2026-12-30; confirmado 2026-12-31); documentación corregida para no prescribir el método inviable y `umask 077` añadido a `scripts/d1-restore-drill.sh`; restore remoto/Time Travel restore y rollback real no ejecutados; RTO/RPO/BIA sin aprobar; P13 sigue abierto.

**Evidencia:**

- El drill local con `backups/alertlark-pre-backfill-20261230T151341Z.sql` sobre D1 local temporal devolvió `RESULT: OK (39 tables and 6 critical hashes match)` (restore 5967–6967 ms; total 10871 ms), pero reaplicar el mismo export sobre una D1 local ya poblada falla con `UNIQUE constraint failed: d1_migrations.id: SQLITE_CONSTRAINT (extended: SQLITE_CONSTRAINT_PRIMARYKEY)`.
- Los runbooks anteriores indicaban `wrangler d1 execute --remote --file` sobre la base existente, método inviable; se reescribieron `phase3/rollback.md` y `phase5/p13-rollback-restore.md` con Time Travel o base nueva/importación gestionada.
- `wrangler d1 time-travel info` (solo lectura) devolvió bookmarks del 24–30 dic 2026 (BD creada `2026-12-24T09:56:49.430Z`) y falló para `2026-12-23T03:00:00Z`; bookmark actual anotado `0000001e-00000284-00005151-c107f1f3a4cb1c298c90b5f62ddd71c4`. **Restore remoto/Time Travel restore y rollback real no se ejecutaron**; retención 7/30 días no observable aún por antigüedad.
- No hay RTO/RPO/BIA aprobados ni objetivo de continuidad medido; el procedimiento de base nueva/importación gestionada no se ha ensayado contra Cloudflare.

**Impacto:** ante pérdida/corrupción de D1 no hay un procedimiento de recuperación remoto validado ni tiempo de recuperación garantizado; el procedimiento documentado podía fallar en el peor momento.

**Recomendación:** ensayar con autorización un restore remoto en base nueva (o Time Travel restore) con verificación de tablas/hashes y medición de RTO/RPO reales, documentar ventana de retención/limitaciones, aprobar RTO/RPO/BIA y cerrar P13 solo con evidencia del ensayo.

### AUD-44 — Medio — Backup semanal bloqueado por environment/revisor y B2 sin lifecycle, checksum, restore ni rotación

**Estado:** parcial (Fase 6, 2026-12-30; actualizado 2026-12-31, Fase 1). `scripts/d1-export-safe.sh` sustituye el redirect simple para evitar URLs firmadas; `scripts/b2-upload-backup.mjs` sube un sidecar `.sha256` y `scripts/b2-restore-backup.mjs` descarga, verifica el checksum y escribe en `0600` (4 tests `AUD-44` en verde). Siguen sin cambios en GitHub/B2 el lifecycle/retención, el ensayo de restore desde B2, la rotación de la application key y la ejecución semanal aprobada.

**Evidencia:**

- `.github/workflows/ci.yml`: `d1-backup` semanal (domingos 03:00 UTC) usa `environment: production`, que exige revisor obligatorio, por lo que cada ejecución semanal queda pendiente de aprobación humana; el único run `schedule` histórico (`52089234772`, 2026-12-27) es anterior a los backups a B2 y no hay ejecución semanal verificada.
- No hay lifecycle/retención configurada en el bucket B2, ni verificación de integridad/checksum de los objetos subidos, ni restore automatizado probado desde B2, ni rotación documentada de la application key de B2 (AUD-01/02 solo cubrieron subida y borrado de artefactos).
- Los backups pre-deploy sí se suben a B2 privado (evidencia del 2026-12-30, 41.695 bytes), pero sin esas garantías de ciclo de vida.

**Impacto:** el backup semanal puede no ejecutarse de forma autónoma (riesgo de backup vencido si no hay aprobación), y sin lifecycle/rotación/restore verificado la protección de datos y la recuperabilidad no están cerradas.

**Recomendación:** definir si `d1-backup` debe requerir aprobación o usar un entorno sin revisor con salvaguardas; configurar lifecycle/retención en B2; añadir checksum/verificación de tamaño; documentar y ensayar restore desde B2; establecer procedimiento de rotación de application key y ampliar secret scanning (`non_provider_patterns`/`validity_checks`) si es viable.

### AUD-45 — Alto — URL firmada del export D1 expuesta en logs públicos de CI (repositorio público)

**Estado:** mitigado en CI con residual de logs históricos (commit `7fe1c88` + Fase 1, 2026-12-31). `scripts/d1-export-safe.sh` se usa en los jobs `d1-backup` y `deploy`: captura stdout/stderr de `wrangler d1 export`, falla si la salida contiene URL/enlace firmado, redacta URLs en errores y fija `0600`; 2 tests `AUD-45` en verde. Revisión de los últimos 16 runs de CI (solo lectura, sin imprimir valores): solo `52768789672` contiene la línea de URL firmada (1 línea); la URL expiró y no quedan URLs vigentes. Residual: borrar/expirar ese log histórico (requiere autorización) o hacer privado el repo; la URL antigua puede persistir en copias de terceros.

**Evidencia:**

- `gh run view 52768789672 --log` mostró en el paso `Backup D1 before deploy` la URL firmada de exportación D1 de Cloudflare (validez 1 h) en los logs del run.
- El repositorio `albrth647-png/alertlark` es público y los logs de Actions son visibles públicamente; el valor no se transcribió y la URL ya expiró.

**Impacto:** durante la ventana de 1 h cualquier persona con acceso a los logs públicos podía descargar el export completo de D1 (que puede contener PII/datos de negocio), y los logs reenviados/almacenados por terceros o herramientas de CI amplían la exposición.

**Recomendación:** evitar imprimir URLs firmadas en logs (silenciar la salida de `wrangler d1 export`/herramientas que las impriman o redactar), revisar logs históricos y buscar si quedan URLs vigentes de otros runs; considerar sacar los logs de acceso público o usar un repositorio privado si el presupuesto lo permite; verificar con Cloudflare si la URL expirada no permite acceso residual.

### AUD-46 — Bajo — Backups locales con PII en permisos 0644/0755, sin cifrar ni retención

**Estado:** parcial (Fase 1, 2026-12-31). `backups/` quedó en `0700` y los 13 `.sql` en `0600`; `scripts/backup-hygiene.sh` aplica permisos, retención de 30 días (dry-run por defecto; `--apply` usa `shred -u` si existe y conserva el backup más nuevo) y tests `AUD-46` en verde. CI y `scripts/d1-restore-drill.sh` mantienen `umask 077`. Dry-run del 2026-12-31: `would remove=0 kept=13`; no se borró ningún backup. Pendiente: cifrado local y aplicar retención cuando venza algún backup.

**Evidencia:**

- 13 backups locales en `backups/` (347.184 bytes totales), permisos 0644 en archivos y 0755 en directorio, con PII sin cifrar; no hay política de retención/borrado y están ignorados por Git (`git check-ignore`).
- El backup `backups/alertlark-pre-backfill-20261230T151341Z.sql` se usó para el drill local.

**Impacto:** exposición local de datos personales a otros usuarios/procesos del entorno y acumulación indefinida de copias; riesgo bajo en un entorno de un solo fundador, pero relevante para higiene RGPD.

**Recomendación:** restringir permisos (`0600`/`0700`), cifrar o almacenar solo backups temporales necesarios, aplicar retención y borrado seguro, documentar en `phase5/hygiene.md` y no versionar nunca.

### AUD-47 — Medio — PayGate sin `/health` y smoke/rollback que no verifican el proxy

**Estado:** cerrado en código (commit `7fe1c88`, 2026-12-31; sin deploy). `paygate-worker/index.ts` sirve `/health` 200 `{ok:true,app:"alertlark-paygate"}` con `no-store`; `scripts/worker-rollback.sh` usa la URL del proxy con `--config paygate...`; el smoke de CI comprueba ambos `/health`.

**Evidencia:**

- `paygate-worker/index.ts` no expone `/health`; en producción `GET https://alertlark-paygate.relvidra.workers.dev/health` devuelve 404 `Payment page unavailable`.
- `scripts/worker-rollback.sh` usa por defecto `WORKER_URL=https://alertlark.relvidra.workers.dev` aunque se pase `--config paygate-worker/wrangler.toml`: con la URL principal da falso positivo y con la URL del proxy falla por 404; el smoke del deploy en CI solo prueba `/health` del Worker principal.
- La auditoría de Fase 4/6 verificó el Worker PayGate por despliegue y pruebas locales, pero no hay verificación de salud automática del proxy tras deploy/rollback.

**Impacto:** un fallo del proxy PayGate (checkout/callback) puede pasar inadvertido tras un deploy o rollback, afectando pagos y activación de planes sin alerta.

**Recomendación:** añadir `/health` mínimo al Worker PayGate (sin detalles), ajustar `worker-rollback.sh` para resolver la URL por `--config`/variable explícita y verificar ambos Workers en el smoke; añadir monitor externo.

### AUD-48 — Medio — Documentación de versión desplegada obsoleta

**Estado:** cerrado documentalmente (2026-12-31, pendiente de commit). Los documentos de estado/auditoría se actualizaron a la versión desplegada `11af101c`/`f6a991fe` (deploy `52768789672`, `2fa5759`); no se modificó producción. Queda el checklist de deploy para evitar deriva futura.

**Evidencia:**

- `docs/ops/status-clarification-2026-12-30.md`, `blueprint/MEMORY.md`, `AGENTS.md`, `README.md`, `phase5/README.md` y `phase5/p10-legal-fiscal.md` seguían citando producción `db75140d`/`45f2cbdc` y “AUD-03..18 pendientes de deploy manual” después del deploy manual `52768789672` sobre `2fa5759` (2026-12-30T14:26Z), que desplegó `11af101c`/`f6a991fe` e incluyó AUD-03..05 y AUD-09..18.
- Los documentos actualizados distinguen `master`, árbol de trabajo y producción; esta pasada también actualizó el plan de auditoría (§6.3) y los runbooks F6.

**Impacto:** riesgo operativo de tomar decisiones (rollback, shall not matter, soporte) con versiones inexistentes o de re-ejecutar trabajos ya desplegados; documentación contradictoria con evidencia real.

**Recomendación:** commitear/actualizar conjuntamente la documentación y añadir al checklist de deploy la actualización de los documentos de estado con IDs de versión y run; mantener un único lugar de verdad.

### AUD-49 — Medio — Observabilidad, SLO y alerta externa no cerrados (H14 confirmada)

**Estado:** abierto (Fase 6, 2026-12-30; confirmado 2026-12-31); H14 confirmada; sin configuración de UptimeRobot, error budget ni retención de logs.

**Evidencia:**

- `/health` público mínimo responde 200 con `ok`, `app` y `db`, comprobando D1 y Cron stale (`SLO_CRON_STALE_SECONDS=600`, 503 si vencido/sin fila); el detalle de Cron solo está en `/admin`. Producción verificada el 2026-12-30: `/health` 200 y `cron_heartbeat` fresco.
- No hay cuenta/monitor UptimeRobot ni otra alerta externa configurada o verificada; no se midió el error budget; los logs de Workers no tienen retención configurada en el repo; `runScheduled` procesa monitores en serie sin lock distribuido (no se observó solapamiento).
- `docs/ops/slo.md` y `docs/ops/cron-alert-runbook.md` describen el procedimiento, pero no hay evidencia de alerta activa; el único fundador es el único receptor (ver AUD-52).

**Impacto:** una caída de Worker, D1 o Cron puede pasar inadvertida hasta una revisión manual/aviso de usuario; sin error budget ni alertas no se puede cumplir SLO ni detectar degradaciones.

**Recomendación:** configurar un monitor externo gratuito (UptimeRobot u otro) sobre `/health` y alertas por email/webhook, verificar recepción; definir retención/exportación de logs; medir error budget y revisar el lock/solapamiento de `runScheduled`; documentar evidencia en `docs/ops/slo.md`.

### AUD-50 — Medio — Runbooks de incidente, brecha y continuidad incompletos

**Estado:** abierto (Fase 6, 2026-12-30; confirmado 2026-12-31); borradores añadidos en `phase3/incident-response.md`, `docs/ops/tabletop-2026-12-30.md` y runbooks asociados; no validados por asesor ni aprobados.

**Evidencia:**

- Antes de F6, `phase3/incident-response.md` no cubría la notificación de brecha RGPD (72 h) a autoridad/usuarios, la matriz de rotación ampliada de secretos (más allá de PayGate/WBA), comunicación/status page, ni la gestión operativa de reembolsos/contracargos; `phase3/rollback.md` prescribía un restore inviable.
- F6 añadió borradores mínimos (rotación ampliada, bifurcación RGPD/72 h, contacto con autoridad/soporte, plantilla de estado, RTO/RPO propuestos) y un tabletop de escritorio; permanecen sin validación legal, sin plantillas aprobadas, sin contacto con autoridad confirmado, sin RTO/RPO/BIA aprobados ni ensayados y sin status page.

**Impacto:** en un incidente real (fuga de datos, caída prolongada, cobro erróneo) no hay un procedimiento validado ni responsables/fechas aprobados, aumentando la exposición regulatoria (RGPD) y la pérdida de confianza.

**Recomendación:** validar con asesor el flujo de brecha/72 h y la matriz de encargados/retención; aprobar RTO/RPO/BIA y plan de comunicación/status page; ensayar el tabletop con decisiones registradas y fechas/dueños aceptados por el fundador; enlazar desde `README`/`AGENTS`/`blueprint/MEMORY.md`.

### AUD-51 — Medio — Pagos activos con P10/P11 abiertos y sin procedimiento operativo validado de reembolso/contracargo

**Estado:** abierto (Fase 6, 2026-12-30; confirmado 2026-12-31); H15 confirmada; sin pago real ni cambios de flags. `docs/ops/continuity.md` corregido: `PAYMENTS_ENABLED=false` sí detiene callbacks firmados con 503 sin escrituras (AUD-16).

**Evidencia:**

- `PAYMENTS_ENABLED=true` en producción desde 2026-12-25; P10 (revisión legal/fiscal y matriz ToS) y P11 (runbook de operación y pago real de prueba) siguen abiertos; no se ha ejecutado el pago real de prueba.
- No hay procedimiento operativo validado de reembolso, contracargo o cobro erróneo con PayGate, ni plantillas/SLA/registro de evidencia; `/refund-policy` promete revisión manual en 14 días.
- La verificación PCI SAQ A del proxy de checkout contra PayGate real sigue abierta; `phase5/p10-legal-fiscal.md`, `p11-runbook.md` y el tabletop documentan el borrador y los gaps.

**Impacto:** con pagos activos y sin runbook validado, un cobro erróneo/contracargo o una solicitud de reembolso puede gestionarse tarde o de forma inconsistente, con riesgo legal/reputacional y financiero.

**Recomendación:** definir y aprobar el procedimiento de reembolso/contracargo/cobro erróneo (responsable, plazos, evidencias, coordinación con PayGate, comunicación al cliente); completar P10 con asesor; ejecutar P11 solo con aprobación explícita y coordinación previa; verificar PCI SAQ A con el proveedor.

### AUD-52 — Medio — Bus factor único y sin plan de continuidad/contacto de respaldo

**Estado:** abierto (Fase 6, 2026-12-30; confirmado 2026-12-31); sin cambios organizativos.

**Evidencia:**

- Un solo fundador (`albrth647-png`) opera, despliega, aprueba el environment `production`, gestiona secretos/dominio y responde alertas; no hay contacto de respaldo ni plan de continuidad documentado ni status page.
- El tabletop de escritorio y los runbooks F6 reconocen que la ausencia del fundador bloquea deploy, backups (aprobación de environment), rotación de secretos y respuesta a incidentes.

**Impacto:** indisponibilidad prolongada y pérdida de control operativo/legal si el fundador no está disponible; riesgo de continuidad no mitigado.

**Recomendación:** documentar un plan de continuidad mínimo (contacto de respaldo, acceso de emergencia a Cloudflare/GitHub/B2 con custodia segura, procedimiento de recuperación de credenciales, status page/plantilla de comunicación) y revisar el bus factor con el asesor; no requiere servicios pagos si se usan mecanismos gratuitos y custodia adecuada.

## 5. Controles positivos verificados

- 13/13 pasos de `audit:local` con `exit=0` en la pasada inicial y **reejecutado completo tras Fase 5** (`lint`, `format:check`, `typecheck`, `knip`, `depcruise`, `madge`, `gitleaks`, `actionlint`, `shellcheck`, `semgrep`, tests y dry-runs de ambos Workers; 13/13 `exit=0`); 53/53 archivos y 477/477 tests de Workers en la pasada 1 (tras añadir Fase 4: 54/54 archivos y 497 tests: 490 passed + 7 expected fail; tras añadir Fase 5: **55/55 archivos y 548 tests: 519 passed + 29 expected fail**); 3/3 archivos y 25/25 tests de Node en la pasada 1 (con el bloque A del 2026-12-30: 4/4 archivos y 27/27 tests Node en verde); gitleaks/semgrep sin hallazgos; `lint`, `format:check`, `typecheck` y dry-runs de ambos Workers reejecutados tras Fase 5 con `exit=0`. **Actualización 2026-12-31 (incluida Fase 1):** `npx vitest run` actual: **57 archivos / 526 tests passed, 0 expected fail**; `npm run audit:local` actual: **13/13 controles `exit=0`** (Workers 57/526, Node/axe 6/36 con los 7 tests de `test/backup-scripts.test.ts`, `lint`/`format:check`/`typecheck`/dry-runs OK; log local no versionado); `cargo test --offline` 6 passed / 1 ignored.
- Restore drill local con 39 tablas y 6 hashes críticos coincidentes (reejecutado en F6 el 2026-12-30: `RESULT: OK`, restore 5967–6967 ms, total 10871 ms, solo `--local`); migraciones locales y remotas alineadas (22 aplicadas, 0 pendientes). El restore remoto/Time Travel restore, el rollback real y el restore desde B2 **no se ejecutaron** (AUD-43/44).
- Cabeceras de seguridad consistentes en rutas HTML, API, salud, admin y errores; `no-store` en respuestas sensibles; cookies con `HttpOnly; Secure; SameSite`.
- Well-known WBA público solo con clave pública Ed25519 `verify`; sin material privado.
- Rutas privadas y tokens inexistentes devuelven 401/302/404 esperados; reportes 404 con `noindex`.
- Repo sin backups SQL versionados; sin deploy keys ni webhooks; solo colaborador propietario; acciones de CI fijadas por SHA; permisos de token de Actions en `read`.
- Secretos de producción presentes con nombres coherentes (sin leer valores); PayGate solo usa `PAYGATE_API_ENDPOINT` además de su variable pública de checkout.
- `/health` en producción 200 con Cron fresco y 0 fallos consecutivos.
- Fase 4: canonicalización exacta de firma, fail-closed sin escrituras, matriz de callback (incluido umbral 60 % y normalización), rechazo tras borrado de cuenta, aislamiento de órdenes, logs/audit sin email/tx/cookie, reconciliación limitada a 8 intentos y validación de checkout/proxy `domain` exacto cubiertos en verde (`F4-PAY-01..09`). Tras el bloque C (2026-12-30, desplegado en producción desde las 14:26Z), `F4-PAY-10..16` también están en verde como tests normales.
- Fase 5: `test/audit-phase5-adversarial.test.ts` al corte con 51 tests (29 en verde y 22 `it.fails` que documentaban AUD-19..36/AUD-39..41); **actualización 2026-12-31:** el archivo queda con **22 tests normales en verde** (0 `it.fails`) tras la remediación en árbol de trabajo; `cargo test --offline` en `agent-app/vault-core` con 6 pruebas en verde, 0 fallidas y 1 ignorada (`calibration_probe`, sin cambios en Rust); controles positivos de keyring/OAuth config/revoke, aislamiento del well-known WBA, CSP/capabilities Tauri y vectores Rust (AUD-37).
- Fase 6 (2026-12-30): `/health` 200 y Cron fresco en producción; deploy manual `52768789672` sobre `2fa5759` verificado en solo lectura con `11af101c`/`f6a991fe` y AUD-03..18 desplegados; backup pre-deploy de 41.695 bytes en B2 privado; drill local de restore OK (39 tablas, 6 hashes, 5967–6967 ms); `wrangler d1 time-travel info` devolvió bookmarks del 24–30 dic 2026 (consulta de solo lectura, sin restore); `test/audit-phase6-resilience.test.ts` al corte con 2 `it.fails` (ninguno control cumplido); **actualización 2026-12-31:** AUD-42 corregido en `7fe1c88` y los 2 tests son normales en verde; AUD-47 corregido en código (`7fe1c88`, sin deploy). No se ejecutó la suite completa tras F6 por los cambios ajenos sin commitear en el árbol de trabajo; no se tocó código de producto en F6.
- Fase 7 (2026-12-30): snapshot limpio de `761b5f2` con `test/audit-phase6-resilience.test.ts`; `npx vitest run` 57 archivos/555 tests (531 passed + 24 expected fail), `vitest.a11y.config.ts` 5 archivos/29 tests passed, `cargo test --offline` 6 passed/1 ignored y `npm run audit:local` en worktree temporal limpio 13/13 controles `exit=0` (§3.9). **Actualización 2026-12-31:** commits `5c81bb8`/`bb385d4`/`776636c`/`7fe1c88`: `npx vitest run` 57 archivos/526 tests passed (0 expected fail); 36 hallazgos corregidos técnicamente/documentalmente; 14 riesgos abiertos/parciales (AUD-43/45 Altos) + AUD-38 decisión; 0 aceptados formalmente; Gate F7 no aprobado; cambios de código en `5c81bb8`, docs en `bb385d4`, sin deploy (§3.10).

## 6. Limitaciones y notas de método

- No se ejecutaron `POST/PUT/PATCH/DELETE` contra producción; la exposición de `POST /api/v1/web-bot-auth/sign` se documenta por código/test/flag y no por una firma real en producción.
- No se descargó el contenido de los artefactos de backup; la afirmación sobre datos se basa en el workflow (`wrangler d1 export`) y no en inspección del SQL.
- La descarga anónima de artifact devolvió 401 y la descarga con token del propietario 302; no se probó con una cuenta de terceros.
- La sonda `GET /auth/github` devolvió 302 y el código de `beginGithubAuth` inserta un estado OAuth efímero en D1; fue una navegación de sonda, sin completar login ni modificar datos de usuario. No se repitió.
- No se inspeccionaron ajustes de WAF, Bot Management, zonas DNS ni facturación de Cloudflare; el alcance fue Workers/D1/secretos mediante comandos de solo lectura.
- No se leyó el contenido de tablas con PII; solo conteos agregados.
- Los archivos de evidencia temporal están en `/tmp/opencode/audit-prod-20261230/` (fuera del repo) y no se versionan. No contienen valores de secretos.
- La pasada original de auditoría solo cambió documentación y no tocó producción. La remediación posterior aprobada el 2026-12-30 (AUD-01..05, §3.5) se preparó en commits sobre `master`; el primer push debía incluir el workflow ya corregido para no disparar un deploy. El deploy manual `52768789672` sobre `2fa5759` (2026-12-30T14:26Z) desplegó después `11af101c`/`f6a991fe` e incluyó AUD-03..05 y AUD-09..18. El bloque A (AUD-06..08) se ejecutó el 2026-12-30: `npm run audit:local` completo terminó con `exit=0` (13/13 controles, incluido depcruise, madge, gitleaks, semgrep, tests y dry-runs); tests Node 4/27 en verde, `actionlint`, `shellcheck`, `knip`, `prettier`, `eslint` y `typecheck` en verde; el job `static-audit` de CI pasó en el run `52735891333` del PR #13. En GitHub, `secret_scanning_non_provider_patterns` y `secret_scanning_validity_checks` siguen en `disabled` tras el PATCH.
- **Fase 4 solo con mocks locales:** no se llamó a PayGate real, no se usó el sandbox del proveedor (no confirmado), no se ejecutó pago real (P11) ni se inspeccionó su dashboard, su HTML real, la acción del formulario de tarjeta, la configuración de firma/rotación ni sus obligaciones PCI/SAQ A. El efecto real de `domain%5B%5D`/`domain%00` en PayGate y la aplicabilidad de SAQ A al proxy quedan como **no verificados**; no se leyeron secretos ni se hicieron escrituras en producción.
- Los 7 tests que documentaban AUD-15..18 con `it.fails` se convirtieron en tests normales al corregir el bloque C el 2026-12-30 (desplegado en producción desde las 14:26Z); el comportamiento contra PayGate real y el alcance PCI SAQ A siguen sin verificar.
- **Fase 5 solo local/mocks:** la revisión de conectores/MCP, agente/bóveda/Tauri/Android, WBA/RFC 9421, privacidad/legal y accesibilidad se hizo con D1 local, `fetch` simulado y claves de prueba; no se usó dispositivo real, Tauri/Android compilado, dominio propio ni ningún endpoint de producción con escrituras. No se leyeron valores de secretos, no se cambiaron flags ni migraciones y no se tocó código de producto. Al corte, los 22 `it.fails` de `test/audit-phase5-adversarial.test.ts` documentaban AUD-19..21, AUD-23..26 y AUD-28..36 y **no** son controles cumplidos; **actualización 2026-12-31:** se convirtieron en 22 tests normales en verde al corregir el código en el árbol de trabajo. AUD-22/27/38 se observaron sin `it.fails` (AUD-22/27 quedan parciales; AUD-38 decisión abierta); AUD-39..41 son hallazgos de revisión estática/Rust (AUD-39/40 abiertos; AUD-41 parcial).
- **Fase 7 (retest/cierre):** el retest se ejecutó sobre un snapshot limpio de `761b5f2` que excluye los cambios ajenos sin commitear del árbol de trabajo (por ejemplo, cambios en `src/` y `test/` de una posible remediación F5 en curso). No hubo revisión independiente externa, no se ejecutaron verificaciones funcionales en producción ni pagos reales; la documentación F6/F7 propia se commiteó en `776636c` y la remediación de código en `7fe1c88` + árbol de trabajo. La suite del snapshot incluye 24 `it.fails` (22 de F5 y 2 de F6) que no son controles cumplidos; **el árbol de trabajo actual tiene 0 `it.fails` y 526 tests en verde** (§3.10).
- **Alcance condicionado por flags:** `AGENT_READER_ENABLED=false` y MCP/WebMCP apagados en producción. Por ello AUD-23 (SSRF en discovery MCP), AUD-30..34 (metadata/backup de bóveda, ntfy, jobs/approvals) y AUD-36 (audiencia MCP fail-open) son **precondiciones a verificar antes de activar** esas superficies; no son explotables hoy desde producción. Actualización 2026-12-31: AUD-23 y AUD-30..34 están corregidos en el árbol de trabajo; AUD-36 queda parcial (adaptador omite la comprobación si `aud` es `null` y `extractTokenAudience` no verifica firma). Los hallazgos de OAuth/custom de conectores (AUD-21/22/24/25/26/27/28/29/38) aplican a la beta cerrada actual (solo fundador); AUD-21/24/25/26/28/29 están corregidos en el árbol, AUD-22/27 parciales y AUD-38 es decisión de producto. AUD-35 está corregido en código con residual (gate `WEB_BOT_AUTH_SIGNING_ENABLED`, `@path`, verificación estricta de header/alg/tag/ventana; faltan autorización por job/rate limit/`agent_keys`); no activar el flag en producción ni abrir WBA a más usuarios/agentes sin esa autorización. Los cambios de código de F5/F6 están en `5c81bb8` y sin desplegar.
- **No verificable offline:** build/ejecución real de Tauri 2 y del updater firmado, APK/checksum Android, calibración de Argon2id (`calibration_probe` ignorado), dominio propio/Cloudflare Verified Bots (WB-5), contraste real en navegador/Tauri y revisión manual WCAG (P12), revisión legal/fiscal externa (P10) y pago real (P11). `cargo test --offline` en `agent-app/vault-core` dejó 6 pruebas en verde, 0 fallidas y 1 ignorada.

## 7. Próximos pasos sugeridos

1. **AUD-01/AUD-02:** hecho lo aprobado (deploy manual, artefactos borrados, B2 privado y secrets); `master` y environment `production` protegidos el 2026-12-30 (AUD-08). Queda para F6/F7: lifecycle/retención/checksum/restore/rotación de B2 (AUD-44) y los dos ajustes de secret scanning que siguen desactivados.
2. **AUD-03/04/05:** corregidos y desplegados en producción el 2026-12-30T14:26Z (`52768789672`, `2fa5759`). Mantener pendiente la autorización por job/rate limit y la integración con `agent_keys` antes de usar WBA con el agente (ver AUD-35).
3. AUD-06/07/08 corregidos el 2026-12-30 (bloque A); el job `static-audit` pasó en CI en el run `52735891333` (PR #13).
4. AUD-09..14 corregidos y desplegados el 2026-12-30T14:26Z (bloque B): `security.txt`, `robots.txt`+`sitemap.xml`, allowlist en secreto `CONNECTORS_BETA_ALLOWLIST`, `/health` mínimo, gate del agente alineado y recibos/`_cf_KV` documentados.
5. AUD-15..18 corregidos y desplegados el 2026-12-30T14:26Z (bloque C): keyring seguro con key ids reservados rechazados (403), `PAYMENTS_ENABLED=false` bloquea el callback (503 sin escrituras), borrado de cuenta limpia `checkout_url`/`ipn_token`, proxy con allowlist `/pay.php` y `/process-payment.php`, sin credenciales reenviadas, sin CORS comodín, `domain` normalizado y `no-store` en 3xx; `F4-PAY-10..16` en verde. Queda valorar el backfill de órdenes existentes en producción con backup previo (no ejecutado).
6. **Fase 5 (AUD-19..41) — estado 2026-12-31:** AUD-19, 21, 23..26, 28..34 y 35 están corregidos en código (árbol de trabajo; tests normales en verde) con residuales en AUD-20 (faltan 4 colecciones de agente en la exportación y P10), AUD-35 (autorización por job/rate limit/`agent_keys`, `@method`/`@query`/body) y parciales en AUD-22 (guardar `shop` en estado/callback), AUD-27 (`providerEnabled` en revoke) y AUD-36 (fail-closed en adaptador y verificación JWT). Siguen abiertos AUD-38 (decisión), AUD-39 (Rust), AUD-40 (updater) y AUD-41 (manual P12). Pendiente: commitear/deployar los cambios, cerrar los residuales y retest formal.
7. **Fase 6 (AUD-42..52) — estado 2026-12-31:** AUD-42 (redacción en `onError`, 2 tests normales verdes) y AUD-47 (PayGate `/health`, URL del proxy en rollback, smoke de ambos Workers) están corregidos en `7fe1c88`; AUD-48 está corregido documentalmente; AUD-45 mitigado en CI (`scripts/d1-export-safe.sh` con guarda y redacción; revisados 16 runs, solo `52768789672` con URL ya expirada) con residual de borrado del log histórico; AUD-46 parcial (permisos `0700`/`0600`, `scripts/backup-hygiene.sh` y dry-run `would remove=0 kept=13`). Siguen abiertos/parciales: AUD-43 (restore/rollback remoto y RTO/RPO/BIA), AUD-44 (checksum/restore desde B2 implementados con tests; faltan lifecycle/retención B2, ensayo restore desde B2, rotación de application key y backup semanal aprobado), AUD-49 (monitor externo/error budget), AUD-50/51/52 (runbooks legales/brecha, reembolso/contracargo y continuidad/bus factor). Fechas propuestas por la auditoría (pendientes de aceptación): monitor/alerta 2027-01-08; brecha/rotaciones y procedimiento de reembolso 2027-01-15; restore/rollback probado y RTO/RPO/BIA 2027-01-29. Commitear los cambios pendientes del árbol de trabajo; no tocar los cambios ajenos.
8. **P10/P11 y PCI:** confirmar con PayGate/asesor el flujo real de checkout, la acción del formulario de tarjeta, el alcance SAQ A frente al proxy y los requisitos legales/fiscales; ejecutar el pago real de prueba solo con aprobación explícita y coordinación previa, registrando evidencia. P9 mantiene su trigger aprobado.
9. **Fase 7 (retest y cierre):** ejecutada en su parte técnica/documental el 2026-12-30 sobre snapshot limpio `761b5f2`; el 2026-12-31 se verificó el árbol de trabajo + `776636c`/`7fe1c88`: 36 corregidos técnicamente/documentalmente, 14 abiertos/parciales (AUD-43/45 Altos) + AUD-38, 0 `it.fails`, suite 57/526. **Gate F7 sigue pendiente de firma/aceptación del fundador, commit y deploy autorizado de los cambios de código, cierre de los 14 riesgos abiertos/parciales o aceptación temporal escrita, revisión independiente y controles continuos activados**. Antes de cerrar Gate F7: cerrar los residuales de §3.10, ejecutar los ensayos externos autorizados (restore/rollback, monitor externo, backup semanal/B2, P10/P11/P12) y commitear los cambios pendientes. No marcar P9–P13, Argon2id ni accesibilidad manual como cerrados sin evidencia reproducible; tampoco cerrar H14/H15 sin evidencia de remediación.

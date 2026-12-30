# Aclaración de estado — Web Bot Auth/C13-E12, conectores/MCP y documentación

**Fecha:** 2026-12-30  
**Carácter:** aclaración operativa y documental; no cambia código, flags, migraciones ni producción.  
**Fuentes primarias:** `wrangler.toml`, `src/app.ts`, `src/modules/webbotauth/`, `src/modules/connectors/`, `test/webbotauth*.test.ts`, `test/connectors-mcp*.test.ts`, `AGENTS.md`, `blueprint/MEMORY.md`, `phase5/` y comprobación pública de solo lectura de `GET https://alertlark.relvidra.workers.dev/.well-known/http-message-signatures-directory` el 2026-12-30.

> **Regla de lectura:** las menciones antiguas a `CONNECTORS_ENABLED=false`, “conectores no desplegados”, “C13/E12 diferido” o “agente documentado no implementado” en documentos fechados antes del 2026-12-29 son **históricas**. Esta aclaración y `blueprint/MEMORY.md` prevalecen para el estado vigente.

## 1. Web Bot Auth / C13-E12

| Aspecto | Estado vigente al 2026-12-30 | Evidencia |
|---|---|---|
| Implementación de código | **WB-1, WB-2, WB-3 y WB-4 implementados en `master`** en `src/modules/webbotauth/` (`service.ts`, `routes.ts`, `signing.ts`) y con tests `test/webbotauth*.test.ts` | Código y tests presentes en el repo |
| Directorio público | `GET /.well-known/http-message-signatures-directory` devuelve JWKS Ed25519 (`application/http-message-signatures-directory+json`, cache 86400) cuando el flag está activo y hay clave | Código `routes.ts`; respuesta pública 200 con clave `OKP/Ed25519` el 2026-12-30 |
| Firma | `src/modules/webbotauth/signing.ts` firma `@authority` y `signature-agent` con RFC 9421, ventana de 60 s, `Signature-Agent` de `APP_URL` | Tests de firma, verificación, URL alterada y expiración |
| Flag | `WEB_BOT_AUTH_ENABLED=true` en `wrangler.toml` (commits `df0b161` y posteriores); producción responde el well-known, por lo que el flag está activo y hay clave configurada | `wrangler.toml`; GET público 200 |
| Secretos | `WEB_BOT_AUTH_PRIVATE_KEY` y `WEB_BOT_AUTH_KEY_ID` configurados en Cloudflare según el plan E12; la clave privada no está en el repo ni en D1 | Plan E12 §8; directorio público prueba clave pública activa |
| Dominio | Origen actual `https://alertlark.relvidra.workers.dev`; **sin dominio propio** | `wrangler.toml` (`APP_URL`) |
| WB-5 / Verified Bots | **Diferido.** El protocolo funciona en `workers.dev` para verificadores manuales que consulten el well-known; Cloudflare Verified Bots/Bot Management exige dominio propio y registro (no disponible por presupuesto) | Plan E12 §2 y §12 |
| Integración con el agente lector | **No hay integración automática de firma con jobs del agente.** `AGENT_READER_ENABLED=false`; el agente no consume aún el endpoint de firma ni existe flujo de proxy por job | `src/app.ts`; ausencia de llamadas en `src/modules/agent/` |
| API de firma | `POST /api/v1/web-bot-auth/sign` existe y devuelve cabeceras firmadas para cualquier `target_url` HTTPS cuando el flag está activo. **Actualmente no tiene middleware de autenticación ni autorización por job en `src/app.ts`**; es un riesgo a revisar antes de activar el agente | `src/app.ts` línea de la ruta; `routes.ts`; `test/webbotauth-api.test.ts` |
| Rotación | El servicio contempla `WEB_BOT_AUTH_KEY_ID_PREVIOUS`, pero la clave privada anterior no se importa en `service.ts`; la rotación con dos claves debe revisarse antes de usarla | Revisión de `service.ts` |

**Conclusión E12/C13:** ya **no** es correcto decir “C13/E12 completamente diferido”. Lo correcto es:

- **WB-1 a WB-4 (protocolo + flag + API de firma) están implementados y activos en el Worker**, sobre `workers.dev`, con verificación manual posible.
- **WB-5 (dominio propio, Cloudflare Verified Bots y migración de claves) sigue diferido** por falta de dominio/presupuesto.
- **La integración real con el agente lector (firma/proxy autorizado por job) sigue pendiente** y el flag del agente está apagado.
- La API de firma sin autenticación y la rotación incompleta son riesgos abiertos que deben entrar en la auditoría antes de activar el agente.

## 2. Conectores / MCP / WebMCP

| Aspecto | Estado vigente al 2026-12-30 | Evidencia |
|---|---|---|
| Flag principal | `CONNECTORS_ENABLED=true` en `wrangler.toml` | `wrangler.toml`; commit `a3f49fa` |
| Beta cerrada | `CONNECTORS_BETA_USER_IDS` contiene solo la cuenta fundadora (`usr_0669e96f-2e81-4bab-a8cf-b94a601fd089`) | `wrangler.toml`; `connectorsBetaAllowed` en `registry.ts` |
| Proveedores permitidos | `google_workspace,notion,shopify,wordpress_woocommerce,stripe,hubspot,atlassian,microsoft365,custom_api,custom_oauth` | `wrangler.toml`; allowlist de proveedores |
| Custom | `CONNECTORS_CUSTOM_ENABLED=true`; `custom_api` y `custom_oauth` incluidos en la allowlist | `wrangler.toml`; `customConnectorsEnabled` |
| Cifrado de tokens | `CONNECTOR_TOKEN_KEY_VERSION=1`; secreto `CONNECTOR_TOKEN_KEY` v1 configurado en producción; tokens cifrados con AES-256-GCM y AAD | `wrangler.toml`; `MEMORY.md` 2026-12-29; código de conectores |
| Migración | `0008_connectors.sql` corregida y aplicada en D1 remota el 2026-12-28; `0001`–`0022` aplicadas en remoto | `AGENTS.md`, `blueprint/SCHEMA.md`, backups |
| Operatividad real | Implementación desplegada en beta cerrada para el fundador. Los proveedores OAuth necesitan `CONNECTOR_*_CLIENT_ID`/`_SECRET` aún no configurados; `custom_api` es el único operativo hoy con token del usuario | `MEMORY.md` 2026-12-29; `registry.ts` |
| MCP | Código MCP y OAuth MCP implementados y endurecidos (S12, tests `connectors-mcp*`). **Apagado en la beta actual:** no está en `CONNECTORS_PROVIDERS`, no existen `CONNECTORS_MCP_ENABLED`/`CONNECTORS_WEBMCP_ENABLED` en `wrangler.toml` y `providerEnabled()` devuelve `false` por defecto para `mcp` y `webmcp` | `wrangler.toml`; `registry.ts` líneas 178–226; tests MCP |
| WebMCP | Metadato y tests presentes, pero **sin adaptador real de navegador**; `monitorSourceTypeSupported()` excluye `webmcp` deliberadamente. No es una fuente funcional hoy | `registry.ts` líneas 208–226 |
| MCP como fuente `source_type` | `mcp` está en el `CHECK` de `0008` y en `monitorSourceTypeSupported()`, pero el gate `monitorSourceTypeEnabled()` exige beta + allowlist + `providerEnabled('mcp')`, que hoy es falso. Por tanto no está expuesto para usuarios ni para el fundador en la beta actual | `registry.ts`; `wrangler.toml` |
| MCP como protocolo de acceso | Aprobado como protocolo (no IA/LLM) y el código de cliente/servidor MCP existe, pero **no está habilitado como conector en producción** | `MEMORY.md`; `wrangler.toml` |

**Conclusión conectores/MCP:**

- Los **conectores sí están desplegados y activos en beta cerrada solo para el fundador**; no es correcto decir `CONNECTORS_ENABLED=false` ni “sin desplegar”.
- **MCP y WebMCP están apagados en la beta actual**, aunque el código MCP y sus pruebas existan. WebMCP no tiene adaptador real y está excluido como fuente funcional.
- La documentación que aún dice `CONNECTORS_ENABLED=false` o “conectores no desplegados” debe leerse como histórica; se actualizaron los documentos canónicos y se añadieron notas de estado a los planes/specs afectados.

## 3. Agente lector y migraciones

- Agente lector Fase 4: Olas 0–4 implementadas en local, con `AGENT_READER_ENABLED=false`; E1–E11 y E15–E16 implementados; E12 parcial según §1; E13/E14 diferidos.
- Migraciones `0001`–`0022` aplicadas en D1 remota según la documentación y backups recientes; siguiente libre `0023+` con backup previo y aplicación manual. La verificación del esquema remoto y del SHA desplegado es parte de F0 de la auditoría; no se ejecutó ninguna migración en esta aclaración.
- P9 diferida con trigger aprobado; P10–P13 y calibraciones siguen pendientes de evidencia real.

## 4. Cambios de documentación realizados

- Este documento es la referencia de aclaración.
- `AGENTS.md`, `README.md`, `blueprint/MEMORY.md`, `blueprint/PHASES.md`, `blueprint/ARCHITECTURE.md`, `blueprint/SCHEMA.md`, `blueprint/SECURITY.md`, `blueprint/TRD.md`, `blueprint/RULES.md`, `blueprint/PRD.md` y `blueprint/MARKET.md` se actualizaron para reflejar el estado vigente o apuntar a esta aclaración.
- `docs/plans/alertlark-e12-web-bot-auth-workers-dev.md`, `docs/plans/alertlark-implementation-plan-2026-12-27.md`, `docs/plans/alertlark-phase4-agent-reader-plan.md`, `docs/plans/alertlark-completeness-plan.md`, `docs/plans/alertlark-remediation-plan.md`, `docs/plans/alertlark-audit-report-2026-12-26.md`, `docs/plans/alertlark-advanced-audit-plan.md`, `docs/plans/alertlark-full-audit-plan.md`, `docs/specs/alertlark-connectors-implementation-spec.md` y `phase5/README.md` recibieron notas de estado vigente o etiquetas de histórico sin borrar el registro histórico. El plan aprobado [docs/plans/alertlark-enterprise-audit-plan-2026-12-30.md](../plans/alertlark-enterprise-audit-plan-2026-12-30.md) también se alineó con esta aclaración en las filas de Web Bot Auth y documentación.
- Los documentos de investigación fechados en 2026-12-27 se conservan como registro; sus menciones a flags de esa fecha no son estado actual.

## 5. Riesgos abiertos detectados al aclarar el estado

1. `POST /api/v1/web-bot-auth/sign` no tiene autenticación en `src/app.ts` y firma cualquier URL HTTPS; revisar antes de usar WBA con el agente (posible oráculo de firma/abuso).
2. El flujo WBA no está ligado a jobs autorizados ni a `agent_keys` en esta implementación; el plan original Opción A exige autorización por job, revocación y auditoría.
3. La rotación de clave WBA con `WEB_BOT_AUTH_KEY_ID_PREVIOUS` no importa la clave privada anterior en `service.ts`; verificar y corregir antes de rotar.
4. La API de firma registra `target_url` en logs (`webbotauth.signed`); revisar si puede contener datos sensibles y aplicar minimización.
5. Sin dominio propio no hay registro en Cloudflare Verified Bots; no prometer reconocimiento automático por Bot Management.
6. MCP/WebMCP deben permanecer apagados hasta decisión explícita y pruebas de seguridad adicionales; el código MCP existente no equivale a función habilitada.

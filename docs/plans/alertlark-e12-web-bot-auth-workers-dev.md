# Plan E12 — Web Bot Auth sobre `workers.dev` (sin dominio propio)

**Fecha:** 2026-12-29. **Estado (actualizado 2026-12-30 tras remediación AUD-03/04/05):** WB-1 a WB-4 implementados en `src/modules/webbotauth/` (tests `test/webbotauth*.test.ts`), **flag `WEB_BOT_AUTH_ENABLED=true` en `wrangler.toml`** y well-known público verificado el 2026-12-30 (`GET https://alertlark.relvidra.workers.dev/.well-known/http-message-signatures-directory` → 200 con clave `OKP/Ed25519`). Secrets configurados en producción (`WEB_BOT_AUTH_PRIVATE_KEY`, `WEB_BOT_AUTH_KEY_ID`). **WB-5 diferido** (requiere dominio propio/Cloudflare Verified Bots). La integración de firma/proxy con jobs del agente está pendiente y el agente tiene `AGENT_READER_ENABLED=false`. **Remediación AUD-03/04/05 en `master`, pendiente de deploy manual:** `POST /api/v1/web-bot-auth/sign` exige flag + `requireApiKey`, la rotación importa `WEB_BOT_AUTH_PRIVATE_KEY_PREVIOUS` y publica dos claves con caché `max-age=300`, y los logs registran solo `target_host`. Producción sigue con el código anterior hasta el deploy manual; siguen pendientes la autorización por job/rate limit y el vínculo con `agent_keys`. Ver [docs/ops/status-clarification-2026-12-30.md](../ops/status-clarification-2026-12-30.md) y [audit-findings-2026-12-30.md](../ops/audit-findings-2026-12-30.md). El estado anterior “flag `WEB_BOT_AUTH_ENABLED=false`” es histórico.

## 1. Objetivo

Implementar Web Bot Auth (RFC 9421 HTTP Message Signatures) para que el agente lector de AlertLark pueda probar a los sitios web que es un bot legítimo, **sin comprar ni registrar ningún dominio**, usando el Worker principal en `https://alertlark.relvidra.workers.dev`.

## 2. Hallazgo clave (investigación 2026-12-29)

Dos cosas distintas se confunden en la documentación:

1. **Protocolo Web Bot Auth (RFC 9421):** funciona en **cualquier origen** que pueda servir `/.well-known/http-message-signatures-directory` por HTTPS. El protocolo no exige un dominio propio; exige un origen HTTPS con control exclusivo. Un Worker en `workers.dev` cumple esto: solo el operador puede desplegar en `alertlark.relvidra.workers.dev`.

2. **Programa "Verified Bots" de Cloudflare:** para que Cloudflare Bot Management reconozca automáticamente al bot en sitios protegidos por Cloudflare, hay que registrarse en el formulario de Verified Bots. Cloudflare dice que "dominios de hosting compartido donde cualquiera puede crear un sitio no cuentan" (`workers.dev` incluido). Esto es un registro en la base de datos de Cloudflare, no un requisito del protocolo.

**Conclusión:** podemos implementar el protocolo en `workers.dev` hoy. Los sitios que verifican manualmente (usando la clave pública del well-known) funcionarán. Los sitios protegidos por Cloudflare Bot Management no reconocerán automáticamente a AlertLark hasta registrar un dominio propio (con ingresos).

## 3. Lo que se puede hacer hoy (sin dominio)

- Generar par de claves Ed25519 (privada en secrets del Worker, pública en el well-known).
- Publicar `/.well-known/http-message-signatures-directory` en el Worker con JWKS.
- Firmar peticiones salientes del agente con HTTP Message Signatures (RFC 9421).
- Enviar `Signature-Agent: "https://alertlark.relvidra.workers.dev"` (o la forma diccionario del draft 01).
- Sitios que soporten Web Bot Auth podrán verificar la firma usando la clave pública del well-known.

## 4. Limitación aceptada (sin dominio)

- **Cloudflare Bot Management:** sitios en Cloudflare no reconocerán automáticamente a AlertLark como bot verificado. El agente puede ser bloqueado o desafiado por esos sitios.
- **Mitigación:** el agente ya tiene estrategias de bajo perfil (IP de casa, perfil persistente, humanización, cadencia baja). Web Bot Auth mejora la tasa de éxito en sitios que lo soportan, pero no es bloqueante.
- **Cuando haya ingresos:** comprar dominio (~$10/año), migrar el well-known al dominio, registrarse en el formulario de Verified Bots de Cloudflare. La migración es cambiar `APP_URL` y regenerar claves si se desea.

## 5. Arquitectura (Opción A — clave del operador en el Worker)

Decisión ya aprobada (2026-12-28, segunda ronda): la clave privada Ed25519 vive en el Worker/servidor de AlertLark, nunca en dispositivos de clientes. El Worker firma las peticiones o actúa de proxy para jobs autorizados.

```
Dispositivo cliente (app Tauri 2)
  │
  │  POST /api/v1/agent/jobs/:id/result (snapshot)
  │
Worker (alertlark.relvidra.workers.dev)
  │  - Tiene la clave privada Ed25519 en secrets
  │  - Para sitios que soportan Web Bot Auth:
  │    firma la petición con la clave y envía Signature/Signature-Input/Signature-Agent
  │  - Para sitios que no soportan: usa el perfil del dispositivo (Camoucat)
  │
Sitio web destino
  │  - Verifica la firma usando la clave pública del well-known
  │  - O bloquea/desafía si no reconoce al bot
```

**Nota:** el agente en el dispositivo del cliente NO firma las peticiones del sitio directamente. El Worker puede actuar como proxy para sitios que requieren Web Bot Auth, o el dispositivo puede firmar usando una clave delegada (futuro). En el MVP, la clave del operador firma solo cuando el Worker hace la petición (no el dispositivo).

## 6. Slices

### WB-1 — Generación de claves y well-known (S)

- **Entregables:**
  - Secrets del Worker: `WEB_BOT_AUTH_PRIVATE_KEY` (Ed25519 PKCS#8 base64), `WEB_BOT_AUTH_KEY_ID` (thumbprint JWK, calculado).
  - Ruta pública `GET /.well-known/http-message-signatures-directory` que devuelve JWKS con la clave pública Ed25519.
  - Content-Type: `application/http-message-signatures-directory+json`.
  - Cache-Control: `public, max-age=300` (actualizado el 2026-12-30 desde `max-age=86400` para que una rotación de clave sea visible en minutos; ver §8.1).
  - La respuesta del well-known NO necesita estar firmada (proof-of-possession) para el MVP; se añade cuando se registre en Cloudflare.
- **Tests:** well-known devuelve JWKS válido; Content-Type correcto; clave pública es Ed25519 (OKP/crv Ed25519); kid es thumbprint JWK (RFC 8037).
- **Aceptación:** `curl https://alertlark.relvidra.workers.dev/.well-known/http-message-signatures-directory` devuelve JWKS válido.

### WB-2 — Firma de peticiones salientes (M)

- **Entregables:**
  - Módulo `src/modules/webbotauth/` con:
    - `signRequest(url, method, headers)` → devuelve `Signature`, `Signature-Input`, `Signature-Agent`.
    - Usa `crypto.subtle.sign` con Ed25519 (o polyfill si Workers no soporta Ed25519 nativo; verificar).
    - Componentes firmados: `@authority`, `signature-agent` (según draft).
    - `created` y `expires` con ventana corta (~1 min, como recomienda Cloudflare).
  - Integración: cuando el Worker hace una petición a un sitio que soporta Web Bot Auth, firma la petición.
- **Tests:** firma produce headers válidos; verificación con la clave pública del well-known pasa; firma expirada se rechaza.
- **Aceptación:** petición firmada a un sitio de prueba se verifica correctamente.

### WB-3 — Flag y gate (S)

- **Entregables:**
  - `WEB_BOT_AUTH_ENABLED` en `Env` y `wrangler.toml` (default `false`).
  - Helper `webBotAuthEnabled(env)`.
  - Cuando está apagado, el well-known y `POST /api/v1/web-bot-auth/sign` devuelven 404 (el gate de flag se evalúa antes de `requireApiKey` en la ruta de firma).
- **Tests:** flag apagado → 404 en well-known; flag apagado → 404 en firma antes de auth; flag encendido → JWKS válido.
- **Aceptación:** flag controla todo el comportamiento.

### WB-4 — Integración con el agente (M)

- **Entregables:**
  - Cuando el agente hace una petición a un sitio, el Worker decide si firmar (basado en si el sitio soporta Web Bot Auth o en configuración del monitor).
  - `source_config` del monitor puede incluir `web_bot_auth: true/false` para activar la firma.
  - Log de firma (sin exponer la clave privada).
- **Tests:** firma solo cuando está activado; sin firma cuando está desactivado; aislamiento por usuario.
- **Aceptación:** monitor con Web Bot Auth activado firma la petición; sin activar, no firma.
- **Estado real (2026-12-30):** la ruta de firma existe y en `master` exige `requireApiKey` (401 sin API key), además del flag. **No** está integrada aún con jobs del agente ni con `agent_keys`, no hay autorización por job ni rate limit específico. La exposición como oráculo de firma queda mitigada por API key solo tras el deploy manual de la remediación.

### WB-5 — Migración de dominio (futuro, no ahora)

- **Cuando haya ingresos:**
  1. Comprar dominio (~$10/año).
  2. Cambiar `APP_URL` a `https://alertlark.com` (o similar).
  3. Regenerar claves (opcional, pero recomendado).
  4. Actualizar `Signature-Agent` en todas las firmas.
  5. Registrarse en el formulario de Verified Bots de Cloudflare.
  6. El well-known se sirve en el nuevo dominio automáticamente.
- **No requiere cambios de código** si `APP_URL` se usa como base para el well-known.

## 7. Migración de datos

- No se necesita migración D1 para WB-1 a WB-4. Las claves viven en secrets del Worker, no en D1.
- `agent_keys` (tabla existente en `0021`) se usa para registrar las claves del operador (metadatos: key_id, status, created_at, expires_at). La clave privada NUNCA se guarda en D1.
- Cuando se migre a un dominio propio, se puede añadir una nueva fila en `agent_keys` con la nueva clave y marcar la anterior como `retired`.

## 8. Secrets del Worker (nuevos)

| Secret                              | Descripción                                                                                               | Generación                                     |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| `WEB_BOT_AUTH_PRIVATE_KEY`          | Clave privada Ed25519 en formato PKCS#8, base64                                                           | `openssl genpkey -algorithm ed25519 \| base64` |
| `WEB_BOT_AUTH_KEY_ID`               | Thumbprint JWK (RFC 8037) de la clave pública                                                             | Calcular con script o herramienta              |
| `WEB_BOT_AUTH_PRIVATE_KEY_PREVIOUS` | (Opcional) clave privada anterior durante rotación; solo se usa para publicar su clave pública en el JWKS | —                                              |
| `WEB_BOT_AUTH_KEY_ID_PREVIOUS`      | (Opcional) key_id anterior durante rotación                                                               | —                                              |

### 8.1 Procedimiento de rotación de claves WBA

La rotación no se ha ejecutado todavía; la clave actual no se cambia. Cuando haga falta (sospecha de fuga o rotación planificada):

1. Generar un par Ed25519 nuevo y calcular su `kid` (thumbprint JWK RFC 8037) sin exponer la clave privada en logs, repo ni D1.
2. Configurar en el Worker la clave nueva como `WEB_BOT_AUTH_PRIVATE_KEY`/`WEB_BOT_AUTH_KEY_ID` y copiar la clave y `kid` anteriores a `WEB_BOT_AUTH_PRIVATE_KEY_PREVIOUS`/`WEB_BOT_AUTH_KEY_ID_PREVIOUS` (secrets separados; nunca en `wrangler.toml`).
3. Desplegar manualmente (la remediación que publica dos claves debe estar desplegada primero). El well-known servirá ambas claves públicas y las firmas nuevas usarán la clave actual.
4. Esperar al menos la caché del well-known (`max-age=300`, 5 min) más un margen operativo para que los verificadores refresquen el directorio, y comprobar que el JWKS contiene los dos `kid`.
5. Retirar `WEB_BOT_AUTH_PRIVATE_KEY_PREVIOUS` y `WEB_BOT_AUTH_KEY_ID_PREVIOUS` y volver a desplegar para dejar de publicar la clave antigua; verificar que la firma nueva valida con el well-known resultante.
6. Si la rotación es por compromiso, retirar la clave anterior inmediatamente tras el corte (sin esperar la gracia de caché) y asumir que los verificadores con caché antigua rechacen firmas nuevas hasta refrescar.

Pruebas automatizadas: `test/webbotauth.test.ts` cubre la publicación de dos claves y la omisión de la anterior cuando no hay clave privada previa.

## 9. Verificación de soporte Ed25519 en Workers

Antes de implementar WB-2, verificar si `crypto.subtle` en Cloudflare Workers soporta Ed25519 nativamente:

```typescript
// Test rápido:
const key = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
```

Si no está soportado, usar un polyfill (ej. `@noble/ed25519` o `tweetnacl`) o generar la firma en el dispositivo del cliente (cambia la arquitectura).

## 10. Riesgos

| Riesgo                                      | Mitigación                                                                                                                                                              |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Workers no soporta Ed25519 nativo           | Verificar en WB-1; polyfill si es necesario                                                                                                                             |
| Sitios no soportan Web Bot Auth             | El agente sigue usando perfil del dispositivo (Camoucat)                                                                                                                |
| Cloudflare Bot Management bloquea al agente | Mitigación: IP de casa, perfil persistente, cadencia baja; Web Bot Auth no resuelve esto sin dominio                                                                    |
| Clave privada se expone                     | Nunca en D1, nunca en código, solo en secrets del Worker                                                                                                                |
| Rotación de claves                          | Dos claves activas durante transición (`WEB_BOT_AUTH_PRIVATE_KEY_PREVIOUS`/`KEY_ID_PREVIOUS`), caché 300 s y procedimiento §8.1; revocación inmediata si hay compromiso |
| API de firma como oráculo                   | Requiere API key en `master` (pendiente deploy manual); falta autorización por job y rate limit específico antes de usar con el agente                                  |
| Logs con URLs sensibles                     | Minimizados a `target_host` en `master` (pendiente deploy manual)                                                                                                       |

## 11. Criterios de salida

- WB-1: well-known devuelve JWKS válido en `workers.dev`.
- WB-2: petición firmada se verifica con la clave pública.
- WB-3: flag controla todo.
- WB-4: integración con el agente funciona.
- Tests en verde, `audit:local` verde, dry-runs OK.
- Documentación actualizada en `blueprint/MEMORY.md` y `blueprint/PHASES.md`.

## 12. Lo que NO se puede hacer sin dominio

- Registrarse en el formulario de Verified Bots de Cloudflare (requiere dominio propio).
- Ser reconocido automáticamente por Cloudflare Bot Management en sitios protegidos por Cloudflare.
- Usar un subdominio gratuito (DNSHE, pp.ua, etc.) — Cloudflare los rechaza por no estar en la PSL.

## 13. Próximo paso

1. WB-1 a WB-4 ya implementados; remediación AUD-03/04/05 hecha en `master` con tests y pendiente de deploy manual desde `master` (`workflow_dispatch` con `deploy=true`).
2. Antes de usar WBA con el agente: diseñar e implementar autorización por job, rate limit, vínculo con `agent_keys`/auditoría y probar el flujo de proxy/firma.
3. Mantener WB-5/dominio propio y Cloudflare Verified Bots diferidos por presupuesto.
4. Registrar en `blueprint/MEMORY.md` cualquier cambio de decisión o rotación efectiva.

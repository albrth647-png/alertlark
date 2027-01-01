# Spec — Number matching and push approval (E10)

**Fecha:** 2026-12-29
**Estado:** aprobada por el fundador el 2026-12-29 ("adelante terminar todo y estas autorizado"). Implementa E10 del plan Fase 4.

## 1. Reglas de producto

- No existe botón simple "Aprobar". Toda aprobación exige un código aleatorio de 6–8 dígitos mostrado en un dispositivo y tecleado en el otro (number matching).
- Código: 6 dígitos por defecto, generado con `crypto.getRandomValues` y rechazo para evitar sesgo; un solo uso; ligado a `job_id`, `user_id` y `device_id`; TTL 5 minutos.
- Intentos: máximo 5 por código; al agotarlos el código queda bloqueado. Límites por usuario: 5 envíos/10 min y 10 verificaciones/10 min.
- Dirección adaptativa:
  - `desktop_to_mobile`: hay un dispositivo de escritorio online; el escritorio muestra el código y el móvil lo teclea (recibe un aviso push sin datos del sitio).
  - `mobile_to_desktop`: no hay escritorio online; el móvil muestra el código y el escritorio lo teclea.
- El código nunca se envía por push ni por ntfy. El payload push es solo una señal de despertar (cuerpo vacío) y los detalles se consultan por la API autenticada.
- Pantallas: (1) alerta en escritorio con origen/sitio visible, campos cambiados y campo "Código de 6 dígitos"; (2) aviso push en móvil con origen y acción "Abrir AlertLark"; (3) formulario móvil con etiqueta "Código de verificación", botón "Verificar y aprobar" y mensaje de error accesible (`role="alert"`); (4) estado de éxito/error con región `aria-live`.
- Sin secretos del sitio (cookies, contraseñas, tokens, HTML) en push, ntfy ni URLs de aprobación.

## 2. API (todas bajo `AGENT_READER_ENABLED` y API key)

| Método | Ruta                                 | Cuerpo                                             | Respuesta                                                                                                                                                                                         |
| ------ | ------------------------------------ | -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/api/v1/agent/approvals`            | query `device_id?`                                 | `200 { data: { approvals: [{ id, job_id, device_id, direction, expires_at, created_at, monitor_id, monitor_name, monitor_url }], server_time } }` (no-store; nunca incluye código ni `code_hash`) |
| POST   | `/api/v1/agent/approvals`            | `{ job_id, device_id?, code? }`                    | `201 { data: { id, direction, code, expires_at, ttl_seconds } }` (no-store)                                                                                                                       |
| POST   | `/api/v1/agent/approvals/:id/verify` | `{ code, device_id?, direction? }`                 | `200 { data: { approved: true, job_id, approved_at } }`                                                                                                                                           |
| POST   | `/api/v1/agent/push-subscriptions`   | `{ device_id?, endpoint, p256dh, auth_secret }`    | `201 { data: { id, active: true } }`                                                                                                                                                              |
| PUT    | `/api/v1/agent/ntfy`                 | `{ enabled, topic?, consent?, fallback_to_ntfy? }` | `200 { data: { enabled, topic, consent_at, fallback_to_ntfy } }`                                                                                                                                  |
| POST   | `/api/v1/agent/devices`              | `{ id?, platform, label? }`                        | `201 { data: { id, platform, label } }`                                                                                                                                                           |
| PUT    | `/api/v1/agent/vault`                | `{ device_id?, kdf, kdf_params?, backup_ref? }`    | `201 { data: { id, kdf } }`                                                                                                                                                                       |

Errores de aprobación: `404 approval_not_found`, `409 approval_used`, `409 approval_expired`, `409 approval_attempts_exceeded`, `400 invalid_code`, `429 rate_limited`, `400 invalid_direction`, `403 approval_context_mismatch`.

Contexto de dispositivo: la aprobación guarda `device_id` del dispositivo de escritorio asociado. `GET /approvals` con `device_id` devuelve solo lo que ese dispositivo puede teclear (`desktop_to_mobile` para Android; `mobile_to_desktop` para escritorio) y 404 si el dispositivo no es del usuario. Al verificar con `device_id`, el servidor comprueba que el dispositivo es del usuario, que no es el mismo que muestra el código en `desktop_to_mobile` y que su plataforma coincide con la dirección (`android` teclea `desktop_to_mobile`; escritorio teclea `mobile_to_desktop`); si no, `403 approval_context_mismatch`. La UI envía su propio `device_id`, no el devuelto por la API.

## 3. ntfy (opt-in)

- Apagado por defecto (`enabled = 0`, sin topic).
- Activar exige `consent: true` explícito y topic aleatorio de alta entropía (`alertlark-` + 24 bytes base64url, generado por el servidor si no se envía).
- Aviso visible: ntfy no es extremo a extremo; el mensaje es genérico y no incluye PII, secretos, contenido de la página ni el código.
- Fallback automático de push a ntfy solo si `enabled && consent_at && fallback_to_ntfy`; si no, no hay envío.

## 4. Push PWA

- VAPID con ES256 (WebCrypto P-256); claves privadas en secrets del Worker (`AGENT_VAPID_PRIVATE_KEY`, `AGENT_VAPID_PUBLIC_KEY`, `AGENT_VAPID_SUBJECT`), nunca en D1 ni en el repositorio.
- Suscripción validada contra SSRF (`validatePublicUrl`) y solo `https`.
- Entrega: POST al endpoint con cabecera `Authorization: vapid t=..., k=...`, `TTL: 60`, cuerpo vacío; el cliente consulta la API con su sesión/API key.

## 5. Límites y fuera de alcance

- Sin cifrado de payload push en este slice: el push solo despierta al service worker; los datos viajan por la API autenticada.
- Sin botón simple Aprobar en escritorio, móvil ni Android.
- Amazon con sesión sigue fuera de beta pública hasta P10 + opt-in; Android es experimental (E11).

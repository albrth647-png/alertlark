# AlertLark Agent (Fase 4 — Olas 2–4)

App de escritorio **Tauri 2** de solo lectura para el agente lector de AlertLark.
Todo el código de criptografía vive en `vault-core/` (Rust) y se compila con
`cargo test --manifest-path agent-app/vault-core/Cargo.toml`.

## Estructura

- `vault-core/` — bóveda AES-256-GCM y recetas firmadas Ed25519 (E8, E9).
- `src-tauri/` — scaffold Tauri 2 con CSP explícito y updater firmado.
- `ui/` — interfaz de escritorio (HTML/CSS/JS) y service worker PWA.
- `mobile/` — shell Android experimental (PWA de Chrome).
- `android/` — límites y distribución experimental (E11).

## Cableado de la UI (WIR-01)

- `ui/app.js` y `mobile/mobile.js` registran el dispositivo (`POST /api/v1/agent/devices`),
  envían heartbeat y cargan aprobaciones pendientes (`GET /api/v1/agent/approvals`), y envían
  su propio `device_id`/`direction` al verificar el código. Todo sigue detrás de
  `AGENT_READER_ENABLED`.
- La bóveda local (crear, desbloquear y sellar) solo invoca comandos si existe
  `window.__TAURI__.core.invoke` (habilitado con `withGlobalTauri` en `tauri.conf.json`); fuera
  de Tauri, la UI muestra un aviso.
- Notificaciones: la UI guarda los ajustes ntfy (`PUT /api/v1/agent/ntfy`) con consentimiento
  explícito y suscribe push (`POST /api/v1/agent/push-subscriptions`) con la clave pública VAPID
  del meta `alertlark-vapid-public-key`; si el meta está vacío, la UI avisa de que no está
  configurado.

## Bóveda (E8)

- `DEK` aleatorio de 256 bits; los datos se cifran con AES-256-GCM y nonce de 12 bytes.
- `KEK_keychain`: clave aleatoria de 256 bits guardada en el keychain del SO
  (`src-tauri/src/keychain.rs` implementa `Keychain` con `keyring` y `lib.rs`
  expone los comandos `create_local_vault`, `unlock_local_vault_with_keychain`
  y `seal_local_vault_keychain`). Si no hay Secret Service/D-Bus, la bóveda se
  crea en modo recovery-only.
- Backup cifrado de bóveda: el escritorio puede subir el sobre ya cifrado a B2
  con `POST /api/v1/agent/vault/backup` (límite 512 KB); la clave nunca sale
  del dispositivo.
- `KEK_recovery`: Argon2id sobre `recovery_code` (160 bits, 40 hex mostrados una
  sola vez) + passphrase (mínimo 12 caracteres).
- El recovery code nunca se guarda en la bóveda, en D1 ni en el repositorio.
- No hay recuperación sin recovery code **y** passphrase.

### Calibración de Argon2id

Los parámetros base son `memory_kib = 65536` (64 MiB), `iterations = 3`,
`parallelism = 1`. Objetivo: 0.5–1.0 s en un portátil de gama baja.

Para medir en el hardware objetivo:

```bash
cargo test --release --manifest-path agent-app/vault-core/Cargo.toml calibration_probe -- --ignored --nocapture
```

Registra aquí la fecha, el hardware y el tiempo medido antes de cambiar los
valores por defecto de `Argon2Params`.

| Fecha      | Hardware                                                | Tiempo   | Parámetros     |
| ---------- | ------------------------------------------------------- | -------- | -------------- |
| 2026-12-29 | Termux Debian (referencia de desarrollo, build release) | 249.9 ms | 64 MiB / 3 / 1 |

Si el tiempo queda fuera de 0.5–1.0 s, ajusta `memory_kib`/`iterations` en
`vault-core/src/vault.rs` y actualiza esta tabla. La medición de 249.9 ms es de
un equipo de desarrollo rápido; en el portátil de gama baja objetivo se espera
0.5–1.0 s. Re-medir en hardware real antes de la beta y ajustar si hace falta.

## Recetas firmadas (E9)

- Firma Ed25519 con clave del operador; la clave privada no está en el repo.
- Se rechazan firmas inválidas, payload alterado, versión distinta de 1,
  acciones distintas de `read_only` y pasos fuera de la lista permitida.

## Tauri 2 y CSP (E8)

`src-tauri/tauri.conf.json` fija una CSP explícita:

```
default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:;
connect-src 'self' https://alertlark.relvidra.workers.dev; font-src 'self';
object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'
```

- `pubkey` del updater es un marcador: la clave pública real se inyecta desde
  fuera del repositorio al compilar (`tauri build --config <archivo-fuera-del-repo>`).
  La clave privada del updater se respalda fuera del repo y nunca se versiona.
- El endpoint configurado `GET /agent-updater/:target/:arch/:current_version` existe en el
  Worker: devuelve 204 (sin actualización) hasta definir `AGENT_UPDATER_MANIFEST` con el JSON
  del manifiesto firmado, y 404 para target/arch/versión inválidos.
- Permisos mínimos en `src-tauri/capabilities/default.json`.

## Compilar

El entorno de auditoría offline no compila la app Tauri completa (requiere
crates de Tauri). Los tests de criptografía sí se ejecutan:

```bash
cargo test --manifest-path agent-app/vault-core/Cargo.toml
```

Para la app de escritorio, en una máquina con toolchain Tauri 2:

```bash
cd agent-app/src-tauri && cargo tauri dev
```

## Accesibilidad (E16)

La auditoría automática axe está en `test/a11y/agent-app.test.ts` (sin
violaciones críticas o serias). La lista de verificación manual WCAG 2.2 AA
está en `docs/qa/agent-app-wcag-2-2-aa.md`.

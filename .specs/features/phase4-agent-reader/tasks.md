# Tasks — Fase 4 Agente lector (Olas 2–4)

**Approved**: 2026-12-29 - user: "adelante terminar todo y estas autorizado ,carga las skills"

Slice gate: each slice runs the commands below and keeps `AGENT_READER_ENABLED=false`.

**Build**: `npm run typecheck`

**Run workers**: `npx vitest run test/agent-reader.test.ts`

**Run node**: `npx vitest run --config vitest.a11y.config.ts test/a11y/agent-app.test.ts`

**Run rust**: `cargo test --manifest-path agent-app/vault-core/Cargo.toml`

## S1 — Ola 2: app Tauri 2, bóveda, recetas y accesibilidad (E8, E9, E16)

- [x] E8 Rust vault core (AES-256-GCM, Argon2id, keychain + recovery fallback) and Tauri 2 scaffold with explicit CSP.
- [x] E9 Ed25519 signed recipes with version and read-only checks.
- [x] E16 accessible desktop/mobile UI and axe audit.
- [x] E8-06 vault metadata API and tests.

## S2 — Ola 3: aprobación push, ntfy y Android experimental (E10, E11)

- [x] Number-matching spec.
- [x] Migration 0022 additive for `agent_approvals` and `agent_ntfy_settings`.
- [x] API: approvals, push subscriptions, ntfy settings, device registration.
- [x] VAPID ES256 wake-up push and opt-in ntfy fallback.
- [x] Android experimental shell, limits and checksum script.

## S3 — Ola 4: CAPTCHA y diferidos (E15, E13/E14/E12)

- [x] CAPTCHA detection, job pause and notice.
- [x] Document E13 (covered by MCP connectors behind `CONNECTORS_ENABLED=false`), E14 and E12 deferred with blockers.
- [x] Update docs and STATE; run gate and audits.

# Feature — Fase 4 Agente lector (E1–E16)

**Approved**: 2026-12-29 - user: "adelante terminar todo y estas autorizado ,carga las skills"

## Must never

- `AGENT_READER_ENABLED` must default to `false`; no agent route may answer while the flag is off.
- A push or ntfy message must never include site secrets, page content, cookies, tokens or PII.
- The approval flow must never offer a simple "Approve" button without a number-matching code.
- The vault must never store the recovery code or plaintext secrets in D1 or in the repository.
- A CAPTCHA must never be solved automatically; the job is paused and a notice is emitted.

## Criteria

- E8-01 The vault derives recovery keys with Argon2id matching the RFC 9106 vector.
- E8-02 AES-256-GCM encrypts and decrypts vault data with a 256-bit DEK and a 12-byte nonce.
- E8-03 A vault unlocks with the OS keychain KEK and with recovery code + passphrase.
- E8-04 A vault works without a keychain (recovery-only fallback) and fails without both recovery code and passphrase.
- E8-05 The Tauri config sets an explicit restrictive CSP and keeps the updater key out of the repository.
- E8-06 The vault metadata API stores KDF metadata only and rejects secret fields.
- E9-01 Signed recipes verify with Ed25519 and reject tampered payloads.
- E9-02 Recipes reject incompatible versions and any action other than read-only.
- E10-01 Number-matching codes have at least 6 digits, are single-use, expire after 5 minutes and enforce attempt and send limits.
- E10-02 Approval direction adapts to the online device: desktop online shows the code on desktop, otherwise on mobile.
- E10-03 Push uses VAPID ES256 and sends a wake-up body without site data.
- E10-04 ntfy is opt-in, disabled by default, uses a high-entropy topic and sends no secrets; fallback requires explicit consent.
- E11-01 Android is labelled experimental and documents FGS/developer-verification limits and public checksum distribution.
- E15-01 CAPTCHA detection pauses the job and emits a notice without any solve attempt.
- E16-01 Agent desktop and mobile HTML pass axe with no critical or serious violations and include skip link, landmarks, labels and visible focus.

## Answers

- 2026-12-29 - user: "adelante terminar todo y estas autorizado ,carga las skills" — authorizes completing the remaining Phase 4 slices (Ola 2–4) locally with tests; remote migrations/deploy remain separate explicit actions.

# P11 — Runbook de operación y pago real de prueba

**Estado 2026-12-30:** P11 sigue **abierto**. El runbook existe; el pago real de prueba **no se ha
ejecutado** (requiere aprobación explícita del fundador y coordinación previa). Producción ejecuta el
Worker principal `11af101c-9778-4c84-a1ca-0e58c221b182` y PayGate
`f6a991fe-5c07-4f15-937a-a2482be1fabd` (deploy manual `52768789672` sobre `2fa5759`, 2026-12-30T14:26Z),
que incluye AUD-15..18 (kill switch de pagos en callback, proxy endurecido, etc.). La F6 abrió
AUD-47 (proxy sin health/smoke), AUD-50 (runbook de incidentes incompleto) y AUD-51 (P10/P11 abiertos
con pagos activos sin procedimiento de reembolso). **Actualización 2026-12-31 (commits `5c81bb8`/`bb385d4`/`776636c`/`7fe1c88`, sin deploy):** AUD-42 y AUD-47 corregidos en código (pendiente deploy),
AUD-45 mitigado en CI y AUD-43/44/46/49..52 abiertos/parciales; 36 hallazgos corregidos y 14
abiertos/parciales (AUD-43/45 Altos); ver
[audit-findings-2026-12-30.md](../docs/ops/audit-findings-2026-12-30.md),
[tabletop-2026-12-30.md](../docs/ops/tabletop-2026-12-30.md) y
[incident-response.md](../phase3/incident-response.md).

## 1. Operación diaria

- Verificar `/health` (debe ser 200, `db: ok`; el detalle de Cron está en `/admin`, no en `/health`).
- Si está configurado, revisar el monitor externo (UptimeRobot **pendiente de configurar**, ver
  `docs/ops/cron-alert-runbook.md`; AUD-49).
- Revisar `consecutive_failures` y `last_error` en `/admin` (autenticado).
- Revisar entregas de webhook fallidas (`webhook_deliveries` con status `failed`).
- Revisar órdenes pendientes y reconciliación (`orders` con status `pending`). **No hay alerta automática
  de pagos pendientes/fallidos**; esta revisión es manual y no está calendarizada (AUD-51).
- Confirmar que el Cron sigue activo en Cloudflare (trigger `* * * * *`).
- Revisar que el último backup pre-deploy/semanal esté en B2 privado y que los logs de CI no expongan URLs
  firmadas (AUD-44/45; no imprimir valores).
- Revisar logs/`audit_logs` por errores 5xx o tokens inesperados (AUD-42 corregido en `7fe1c88`:
  `onError` usa `safeLogPath`; los tokens de `/feeds/` y `/exports/` ya se redactan).

Referencias: `docs/ops/cron-alert-runbook.md`, `docs/ops/slo.md`, `phase3/incident-response.md`,
`phase3/rollback.md`, `phase5/hygiene.md`.

## 2. Kill switches (flags en wrangler.toml)

| Flag                       | Efecto                                                                                                                                                                                                             | Cuándo usar                        |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------- |
| `PAYMENTS_ENABLED`         | Bloquea creación de órdenes, omite reconciliación y bloquea callbacks firmados con 503 sin escrituras (AUD-16; desplegado en `2fa5759`, verificado por tests locales, no con pago real)                            | Incidente de pagos o abuso         |
| `EVIDENCE_REPORTS_ENABLED` | Bloquea creación de reportes                                                                                                                                                                                       | Fuga o abuso de links              |
| `VERIFICATION_ENABLED`     | Confirma cambios sin re-chequeo                                                                                                                                                                                    | Investigación de alertas falsas    |
| `WEB_BOT_AUTH_ENABLED`     | Activa el directorio y la API de firma WBA (la API exige API key desde `2fa5759`; en `5c81bb8` exige además `WEB_BOT_AUTH_SIGNING_ENABLED=true` o devuelve 403; sin autorización por job todavía, residual AUD-35) | Desactivar ante abuso de firma     |
| `CONNECTORS_ENABLED`       | Activa conectores                                                                                                                                                                                                  | Solo beta cerrada (fundador)       |
| `AGENT_READER_ENABLED`     | Activa agente lector                                                                                                                                                                                               | Solo tras calibración y aprobación |

Procedimiento: cambiar flag → deploy manual (`workflow_dispatch` con `deploy=true` desde `master`) →
verificar `/health` 200 y el comportamiento esperado. Los flags no sustituyen el backup D1 previo si el
cambio afecta datos.

> **Nota F6:** el bloque C (AUD-15..18) ya está desplegado en producción desde el 2026-12-30T14:26Z
> (`2fa5759`). Aun así, el kill switch no se ha ejercitado contra un pago real; P11 sigue abierto.
> La documentación marcada “pendiente de deploy manual” en secciones históricas de otros documentos debe
> leerse a la luz de [status-clarification-2026-12-30.md](../docs/ops/status-clarification-2026-12-30.md).

## 3. Rotación de secretos

Ver la matriz completa en `phase3/incident-response.md` §2 (incluye `ADMIN_TOKEN`,
`GITHUB_CLIENT_SECRET`, sesiones/API keys, webhooks, claves WBA, `CONNECTOR_TOKEN_KEY`, secretos PayGate,
`B2_*` y `CLOUDFLARE_API_TOKEN`). Resumen operativo:

- `ADMIN_TOKEN`: generar nuevo valor, `wrangler secret put`, deploy manual.
- `GITHUB_CLIENT_SECRET`: rotar en GitHub OAuth App, subir, deploy.
- Sesiones: revocar todas con SQL sobre `sessions` (backup previo).
- API keys: revocar con SQL sobre `api_keys` (backup previo).
- Webhooks: rotar desde el dashboard (gracia 24 h).
- WBA/conectores/PayGate/B2/Cloudflare: procedimiento en `incident-response.md` §2; rotación de B2 y
  claves previas WBA pendientes de ensayo (AUD-04/44).

## 4. Backup y restore

- Backup pre-migración y semanal: CI job `d1-backup` (domingos 03:00 UTC) + pre-deploy. **Aviso AUD-44:**
  `d1-backup` usa `environment: production` con revisor obligatorio, por lo que no corre sin aprobación
  humana; no hay ejecución semanal verificada. **Aviso AUD-45:** `wrangler d1 export` imprime una URL
  firmada válida 1 h en los logs públicos de CI; el run `52768789672` la expuso. **Fase 1 (2026-12-31):**
  `scripts/d1-export-safe.sh` sustituye al redirect simple en `d1-backup` y `deploy` (captura la salida, falla
  y redacta si hay URL; 2 tests). Revisados 16 runs: solo `52768789672` contiene la URL (ya expirada); queda
  borrar su log o hacer privado el repo. **AUD-44:** los uploads a B2 guardan sidecar `.sha256` y
  `scripts/b2-restore-backup.mjs` verifica y escribe en `0600`; faltan lifecycle/retención B2, ensayo de restore
  desde B2, rotación y política del backup semanal.
- Restore local: `scripts/d1-restore-drill.sh` (sin producción); último resultado 2026-12-30: 39 tablas y
  6 hashes OK, restore ~6 s. Reaplicar el mismo export sobre una base ya poblada falla por PK duplicada de
  `d1_migrations`.
- Restore remoto: **no** usar `wrangler d1 execute alertlark-db --remote --file backups/<export>.sql`
  sobre una base existente. Usar Time Travel o base nueva/importación gestionada, con autorización
  explícita, backup previo y verificación; no se ha ensayado (AUD-43). Ver `phase3/rollback.md`.
- Rollback Worker: `ALERTLARK_ALLOW_NETWORK=1 scripts/worker-rollback.sh` (lectura) o
  `--rollback <id>` (real, con aprobación). No ejecutado. **Actualización 2026-12-31 (`7fe1c88`, sin
  deploy):** el proxy PayGate sirve `/health`, el script con `--config paygate-worker/wrangler.toml` usa la
  URL del proxy (`ALERTLARK_PAYGATE_URL`) y el smoke de CI comprueba ambos `/health` (AUD-47 corregido en
  código; pendiente deploy y verificación).

## 5. Pago real de prueba (P11) — pendiente de aprobación explícita

**No ejecutar sin aprobación explícita del fundador.** Cuando se apruebe:

1. Crear una orden de prueba (Starter $19 o monto pequeño si PayGate lo permite).
2. Pagar con tarjeta de prueba/real en el checkout hospedado.
3. Verificar el callback GET firmado RSA (debe devolver 200 y activar la orden).
4. Verificar que el plan se activa automáticamente por 30 días (`plan_expires_at`).
5. Verificar idempotencia: repetir el callback no duplica ni extiende de más.
6. Verificar que una tx reutilizada se rechaza.
7. Verificar expiración: al vencer los 30 días, la cuenta vuelve a Free, se pausan monitores sobrantes y
   se revocan links activos.
8. Verificar recuperación: si el callback se pierde, la reconciliación automática activa la orden al
   consultar `payment-status.php`.
9. Verificar el kill switch `PAYMENTS_ENABLED=false` en producción (con backup y plan de reversión) y
   documentar que el callback devuelve 503 sin escrituras.
10. Registrar evidencia: order ID, tx_hash, fechas, capturas, resultado; no guardar datos de tarjeta ni
    pegar secretos en el chat/Git.

### Checklist de verificación

- [ ] Orden creada y estado `pending`.
- [ ] Pago confirmado por PayGate.
- [ ] Callback verificado (firma RSA válida).
- [ ] Plan activado con `plan_expires_at` = now + 30 días.
- [ ] Callback repetido es idempotente.
- [ ] tx_hash único (segundo uso rechazado).
- [ ] Reconciliación de respaldo funciona.
- [ ] Expiración y vuelta a Free verificadas.
- [ ] Recuperación documentada.
- [ ] Kill switch `PAYMENTS_ENABLED=false` bloquea también activación por callback en producción
      (desplegado en `2fa5759`; pendiente de prueba real).

## 6. Incidentes

Seguir `phase3/incident-response.md` en orden: contención → rotación → rollback/restore → brecha RGPD si
aplica → notificación/cierre. Para cobros erróneos/reembolsos/contracargos, ver
`phase3/incident-response.md` §5 (procedimiento mínimo; falta validación con PayGate y P10). Registrar cada
acción con hora UTC y causa raíz en `MEMORY.md`/`docs/ops/`, sin PII innecesaria ni secretos. Ver
[tabletop-2026-12-30.md](../docs/ops/tabletop-2026-12-30.md).

## 7. Contactos

- Soporte: `sopothlark@gmail.com` (configurado en `wrangler.toml`).
- Cloudflare/GitHub: revisar alertas de la cuenta y el estado de deployments.
- PayGate: canal de soporte del proveedor (contacto/dashboard no verificado en la auditoría; P10/P11
  abiertos).
- Backblaze B2: titular de la cuenta del fundador (secrets `B2_*` en GitHub Actions); rotación/lifecycle
  pendientes (AUD-44).
- UptimeRobot: monitor externo (configuración humana pendiente, ver `docs/ops/cron-alert-runbook.md`;
  fecha propuesta 2027-01-08).
- No hay contacto de respaldo documentado (bus factor único, AUD-52).

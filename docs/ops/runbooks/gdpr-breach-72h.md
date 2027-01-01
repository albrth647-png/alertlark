# Runbook — Brecha de datos RGPD/72 h (AlertLark)

Fecha: 2027-01-01. Estado: documentado, pendiente de validación externa.

## Detección

1. Detectar por monitor externo, logs o reporte de usuario.
2. Registrar incidente con fecha/hora UTC y alcance (usuarios, datos, sistemas).

## Contención

1. Rotar secretos afectados (GitHub OAuth, Cloudflare, PayGate, B2, connector token key, VAPID, Web Bot Auth) según matriz de rotación.
2. Desactivar flags si aplica (`PAYMENTS_ENABLED=false`, `CONNECTORS_ENABLED=false`, `AGENT_READER_ENABLED=false`).
3. Preservar evidencia (logs, backups) sin alterar.

## Notificación

1. Notificar a la autoridad de control en ≤ 72 h si hay riesgo para derechos y libertades.
2. Notificar a usuarios afectados sin demora indebida.
3. Documentar cada paso en `blueprint/MEMORY.md` y en este runbook.

## Recuperación

1. Restaurar desde backup verificado (checksum SHA-256) en base nueva o Time Travel aislado.
2. Verificar 39 tablas y 6 hashes críticos.
3. Confirmar `/health` 200 y cron fresco.

## Post-incidente

1. Revisar causa raíz y actualizar controles.
2. Actualizar plan de aseguramiento continuo.

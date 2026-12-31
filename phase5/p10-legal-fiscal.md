# P10 — Checklist legal/fiscal y matriz ToS por plataforma

**Estado (revisión F6, 2026-12-30):** plantilla operativa. No marca la revisión legal/fiscal como
cerrada; cada fila requiere evidencia real (documento, fecha, responsable). Producción ejecuta desde el
2026-12-30T14:26Z el Worker principal `11af101c-9778-4c84-a1ca-0e58c221b182` y PayGate
`f6a991fe-5c07-4f15-937a-a2482be1fabd` (deploy manual `52768789672` sobre `2fa5759`), que incluye los
bloques B y C (AUD-09..18). La F6 abrió **AUD-51**: `PAYMENTS_ENABLED=true` con P10/P11 abiertos y sin
procedimiento operativo validado de reembolso/contracargo/cobro erróneo (H15 confirmada); ver
[tabletop-2026-12-30.md](../docs/ops/tabletop-2026-12-30.md) y
[incident-response.md](../phase3/incident-response.md) §5.

## 1. Páginas legales publicadas

Ya existen en código (`src/modules/web/legal.ts`) y se sirven en:

- `/terms` — Términos de servicio.
- `/privacy` — Política de privacidad.
- `/refund-policy` — Política de reembolso.

Acción: mantener `LEGAL_UPDATED` sincronizado con cada cambio material y registrar la fecha
aquí.

| Página     | URL              | Última revisión | Estado                                      |
| ---------- | ---------------- | --------------- | ------------------------------------------- |
| Términos   | `/terms`         | 2026-12-29      | Publicada, pendiente revisión legal externa |
| Privacidad | `/privacy`       | 2026-12-29      | Publicada, pendiente revisión legal externa |
| Reembolso  | `/refund-policy` | 2026-12-29      | Publicada, pendiente revisión legal externa |

## 2. Checklist legal/fiscal

| ID   | Item                                                                                | Evidencia esperada             | Estado                                                                                                                                                                                                                                                                                                                                                                                                     |
| ---- | ----------------------------------------------------------------------------------- | ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| L-01 | Identidad del operador definida (nombre/empresa, país)                              | Documento interno              | Pendiente (fundador)                                                                                                                                                                                                                                                                                                                                                                                       |
| L-02 | Domicilio fiscal y régimen tributario documentados                                  | Asesor fiscal                  | Pendiente (fundador)                                                                                                                                                                                                                                                                                                                                                                                       |
| L-03 | Obligaciones de IVA/impuestos sobre pagos USD → USDC verificadas                    | Asesor fiscal                  | Pendiente (fundador)                                                                                                                                                                                                                                                                                                                                                                                       |
| L-04 | Términos revisados por abogado o checklist propio documentado                       | Nota de revisión               | Pendiente (fundador)                                                                                                                                                                                                                                                                                                                                                                                       |
| L-05 | Política de privacidad coherente con datos reales (D1, Cloudflare, PayGate, GitHub) | Revisión cruzada con SCHEMA.md | Parcial (auto-revisión; AUD-17 corregido y desplegado el 2026-12-30T14:26Z: el borrado limpia `checkout_url` e `ipn_token`, sin backfill de órdenes existentes; **AUD-20 (actualización 2026-12-31):** `/privacy` y `/terms` ya mencionan conectores, Backblaze B2 y ntfy en el árbol de trabajo; falta la revisión legal y el flujo de brecha RGPD/72 h)                                                  |
| L-06 | Política de reembolso coherente con flujo PayGate real                              | Revisión cruzada con billing   | Parcial (auto-revisión; **AUD-51:** `/refund-policy` promete revisión manual en 14 días, pero no hay procedimiento operativo validado con PayGate, plantillas, SLA ni prueba real)                                                                                                                                                                                                                         |
| L-07 | Retención de datos documentada y aplicada (7/90/365 + órdenes 3–7 años)             | SCHEMA + código de purga       | Parcial (AUD-17 corregido y desplegado: el borrado limpia `checkout_url` e `ipn_token`; **AUD-19 (actualización 2026-12-31):** corregido en código en árbol de trabajo (purga conectores/estado/usage y refs B2), pendiente commit/deploy; **AUD-44/45:** backups B2 privados sin lifecycle/restore verificado y URL firmada mitigada en CI con residual de logs históricos; resto de retención en código) |
| L-08 | Exportación y borrado de cuenta funcionan                                           | Tests + UI                     | Parcial (borrado funciona y AUD-17 está desplegado; **AUD-19** corregido en código en árbol de trabajo (pendiente commit/deploy) y **AUD-20** parcial: exportación con devices/jobs/snapshots; faltan `agent_vault_metadata`, `agent_approvals`, `agent_ntfy_settings` y `agent_push_subscriptions`, y P10 sigue pendiente)                                                                                |
| L-09 | Sin tarjeta almacenada; solo referencias de pago                                    | SCHEMA orders                  | Implementado en código; alcance PCI SAQ A del proxy sin verificar contra PayGate                                                                                                                                                                                                                                                                                                                           |
| L-10 | ToS por plataforma (incl. Amazon) documentado                                       | Sección 3                      | Borrador (este doc)                                                                                                                                                                                                                                                                                                                                                                                        |
| L-11 | Decisión go/no-go Amazon registrada en MEMORY.md                                    | Entrada en MEMORY.md           | Registrada 2026-12-28 (fuera de beta pública)                                                                                                                                                                                                                                                                                                                                                              |

## 3. Matriz ToS por plataforma (monitorización)

Regla general: AlertLark solo lee páginas públicas. El usuario es responsable de tener
autorización para monitorizar una página y de respetar los términos del sitio.

| Plataforma / tipo de sitio                            | Permitido en beta pública | Notas y restricciones                                                                                                                                       |
| ----------------------------------------------------- | ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sitios propios del usuario                            | Sí                        | Sin restricción adicional                                                                                                                                   |
| Sitios de clientes con autorización escrita           | Sí                        | El usuario declara tener permiso (Términos §3)                                                                                                              |
| Páginas públicas genéricas (pricing, docs, changelog) | Sí                        | Respetar robots y rate limits                                                                                                                               |
| Amazon (páginas de producto/listado)                  | **No en beta pública**    | Zona gris legal (ToS de Amazon). Requiere go/no-go escrito de P10 y opt-in explícito. Solo lectura, sin login, sin escritura. Fuera de beta hasta decisión. |
| Sitios con login/CAPTCHA/anti-bot                     | No                        | El servicio no ejecuta JS ni pasa login (Términos §1)                                                                                                       |
| Contenido ilegal o de vigilancia de personas          | No                        | Prohibido (Términos §3)                                                                                                                                     |
| Reventa de contenido monitorizado como feed público   | No                        | Prohibido sin permiso escrito (Términos §3)                                                                                                                 |

## 4. Decisión registrada (P10)

- **Amazon:** fuera de beta pública hasta go/no-go escrito y opt-in explícito. Registrado
  en `blueprint/MEMORY.md` (2026-12-28). Sin cambio en esta fase.
- **Pagos (revisión F6 2026-12-30):** `PAYMENTS_ENABLED=true` está activo desde 2026-12-25 por decisión
  del fundador; el pago real de prueba (P11) sigue pendiente de ejecución y evidencia. La auditoría de
  Fase 4 abrió AUD-15..18 (key id reservado, kill switch no bloquea callback, PII en `checkout_url` tras
  borrado y proxy sin allowlist/CORS/cabeceras), corregidos y **desplegados en producción el
  2026-12-30T14:26Z** con el deploy manual `52768789672` (`2fa5759`); no se hizo backfill de órdenes
  existentes. **AUD-51 (F6, abierto):** con pagos activos y P10/P11 abiertos no hay procedimiento
  operativo validado de reembolso/contracargo/cobro erróneo, plantillas ni evidencia de pago real; el
  borrador mínimo está en `phase3/incident-response.md` §5. La verificación PCI SAQ A del proxy de
  checkout contra PayGate real sigue abierta; no ejecutar pago real ni cambiar flags sin aprobación.
- **Dominio propio:** no disponible; el servicio opera en `workers.dev`. No bloquea el MVP.
- **Continuidad y brecha:** no hay RTO/RPO/BIA aprobados, status page ni contacto de respaldo (AUD-50/52);
  ver el [tabletop 2026-12-30](../docs/ops/tabletop-2026-12-30.md). Las fechas propuestas son de la
  auditoría y requieren aceptación del fundador.

## 5. Acciones pendientes (humanas)

1. Revisión legal/fiscal por asesor (L-01..L-04, L-10).
2. Decisión go/no-go Amazon con fecha y firma (L-11).
3. Actualizar `LEGAL_UPDATED` en `src/modules/web/legal.ts` tras cada cambio material.
4. Registrar la revisión en `blueprint/MEMORY.md` cuando se cierre.
5. Validar con asesor el procedimiento de brecha RGPD/72 h y la matriz de retención/encargados
   (AUD-20/50); fecha propuesta por la auditoría: 2027-01-15.
6. Definir y aprobar el procedimiento operativo de reembolso/contracargo/cobro erróneo y ejecutar P11
   solo con aprobación explícita (AUD-51); fecha propuesta para el procedimiento: 2027-01-15.

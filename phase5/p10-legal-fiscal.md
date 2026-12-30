# P10 — Checklist legal/fiscal y matriz ToS por plataforma

**Estado:** plantilla operativa. No marca la revisión legal/fiscal como cerrada; cada fila
requiere evidencia real (documento, fecha, responsable).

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

| ID   | Item                                                                                | Evidencia esperada             | Estado                                                                                                                                                                                                                          |
| ---- | ----------------------------------------------------------------------------------- | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| L-01 | Identidad del operador definida (nombre/empresa, país)                              | Documento interno              | Pendiente (fundador)                                                                                                                                                                                                            |
| L-02 | Domicilio fiscal y régimen tributario documentados                                  | Asesor fiscal                  | Pendiente (fundador)                                                                                                                                                                                                            |
| L-03 | Obligaciones de IVA/impuestos sobre pagos USD → USDC verificadas                    | Asesor fiscal                  | Pendiente (fundador)                                                                                                                                                                                                            |
| L-04 | Términos revisados por abogado o checklist propio documentado                       | Nota de revisión               | Pendiente (fundador)                                                                                                                                                                                                            |
| L-05 | Política de privacidad coherente con datos reales (D1, Cloudflare, PayGate, GitHub) | Revisión cruzada con SCHEMA.md | Parcial (auto-revisión; AUD-17 corregido en `master` el 2026-12-30: el borrado limpia `checkout_url` e `ipn_token`, pendiente de deploy manual; **AUD-20:** `/privacy`/`/terms` omiten conectores, agente, Backblaze B2 y ntfy) |
| L-06 | Política de reembolso coherente con flujo PayGate real                              | Revisión cruzada con billing   | Parcial (auto-revisión)                                                                                                                                                                                                         |
| L-07 | Retención de datos documentada y aplicada (7/90/365 + órdenes 3–7 años)             | SCHEMA + código de purga       | Parcial (AUD-17 corregido en `master`: el borrado limpia `checkout_url` e `ipn_token`; **AUD-19:** el borrado deja conectores/estado/usage y backups de bóveda B2; resto de retención en código)                                |
| L-08 | Exportación y borrado de cuenta funcionan                                           | Tests + UI                     | Parcial (borrado funciona, pero AUD-17 corregido en `master` (el borrado limpia PII de `checkout_url`), AUD-19 deja conectores/backups B2 y **AUD-20** omite colecciones del agente en la exportación)                          |
| L-09 | Sin tarjeta almacenada; solo referencias de pago                                    | SCHEMA orders                  | Implementado en código; alcance PCI SAQ A del proxy sin verificar contra PayGate                                                                                                                                                |
| L-10 | ToS por plataforma (incl. Amazon) documentado                                       | Sección 3                      | Borrador (este doc)                                                                                                                                                                                                             |
| L-11 | Decisión go/no-go Amazon registrada en MEMORY.md                                    | Entrada en MEMORY.md           | Registrada 2026-12-28 (fuera de beta pública)                                                                                                                                                                                   |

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
- **Pagos:** `PAYMENTS_ENABLED=true` está activo desde 2026-12-25 por decisión del
  fundador; el pago real de prueba (P11) sigue pendiente de ejecución y evidencia.
  La auditoría de Fase 4 (2026-12-30) abrió AUD-16 (kill switch no bloquea callback) y
  AUD-17 (PII en `checkout_url` tras borrado), corregidos en `master` el 2026-12-30 (bloque C,
  pendiente de deploy manual); la verificación PCI SAQ A del proxy de checkout contra PayGate
  real sigue abierta; no ejecutar pago real ni cambiar flags sin aprobación.
- **Dominio propio:** no disponible; el servicio opera en `workers.dev`. No bloquea el MVP.

## 5. Acciones pendientes (humanas)

1. Revisión legal/fiscal por asesor (L-01..L-04, L-10).
2. Decisión go/no-go Amazon con fecha y firma (L-11).
3. Actualizar `LEGAL_UPDATED` en `src/modules/web/legal.ts` tras cada cambio material.
4. Registrar la revisión en `blueprint/MEMORY.md` cuando se cierre.

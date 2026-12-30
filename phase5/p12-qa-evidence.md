# P12 — QA manual y evidencia

## 1. Evidencia automatizada disponible

| Tipo                                                                | Comando / script                      | Evidencia                             | Resultado                       |
| ------------------------------------------------------------------- | ------------------------------------- | ------------------------------------- | ------------------------------- |
| Unit/integración Workers                                            | `npm test`                            | CI                                    | En verde (suite actual)         |
| Accesibilidad axe (jsdom)                                           | `npm test` (config a11y)              | CI                                    | 0 violaciones                   |
| Accesibilidad navegador real (Chromium, contraste, foco, skip link) | `node scripts/a11y-browser-audit.mjs` | `docs/qa/evidence/a11y-browser-*.txt` | OK, 0 violaciones, 6 + 19 rutas |
| Contrato ruta↔docs                                                  | `test/route-contract.test.ts`         | CI                                    | En verde                        |
| Drill restore D1                                                    | `scripts/d1-restore-drill.sh`         | `phase5/p13-rollback-restore.md`      | OK                              |
| Navegación Lightpanda                                               | `scripts/lightpanda-nav-check.sh`     | Local                                 | Disponible                      |

## 2. Auditoría manual WCAG 2.2 AA

Plantilla operativa: `docs/qa/wcag-22-aa-manual-checklist.md`. Cada fila requiere
evidencia de ejecución real (captura/nota + fecha + commit). Las pruebas humanas de la
sección 5 de esa checklist quedan pendientes para P12:

- [ ] Recorrido completo con lector de pantalla (público y dashboard).
- [ ] Navegación por teclado con Chromium visible.
- [ ] Zoom 200 % en escritorio y móvil (320 px).
- [ ] Modo de alto contraste del sistema.
- [ ] `prefers-reduced-motion: reduce`.
- [ ] App del agente (Tauri/Android): contraste real y manual; **AUD-41** detectó `--border` con 1.77:1 (claro) y 2.30:1 (oscuro) <3:1 (SC 1.4.11) y axe jsdom desactiva `color-contrast` (ver `docs/qa/agent-app-wcag-2-2-aa.md`).
- [ ] Formularios: enviar vacío, email inválido, error de servidor y corrección.
- [ ] Evidencia: capturas o notas por pantalla y commit.

## 3. QA manual OAuth (P12)

- [ ] Flujo GitHub OAuth completo en navegador real (login, callback, sesión).
- [ ] API key: crear, usar, revocar; rechazo de prefijo `al_test_` (P5).
- [ ] Aislamiento por `user_id`: un usuario no ve monitores de otro.
- [ ] Rate limiting: verificar 429 y headers.
- [ ] Webhook test/replay/rotación con gracia 24 h.

## 4. 5 usuarios beta

- [ ] Onboarding manual de 5 usuarios con monitor activo.
- [ ] Al menos 1 orden pagada activada automáticamente.
- [ ] Al menos 1 Evidence Report compartido con `view_count > 0`.

## 5. P9 — validación humana Fase 0

Trigger aprobado 2026-12-28. Pendiente humano:

- [ ] Outreach a 50 prospectos (tracker `phase0/outreach-tracker.csv`, 50 filas).
- [ ] ≥10 solicitudes de sample de Evidence Report.
- [ ] ≥5 entrevistas profundas documentadas (`phase0/interviews.md`).
- [ ] ≥3 compromisos de piloto/pre-venta por escrito.
- [ ] 1 pago real de prueba ($5–$10) con PayGate (coordinado con P11).
- [ ] Decisión escrita en MEMORY.md (avanzar/ajustar/abandonar).

No se marcan como completados sin evidencia real. No se inventan datos.

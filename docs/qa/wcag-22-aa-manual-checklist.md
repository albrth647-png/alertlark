# Checklist manual WCAG 2.2 AA — AlertLark (C16)

**Estado:** plantilla operativa para P12/C16. No marca la auditoría humana como completada; cada fila requiere evidencia de ejecución real.
**Alcance:** páginas públicas (`/`, `/sample-report`, legales, `/admin`) y páginas autenticadas (`/app`, monitores, reports, billing, playbooks, settings, feeds, recipes, certificates, clients, exports, review).
**Prueba automática previa:** `npm test` (axe en jsdom, sin contraste por falta de layout) y `npm run a11y:browser` (Chromium real con contraste, foco y skip link).
**Evidencia automatizada 2026-12-29:** auditoría con Chromium 156.0.8078.159 contra `http://127.0.0.1:8787` (Wrangler local): 6 rutas públicas y 19 rutas con sesión (`--authenticated`). Resultado `RESULT: OK`, 0 violaciones axe (incluido contraste), skip link presente en todas las rutas y 0 paradas de foco sin indicador visible. Salidas guardadas en `docs/qa/evidence/a11y-browser-public-2026-12-29.txt` y `docs/qa/evidence/a11y-browser-authenticated-2026-12-29.txt`. Las pruebas humanas de la sección 5 quedan pendientes para P12.

## Entorno

- Navegador: Chromium 156 (headless o visible).
- Lector de pantalla: humano (VoiceOver, NVDA u Orca).
- Fecha y commit de la auditoría: `2026-12-29`; commit base `1642963` (cambios C16 en el commit que añade esta checklist); salidas reproducibles en `docs/qa/evidence/`.
- URL auditada: `http://127.0.0.1:8787` (Wrangler local).
- Hallazgos abiertos: ninguno en la auditoría automatizada; pruebas humanas y lector de pantalla pendientes (P12).

## 1. Perceptible

| ID      | Criterio                       | Cómo se verifica                                                                                                                  | Evidencia                                                                              | Estado                                      |
| ------- | ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- | ------------------------------------------- |
| A11Y-P1 | 1.1.1 Texto alternativo        | Imágenes e iconos decorativos con `alt` o `aria-hidden`; iconos con nombre accesible.                                             | Fecha, pantalla, nota                                                                  | Pendiente                                   |
| A11Y-P2 | 1.3.1 Información y relaciones | Landmarks (`header`, `nav`, `main`, `footer`), jerarquía de encabezados sin saltos, tablas con `th`.                              | Captura/nota                                                                           | Pendiente                                   |
| A11Y-P3 | 1.3.2 Orden significativo      | El orden del DOM coincide con el orden visual en escritorio y móvil.                                                              | Nota                                                                                   | Pendiente                                   |
| A11Y-P4 | 1.4.1 Uso del color            | Los estados de error, éxito y avisos no dependen solo del color; incluyen icono o texto.                                          | Nota                                                                                   | Pendiente                                   |
| A11Y-P5 | 1.4.3 Contraste (texto)        | Contraste mínimo 4.5:1 en texto normal y 3:1 en texto grande. El script de Chromium verifica el resultado de axe con layout real. | `docs/qa/evidence/a11y-browser-*.txt` (axe sin violaciones; revisión humana pendiente) | Parcial (automatizado OK; humano pendiente) |
| A11Y-P6 | 1.4.11 Contraste de controles  | Bordes, foco y controles con contraste mínimo 3:1.                                                                                | Salida/nota                                                                            | Pendiente                                   |
| A11Y-P7 | 1.4.4/1.4.10 Zoom y reflujo    | Zoom 200 % y ancho 320 px sin pérdida de contenido ni desplazamiento horizontal global.                                           | Captura/nota                                                                           | Pendiente                                   |

## 2. Operable

| ID      | Criterio                  | Cómo se verifica                                                                  | Evidencia                                                                                | Estado                                      |
| ------- | ------------------------- | --------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | ------------------------------------------- |
| A11Y-O1 | 2.1.1 Teclado             | Toda acción se ejecuta con Tab, Enter y Espacio; formularios y enlaces funcionan. | Salida del script + nota                                                                 | Pendiente                                   |
| A11Y-O2 | 2.1.2 Sin trampas de foco | El foco puede entrar y salir de cada componente.                                  | Nota                                                                                     | Pendiente                                   |
| A11Y-O3 | 2.4.1 Saltar bloques      | El primer Tab muestra `.skip-link` y Enter lleva a `#main`.                       | `docs/qa/evidence/a11y-browser-*.txt` (skip_link=true; confirmación humana pendiente)    | Parcial (automatizado OK; humano pendiente) |
| A11Y-O4 | 2.4.3 Orden de foco       | El orden de tabulación sigue el orden visual y lógico.                            | `docs/qa/evidence/a11y-browser-*.txt` (tab_stops registrados; revisión humana pendiente) | Parcial (automatizado OK; humano pendiente) |
| A11Y-O5 | 2.4.7 Foco visible        | Cada parada de foco muestra indicador visible distinto del estado normal.         | `docs/qa/evidence/a11y-browser-*.txt` (missing_focus=0; revisión humana pendiente)       | Parcial (automatizado OK; humano pendiente) |
| A11Y-O6 | 2.4.11 Foco no oculto     | El foco no queda tapado por cabeceras, avisos o elementos fijos.                  | Nota                                                                                     | Pendiente                                   |
| A11Y-O7 | 2.5.8 Tamaño de objetivo  | Controles interactivos con área mínima de 24 × 24 CSS px (recomendado 44 × 44).   | Medición/nota                                                                            | Pendiente                                   |
| A11Y-O8 | 2.3 Movimiento reducido   | Con `prefers-reduced-motion: reduce` no hay animaciones ni desplazamiento suave.  | Nota                                                                                     | Pendiente                                   |

## 3. Comprensible

| ID      | Criterio                        | Cómo se verifica                                                                                   | Evidencia     | Estado    |
| ------- | ------------------------------- | -------------------------------------------------------------------------------------------------- | ------------- | --------- |
| A11Y-C1 | 3.1.1 Idioma                    | `html lang="en"` en todas las páginas; cambios de idioma marcados con `lang`.                      | Revisión HTML | Pendiente |
| A11Y-C2 | 3.2.3 Navegación consistente    | La navegación principal y de pie aparece en el mismo orden en todas las páginas.                   | Nota          | Pendiente |
| A11Y-C3 | 3.3.1 Identificación de errores | Los errores se anuncian (`role="alert"`/`aria-live`) y describen el campo.                         | Nota          | Pendiente |
| A11Y-C4 | 3.3.2 Etiquetas                 | Todos los campos tienen `<label>` asociado; los obligatorios se indican con texto/`aria-required`. | Revisión HTML | Pendiente |
| A11Y-C5 | 3.3.3 Sugerencia de corrección  | El mensaje de error indica cómo corregir.                                                          | Nota          | Pendiente |
| A11Y-C6 | 3.3.7 Entrada redundante        | Los flujos no piden dos veces el mismo dato en la misma sesión.                                    | Nota          | Pendiente |
| A11Y-C7 | 3.3.8 Autenticación accesible   | El login con GitHub permite pegar/autocompletar y no exige prueba cognitiva.                       | Nota          | Pendiente |

## 4. Robusto

| ID      | Criterio                     | Cómo se verifica                                                                    | Evidencia                                                                              | Estado                                      |
| ------- | ---------------------------- | ----------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- | ------------------------------------------- |
| A11Y-R1 | 4.1.2 Nombre, función, valor | Botones, enlaces y campos tienen nombre accesible y rol nativo.                     | `docs/qa/evidence/a11y-browser-*.txt` (axe sin violaciones; revisión humana pendiente) | Parcial (automatizado OK; humano pendiente) |
| A11Y-R2 | 4.1.3 Mensajes de estado     | Cambios dinámicos (waitlist, copiar, guardar) se anuncian con `aria-live`.          | Nota                                                                                   | Pendiente                                   |
| A11Y-R3 | Lector de pantalla           | Recorrido completo con VoiceOver/NVDA/Orca: landmarks, formularios, errores y foco. | Grabación/nota                                                                         | Pendiente                                   |

## 5. Pruebas humanas obligatorias

- [ ] Recorrido completo con lector de pantalla (público y dashboard).
- [ ] Navegación por teclado con Chromium visible.
- [ ] Zoom 200 % en escritorio y móvil (320 px).
- [ ] Modo de alto contraste del sistema.
- [ ] `prefers-reduced-motion: reduce`.
- [ ] Formularios: enviar vacío, email inválido, error de servidor y corrección.
- [ ] Evidencia: capturas o notas por pantalla y commit.

## 6. Cómo ejecutar la parte automática

```bash
npm run db:migrate:local
./node_modules/.bin/wrangler dev --port 8787
# en otra terminal:
node scripts/a11y-browser-audit.mjs --base http://127.0.0.1:8787
# autenticado (con cookie de sesión local):
node scripts/a11y-browser-audit.mjs --base http://127.0.0.1:8787 --authenticated --cookie "al_session=..."
```

El script falla si axe encuentra violaciones `critical` o `serious`, si el skip link no es la primera parada de Tab o si alguna parada de foco no muestra indicador visible. No sustituye las pruebas con lector de pantalla, zoom, alto contraste y revisión humana.

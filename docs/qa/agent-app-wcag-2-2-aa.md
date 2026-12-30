# QA — WCAG 2.2 AA de la app del agente (E16)

**Fecha:** 2026-12-29
**Alcance:** `agent-app/ui/index.html` (escritorio Tauri 2) y `agent-app/mobile/index.html` (Android experimental).
**Automatización:** `test/a11y/agent-app.test.ts` ejecuta axe-core en jsdom sin violaciones `critical` ni `serious` (salvo `color-contrast`, desactivado en jsdom por falta de layout).

## Comprobaciones automáticas en verde

- `E16-01`: axe sin violaciones críticas/seriadas en escritorio y móvil.
- Idioma `lang="en"`, skip link `a.skip-link` -> `#main`, landmark `main#main`, jerarquía `h1` -> `h2`.
- Etiquetas programáticas para el campo de código, `inputmode="numeric"`, `autocomplete="one-time-code"`, `pattern="[0-9]{6,8}"`.
- Errores con `role="alert"` y estado con `role="status"` + `aria-live="polite"`.
- Sin botón simple "Approve"; botón "Verify and approve".
- Campo "API key" con etiqueta programática, `type="password"`, `autocomplete="off"` y pista asociada; la clave se guarda solo en `sessionStorage` y se envía como Bearer.
- CSS con foco visible (`:focus-visible`, outline 3px, offset 2px), objetivos táctiles `min-height: 44px`, `prefers-reduced-motion`, `prefers-color-scheme`, `scroll-margin` para foco no oculto (2.4.11), contraste alto de texto sobre fondo.

## Hallazgo abierto de Fase 5 (AUD-41)

- **AUD-41 (Bajo, abierto, 2026-12-30):** el cálculo estático de tokens CSS (`agent-app/ui/styles.css` y `agent-app/mobile/styles.css`) da `--border` `#b8c4d0` sobre `--surface` `#ffffff` = **1.77:1** (1.65:1 sobre `--bg` `#f5f7fa`) y `#4a5b6c` sobre `#18222d` = **2.30:1** (2.58:1 sobre `#0f1720`), por debajo de **3:1** para límites de componentes UI (WCAG 2.2 SC 1.4.11) en `section` e `input`. El contraste de texto sí es alto (8.06–16.62:1 claro / 8.87–16.62:1 oscuro). `test/a11y/agent-app.test.ts` ejecuta axe en jsdom con `color-contrast` desactivado; falta ajustar el token `--border` y verificar contraste real/manual en navegador/Tauri (P12). No se modificó CSS en la auditoría.

## Auditoría manual (pendiente de ejecución en la app Tauri real)

No se pudo abrir la ventana Tauri 2 en este entorno offline (faltan crates de Tauri y escritorio real). Antes de beta cerrada, verificar en Windows/macOS/Linux:

- [ ] Navegación completa con teclado (Tab/Shift+Tab/Enter/Space) sin trampas de foco.
- [ ] Anillo de foco visible en botón, input y skip link.
- [ ] Contraste real con axe en navegador/DevTools o Lighthouse (el color calculado en jsdom está desactivado).
- [ ] Zoom 200% y 400% sin pérdida de contenido ni scroll horizontal de dos ejes.
- [ ] Modo de alto contraste del SO y `prefers-color-scheme: dark`.
- [ ] Lector de pantalla (NVDA/VoiceOver/TalkBack) anuncia el error y el estado de éxito.
- [ ] Objetivo táctil mínimo 24×24 px (diseño: 44 px) en móvil Android.
- [ ] Tiempo de caducidad del código (5 min): el usuario puede solicitar uno nuevo; no hay pruebas cognitivas ni CAPTCHA en la app.

**Resultado:** automatizado en verde; manual pendiente en la app de escritorio real (se documentará aquí al ejecutarlo). No hay hallazgos críticos/serios abiertos en la revisión estática.

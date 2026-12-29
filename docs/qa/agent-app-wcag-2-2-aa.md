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

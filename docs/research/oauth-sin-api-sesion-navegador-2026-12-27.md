# OAuth 2 sin API, acceso automatizado tras login + 2FA, y lo nuevo de dic-2026

Fecha: 2026-12-27. Investigación documental. No se probó ningún proveedor ni se consultó a un abogado. No se tocó código de AlertLark.

## 1. Pregunta

¿Cómo conectar una app a una plataforma de comercio usando OAuth 2, sin API y sin MCP, de modo que después de que el usuario inicie sesión con sus credenciales y 2FA la app tenga acceso seguro y automatizado? Además: qué hay nuevo e innovador en el mercado.

## 2. Respuesta corta

- **OAuth 2 sin API no existe.** OAuth 2 es un marco para emitir tokens que usa un servidor de recursos (una API). Sin API no hay a quién presentar el token.
- Lo que sí existe es **una sesión de navegador**: el usuario inicia sesión a mano (con 2FA) en un navegador alojado o en el suyo, y la app reutiliza las cookies. Eso **no es OAuth**.
- En Amazon, Etsy, Walmart, Mercado Libre y TikTok Shop, usar esa sesión para extraer datos de la plataforma **viola sus términos** de forma expresa. La tecnología avanzó; la barrera legal no.
- Lo nuevo de diciembre 2026 son herramientas para manejar esa sesión (locales y en la nube) y estándares nuevos de identificación de agentes (Web Bot Auth, AAuth). Son infraestructura incipiente, no un negocio libre.

## 3. Por qué OAuth 2 sin API no existe

- **RFC 6749 (2012), sección 1.4:** el access token es una credencial "entendida por el resource server" (la API). Sin resource server, el token no abre nada.
- **RFC 10017 (26-ene-2026), OAuth 2.0 para aplicaciones de navegador:** el cliente usa el access token para acceder a recursos protegidos en resource servers.
- **Borrador OAuth 2.1 (11-dic-2026):** "OAuth es un protocolo de autorización, no de autenticación". El token se presenta a una API propietaria.
- **OpenID Connect:** sirve para verificar identidad (ID token) y entregar un perfil. No da acceso a datos de la plataforma.
- En Amazon, "Login with Amazon" (OAuth 2.0) es exactamente la puerta de entrada a la **SP-API**. En Mercado Libre, OAuth 2.0 da tokens para su **API** (access token de 6 h, refresh de un solo uso, app validada en DevCenter). En Etsy y Walmart, OAuth 2.0 autoriza su API.
- Conclusión: si usas OAuth 2 contra una plataforma, estás usando su API. Si no usas API, no hay OAuth 2 que valga.

## 4. La ruta técnica que sí existe: navegador con sesión del usuario

### 4.1 Cómo funciona

1. La app crea un "contexto" o "perfil" de navegador por cliente (cookies, localStorage, IndexedDB; cifrado en reposo).
2. Se abre una vista en vivo (Live View) del navegador remoto.
3. El cliente entra en la web real, escribe su usuario y contraseña y pasa su 2FA. La app no ve la contraseña.
4. Al cerrar la sesión, se guardan las cookies. La siguiente sesión arranca ya autenticada.
5. La app ejecuta Playwright/Puppeteer u otro agente sobre esa sesión.
6. La sesión se revoca borrando el contexto o cuando la web la invalida (cambio de contraseña, expiración de cookie, cierre remoto).

### 4.2 Proveedores y precios (dic-2026)

| Proveedor    | Qué guarda                                                    | Precio de entrada                                             | Notas                                                                                                 |
| ------------ | ------------------------------------------------------------- | ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Browserbase  | Contexts (user data dir cifrado, sin expiración automática)   | $20/mes Developer; $0.12/h; proxy $12/GB                      | Vista en vivo; 1Password Agentic Autofill; sesión máx. 6 h por API                                    |
| Steel        | Profiles; Credentials API (beta) con TOTP                     | Launch $0 + $0.10/h; Scale $250/mes, $0.08/h; proxy $6–$10/GB | Open source Apache-2.0; perfil borrado a los 30 días sin uso                                          |
| Hyperbrowser | Profiles                                                      | $30/mes Startup; $0.10/h; proxy $10/GB                        | Sesiones de 1 a 720 min                                                                               |
| Browser Use  | Profiles (cookies, localStorage; no IndexedDB ni contraseñas) | $0.06/h; proxy $5/GB; agente ~$0.03–$0.05/tarea               | Librería MIT; 2FA, sincronizar login de tu Chrome, handoff humano; anuncia stealth + CAPTCHA incluido |
| Skyvern      | Credenciales en bóveda + 2FA TOTP                             | $29/mes Hobby; $149/mes Pro                                   | Open source AGPL-3.0; autohospedable; SOC 2 Type II; 10M+ workflows                                   |
| Airtop       | Perfiles                                                      | $29/mes Starter                                               | Sesiones cloud autenticadas                                                                           |
| Browserless  | Session API (userDataDir)                                     | $25/mes anual                                                 | Sin servicio de credenciales documentado                                                              |
| Deck         | Bóveda de credenciales, MFA, passkeys                         | $25/mes Starter; $0.05 por inicio + $0.50 por tarea exitosa   | Enfocado en portales con login                                                                        |
| Anchor       | Escribe la contraseña él mismo                                | $50/mes Starter                                               | SOC 2 Type 2, ISO 27001                                                                               |
| Kernel       | Sesiones stealth                                              | Plan gratis con $5 de crédito                                 | SOC 2/HIPAA reportables                                                                               |

### 4.3 Seguridad que exige esta ruta

- Una cookie de sesión es una **credencial portadora**: quien la tiene, entra. El 2FA no protege una cookie robada.
- Un contexto por cliente; nunca compartir contexto entre usuarios.
- Cifrado en reposo; no guardar contraseñas si no hace falta.
- Poder revocar (borrar contexto) y auditar accesos.
- No correr dos sesiones sobre el mismo contexto a la vez: la web puede cerrar sesión.
- La sesión caduca sin aviso; hay que detectar el login y pedir handoff otra vez.

### 4.4 Open source útil

- **Browser Use** (MIT), **Stagehand** (MIT), **Skyvern** (AGPL-3.0), **Steel** (Apache-2.0), **Playwright**, **Lightpanda** (navegador headless ligero en Zig, ya usado en scripts del proyecto).
- Todos siguen dependiendo de las mismas reglas de la plataforma. Cambian el costo y la comodidad, no la legalidad.

## 5. Lo nuevo e innovador (diciembre 2026)

### 5.1 Login seguro para agentes de los grandes

- **ChatGPT cloud browser:** el usuario escribe en un formulario seguro; la contraseña no la ve el modelo y ChatGPT no la guarda. La sesión persiste hasta que expira.
- **Claude in Chrome y cloud browser:** formulario seguro de inicio de sesión; el usuario teclea contraseña o código de un solo uso. En cloud browser, si el usuario toma control, Claude puede ver lo que se escribe (no es fiable ocultarlo).
- **Claude saved logins (beta, EE. UU., planes Pro/Max/Ultra):** el login se guarda cifrado, bloqueado con passkey o con clave de Anthropic; "preguntar siempre" o "permitir siempre".
- **1Password for Agents (16-dic-2026):** 1Password rellena usuario, contraseña y código OTP directamente en la página; el agente nunca los ve; el usuario aprueba con biometría.
- **Gumloop, Cotlet, Automatio, Deck, Skyvern:** el mismo patrón (perfil, bóveda, handoff, vista en vivo).

### 5.2 Movimiento local-first: usar el navegador que el cliente ya tiene abierto

Lanzamientos de diciembre 2026, casi todos open source y de un solo mantenedor:

- **browser-cli** (Apache-2.0, npm `@phnx-labs/browser-cli`): agentes de código manejan tu Chrome/Arc/Brave/Edge/Comet/Firefox ya iniciado. Prueba de bloqueo del 9-dic: Chrome headless nuevo fue rechazado en 42 de 60 cargas; el navegador real, en 1 de 60.
- **Browser4Agent** (21-dic): userscripts para agentes en el navegador real; 54 estrellas.
- **browser-sense** (22-dic): da a Claude Code/Codex un Chrome real y espera a que una persona inicie sesión.
- **localharness v0.37.0** (20-dic): `browser login` permite que un agente lea páginas de una cuenta con límites de rutas y hosts.
- **HumanJS** (PR del 24-dic): trabaja en el navegador ya abierto, con tus logins y extensiones.
- **Playwright Orchestrator** (25-dic): sala de control de navegadores para agentes, con logins guardados y relevo humano.
- **Blood Browser** (27-dic, hoy): navegador headless de 26 MB escrito en Blood, MIT, 2.6k estrellas; 933 páginas en 29 MB de RAM frente a 1,011 MB de Chromium.
- **Reverse API Engineer** (27-dic): observa el tráfico de un sitio mientras se navega y genera un cliente tipado (Python, TypeScript, Go y otros) con CLI. MIT, 13.4k estrellas.

Lectura: la parte de "entrar con la sesión del usuario" se está volviendo gratis, abierta y en rápida comoditización. El espacio está muy movido y con muchos clones en semanas.

### 5.3 Estándares nuevos de identidad de agentes

- **Web Bot Auth:** firmas criptográficas HTTP (RFC 9421) para que un bot pruebe quién es. Cloudflare lo usa para "verified bots"; los agentes firmados cuentan como verificados desde el 1-jul-2026. Borrador IETF `-01` del 29-oct-2026; Google lo prueba en modo experimental (13-oct-2026). Adopción real: al 22-dic-2026 solo 10 de 316 sitios de herramientas de IA publican su directorio de claves, y uno pasa la comprobación.
- **AAuth Protocol 1.0 (borrador 00, 6-dic-2026):** autorización agente-recurso con claves de firma por instancia, sin credenciales portadoras. Muy temprano; no es estándar.
- **Agent Policy de Amazon (4-mar-2026):** los agentes deben identificarse como automatizados (cabecera `Agent/<nombre>`), no resolver CAPTCHA, no actuar como persona y detenerse si Amazon lo pide.

## 6. Reglas de las plataformas (verificado)

| Plataforma    | Regla                                                                                                                                                                                                                                                                    |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Amazon        | Condiciones de uso (14-ago-2026) prohíben data mining/robots y recolectar listados, descripciones o precios. BSA + Agent Policy (4-mar-2026). AUP 3.3: nunca pedir usuario ni contraseña de Seller Central. 2FA obligatorio. OAuth = SP-API.                             |
| Etsy          | Términos de API (4-dic-2026) §§24–25: prohíben sistemas automatizados o extensiones de navegador para acceder, analizar o scrapear Etsy sin autorización escrita. "Screen-scraping no permitido". OAuth solo para datos privados vía API.                                |
| Walmart       | Términos de uso (9-sep / 26-oct-2026): robots, scrapers o extracción requieren consentimiento previo por escrito. Marketplace API con OAuth 2.0 para vendedores y partners aprobados.                                                                                    |
| Mercado Libre | Términos (30-sep-2026), sección 12: prohíben bots, spiders, scrapers sin autorización expresa. Términos de desarrolladores 7.6: prohíben robots/scraping. API oficial OAuth 2.0 (token 6 h, refresh de un solo uso, app validada); "no hacer web crawling, usar la API". |
| TikTok Shop   | API oficial (Partner Center) solo para la propia tienda o vendedores que autorizan. No hay endpoint oficial para productos de competidores; eso lo dan herramientas de analytics de terceros.                                                                            |

## 7. Casos legales que marcan el límite

- **Amazon v. Perplexity (Comet):** demanda del 4-nov-2025. El 9.º Circuito anuló la orden preliminar el 4-ago-2026: bajo CFAA, quien accede es el usuario, no el desarrollador ("una herramienta, no una persona"). El 30-nov-2026 la jueza Chesney desestimó la parte CFAA del navegador de escritorio, pero **dejó seguir el caso por la versión iOS**, donde Amazon alega que los servidores de Perplexity copian la sesión autenticada del usuario, más reclamos de CDAFA (ley de California) e interferencia contractual. Descubrimiento reabierto; Perplexity pidió apelación en diciembre. Lección de diseño: el navegador en el equipo del usuario es más defendible que copiar su sesión a un servidor.
- **hiQ v. LinkedIn (9.º Cir., 2022):** scrapear páginas públicas no es delito federal; romper términos sí genera responsabilidad contractual.
- **Meta v. Bright Data (N.D. Cal., 2024):** solo se probó scraping sin login; no cubre sesiones iniciadas.
- **Reddit v. SerpApi, Oxylabs, AWMProxy y Perplexity (31-jul-2026):** la jueza dejó seguir reclamos de la DMCA §1201 por eludir protecciones anti-bot.
- **risky pattern de Amazon:** bot que inicia sesión con credenciales humanas y hace clics como persona.

## 8. Costo real de la ruta de sesión (ilustrativo)

Con precios publicados en dic-2026 (Browser Use $0.06/h y $5/GB; Browserbase $0.12/h y $12/GB; Steel $0.10/h y $10/GB):

- 10,000 productos/día a 5 s cada uno = 13.9 horas de navegador = **$0.83–$1.67/día** solo en tiempo de navegador; más proxies.
- 1,000,000 productos/día = 1,389 horas = **$83–$167/día** en navegador; más tráfico. A $5/GB y 200 KB por página, 200 GB = **$1,000/día** de proxy.
- A eso súmale modelos de IA si se usan agentes, y el mantenimiento cuando la web cambia o pide CAPTCHA.
- Con $0 de presupuesto, no se sostiene. Y resolver CAPTCHA contradice la Agent Policy de Amazon.

## 9. Veredicto

1. **OAuth 2 sin API ni MCP no es posible.** O eliges API oficial (Amazon SP-API, Mercado Libre API, Etsy API, Walmart Marketplace API, TikTok Shop API) o no hay OAuth.
2. **La sesión de navegador post-2FA es real y madura**, pero no es OAuth y en las cinco plataformas viola sus términos. Amazon además la persigue judicialmente cuando se copia a servidores.
3. **Lo nuevo e innovador (dic-2026)** son: login seguro para agentes (grandes), herramientas locales para manejar el navegador ya iniciado (open source, saturado en semanas), navegadores ultraligeros (Blood Browser) y estándares de identidad de agentes (Web Bot Auth, AAuth). Es infraestructura, no un negocio libre para un operador solo con $0.
4. **Para el radar de productos**, el único camino legal y automatizable es la API oficial, y ninguna API oficial entrega demanda de competidores ni volumen de búsqueda histórico. Los que venden eso (Jungle Scout, Helium 10, Keepa, Seller Niche, VentaFlow, Teclazo) o rastrean datos o compran proveedores de datos.

## 10. Dónde sí queda algo estrecho y nuevo

1. **Cumplimiento de agentes para sitios pequeños** (Web Bot Auth / AAuth): solo 10 de 316 sitios publican su directorio de claves. Vender la implementación a tiendas o agencias es temprano y el comprador no siente dolor todavía.
2. **Producto para vendedores sobre API oficial de Mercado Libre**: usando OAuth 2.0 real (sí API), un panel de rentabilidad, stock, reputación y alertas para la propia cuenta. Legal, pero compite con el propio panel de Mercado Libre y con MHA.
3. **Servicio manual con datos públicos**: informes semanales de nichos para 10–20 clientes, con scripts propios sobre páginas públicas. Barato, pero no escala y es zona gris.
4. **Extensión local-first para una tarea muy concreta** que el cliente ejecuta en su propio navegador y que no extraiga catálogos masivos (por ejemplo, resaltar en la página de resultados el margen estimado). Sigue chocando con los términos de Etsy y Mercado Libre si analiza sus páginas.

Antes de programar: 10–15 entrevistas; validar si el vendedor pagaría y si acepta una extensión o prefiere la API oficial.

## 11. Fuentes (todas consultadas 2026-12-27)

- RFC 6749 (OAuth 2.0): https://www.rfc-editor.org/rfc/rfc6749
- RFC 10017, OAuth 2.0 for Browser-Based Applications (26-ene-2026): https://www.rfc-editor.org/rfc/rfc10017.html
- OAuth 2.1 draft -18 (11-dic-2026): https://datatracker.ietf.org/doc/draft-ietf-oauth-v2-1
- OpenID Connect: https://openid.net/developers/how-connect-works
- Browserbase Contexts: https://docs.browserbase.com/platform/browser/core-features/contexts ; auth: https://docs.browserbase.com/platform/identity/authentication
- Browser Use perfiles: https://docs.browser-use.com/cloud/guides/authentication ; 2FA: https://browser-use.com/solutions/login-automation ; precios: https://browser-use.com/pricing ; repo: https://github.com/Browser-Use/browser-use
- Steel browser state: https://steel.dev/docs/logins/browser-state ; Hyperbrowser: http://www.hyperbrowser.ai/browser-sessions
- Comparativa de precios (14-dic-2026): https://eased.ai/blog/browserbase-vs-steel-vs-hyperbrowser ; https://www.aimadetools.com/blog/best-browser-automation-infrastructure-for-authenticated-ai-agents
- Skyvern repo: https://github.com/skyvern-ai/skyvern ; precios/obsess: https://useobsession.com/blog/best-ai-browser-agents
- Deck comparativa y precios (17-dic-2026): https://www.deck.co/blog/best-ai-agents-for-automating-workflows-across-websites-without-apis-2026 ; https://deck.co/pricing
- ChatGPT cloud browser: https://help.openai.com/en/articles/20001280-using-cloud-browser-in-chatgpt
- Claude cloud browser: https://support.claude.com/en/articles/18442783-use-the-cloud-browser-in-claude ; Claude in Chrome: https://support.claude.com/en/articles/12902428-use-claude-in-chrome-safely ; saved logins: https://support.claude.com/en/articles/19073289-save-logins-so-claude-can-sign-in-for-you ; 1Password: https://support.1password.com/1password-for-agents
- Comparativa de visibilidad de contraseñas (10-dic-2026): https://valton.app/guides/ai-agent-passwords
- browser-cli: https://gtmstacker.com/registry/tool/browser-cli ; prueba de bloqueo: https://pivotbuild.ai/articles/free-browser-cli-command-line-tool-lets-codex-use-signed-in-browsers-dev-8ee2c9
- Browser4Agent: https://hnshowcase.com/post/50997935/browser4agent-userscripts-for-ai-agents-in-your-real-browser ; browser-sense: https://github.com/slavakurilyak/awesome-ai-agents/issues/1502 ; localharness: https://github.com/ahwurm/localharness/releases/tag/v0.37.0 ; HumanJS: https://github.com/totigm/humanjs/pull/201 ; Playwright Orchestrator: https://kouider.de/2026/12/25/playwright-orchestrator
- Blood Browser y Reverse API Engineer (27-dic-2026): https://follore.com/issues/1avrzhnshgns
- Web Bot Auth: https://developers.cloudflare.com/bots/reference/bot-verification/web-bot-auth ; https://datatracker.ietf.org/wg/webbotauth/documents ; https://developers.google.com/crawling/docs/crawlers-fetchers/web-bot-auth ; adopción: https://pageverified.com/blog/posts/web-bot-auth-key-directories-ai-agent-tool-sites ; AAuth: https://openid.net/specs/aauth-protocol-1_0.html
- Amazon Agent Policy: https://sellercentral.amazon.com/seller-forums/discussions/t/84e3f6b1-42f7-4cf3-a189-a5cc8d78d838 ; AUP: https://sellercentral.amazon.com/solution-provider/policy?locale=en_US&policyType=AUP ; Condiciones: https://www.amazon.com/gp/help/customer/display.html?nodeId=GLSBYFE9MGKKQXXM
- Amazon v. Perplexity: https://cdn.ca9.uscourts.gov/datastore/opinions/2026/08/04/26-1444.pdf ; https://www.courthousenews.com/amazons-suit-against-perplexity-over-iphone-ai-shopping-assistant-continues ; https://ailawsuittracker.com/cases/amazon-com-services-llc-v-perplexity-ai-inc-3-25-cv-09514
- Etsy API Terms: https://www.etsy.com/legal/api ; Walmart (Sekin): https://sekin.in/how-to-scrape-walmart-responsibly ; Mercado Libre términos: https://www.mercadolibre.com.mx/ayuda/terminos-y-condiciones-uso-del-sitio_2090 ; ML developers: https://developers.mercadolibre.com.ar/autenticacion-y-autorizacion ; https://developers.mercadolibre.com.ar/buenas-practicas-para-uso-de-la-plataforma
- TikTok Shop API: https://partner.tiktokshop.com/docv2/page/tts-api-concepts-overview ; https://scrapersocial.com/blog/tiktok-shop-api
- Reddit v. Perplexity/SerpApi etc. (31-jul-2026): https://www.reuters.com/legal/litigation/perplexity-ai-loses-bid-toss-reddit-lawsuit-over-data-scraping-2026-07-31

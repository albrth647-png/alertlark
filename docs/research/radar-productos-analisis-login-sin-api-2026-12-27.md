# Radar de productos con login del cliente, sin API ni MCP — análisis

Fecha: 2026-12-27. Estado: análisis previo a validación. No se probó ninguna herramienta ni se habló con vendedores.

## 1. Idea del fundador

Herramienta automatizada que lee productos de Amazon y otras plataformas de comercio y le muestra al cliente qué productos están en demanda, cuáles suben y cuáles bajan. Cliente: todo tipo de vendedor. Debe mostrar "todo". Conexión: mediante "aut loging 2", sin API y sin MCP. Presupuesto $0, operador solo.

## 2. Ambigüedad que bloquea el diseño

"aut loging 2" tiene dos lecturas opuestas:

1. **OAuth 2 / Login with Amazon.** El vendedor pulsa "Autorizar", entra en Amazon y concede permisos. Esto es la puerta oficial a la API de Amazon (SP-API). O sea: sí es API. No cumple "sin API".
2. **Login automático con usuario y contraseña.** Un bot o script entra en Seller Central como si fuera el vendedor. No usa API, pero es el patrón que Amazon prohíbe de forma expresa.

Conclusión: "login sin API" = scraping detrás de login. "OAuth 2" = API oficial. No existe un tercer camino que Amazon reconozca.

## 3. Qué dice Amazon (verificado dic-2026)

- **Condiciones de uso (14-ago-2026):** la licencia no incluye "data mining, robots, or similar data gathering and extraction tools" ni recopilar listados, descripciones o precios. Aplica al aceptar los términos, y más aún con cuenta iniciada.
- **Acuerdo de vendedor + Agent Policy (desde 4-mar-2026):** todo software automatizado que acceda a servicios de Amazon debe identificarse como automatizado, seguir la Agent Policy y detenerse si Amazon lo pide. La propia guía señala como patrón riesgoso el "browser bot" que inicia sesión en Seller Central con credenciales de una persona y hace clics como ella. La política exige:
  - user agent `Agent/<nombre>`,
  - no resolver CAPTCHAs,
  - no actuar como persona,
  - no pedir contraseñas,
  - respetar límites y poder detenerse.
- **Acceptable Use Policy (Solution Providers), punto 3.3:** nunca pedir ni compartir usuario o contraseña de Seller Central. Solo se actúa con autorización de terceros (OAuth) o permisos de usuario secundario.
- **Verificación en dos pasos obligatoria en Seller Central.** Borrar cookies, cambiar de navegador, usar modo anónimo, proxy o VPN, o cambiar la IP puede reiniciar "no pedir códigos en este dispositivo". Un bot que inicia sesión desde servidores dispara códigos. Desactivar el 2FA para que el bot funcione debilita la cuenta del cliente.
- **SP-API oficial:** requiere registrarse como desarrollador (privado o público), revisión de Amazon, y para apps públicas listar en el Selling Partner Appstore y usar OAuth por vendedor. Una app privada exige cuenta de vendedor Professional. Los datos que entrega son de la cuenta autorizada y del catálogo; no incluye estimaciones de ventas de competidores ni volumen de búsqueda histórico.

## 4. Riesgo legal (EE. UU., UE, Reino Unido)

- Scraping de páginas públicas sin login: no es delito federal en EE. UU. (Van Buren; hiQ v. LinkedIn; en ago-2026 la Corte de Apelaciones del 9.º Circuito anuló una orden de Amazon contra Perplexity). Pero sigue siendo incumplimiento de contrato y Amazon puede bloquear o suspender.
- Scraping con login: riesgo mucho mayor. Aceptaste los términos; hay autorización contractual; Amazon puede actuar sobre la cuenta. Meta v. Bright Data (2024) se decidió sobre scraping sin login; no cubre sesiones iniciadas.
- Eludir CAPTCHA o bloqueos debilita la defensa legal.
- Reescribir o revender contenido de Amazon (descripciones, fotos, reseñas) añade derechos de autor y, en UE, RGPD si hay datos personales.
- Responsabilidad: si el bot hace que suspendan la cuenta del cliente, el reclamo cae sobre el operador. Un vendedor no le entrega su contraseña a un desconocido, y si pasa, el daño es grave.

## 5. Alternativas reales sin pedir contraseña

| Ruta                                      | Cómo funciona                                                                                                   | Ventaja                                     | Límite                                                                                                                     |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------- | ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Extensión de navegador                    | El cliente instala la extensión; lee la página que ya está viendo en su sesión iniciada, sin guardar contraseña | No pide credenciales; puede ser instantánea | Solo cuando el cliente navega (no 100 % automático); Amazon puede bloquearla; políticas de Chrome Web Store; riesgo de ToS |
| OAuth 2 + SP-API                          | Botón Autorizar; Amazon entrega tokens por roles                                                                | Legítimo, revocable, 365 días               | Es API (contradice "sin API"); no da estimaciones de competidores; revisión de desarrollador                               |
| Base de datos propia con scraping público | Rastrear catálogo sin login y estimar                                                                           | Es lo que hacen Jungle Scout, Keepa, etc.   | Costoso: proxies, CAPTCHA, servidores; Amazon bloquea crawlers; $0 no alcanza para millones de ASIN                        |
| Datos públicos de terceros                | Descargar catálogos/históricos de fuentes públicas                                                              | Barato                                      | También restringido por ToS; cobertura limitada                                                                            |

## 6. Competencia (ya existe)

- **Amazon nativo:** Product Opportunity Explorer y Brand Analytics (gratis con cuenta de vendedor; Professional $39.99/mes). Muestran demanda, tendencias y competencia.
- **Suites:** Helium 10 ($99–$129/mes), Jungle Scout ($29–$49), Keepa (€29), SmartScout ($29–$49), AMZScout ($33–$60), SellerSprite ($39), SellerApp ($99), Kalodata ($59.90 para TikTok Shop).
- **Multiplataforma:** Seller Niche (Amazon, Walmart, TikTok Shop, Etsy, Trendyol; $10–$45/mes), VentaFlow Insights (Mercado Libre, Amazon, eBay, AliExpress, Alibaba; extensión), Teclazo (Mercado Libre, 18 mercados), MHA (dashboards Mercado Libre/Amazon/Walmart/Shopify).
- **Extensiones que leen la página:** Jungle Scout Extension (no pide conectar Seller Central), SellerSonar, Keepa. Keepa ya fue analizada en 2021 por leer datos de sesiones y usar ancho de banda del usuario.
- Precios ancla: $10–$129/mes. El cliente ya paga poco o usa gratis lo de Amazon.

## 7. Veredicto

La idea del radar de productos es válida, pero **tal como está (automatizada, login sin API ni MCP) no es viable**:

1. "Login automático con contraseña" viola la AUP y la Agent Policy de Amazon, choca con el 2FA obligatorio y puede suspender la cuenta del cliente. No se puede vender con confianza.
2. "OAuth 2" es API oficial; no cumple la restricción, y solo entrega datos de la propia cuenta.
3. Sin API, la única vía usable es una extensión que lee páginas públicas/sesión del cliente, y aun así es zona gris y no es 100 % automática.
4. Escalar un "muéstralo todo" exige rastreo masivo con proxies y CAPTCHA, que cuesta dinero y contradice el presupuesto $0.
5. La categoría está saturada con herramientas baratas y consolidadas; "otro radar" no tiene ventaja.

## 8. Qué sí se puede probar (si insiste en la idea)

1. **Elegir una plataforma con API pública oficial** (por ejemplo Mercado Libre tiene API pública documentada) u **operar con OAuth/SP-API** para el panel de la propia tienda. Legal, pero es "API sí, MCP no".
2. **Extensión de nicho** (p. ej. vendedores chicos de Mercado Libre MX + Amazon MX) que muestra demanda a partir de la página pública que el cliente ya abre. Sin contraseñas, sin rastreo masivo, sin prometer "todo". Precio $9–$29/mes. Compite con VentaFlow (gratis) y Teclazo.
3. **Informe semanal manual + hojas de cálculo** con datos públicos. Automatizable al 60–70 % con scripts propios, sin tocar cuentas de terceros.

Antes de programar: 10–15 entrevistas a vendedores; mostrar un prototipo de extensión; pedir precompra. Si 2–3 pagan, seguir.

## 9. Fuentes

- Amazon Conditions of Use, actualizadas 14-ago-2026: https://www.amazon.com/gp/help/customer/display.html?nodeId=GLSBYFE9MGKKQXXM
- Amazon Business Solutions Agreement y Agent Policy (desde 4-mar-2026), resúmenes: https://amzstaffing.com/blog/amazon-rules-for-ai-agents-seller-checklist (4-nov-2026); http://ecomsellertool.com/blog/amazon-agent-policy-readiness-checklist (9-oct-2026)
- Amazon Acceptable Use Policy, punto 3.3: https://sellercentral.amazon.com/solution-provider/policy?locale=en_US&policyType=AUP
- SP-API registro de desarrolladores: https://developer-docs.amazon.com/sp-api/docs/register-as-a-public-developer ; autorización OAuth: https://developer-docs.amazon.com/sp-api/docs/authorizing-selling-partner-api-applications
- Seller Central, verificación en dos pasos y causas de reinicio: http://adsspeed.com/en/guides/amazon-seller-central-logs-out-verification-codes (16-nov-2026)
- Scraping y legalidad, 2026: https://proxyfield.io/blog/is-scraping-amazon-legal (23-oct-2026); https://amazonscraperapi.com/blog/is-scraping-amazon-legal (11-dic-2026); https://dataminers.co/guides/is-web-scraping-legal.html (27-dic-2026); Meta v. Bright Data (N.D. Cal. 2024); hiQ v. LinkedIn (9.º Cir. 2022)
- Rutas de datos de Amazon y límites: https://www.cleanproxies.com/blogs/how-to-scrape-amazon-product-data (14-dic-2026)
- Extensiones: https://support.junglescout.com/hc/en-us/articles/29621869133719 (Jungle Scout no requiere Seller Central); https://sellersonar.com/extension-privacy-policy (29-jul-2026); https://palant.info/2021/08/02/data-exfiltration-in-keepa-price-tracker/
- Competencia y precios: https://ecominsights.io/9-best-amazon-product-research-tools-2026-ranked-compared (14-ago-2026, precios 19-dic-2026); https://canyonwire.com/best-amazon-product-research-tools (9-dic-2026); https://sellerniche.com/multi-marketplace ; https://www.ventaflowinsights.com/docs-extension ; https://teclazo.com/ ; https://mhaconsulting.mx/saas/marketplaces-analytics

# Comportamiento humano sin IA para el agente AlertLark — investigación profunda

Fecha: 2026-12-27. Alcance: verificar con fuentes públicas cada punto de la idea "comportamiento humano sin IA":
Camoucat + humanize, benchmark del 28-nov-2026, humanización determinista (PRNG, semilla, trayectorias y tipeo),
fingerprint constante por sitio y la regla de humanizar la navegación (nunca el relleno de credenciales).

Método: páginas oficiales de CamouBrowser/Camoucat, repositorios (Camoucat, camoucore, myuri, cursory),
documentación del benchmark y benchmarks independientes de terceros (undetectedlabs, cdpfleet, AliasMode).

## Resumen ejecutivo

| Afirmación de la idea                                | Estado                                                     | Evidencia                                                                                                                                                                                                         |
| ---------------------------------------------------- | ---------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Motor: Camoucat + humanize                           | Verificado, con matices                                    | Camoucat (ex Camoufox) es un Firefox con fingerprint falso a nivel C++. `humanize` existe y está **apagado por defecto**.                                                                                         |
| Benchmark 28-nov-2026: 94–100%                       | Verificado, pero es el benchmark **del propio fabricante** | CamouBench, 10 sitios, misma conexión doméstica. Resultados propios: 94–100%. Pruebas independientes: ~83% headed y ~75% headless (undetectedlabs, 9-dic-2026).                                                   |
| DataDome fuera porque "su veredicto seguía la IP"    | Verificado                                                 | El propio benchmark lo explica con un A/B de 180 intentos en dos IP Starlink fijas.                                                                                                                               |
| PRNG con semilla                                     | Verificado                                                 | Mulberry32 (Python y TypeScript dan los mismos números). Semilla en [0, 2^32). La misma semilla repite el mismo input.                                                                                            |
| Bézier + Fitts                                       | **Corrección**: no es lo que usa myuri                     | myuri no genera trayectorias: usa **cursory** (trayectorias humanas grabadas). El tipeo usa un modelo de Markov + tiempos ajustados. Bézier + Fitts son de otras librerías (ghost-cursor, etc.).                  |
| Tipeo log-normal / pausas                            | Verificado, con otro nombre                                | El modelo de tiempos de myuri trabaja en espacio logarítmico sobre el intervalo entre teclas: log(gap) = base + bigramas + misma tecla/fila + Shift + contexto + ruido.                                           |
| Fingerprint constante por sitio                      | Verificado, con matiz de coste                             | `persistent_context` es gratis y guarda cookies/storage, **pero cada lanzamiento crea una identidad nueva** salvo que guardes y reinyectes el fingerprint. Los perfiles sincronizados son de Camoucat Pro (pago). |
| Regla de oro: humanizar navegación, nunca el relleno | Es regla de diseño, no función de la librería              | `fill()` de Camoucat es el pegado propio de Firefox (no humanizado). La regla encaja con el diseño blackout.                                                                                                      |

## 1. Camoucat (ex Camoufox)

- **Nombre y fecha.** El proyecto se llamaba Camoufox. Mozilla le envió un cese y desistimiento por el nombre "Camoufox" y el logo del zorro. El 8-dic-2026 anunció el cambio a Camoucat. La primera versión estable como Camoucat (0.5.12) salió en PyPI el 14-dic-2026. El paquete viejo `camoufox` instala el nuevo y muestra un aviso.
- **Qué hace.** Es un build de Firefox para web scraping y agentes. Cada lanzamiento recibe una identidad de dispositivo nueva y coherente (pantalla, GPU, fuentes, zona horaria, idioma) sacada de una distribución de dispositivos reales. El navegador la reporta **desde C++**, no con parches de JavaScript que la página pueda detectar. Playwright lo maneja por Juggler (no por CDP), una capa que la página no ve.
- **Licencia.** Navegador (parches, ajustes, build): MPL-2.0. Lanzadores Python y TypeScript: MIT. Datos de movimiento de ratón de cursory: LGPLv3 o posterior.
- **Telemetría encendida por defecto.** El lanzador cuenta resultados anti-bot y los envía a `api.camoubrowser.com` por defecto (desde camoucore 0.6.3, nov-2026). Envía solo contadores por proveedor (Cloudflare, DataDome, Akamai, Kasada, etc.), versión del lanzador y del navegador, y si la identidad emula otro sistema. **No** envía URLs, sitios, contenido, cookies, IP ni credenciales del proxy. Se apaga con `telemetry=False`, con `CAMOUCAT_TELEMETRY=0` o con `DO_NOT_TRACK=1`.
- **Gratis vs Pro.** Todo lo de Camoucat hoy sigue gratis y open source: fingerprint, identidades por contexto, GeoIP de zona horaria/idioma, cursor humano y contexto persistente. Pro es un servicio de pago en lista de espera: proxies gestionados, perfiles sincronizados entre máquinas, GPU remota y resolución de CAPTCHA. Precios planeados desde $19.99/mes (Tester, 2 navegadores) hasta $1,249/mes (Fleet).
- **Lanzador TypeScript.** Existe (`camoucat` en npm), además del de Python. Encaja con un stack Node/Electron/Tauri.

## 2. El benchmark del 28-nov-2026 (94–100%)

- **Quién lo corre.** CamouBench, el benchmark del propio proyecto CamouBrowser ("Camoucat y Camouwolf son nuestros navegadores"). Es de código abierto (github.com/CamouBrowser/CamouBench), pero lo ejecuta el fabricante. **No es un benchmark independiente.**
- **Método.** Misma conexión doméstica de EE. UU. para todos (misma IP, misma reputación, misma ubicación). 5 pruebas por sitio y navegador; 50 intentos por navegador en los 10 sitios que cuentan. Todo en la misma máquina Linux; las identidades Windows son emuladas. Un sitio cuenta solo si los navegadores headless de Playwright fallan y un navegador real pasa.
- **Resultados propios (10 sitios):**

| Navegador                             | Corre en | Fingerprint     | Tasa de paso | Intervalo 95% | Intentos |
| ------------------------------------- | -------- | --------------- | ------------ | ------------- | -------- |
| Camoucat Pro                          | Linux    | Windows emulado | 100%         | 93–100%       | 50       |
| Camoucat                              | Windows  | Windows nativo  | 100%         | 81–100%       | 16       |
| Camoucat                              | Linux    | Linux nativo    | 98%          | 90–100%       | 50       |
| Camoucat                              | macOS    | macOS nativo    | 97%          | 85–99%        | 34       |
| Camoucat                              | Linux    | Windows emulado | 96%          | 87–99%        | 50       |
| Camoucat Pro                          | Linux    | Linux nativo    | 94%          | 84–98%        | 50       |
| Camouwolf                             | Linux    | Linux nativo    | 72%          | 58–83%        | 50       |
| rebrowser-playwright                  | Linux    | nativo          | 60%          | 46–72%        | 50       |
| Patchright                            | Linux    | nativo          | 52%          | —             | 50       |
| Playwright + Chrome                   | Linux    | nativo          | 10%          | —             | 50       |
| Playwright headless (ambos controles) | —        | —               | 0%           | —             | 100      |

Por proveedor (Camoucat, identidad Linux): Kasada 10/10, Shape/F5 10/10, Cloudflare 4/5 (80%), Imperva 5/5, Google BotGuard 5/5, Turnstile 5/5. Según identidad, hay celdas al 80–90%.

- **DataDome fuera.** El benchmark dejó fuera DataDome (Etsy, SeatGeek, Tripadvisor, GitHub sign-up, Leboncoin). Razón textual: "Los veredictos de DataDome siguieron la IP mucho más que el navegador". En un A/B aparte de 180 intentos por dos IP Starlink fijas, Camoucat y el control de Firefox headless de Playwright pasaron casi igual (15/60 y 13/60), y casi todos los fallos fueron el mismo captcha. "Una tasa que mide la IP más que el navegador no pertenece a un benchmark de navegadores."
- **Benchmarks independientes (más bajos y con DataDome bloqueado).**
  - undetectedlabs (9-dic-2026): Camoucat 83% headed, 75% headless. DataDome bloqueado en headed y headless. 10/12 sitios en headed, 9/12 en headless.
  - cdpfleet (20-nov-2026, Camoufox headful): Cloudflare 13/15, DataDome 8/15, Akamai 9/15, HUMAN 8/15, Kasada 10/10, AWS WAF 10/10. Con perfil recurrente: Cloudflare 15/15, DataDome 8/15, Akamai 11/15, HUMAN 0/15, Kasada 10/10, AWS WAF 10/10.
  - undetectedlabs residencial vs ISP (21-dic-2026): con IP residencial 182 pasos de 34 configuraciones; con una IP ISP fija 174. La IP manda, sobre todo en Google Search (pasó de 1 a 23 configuraciones).
- **Conclusión.** El 94–100% es real **para el benchmark del fabricante** en 10 sitios elegidos. En pruebas independientes baja a ~83% (headed) / ~75% (headless) y DataDome sigue bloqueando. No conviene prometer 94–100% en la web; hay que medir en los sitios concretos.

## 3. Humanización determinista: cómo funciona de verdad (myuri)

- **El navegador no humaniza.** Cada llamada de input de Playwright llega a la página como un evento nativo de Firefox. Lo que hace "humano" al input (ruta del cursor, tiempos entre teclas, ritmo del scroll) se planifica en el proceso driver y se envía como llamadas normales de Playwright.
- **Opciones.** `humanize=True` usa `myuri()` en todos los canales (mouse, keyboard, scroll). `humanize=None/False` —el **valor por defecto**— usa `raw()` (Playwright tal cual). Un dict elige `myuri()` o `raw()` por canal, más `seed` y `settings`.
- **Semilla (PRNG).** Semilla entera en [0, 2^32). Siembra un solo flujo para todo el navegador. Es el `make_rng` de myuri: Mulberry32 con transformación Box-Muller, y da los mismos números en Python y en TypeScript. La misma semilla repite el mismo input. Sin semilla, cada lanzamiento sortea una al azar. La semilla dibuja un "perfil de persona" alrededor de los ajustes (`variation` por defecto ±20%; con `variation: 0` se usan los ajustes exactos).
- **Ratón.** myuri **no genera** trayectorias: delega en **cursory** (Vinyzu), que usa trayectorias humanas grabadas. Añade sobrepaso (overshoot) en movimientos largos: umbral 500 px, radio 120 px, pausa de 20–60 ms y corrección de vuelta.
- **Tipeo.** Dos etapas: (1) **qué** se escribe — un modelo de Markov (de HumanTyping) mete erratas de tecla vecina y letras intercambiadas, las nota y las borra con backspace; (2) **cuándo** se mueve cada tecla — modelo de tiempos ajustado con grabaciones humanas (1,268 pares de teclas, nov-2026) y frecuencias de bigramas en inglés. Trabaja en espacio logarítmico: log(gap) = base + bigrama + misma tecla/fila + Shift + contexto + ruido, y luego escala al WPM pedido. Incluye solapamiento de teclas (~35%).
- **Scroll.** Dinámica de rueda ajustada; `finishPosition` 0.5 por defecto, irregularidad 0.08.
- **Corrección a la idea.** Decir "Bézier + Fitts" para Camoucat/humanize no es exacto. myuri usa trayectorias grabadas (cursory) y un modelo de tiempos log-lineal. Las curvas Bézier y la ley de Fitts aparecen en otras librerías (ghost-cursor, algunas extensiones), no aquí.
- **Límite medido (cdpfleet, 4-nov-2026).** En una página pública de puntuación de comportamiento: con `humanize: false` y tipeo rápido, 1 de 3 salió bot; con tipeo pausado, humano 3/3. Con `humanize: true`, humano 3/3 tanto rápido como pausado. Los `mousemove` por formulario pasaron de 3 a 72 (43–86). Pero **todos los clics cayeron a ≤1 px del centro exacto (354/354)**, porque Playwright apunta al centro y `humanize` solo cambia la ruta. El puntaje de reCAPTCHA v3 fue 0.9 en todos los setups.

## 4. Fingerprint constante por sitio (perfil persistente)

- **Gratis:** `persistent_context=True, user_data_dir="profiles/alice"` guarda cookies, storage y logins entre lanzamientos.
- **Pero:** por defecto cada lanzamiento dibuja una identidad nueva. Para que el hardware (concurrencia de CPU, GPU, pantalla, fuentes, zona horaria, píxeles de canvas) se repita, hay que generar el fingerprint una vez (`generate_fingerprint(...)`) y pasarlo en cada lanzamiento (`Camoucat(fingerprint=fp)`). Un valor sigue rotando por lanzamiento: el PNG de `toDataURL()`.
- **Camoucat Pro:** `profile="name"` (con `os`) lanza un perfil almacenado: misma identidad en cada lanzamiento y estado sincronizado entre máquinas. Es de pago y está en lista de espera.
- **Implicación:** "fingerprint constante por sitio" se consigue gratis guardando la identidad junto al `user_data_dir`. Lo que es pago es el perfil gestionado y sincronizado.
- `storage_state` (cookies) no mantiene la identidad: si el sitio ata la sesión al dispositivo, puede pedir login otra vez al cambiar la identidad.

## 5. Regla de oro: humanizar la navegación, nunca el relleno

- Es una **regla de diseño nuestra**, no una función de Camoucat. Coherente con el diseño blackout: el relleno de credenciales es instantáneo y con la página oculta para no alargar la exposición del secreto.
- Detalle técnico que encaja: en Camoucat, `fill()` es el pegado propio de Firefox (no humanizado). Para credenciales, usar `fill()` dentro del blackout; para navegación y desplazamiento, `myuri()`.
- Advertencia honesta: un relleno instantáneo es menos "humano" para un detector de comportamiento. La regla prioriza la seguridad del secreto sobre el sigilo en ese paso.

## 6. Qué significa para AlertLark ($0)

- **Coste:** Camoucat (navegador MPL-2.0, lanzadores MIT) y myuri son gratis. Pro (proxies, perfiles sincronizados, GPU, captcha) es pago y no hace falta: el plan usa la IP residencial de la agencia y guarda la identidad localmente.
- **Telemetría:** apagarla por defecto en la app: `telemetry=False` o `CAMOUCAT_TELEMETRY=0` / `DO_NOT_TRACK=1`.
- **Stack:** el lanzador TypeScript encaja con la app de PC. myuri es agnóstico de driver (Playwright, CDP, etc.).
- **Expectativa:** no prometer 94–100%. Prometer "se mide en cada sitio"; en pruebas independientes es ~83% headed / ~75% headless, y DataDome bloquea. La IP es el factor dominante; la humanización ayuda a los chequeos de comportamiento, pero no cambia el puntaje de reCAPTCHA v3 (0.9 igual).
- **Integración con el pipeline:** el agente solo cambia la fuente del snapshot. Candidato → re-chequeo → verificado → Noise Guard → Evidence Report sigue igual.

## 7. Fuentes

- CamouBrowser — Anti-bot Benchmark (28-nov-2026): https://camoubrowser.com/antibot-benchmark
- CamouBrowser — portada y resultados por proveedor: https://camoubrowser.com/
- CamouBrowser — Pro y precios: https://camoubrowser.com/pro · https://camoubrowser.com/pricing
- Camoucat — humanize.md: https://github.com/daijro/camoucat/blob/main/docs/humanize.md
- Camoucat — README y licencias: https://github.com/daijro/camoucat
- Camoucore — README de lanzadores y perfil persistente: https://github.com/CamouBrowser/camoucore/blob/main/python/camoucat/docs/README.md
- Camoucat issue #442 (persistencia del fingerprint): https://github.com/daijro/camoucat/issues/442
- myuri — README: https://github.com/JWriter20/Myuri
- myuri — perfil/PRNG: https://github.com/JWriter20/Myuri/blob/main/js/src/profile.ts
- myuri — tiempos de tipeo: https://github.com/JWriter20/Myuri/blob/main/js/src/typing/timing.ts
- undetectedlabs — Camoufox/Camoucat benchmark (9-dic-2026): https://undetectedlabs.com/benchmark/camoufox
- undetectedlabs — cambio de nombre (21-dic-2026): https://undetectedlabs.com/blog/camoufox-is-now-camoucat
- cdpfleet — comportamiento: humanize on/off (4-nov-2026): https://cdpfleet.com/docs/cases/behaviour-scoring-humanize
- cdpfleet — bot-protection por navegador (20-nov-2026): https://cdpfleet.com/bot-protection
- pim97 — comparativa técnica de anti-detect (telemetría del lanzador): https://github.com/pim97/anti-detect-browser-tools-tech-comparison/blob/master/camoufox.md

# AlertLark — Dossier de invención radical y búsqueda de anterioridad (2026-12-27)

> **Estado:** investigación abierta. Este documento no es una decisión de producto, no es asesoría legal, no es un claim chart ni una opinión de patentabilidad. **Gate 0 (2026-12-27):** el fundador aprobó INV-3 como prototipo conceptual; P9 (validación humana) está diferida por decisión del fundador (2026-12-27), con trigger aprobado el 2026-12-28 (se reanuda cuando el prototipo de agente/conectores y C6–C18 estén mínimamente listos, y siempre antes del registro público o de escalar planes; coordinada con P11). No se implementó código ni se tocaron flags, precios, migraciones o despliegues.
>
> **Pregunta:** ¿existe una primitiva, protocolo o mecanismo nuevo para AlertLark que no sea una feature incremental de monitoreo y que resista una búsqueda de anterioridad?
>
> **Respuesta corta:** con la evidencia recogida el 2026-12-27, **ninguno de los cuatro candidatos alcanza el estándar “único en el mundo”**. El Contrato de Cambio amplio está prefigurado por patentes y estándares; dos alternativas tienen un núcleo más estrecho pero no demostrado; una cuarta falla por modelo de confianza. El único candidato que merece un prototipo conceptual si se decide seguir es el **Contrato de Coherencia entre Páginas (INV-3)**, y solo como hipótesis de trabajo, no como novedad probada.

## 0. Resumen ejecutivo

| ID        | Candidato                                      | Tesis                                                                                                                                     | Anterioridad directa                                                                                                                                                                            | Novedad propia                                                                                                                                                        | Encaje AlertLark                                                                         | Veredicto                                                                                                                                  |
| --------- | ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| **INV-1** | **Contrato de Cambio AlertLark (CCA)**         | El sitio firma la transición esperada; AlertLark observa y distingue cambio autorizado de cambio no explicado.                            | **Alta.** US10033746B2 ya describe manifiestos digitalmente firmados con políticas de contenido autorizado verificados por un sistema independiente que alerta.                                 | Baja en la idea amplia; quizá estrecha en el “ticket” de transición de un solo uso, ligado al monitor y con congelación de baseline.                                  | Alta si el publicador coopera; coste de adopción alto.                                   | **No presentar como apuesta radical.** Como máximo, feature/experimento de producto tras validación; no reclamar unicidad.                 |
| **INV-2** | **Certificado de Cambio Refutable (CCR)**      | Cada alerta es una afirmación provisional con un falsificador explícito, ventana de impugnación y retractación firmada.                   | **Media.** La verificación en runtime, la monitorabilidad con veredictos revocables y los protocolos de claims impugnables existen; no se encontró el mismo producto para monitoreo de páginas. | Media-baja: el empaquetado es distintivo, pero la combinación es fácil de imitar como feature.                                                                        | Media-baja: aporta confianza, pero añade estados, disputas y superficie de abuso.        | **Aparcar como I+D especulativa.** No es un buen primer prototipo.                                                                         |
| **INV-3** | **Contrato de Coherencia entre Páginas (CCP)** | Invariantes relacionales entre varias páginas observadas con un testigo conjunto temporalmente coherente; sin cooperación del publicador. | **Media.** La consistencia entre páginas, las invariantes de contenido, el monitoreo sintético multi-paso y los contratos de datos son conocidos.                                               | **Media, no demostrada.** El testigo conjunto con ventana de coherencia y degradación a `inconclusive` no apareció en la misma forma; la combinación puede ser obvia. | **Media-alta.** No exige que el sitio coopere y encaja en Workers/D1/fetch/HTMLRewriter. | **Mejor candidato a prototipo conceptual**, sin afirmar unicidad; aprobado como prototipo en Gate 0 (2026-12-27), P9 diferida.             |
| **INV-4** | **Prueba de Cobertura de Silencio (PCS)**      | Una cadena de recibos firmados demostraría que el monitor observó la página durante un intervalo sin cambios.                             | **Alta.** Cadenas hash, logs de transparencia, anclajes de tiempo y pruebas de completitud ya existen.                                                                                          | Baja.                                                                                                                                                                 | Baja: no puede lograrse sin confianza extra.                                             | **Descartar.** Un monitor deshonesto puede fabricar recibos; un anclaje externo prueba que un recibo existió, no que la página se observó. |

**Consecuencia de gobernanza:** no actualizar `blueprint/MEMORY.md` ni `blueprint/MARKET.md` con una decisión de invento ni con la palabra “único” a partir de este dossier. **Gate 0 (2026-12-27)** aprobó INV-3 solo como prototipo conceptual; P9 está diferida por decisión del fundador (2026-12-27), con trigger aprobado el 2026-12-28 (agente/conectores + C6–C18 mínimamente listos y siempre antes del registro público/escalado; coordinada con P11). No se reclama unicidad ni se implementa todavía.

## 1. Método, fuentes y límites

- **Fecha de búsqueda:** 2026-12-27.
- **Fuentes revisadas:** resúmenes de patentes estadounidenses y chinas, borradores/grupos de trabajo IETF, recomendaciones W3C, artículos ACM/Springer/arXiv/VLDB, documentación y páginas públicas de productos, repositorios GitHub.
- **Cobertura:** búsqueda documental exploratoria sobre nombres, conceptos y mecanismos. No es una búsqueda exhaustiva, no incluye bases de patentes comerciales ni familias completas, no revisa reivindicaciones una por una y no sustituye una opinión de libertad de operación o de patentabilidad.
- **Calidad de fuentes:** algunas páginas de productos y resultados de 2026 no son peer-reviewed y cambian con frecuencia. Las patentes se citan por título, fecha y pasajes de resumen/reivindicaciones localizados en la búsqueda; antes de cualquier uso legal hay que leerlas completas.
- **Criterio de novedad:** no basta con que AlertLark no tenga hoy la feature. Hay que descartar un equivalente directo en patentes, papers, estándares, productos y código abierto; luego demostrar no obviedad, especificar amenazas, prototipar y validar con P9. Este dossier solo cubre la primera parte.
- **Límite temporal:** no se verificó la fecha de prioridad de cada repositorio, página de producto o borrador. Los estándares y patentes con fecha visible se usan como anterioridad; los productos y repos recientes se usan como estado del arte, no como fecha cierta.

## 2. Restricciones del espacio de diseño

Cualquier candidato debe encajar con el AlertLark real y no con un producto hipotético:

- **Stack:** TypeScript estricto, Hono, Cloudflare Workers, D1, Cron Triggers, `fetch` + HTMLRewriter; sin navegador headless, sin screenshots, sin LLM/IA, sin email nativo, sin MCP desplegado, sin x402.
- **Coste:** $0 de infraestructura hasta tener ingresos; sin servicios pagos ni notarios externos obligatorios.
- **Planes y retención:** Free 1 monitor activo total (web o agente; antes 2 monitores; actualizado 2026-12-28) / 6 h; Starter $19 con 15 monitores / 1 h / 90 días / 10 reports; Pro $49 con 60 monitores / 15 min / 365 días / 50 reports. Snapshot estructurado del agente retenido 7/90/365 días. Sin créditos ni planes nuevos.
- **Límites no negociables:** validación SSRF, sin ReDoS, aislamiento estricto por `user_id`, evidencia compartible read-only con token hasheado, retención limitada, sin PII innecesaria.
- **Estado real:** Fase 0 con validación humana P9 **diferida** por decisión del fundador (2026-12-27); se reanuda cuando el prototipo de agente/conectores y C6–C18 estén mínimamente listos, y siempre antes del registro público o de escalar planes (coordinada con P11). P10–P13 pendientes; `PAYMENTS_ENABLED=true` y `EVIDENCE_REPORTS_ENABLED=true` ya activos; conectores/MCP son WIP en otra rama con `CONNECTORS_ENABLED=false` y `0008` aplicada en D1 remota el 2026-12-28; C1–C5 desplegados en producción el 2026-12-28. No mezclar esas líneas.

Estas restricciones eliminan de entrada mecanismos que dependan de un TEE, un tercero de confianza obligatorio, una blockchain, un navegador o cooperación económica de las partes. Lo que quede debe ser un protocolo HTTP determinista, acotado y barato.

## 3. INV-1 — Contrato de Cambio AlertLark (CCA)

### 3.1 Idea

El publicador genera en su build/deploy un manifiesto firmado que declara una transición concreta: qué URL, qué región o selector, desde qué digest hasta qué digest, con qué motivo, secuencia y caducidad. AlertLark lo obtiene, verifica la firma contra una clave fijada al crear el monitor y compara el cambio observado con la transición autorizada.

Estados propuestos:

- `intended`: el cambio observado coincide exactamente con la transición firmada vigente.
- `unexplained`: hay cambio observado y no hay contrato válido; incluye contrato caducado, replay, secuencia vieja o firma inválida.
- `out_of_contract` / `drift`: hay contrato válido, pero el cambio observado no coincide (región no declarada, digest distinto, etc.).
- `unfulfilled`: el contrato expiró sin que la transición declarada ocurriera.
- `stale/replay`: motivo de rechazo del contrato, no un estado de autorización.

### 3.2 Especificación formal (borrador, no implementación)

**Roles:** publicador (firma), AlertLark (observa y verifica de forma independiente), agencia/cliente (lee el veredicto), verificador de evidence report (comprueba firmas y hashes).

**Objeto firmado (idea):**

```text
ChangeContract {
  v: "alcc/1",
  contract_id: sha256(canonical(body)),
  site: origin,
  target: { url, profile_version, selectors[] },
  audience: h(monitor_public_key),   // ligado al monitor; evita replay entre monitores
  seq: entero monótono,
  issued_at, expires_at,
  from_digest: "sha256:…",
  to_digest: "sha256:…",
  changed_regions: [{ selector, from_digest, to_digest }],
  reason_code: código acotado,
  key_id
}
signature = Ed25519(canonical(ChangeContract), publisher_key)
```

- **Canonicalización:** JSON canónico (RFC 8785) para firma y hash.
- **Descubrimiento:** `/.well-known/alertlark-change.json` o `<link rel="alertlark-change">`; alternativa: URL de contrato fijada por el usuario al registrar el monitor. Debe estar en el mismo origen que la página o en una URL explícitamente fijada.
- **Clave:** huella de clave pública fijada al registrar el monitor; rotación firmada por la clave anterior. Una clave nueva no fijada no autoriza nada.
- **Consumo:** por `(monitor, audience, target, publisher_key)` se guarda el último `seq` aceptado. Solo se acepta `seq` estrictamente mayor, contrato no caducado y `audience` correcto.
- **Decisión:** si la página cambia, se hace el re-chequeo ya existente; si se confirma el cambio, se busca el contrato vigente y se compara el digest observado con `to_digest` y con el conjunto de regiones declaradas. Solo entonces se emite `intended`. Si no coincide, `out_of_contract`; si no hay contrato válido, `unexplained`.
- **Baseline:** solo avanza a `to_digest` tras una observación confirmada y contrato válido, o tras aceptación explícita del usuario. Un contrato inválido, vencido o incumplido **no** avanza el baseline.

**Propiedades de seguridad deseadas:**

1. **Soundness de `intended`:** si AlertLark emite `intended`, existe una firma válida de un contrato vigente y fresco, con `audience` y `target` correctos, cuyo `to_digest` coincide con la observación confirmada.
2. **No avance por defecto:** ante firma inválida, replay, caducidad o discrepancia, el baseline no cambia y el evento se clasifica como no autorizado o vencido.
3. **Anti-replay:** un contrato antiguo no puede reutilizarse para autorizar un segundo cambio idéntico tras una reversión, porque `seq` es monótono y caduca.
4. **Liveness acotada:** si la página aún sirve el estado esperado y el monitor obtiene una respuesta válida antes de `expires_at`, el veredicto se emite en el siguiente ciclo. No promete detectar cambios entre dos checks ni impedir que el sitio cambie después.

**Límites de confianza:** `intended` prueba intención del tenedor de la clave en el momento de firmar, no autoridad legal, ni que el cambio sea bueno, ni que la clave no esté comprometida. Un publicador malicioso puede firmar cualquier cosa. Un monitor deshonesto puede suprimir la alerta o no consultar el contrato. No hay prueba de ausencia de cambios.

### 3.3 Anterioridad localizada

| Fuente                                                                                                               | Qué anticipa                                                                                                                                                                                                                                                                                       | Distancia al CCA                                                                                                                                                                                                                                                           |
| -------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **US10033746B2** — _Detecting unauthorised changes to website content_ (2018-07-24)                                  | Conjuntos de políticas de contenido autorizado; manifiestos digitalmente firmados por el sitio; un sistema de detección compara el contenido descargado con la política y alerta al operador si no conforma. Reivindicaciones y descripción citan explícitamente el manifiesto firmado y la clave. | **Muy alta.** La combinación “manifiesto firmado del sitio + verificación independiente + alerta” ya está descrita. El CCA añade transición exacta, `seq`, `audience`/monitor y congelación de baseline; son límites de implementación plausibles, no una categoría nueva. |
| **US10831856B1** — _Trustable, unobtrusive webpage monitoring and correcting based on validation rules_ (2020-11-10) | Detecta cambios en una página y decide si son válidos según reglas del webmaster; calcula acciones correctivas.                                                                                                                                                                                    | Alta para “validar cambios por reglas”; no exige firma ni monitor independiente.                                                                                                                                                                                           |
| **US11023117B2** — _System and method for monitoring variations in a target web page_ (2021-06-01)                   | Monitorea regiones de una página contra referencias y menciona un motor de reglas para detectar inconsistencias.                                                                                                                                                                                   | Media-alta como antecedente de validación declarativa de cambios.                                                                                                                                                                                                          |
| **W3C SRI; RFC 9530 (Digest Fields); RFC 9421 (HTTP Message Signatures); RFC 8785 (JCS)**                            | Digests de representación, firmas HTTP, integridad de recursos y canonicalización.                                                                                                                                                                                                                 | Primitivas estándar que el CCA combina; no novedad por sí mismas.                                                                                                                                                                                                          |
| **Freenet `website-contract`** (repositorio actual)                                                                  | Sitios estáticos firmados y versionados; metadatos con versión y firma Ed25519; la versión solo aumenta al actualizar.                                                                                                                                                                             | Estado del arte de “contrato de sitio firmado y versionado”. No se verificó fecha de prioridad; no usar como anterioridad de fecha cierta.                                                                                                                                 |
| **“Software Change Contracts”** (ACM TOSEM, 2015)                                                                    | Lenguaje formal de contratos que expresa cambios de comportamiento intencionados entre versiones y checkers estáticos/dinámicos.                                                                                                                                                                   | Antecedente académico del término y del concepto de contrato de cambio; no es web ni monitor externo.                                                                                                                                                                      |
| **DIV / attestations de intención** (IETF draft `draft-janbjer-div-01`, 2026; Helmwart, XHawk, intended.so, etc.)    | Aprobaciones firmadas ligadas a parámetros exactos, verificación offline y ventanas de expiración.                                                                                                                                                                                                 | Patrón conocido de “intención firmada + verificación”; no específico de contenido web, pero hace más difícil defender la combinación como no obvia.                                                                                                                        |
| **Tufin SecureTrack Change Browser** (documentación)                                                                 | Asocia revisiones de política con tickets de cambio y marca revisiones como autorizadas o no autorizadas.                                                                                                                                                                                          | Antecedente operativo de “cambio autorizado vs no autorizado”; otro dominio.                                                                                                                                                                                               |
| **Keepword, Elucora, GetProofAnchor, ProofSnap, WCDWatcher, etc.**                                                   | Evidencia, snaps, hashes, sellado, monitoreo de integridad y reportes.                                                                                                                                                                                                                             | No anticipan el contrato de intención, pero confirman que la evidencia verificable ya es paridad y no un diferenciador.                                                                                                                                                    |

### 3.4 Veredicto

La versión amplia del CCA **no es nueva ni única**: US10033746B2 cubre la arquitectura central y los estándares cubren sus ladrillos. Un núcleo estrecho —transición exacta, contrato de un solo uso ligado al monitor, `seq` anti-replay, congelación de baseline y veredicto de cuatro estados— no apareció igual en los extractos revisados, pero es una especialización razonablemente obvia de la patente y de los protocolos de atestación. No hay base para llamarlo “único en el mundo”. Como producto, puede ser útil si se encuentra un publicador dispuesto a firmar contratos; como invención radical, no pasa el filtro.

## 4. INV-2 — Certificado de Cambio Refutable (CCR)

### 4.1 Idea

Convertir cada alerta en una afirmación revisable. El certificado incluye no solo la observación del cambio sino también un **falsificador**: una condición futura, acotada y determinista que, si se observa, refutaría la alerta. Durante una ventana de impugnación, un verificador independiente o el propio sistema puede aportar una contra-observación; si satisface el falsificador, se emite una retractación firmada y el baseline no se contamina.

Estados: `asserted` (alerta emitida como provisional) → `confirmed` (venció la ventana sin refutación válida) | `retracted` (refutación válida) ; `inconclusive` si no se pudo verificar. La retractación queda enlazada a la alerta original.

### 4.2 Especificación formal (borrador)

```text
ChangeClaim {
  claim_id, monitor_id, target, profile_version,
  before_digest, after_digest,
  observations: [{fetched_at, nonce, status, final_url, digest, sig}],
  falsifier: {
    type: "still_before" | "cannot_reproduce_after" | "invalid_observation",
    params, challenge_deadline, adjudication: "monitor-recheck-v1"
  },
  signer
}
Refutation {
  claim_id, refuter, kind,
  counter_observations: [{fetched_at, nonce, status, final_url, digest, sig}],
  outcome
}
```

- **Falsificador acotado:** solo un conjunto pequeño de predicados verificables por re-observación: por ejemplo, dos fetches con nonce nuevo siguen devolviendo `before_digest`; o no se reproduce `after_digest` en un intervalo definido. No se acepta un lenguaje libre de expresiones.
- **Adjudicación:** el monitor vuelve a observar; si el falsificador se cumple, firma `Refutation` y emite `retracted`. Una contra-observación externa solo vale si viene firmada por un verificador con clave fijada o por el publicador; el monitor no puede validar mágicamente una captura TLS ajena sin confiar en quien la aporta.
- **Ventana:** vence a las N horas o ciclos; si no hay refutación válida, pasa a `confirmed`. Si la re-observación falla por bloqueo o error, queda `inconclusive`, no `confirmed`.

### 4.3 Anterioridad localizada

| Fuente                                                                                                                                                                                                           | Qué anticipa                                                                                                                                           | Distancia                                                                    |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------- |
| **Runtime verification** — monitorabilidad, veredictos definitivos vs. inconclusos, veredictos que pueden descartarse al ampliar la observación (Leucker/Schallhart; Gorostiaga/Sánchez; ACM TOSEM 2026; etc.)   | La idea de que un veredicto de monitor puede ser provisional, revisable o inconcluyente según nueva evidencia.                                         | Alta a nivel conceptual; no es un protocolo web de alertas.                  |
| **Re-chequeo y descarte de lecturas inestables** (p. ej. Traced, WebOverwatch, servicios de uptime con debounce)                                                                                                 | El monitor ya rechaza o difiere una alerta cuando una segunda lectura no confirma; no la convierte en una “alerta refutable con retractación pública”. | Media-alta: el re-chequeo ya existe; añadir retractación es un paso natural. |
| **Protocolos de claims impugnables**: Acta (`protocol-spec`), proof-of-audit (`CHALLENGER_FEED` con ventana de challenge y resolución), ClaimCourt, BioSkepsis Evidence Watch, flujos de retractación científica | Ciclo de vida claim → challenge → resolución/retractación, con ventanas y evidencia.                                                                   | Alta en el patrón general.                                                   |
| **Auditorías y alertas auto-corregibles** (resolución de alertas, feedback de falso positivo, disputa de clasificaciones)                                                                                        | La noción de contestar una alerta y registrar la corrección.                                                                                           | Media.                                                                       |

### 4.4 Veredicto

Conceptualmente es la idea más “epistémica” y menos copiada como producto de monitoreo de páginas, pero el mecanismo es una combinación de contestabilidad, re-chequeo y retractación, todos conocidos. Su valor práctico es dudoso: las alertas provisionales durante horas aumentan la fricción; el propio monitor sigue siendo juez si no hay verificadores independientes; abrir impugnaciones añade DoS, suplantación y coste de moderación. **Aparcar como I+D**, no como primer prototipo ni como claim de unicidad.

## 5. INV-3 — Contrato de Coherencia entre Páginas (CCP)

### 5.1 Idea

Los monitores actuales vigilan una página o un selector a la vez. Las agencias tienen preguntas que son **relacionales** y entre páginas: ¿el precio del plan en la landing coincide con el de facturación? ¿la versión de términos del dominio principal coincide con la de la subruta legal? ¿el total del carrito y la tabla de precios cuentan la misma historia? ¿todas las páginas regionales publican la misma versión de una política?

El CCP declara invariantes entre varios nodos `(URL, selector, perfil)` y emite una violación solo cuando existe un **testigo conjunto** de observaciones temporalmente coherentes que satisface la negación de la relación. Si las observaciones no son coherentes o algún nodo falla, el estado es `inconclusive`, no `violated`.

Esto no exige cooperación del publicador y aprovecha la infraestructura existente: Cron, fetch, HTMLRewriter, D1, webhooks y evidence reports.

### 5.2 Especificación formal (borrador)

**Nodo:** `n = (url, selector, profile_version)`.

**Observación:** `o = (n, fetched_at, nonce, status, digest, value_digest, evidence_ref)`. Solo cuenta si la extracción fue exitosa y el perfil coincide.

**Invariante:** `q = (relation, nodes[], params, max_skew, recheck_policy)`.

Relaciones permitidas, con lista blanca y sin evaluación de código:

- `eq`, `neq`, `subset`, `contains_all`, `exists`, `count_eq`, `sum_eq`, `leq`, `version_compatible`.
- Sin regex de usuario, sin JavaScript, sin expresiones arbitrarias; máximo de nodos y longitud de valores acotados.

**Testigo conjunto:** `W = {o_i}` válido para `q` si:

1. todos los nodos tienen observación exitosa y del mismo `profile_version`;
2. `max(fetched_at) − min(fetched_at) ≤ max_skew` (por ejemplo, unos segundos o el mínimo permitido por el plan);
3. las observaciones no están caducadas y provienen de fetches frescos con nonce.

**Veredicto:**

- `satisfied`: `W` válido y la relación se cumple.
- `violated`: `W` válido, la relación no se cumple, y una segunda re-observación coordinada dentro de la ventana reproduce la violación.
- `inconclusive`: no se puede formar un `W` válido (skew excedido, error, challenge, selector vacío, cambio en curso). Se reintenta; no se alerta como violación.
- `unknown`: falta un nodo o el monitor no puede evaluar la relación.

**Protocolo:** una evaluación periódica o disparada por el cambio de cualquier nodo del grafo obtiene un testigo; si la relación falla, hace una re-observación coordinada de todos los nodos afectados; solo entonces emite `invariant.violated` con el testigo y el diff mínimo. La baseline de cada nodo sigue su vida normal; una violación no reescribe relaciones ni oculta cambios de nodo.

**Propiedades deseadas:**

1. **Soundness de `violated`:** si se emite, existe un testigo de observaciones reales, exitosas y dentro de `max_skew` en el que la relación es falsa; el estado no se dispara por timeout, challenge ni selector vacío.
2. **No falso positivo por despliegue en curso:** una incoherencia transitoria durante un deploy se degrada a `inconclusive` hasta que la re-observación coordinada la confirma.
3. **Aislamiento:** todos los nodos y la invariante pertenecen al mismo `user_id`; no se pueden referenciar URLs de otro tenant.
4. **Liveness:** una violación persistente se detecta en el siguiente ciclo válido; no se garantiza detectar violaciones que duran menos que un ciclo o que cambian entre fetches.

**Límites:** una relación puede ser legítimamente falsa por región, experimento A/B, personalización o rollout gradual. El usuario debe declarar la invariante y sus excepciones; el sistema no adivina intención. La observación de dos páginas en momentos distintos no prueba que coexistieran para un usuario real; el testigo acota la ventana, no la elimina. Un monitor deshonesto puede suprimir o fabricar observaciones.

### 5.3 Anterioridad localizada

| Fuente                                                                                                                                                | Qué anticipa                                                                                                                                 | Distancia                                                                                                            |
| ----------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| **CAT — Consistency Analysis Tool** (2003) y **“Consistency in the World Wide Web”** (tesis, 2013)                                                    | Consistencia entre páginas de un sitio, modelos de consistencia y verificación de especificaciones/invariantes sobre información web.        | Alta para “verificar consistencia entre páginas”; no es monitoreo temporal con testigo conjunto.                     |
| **Miria — Web Record Extraction with Invariants** (VLDB 2022)                                                                                         | Uso de invariantes y subárboles/paths invariantes en HTML para extraer registros.                                                            | Media: invariantes sobre DOM, no relaciones entre páginas monitoreadas.                                              |
| **PagePith** (2026): “content model as a contract”, change log; **PageTrace** `specs/invariants.md`; monitor de integridad de Webflow con invariantes | Contratos de modelo de contenido, invariantes de paginación/traza, comprobación de invariantes de página y de enlaces/redirecciones.         | Estado del arte muy cercano en vocabulario y práctica; no se localizó el mismo testigo conjunto multi-página.        |
| **Monitoreo sintético de transacciones** (Fluxguard, HostTracker, DebugBear, Uptrends, Site24x7, patentes de synthetic monitoring)                    | Verificación automatizada de flujos multi-página (login, carrito, checkout) con aserciones por paso; algunos requieren navegador real.       | Alta como “comprobaciones multi-página”; el CCP sería sin navegador, con relaciones declarativas y testigo temporal. |
| **US11023117B2** (2021) y **US11941072B1** (2024)                                                                                                     | Motor de reglas que detecta inconsistencias en entornos digitales; muestreo de páginas para detectar cambios que afectan un scraping script. | Media: antecedentes de comprobaciones multi-página y de reglas; no la relación entre nodos con coherencia temporal.  |
| **Distill Website Monitor; Notifier.so; monitores multi-URL**                                                                                         | Seguimiento de conjuntos de páginas dentro de un monitor, con detección de páginas añadidas/eliminadas/modificadas.                          | Media: multi-URL sí; relaciones entre valores de distintas páginas, no localizado como producto.                     |
| **Contract testing / Pact; monitoreo de transacciones de negocio; price parity tools**                                                                | Contratos entre servicios y comprobaciones de coherencia de datos/precios entre sistemas.                                                    | Analogía de dominio; hace más difícil defender la idea general como no obvia.                                        |

### 5.4 Veredicto

El CCP es el candidato con mejor relación entre **posible núcleo propio** y **viabilidad sin cooperación del publicador**. No obstante, la consistencia entre páginas y las invariantes son conceptos antiguos; el monitoreo sintético multi-paso y los contratos de contenido ya existen; el “testigo conjunto con `max_skew` y degradación a `inconclusive`” es una formalización nuestra, no una novedad demostrada. Puede ser una feature diferenciadora útil y un buen prototipo para P9, pero no debe presentarse como “único en el mundo” sin una búsqueda de patentes más profunda, claim chart y validación.

## 6. INV-4 — Prueba de Cobertura de Silencio (PCS)

### 6.1 Idea y por qué falla

Un recibo firmado por cada check, encadenado por hash y ocasionalmente anclado en un log público o un nonce del cliente, permitiría supuestamente demostrar que la página fue observada durante un intervalo y no cambió. Es atractivo para agencias que quieren demostrar a su cliente que el monitor no “se durmió”.

El problema es estructural: **todos los recibos los produce el monitor que se quiere auditar**. Un monitor deshonesto puede fabricar una cadena impecable sin haber hecho los fetches. Un nonce del cliente solo prueba que el último recibo se firmó después de ese nonce; no prueba los checks intermedios. Un anclaje externo (OpenTimestamps, transparencia, blockchain) prueba que un recibo existió en cierto momento, no que se observó la página. Para cerrar el hueco haría falta un testigo independiente, un TEE, un publicador que cofirme versiones (que cae en INV-1) o acceso continuo al servidor. Nada de eso cabe en el MVP $0.

### 6.2 Anterioridad y veredicto

Ya existen cadenas hash, logs de transparencia (RFC 9162), pruebas de consistencia, OpenTimestamps, sellos de evidencia (Proof-of-Unchanged, Audit Labs `evidence-seal`), recibos de captura y protocolos de completitud con bond (Utuh). Además, la literatura de runtime verification describe el “silent false all-clear” como fallo de completitud, no como algo que se arregle firmando más recibos propios. **Descartar** como primitiva; cualquier variante con cooperación del publicador es INV-1 con otro nombre.

## 7. Análisis de seguridad transversal

Aplicable a INV-1/INV-2/INV-3 si alguna vez se prototipan. No se implementó nada.

| Amenaza                                                 | Mitigación necesaria o límite                                                                                                                                                                                                                                                                |
| ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **SSRF** contra contrato, nodos multi-página o re-fetch | Resolver DNS y validar cada salto/redirect; bloquear loopback, privadas, link-local, metadata cloud, IPv6 y esquemas no HTTP(S); no seguir redirecciones a orígenes no validados; timeout y tamaño máximo. Un contrato solo puede apuntar al mismo origen o a una URL fijada explícitamente. |
| **ReDoS**                                               | No aceptar regex arbitrarias del usuario en contratos, selectores, relaciones ni falsificadores; solo listas blancas de operadores, límites de nodos y de longitud. CSS selectores acotados; sin evaluación de JS.                                                                           |
| **Replay / rollback de contrato**                       | `seq` monótono por audiencia y target, caducidad, firma y clave fijada; D1 guarda último `seq`. Un contrato recibido de caché no debe saltarse la verificación.                                                                                                                              |
| **XSS / content injection en UI y reports**             | Escapar todo texto de página, selector, motivo y evidencia; CSP; no insertar HTML capturado sin sanitizar. Un evidence report público no debe filtrar datos de otros tenants.                                                                                                                |
| **CSRF**                                                | Toda mutación (crear monitor/invariante, aceptar baseline, revocar enlace) con CSRF token y método no-GET; los contratos y reports públicos son read-only.                                                                                                                                   |
| **Aislamiento por tenant**                              | `user_id` en cada consulta D1, claves de observación ligadas al tenant, tokens de report hasheados. Un contrato de un sitio no puede autorizar a otro; una invariante no puede referenciar URLs privadas de otro tenant.                                                                     |
| **Reloj y frescura**                                    | Timestamps UTC; tolerancia de skew acotada; `expires_at`/`issued_at` verificados con reloj del monitor; no confiar en fechas del HTML del publicador.                                                                                                                                        |
| **DoS y coste**                                         | Límite de nodos por invariante, de fetches por ciclo/cron, de contratos y de intentos de re-fetch; poda por retención; nunca fan-out sin tope. Un challenge público de INV-2 multiplicaría este riesgo.                                                                                      |
| **Monitor deshonesto**                                  | No hay prueba criptográfica de que haya observado. INV-1 mejora la verificabilidad de la intención, no la honestidad del monitor. Cualquier claim de “prueba de vigilancia” debe evitarse.                                                                                                   |
| **Privacidad/retención**                                | Guardar digests, veredictos y metadatos mínimos; no almacenar más texto del necesario; respetar 7/90/365 días. Los contratos son públicos por diseño; no incluir PII en `reason_code` ni en campos libres.                                                                                   |
| **Confianza del publicador**                            | La firma prueba control de clave, no legitimidad del cambio; rotación, revocación y pérdida de clave deben documentarse antes de prometer algo.                                                                                                                                              |

## 8. Priorización y decisión propuesta

Criterios: (a) evidencia de novedad no localizada, (b) valor para agencias, (c) viabilidad $0/Workers/D1, (d) cooperación requerida, (e) riesgo de abuso y complejidad.

| Criterio                    | INV-1 CCA                               | INV-2 CCR             | INV-3 CCP                   | INV-4 PCS              |
| --------------------------- | --------------------------------------- | --------------------- | --------------------------- | ---------------------- |
| Anterioridad directa        | Alta                                    | Media                 | Media                       | Alta                   |
| Núcleo propio no visto      | Estrecho                                | Medio                 | Medio                       | Nulo                   |
| Valor para agencias         | Alto si el sitio firma                  | Bajo/medio            | Medio/alto                  | Medio si funcionara    |
| Cooperación necesaria       | Publicador                              | Verificadores/ventana | Ninguna                     | Testigo/TEE/publicador |
| Encaje $0/Workers           | Medio                                   | Medio                 | Alto                        | Bajo                   |
| Riesgo de abuso/complejidad | Medio                                   | Alto                  | Medio                       | Alto                   |
| Posición                    | Feature/experimento, no apuesta radical | Aparcar               | **Prototipo conceptual #1** | Descartar              |

**Recomendación:**

1. **No** presentar INV-1 como “invento único” ni actualizar la documentación de producto como si fuera una decisión adoptada. Si se quiere conservar, tratarlo como feature de autorización de cambios sujeta a cooperación del publicador y a validación P9.
2. **Sí** explorar INV-3 con un prototipo conceptual y entrevistas P9 **solo si el fundador lo autoriza** (aprobado como prototipo conceptual en Gate 0 el 2026-12-27; P9 diferida con trigger aprobado el 2026-12-28: agente/conectores + C6–C18 mínimamente listos y siempre antes del registro público/escalado), porque no exige cooperación del sitio y encaja en la arquitectura actual. El prototipo debe servir para aprender, no para reclamar novedad.
3. **Aparcar** INV-2 y **descartar** INV-4.
4. Antes de cualquier claim público de unicidad: búsqueda de patentes profesional, claim chart, revisión de estándares, prototipo, pruebas de seguridad, validación P9 y revisión de que las migraciones/flags sigan sin tocarse.

**Preguntas para P9 (no realizadas):**

- INV-3: ¿qué incoherencias entre páginas revisan hoy manualmente las agencias? ¿pagarían por una alerta que solo se dispare con un testigo coherente? ¿qué invariantes les importan y cuáles toleran excepciones?
- INV-1: ¿algún cliente controla su deploy y podría firmar contratos? ¿Quién custodiaría la clave? ¿Aporta valor o es burocracia?
- INV-2: ¿les sirve una alerta provisional/retractable o prefieren re-chequeo silencioso y evidencia?

**Criterio de salida para seguir:** al menos 3 agencias describen un dolor real que INV-3 resuelve y aceptarían probarlo; un prototipo con páginas estáticas no produce falsos `violated` por skew, challenge o selector vacío; y una búsqueda más profunda no encuentra una patente/producto que cubra el testigo conjunto. Si no se cumplen, se archiva la línea de invención radical dentro del MVP.

## 9. Fuentes principales

- Patentes: [US10033746B2](https://patents.google.com/patent/US10033746B2/en), [US10831856B1](https://patents.google.com/patent/US10831856B1/en), [US11023117B2](https://patents.google.com/patent/US11023117B2/en), [US11941072B1](https://patents.google.com/patent/US11941072B1/en).
- Estándares: [RFC 9421](https://www.rfc-editor.org/rfc/rfc9421), [RFC 9530](https://www.rfc-editor.org/rfc/rfc9530), [RFC 9162](https://www.rfc-editor.org/rfc/rfc9162), [RFC 3161](https://www.rfc-editor.org/rfc/rfc3161), [RFC 8785](https://www.rfc-editor.org/rfc/rfc8785), [W3C SRI](https://www.w3.org/TR/SRI/), [IETF SCITT](https://datatracker.ietf.org/wg/scitt/about/).
- Atestaciones/intención: [in-toto attestations](https://github.com/in-toto/attestation), [Sigstore](https://www.sigstore.dev/), [draft-janbjer-div-01](https://datatracker.ietf.org/doc/html/draft-janbjer-div-01), [Helmwart intent attestations](https://helmwart.com/mitigations/m-intent-attestation), [Freenet website-contract](https://github.com/freenet/freenet-core/blob/main/crates/website-contract/README.md), [Software Change Contracts (ACM TOSEM 2015)](https://dl.acm.org/doi/10.1145/2729973).
- Consistencia/invariantes web: [CAT (2003)](https://dl.acm.org/doi/10.5555/904031.904059), [Thomsen thesis (2013)](https://pure.au.dk/ws/files/428946749/Ph.D_dissertation_Jakob_G._Thomsen.pdf), [Miria (VLDB 2022)](https://www.vldb.org/pvldb/vol16/p959-chen.pdf), [PagePith content model](https://pagepith.com/blog/monitor-website-content-model-changes), [PageTrace invariants](https://github.com/Corner324/PageTrace/blob/main/specs/invariants.md), [Fluxguard synthetic transaction monitoring](https://fluxguard.com/use-cases/what-is-synthetic-transaction-monitoring), [HostTracker transaction monitoring](https://docs.host-tracker.com/monitors/types/transaction).
- Runtime verification y contestabilidad: [Introduction to Runtime Verification](https://inria.hal.science/hal-01762297v1/file/book-chapter-introduction-to-rv.pdf), [Monitorability of expressive verdicts](https://software.imdea.org/~cesar/papers/gorostiaga22monitorability.pdf), [Ain’t No Stopping Us Monitoring Now](https://dl.acm.org/doi/full/10.1145/3744241), [Acta protocol spec](https://github.com/VeritasActa/Acta/blob/main/docs/protocol-spec.md), [proof-of-audit challenger feed](https://github.com/akoita/proof-of-audit/blob/main/docs/CHALLENGER_FEED.md), [BioSkepsis Evidence Watch](https://bioskepsis.ai/docs/evidence-watch).
- Evidencia y anclaje: [Keepword](https://keepword.net/), [Elucora](https://elucora.com/learn/prove-when-a-page-changed), [GetProofAnchor](https://getproofanchor.com/website-monitoring), [OpenTimestamps](https://opentimestamps.org/), [Proof-of-Unchanged](https://auditlog.ai/proof-of-unchanged), [Utuh](https://utuh.vercel.app/?claim=5), [Distill Website Monitor](https://distill.io/docs/web-monitor/website-monitor), [Traced: A Website Changed. Or Did It?](https://beyondtherankings.hashnode.dev/a-website-changed-or-did-it-the-engineering-behind-reliable-page-monitoring).
- Investigación previa de AlertLark: [alertlark-differentiation-deep-research-2026-12-27.md](alertlark-differentiation-deep-research-2026-12-27.md).

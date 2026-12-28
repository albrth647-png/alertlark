# C11 — Capa máquina (plantillas)

**Status:** approved (2026-12-28) — user: "bien adelanye"

## Scope
Playbooks (plantillas) para monitorizar archivos de la "capa máquina" de un sitio: `robots.txt`, `sitemap.xml`, `security.txt`, JSON-LD y `llms.txt`. Se reutiliza el monitor web existente; no hay migración ni nuevo tipo de monitor. Se añade un límite explícito de 1 MB por respuesta (ya implementado en `fetchPage`).

## Must never
- MN-01: No crear monitores ocultos ni reglas automáticas al añadir playbooks.
- MN-02: No etiquetar `llms.txt` como estándar; debe decir "propuesta (no estándar)".
- MN-03: No descargar más de 1 MB por respuesta.

## External behavior
- EB-01: `/app/playbooks` lista los 9 playbooks (4 existentes + 5 nuevos).
- EB-02: Cada playbook nuevo tiene selector sugerido, reglas sugeridas y checklist.
- EB-03: `MAX_RESPONSE_BYTES === 1024 * 1024`.

## Answers
- Q1: Opción A (solo playbooks) — aprobado 2026-12-28.
- Q2: Límite 1 MB — aprobado 2026-12-28.
- Q3: `llms.txt` etiquetado como propuesta — aprobado 2026-12-28.
- Q4: Los 5 playbooks — aprobado 2026-12-28.
- Q5: JSON-LD con selector `script[type="application/ld+json"]` — aprobado 2026-12-28.

## Criteria
- C11-01: `PLAYBOOKS` contiene los 9 playbooks con ids únicos.
- C11-02: Los 5 nuevos playbooks aparecen en `/app/playbooks`.
- C11-03: El playbook `llms-txt` menciona "propuesta" y "no estándar" en su descripción.
- C11-04: El playbook `json-ld` tiene selector `script[type="application/ld+json"]`.
- C11-05: `MAX_RESPONSE_BYTES` es 1024 * 1024.
- C11-06: Sin migración nueva (tabla `monitors` sin cambios).

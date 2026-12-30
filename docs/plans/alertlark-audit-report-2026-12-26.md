# Informe de auditoría — AlertLark

> **Histórico:** este informe refleja el estado del 2026-12-26 (`CONNECTORS_ENABLED=false`, `0008` sin aplicar, rama `feat/connectors`). No describe el estado vigente; ver [docs/ops/status-clarification-2026-12-30.md](../ops/status-clarification-2026-12-30.md) y el plan vigente [alertlark-enterprise-audit-plan-2026-12-30.md](alertlark-enterprise-audit-plan-2026-12-30.md).

Fecha: 2026-12-26
Rama: `feat/connectors`
Commit base: `1840031` (árbol de trabajo con cambios sin commit)
Alcance: Fases 1–3 + conectores C4–C6.
Restricciones respetadas: no se desplegó, no se aplicó `0008_connectors.sql`, `CONNECTORS_ENABLED=false`.

> **Nota histórica (2026-12-28):** informe fechado el 2026-12-26 sobre `feat/connectors` @ `1840031`; el conteo de 291 tests (27 archivos/281 Workers + 2/10 Node) corresponde a ese momento. La suite actual es **31 archivos/301 tests** (29/291 Workers + 2/10 Node). C1–C5 están desplegados en producción el 2026-12-28 (migraciones `0008`–`0013` aplicadas en D1 remota) y P9 está diferida desde el 2026-12-27. Los hallazgos y resultados de este informe se conservan como registro histórico de esa base.

## Resultado por control

| Control                                   | Resultado          | Evidencia                                                                        |
| ----------------------------------------- | ------------------ | -------------------------------------------------------------------------------- |
| `npm run typecheck`                       | OK                 | exit 0                                                                           |
| `npm test`                                | OK                 | 291 tests: 27 archivos/281 + 2 archivos/10                                       |
| `npm run lint`                            | FALLA              | exit 1: `module` no definido en `.dependency-cruiser.cjs`                        |
| `npm run format:check`                    | FALLA              | exit 1: 4 archivos sin formato                                                   |
| `knip`                                    | FALLA              | exit 1: 1 archivo y 75 exports sin usar, 1 devDependency y 1 binario no listados |
| `dependency-cruiser`                      | OK con aviso       | 0 errores; 1 huérfano (`errors.ts`)                                              |
| `madge --circular`                        | OK                 | sin ciclos                                                                       |
| `gitleaks`                                | OK                 | sin fugas                                                                        |
| `osv-scanner`                             | OK                 | 436 paquetes, sin vulnerabilidades                                               |
| `npm audit --omit=dev --audit-level=high` | OK                 | 0 vulnerabilidades                                                               |
| `semgrep --config .semgrep.yml`           | FALLA por ruido    | 59 hallazgos; regla `no-hardcoded-secret` demasiado amplia                       |
| `semgrep --config auto` (internet)        | Hallazgos          | 10 hallazgos: 8 referencias mutables en Actions + 2 `RegExp()` dinámicos         |
| `actionlint`                              | FALLA              | exit 1: SC2034 en `.github/workflows/ci.yml:97`                                  |
| `shellcheck`                              | FALLA              | exit 1: SC2012 en `d1-restore-drill.sh:40` y SC2034 en `worker-rollback.sh:79`   |
| `vitest --coverage` (default)             | FALLA              | falta `@vitest/coverage-v8`                                                      |
| `vitest --coverage` con istanbul          | FALLA intermitente | 1 test falló por fecha; al repetir solo pasó                                     |
| `wrangler deploy --dry-run`               | OK                 | Worker principal y PayGate, exit 0                                               |
| `d1-restore-drill.sh`                     | OK                 | 17 tablas y 6 hashes críticos                                                    |
| `worker-rollback.sh` (inspección)         | OK                 | deployments listados y `/health` 200                                             |
| `lightpanda-nav-check.sh` (producción)    | OK                 | 10/10 rutas                                                                      |
| `lightpanda-click-nav.mjs` (producción)   | OK                 | 0 fallos                                                                         |
| `bash -n` y `node --check`                | OK                 | scripts válidos                                                                  |

## Hallazgos

### Alto

1. `npm run lint` falla por `.dependency-cruiser.cjs:3` (`'module' is not defined`, `no-undef`).
   - Causa: el archivo es CommonJS y ESLint no tiene `globals.node` para `.cjs`.
   - Remediación: agregar bloque ESLint para `**/*.cjs` con `globals.node`, o renombrar a `.dependency-cruiser.mjs` con `export default`.
2. La cobertura no funciona con la configuración actual.
   - `npx vitest run --coverage` falla porque falta `@vitest/coverage-v8`.
   - Está instalado `@vitest/coverage-istanbul`, pero `vitest.config.ts` no declara `coverage.provider = 'istanbul'`.
   - Remediación: declarar el provider en `vitest.config.ts` o instalar `@vitest/coverage-v8`.

### Medio

3. `npm run format:check` falla en `.dependency-cruiser.cjs`, `.github/actionlint.yaml`, `.semgrep.yml` y `knip.json`.
   - Remediación: `npx prettier --write` sobre esos archivos.
4. `knip` reporta deuda y ruido: `src/modules/connectors/errors.ts` sin uso, 75 exports sin uso, `dependency-cruiser` como devDependency no detectada y `lightpanda` como binario no listado.
   - Remediación: revisar exports, declarar `lightpanda` en configuración de knip o en `package.json`, y ajustar `entry`/`project`.
5. `actionlint` falla por `SC2034` en `.github/workflows/ci.yml:97` (variable `i` sin uso).
   - Remediación: usar `_` en bucles de espera o consumir la variable.
6. `shellcheck` falla por dos avisos preexistentes:
   - `scripts/d1-restore-drill.sh:40`: `SC2012` (`ls` en lugar de `find`).
   - `scripts/worker-rollback.sh:79`: `SC2034` (`attempt` sin uso).
   - Remediación: aplicar ambas correcciones.
7. Test intermitente en `test/connectors-h3.test.ts` (`USAGE-01`).
   - Falla bajo cobertura con `CHECK constraint failed: day_start_at >= 0 AND day_start_at % 86400000 = 0`.
   - Al repetir el archivo solo, pasa (11/11).
   - Causa probable: `const day = Date.now() - (Date.now() % 86400000);` usa dos llamadas a `Date.now()`; si cruza la medianoche UTC, `day` deja de ser múltiplo de 86400000.
   - Remediación: usar una sola llamada `const now = Date.now(); const day = now - (now % 86400000);` o un valor fijo.
8. Árbol de trabajo sucio: `git status --short` muestra muchos archivos modificados y nuevos sin commit.
   - La auditoría se ejecutó sobre ese estado, no sobre un commit reproducible.
   - Remediación: commit o stash antes de repetir la auditoría.

### Bajo / ruido de configuración

9. La regla `no-hardcoded-secret` de `.semgrep.yml` produce 59 hallazgos, casi todos falsos positivos (por ejemplo `BRAND_MARK` y constantes de texto).
   - Remediación: eliminar la regla o restringirla a patrones de secretos reales; usar `semgrep --config auto` para reglas mantenidas.
10. `semgrep --config auto` (con internet) deja 10 hallazgos:
    - 8 referencias mutables a Actions (`actions/checkout@v4`, `setup-node@v4`, `upload-artifact@v4`): fijar por SHA de 40 caracteres.
    - 2 `RegExp()` dinámicos en `src/modules/checker/noise.ts:25` y `src/modules/shared/validation.ts:203`: revisar la validación anti-ReDoS existente y documentarla.
11. `dependency-cruiser` marca `src/modules/connectors/errors.ts` como huérfano; coincide con el archivo sin uso de knip.

## Riesgos abiertos

- `PAYMENTS_ENABLED=true` está activo en `wrangler.toml` por decisión del fundador del 2026-12-25; P10/P11 (revisión legal/fiscal y pago real de prueba) siguen pendientes. Es un riesgo de negocio, no un fallo de código.
- `0008_connectors.sql` está en el repositorio y no se aplicó. `CONNECTORS_ENABLED=false` se confirmó en el dry-run.
- No se verificó el estado de D1 remota ni se desplegó nada en esta auditoría.

## Verificación con internet

- `semgrep scan --config auto .`: descargó 264 reglas y analizó 185 archivos.
- `osv-scanner scan --lockfile package-lock.json`: consultó OSV; 436 paquetes, sin problemas.
- `npm audit --omit=dev --audit-level=high`: 0 vulnerabilidades.
- `lightpanda-nav-check.sh` y `lightpanda-click-nav.mjs`: navegaron contra `https://alertlark.relvidra.workers.dev` con Lightpanda 1.0.8.
- `worker-rollback.sh`: consultó deployments de Cloudflare y `/health` de producción; no cambió nada.

## Recomendación

No considerar la auditoría cerrada hasta corregir los puntos Alto y Medio. Después, repetir los controles sobre un commit limpio y guardar las salidas como evidencia.

## Estado tras correcciones (2026-12-26)

Controles repetidos en el árbol de trabajo corregido:

- `npm run lint`: OK.
- `npm run format:check`: OK.
- `npm run typecheck`: OK.
- `npm test`: OK, 291 tests.
- `npx vitest run --coverage`: OK, con provider `istanbul`.
- `knip`: OK. Se quitaron 17 exports y 3 tipos sin uso; se ignoró `errors.ts`, `lightpanda` y la config de dependency-cruiser.
- `dependency-cruiser`: 0 errores y 1 aviso: `src/modules/connectors/errors.ts` es huérfano.
- `madge --circular`: OK.
- `gitleaks`: OK.
- `osv-scanner`: OK.
- `npm audit`: OK.
- `semgrep --config .semgrep.yml`: OK, 0 hallazgos.
- `semgrep --config auto` (internet): OK, 0 hallazgos con 264 reglas.
- `actionlint`: OK.
- `shellcheck`: OK.
- Dry-runs de Worker principal y PayGate: OK.
- `scripts/d1-restore-drill.sh`: OK, 17 tablas y 6 hashes.
- `scripts/worker-rollback.sh`: OK, sin cambios.
- Lightpanda en producción: 10/10 rutas y 0 fallos de clic.

Cambios aplicados:

- ESLint reconoce Node en `**/*.cjs`.
- `vitest.config.ts` declara `coverage.provider = 'istanbul'`.
- `test/connectors-h3.test.ts` usa una sola llamada a `Date.now()`.
- Se corrigieron `ci.yml`, `d1-restore-drill.sh` y `worker-rollback.sh`.
- Se fijaron las Actions por SHA de 40 caracteres.
- Se eliminó la regla Semgrep demasiado amplia y se justificaron los dos `RegExp()` con `nosemgrep`.
- Se añadieron scripts `audit:deps` y `audit:unused` en `package.json`.
- Se eliminaron exports y funciones sin uso.
- Se eliminó `src/modules/connectors/errors.ts` (sin uso) y se actualizaron las referencias de la spec; depcruise queda sin avisos.

Pendiente:

- No se desplegó, no se aplicó `0008` y no se cambió `PAYMENTS_ENABLED=true`.
- Mutation testing queda para la fase final: no está instalado Stryker, mutmut ni cosmic-ray.

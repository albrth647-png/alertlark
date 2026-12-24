# phase2-noise-guard proofs

**HEAD**: e6bb62b
**Tree**: dirty - src/app.ts, src/modules/api/monitors.ts, src/modules/checker/index.ts, src/modules/shared/validation.ts, src/modules/web/monitors.ts
**Shell**: /usr/bin/bash -o pipefail
**Result**: 20 pass, 0 fail

| Check | Proof | Result |
| --- | --- | --- |
| NG-01 | `run all` | pass |
| NG-02 | `run all` | pass |
| NG-03 | `run all` | pass |
| NG-04 | `run all` | pass |
| NG-05 | `run all` | pass |
| NG-06 | `run all` | pass |
| NG-07 | `run all` | pass |
| NG-08 | `run all` | pass |
| NG-09 | `run all` | pass |
| NG-10 | `run all` | pass |
| NG-11 | `run all` | pass |
| NG-12 | `run all` | pass |
| NG-13 | `run all` | pass |
| NG-14 | `run all` | pass |
| NG-15 | `run all` | pass |
| NG-16 | `run all` | pass |
| Build | `npm run typecheck` | pass |
| Build | `npm run lint` | pass |
| Build | `npm run format:check` | pass |
| Build | `npm test` | pass |

## Output

`Run all` - exit 0

```
 ✓ test/noise-guard.test.ts > NG-12 preview > NG-12 previews filtered text without storing 126ms
 ✓ test/noise-guard.test.ts > NG-01 list rules > NG-01 lists only the owned monitor rules 228ms
 ✓ test/noise-guard.test.ts > NG-02 create rule > NG-02 creates a valid rule 247ms
 ✓ test/noise-guard.test.ts > NG-07 duplicate rule > NG-07 rejects a duplicate active rule 313ms
 ✓ test/noise-guard.test.ts > NG-08 update rule > NG-08 updates a rule pattern 304ms
 ✓ test/noise-guard.test.ts > NG-11 runtime safety > NG-11 skips a rule that throws while applying 80ms
 ✓ test/noise-guard.test.ts > NG-13 ignore this change > NG-13 creates a rule from ignored text 234ms
 ✓ test/noise-guard.test.ts > NG-14 noise stats > NG-14 increments checks_noise_filtered 379ms
 ✓ test/noise-guard.test.ts > NG-15 and NG-16 web rules > NG-15 shows the Noise Guard form 197ms
 ✓ test/noise-guard.test.ts > NG-15 and NG-16 web rules > NG-16 rejects invalid web rule submission 171ms

 Test Files  1 passed (1)
      Tests  16 passed (16)
   Start at  20:09:52
   Duration  28.74s (transform 8.22s, setup 12.72s, import 641ms, tests 5.51s, environment 0ms)
```

# phase2-feedback proofs

**HEAD**: e6bb62b
**Tree**: dirty - src/app.ts, src/modules/api/monitors.ts, src/modules/checker/index.ts, src/modules/shared/validation.ts, src/modules/web/monitors.ts
**Shell**: /usr/bin/bash -o pipefail
**Result**: 10 pass, 0 fail

| Check | Proof | Result |
| --- | --- | --- |
| FB-01 | `run all` | pass |
| FB-02 | `run all` | pass |
| FB-03 | `run all` | pass |
| FB-04 | `run all` | pass |
| FB-05 | `run all` | pass |
| FB-06 | `run all` | pass |
| Build | `npm run typecheck` | pass |
| Build | `npm run lint` | pass |
| Build | `npm run format:check` | pass |
| Build | `npm test` | pass |

## Output

`Run all` - exit 0

```
RUN  v4.1.12 /root/ventas

 ✓ test/feedback.test.ts > FB-01 upsert > FB-01 stores one verdict and allows changing it 103ms
 ✓ test/feedback.test.ts > FB-02 invalid verdict > FB-02 rejects an invalid verdict 56ms
 ✓ test/feedback.test.ts > FB-03 ownership > FB-03 hides an event from another user 64ms
 ✓ test/feedback.test.ts > FB-04 persistence > FB-04 keeps feedback after monitor webhook changes 55ms
 ✓ test/feedback.test.ts > FB-05 and FB-06 web > FB-05 shows the current verdict on the monitor page 89ms
 ✓ test/feedback.test.ts > FB-05 and FB-06 web > FB-06 shows feedback counts on the monitor page 77ms

 Test Files  1 passed (1)
      Tests  6 passed (6)
   Start at  20:39:19
   Duration  13.19s (transform 4.56s, setup 7.94s, import 183ms, tests 448ms, environment 0ms)
```

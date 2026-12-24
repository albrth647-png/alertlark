# phase1-monitors proofs

**HEAD**: 58c29fa
**Tree**: clean
**Shell**: /usr/bin/bash -o pipefail
**Result**: 15 pass, 0 fail

| Check | Proof | Result |
| --- | --- | --- |
| MON-01 | `run monitors` | pass |
| MON-02 | `run monitors` | pass |
| MON-03 | `run monitors` | pass |
| MON-04 | `run monitors` | pass |
| MON-05 | `run monitors` | pass |
| MON-06 | `run monitors` | pass |
| MON-07 | `run monitors` | pass |
| MON-08 | `run monitors` | pass |
| MON-09 | `run monitors` | pass |
| MON-10 | `run monitors` | pass |
| MON-11 | `run monitors` | pass |
| Build | `npm run typecheck` | pass |
| Build | `npm run lint` | pass |
| Build | `npm run format:check` | pass |
| Build | `npm test` | pass |

## Output

`Run monitors` - exit 0

```
 ✓ test/monitors.test.ts > MON-04 plan limits > blocks a third active monitor on the free plan and keeps the first two 54ms
 ✓ test/monitors.test.ts > MON-05 pause and resume > paused monitors do not count toward the plan limit and resume respects it 146ms
 ✓ test/monitors.test.ts > MON-06 edit and baseline reset > updates fields without changing baseline when URL and selector stay the same 45ms
 ✓ test/monitors.test.ts > MON-06 edit and baseline reset > leaves a monitor unchanged when an update is invalid 41ms
 ✓ test/monitors.test.ts > MON-06 edit and baseline reset > resets baseline and health when the URL changes 52ms
 ✓ test/monitors.test.ts > MON-06 edit and baseline reset > resets baseline and health when the CSS selector changes 45ms
 ✓ test/monitors.test.ts > MON-07 delete cascade > deletes the monitor and all dependent rows 83ms
 ✓ test/monitors.test.ts > MON-08 data isolation > blocks every monitor action for another user 81ms
 ✓ test/monitors.test.ts > MON-10 monitor forms > prefills the edit form and shows monitor actions 45ms
 ✓ test/monitors.test.ts > MON-11 webhook secret handling > never exposes the webhook secret in pages or logs 73ms

 Test Files  1 passed (1)
      Tests  17 passed (17)
   Start at  13:19:53
   Duration  11.82s (transform 3.36s, setup 5.94s, import 260ms, tests 1.05s, environment 0ms)
```

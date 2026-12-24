# phase1-checker proofs

**HEAD**: eb15eff
**Tree**: clean
**Shell**: /usr/bin/bash -o pipefail
**Result**: 19 pass, 0 fail

| Check | Proof | Result |
| --- | --- | --- |
| CHECK-01 | `run checker` | pass |
| CHECK-02 | `run checker` | pass |
| CHECK-03 | `run checker` | pass |
| CHECK-15 | `run checker` | pass |
| CHECK-04 | `run checker` | pass |
| CHECK-05 | `run checker` | pass |
| CHECK-06 | `run checker` | pass |
| CHECK-07 | `run checker` | pass |
| CHECK-08 | `run checker` | pass |
| CHECK-09 | `run checker` | pass |
| CHECK-10 | `run checker` | pass |
| CHECK-11 | `run checker` | pass |
| CHECK-12 | `run checker` | pass |
| CHECK-13 | `run checker` | pass |
| CHECK-16 | `run checker` | pass |
| Build | `npm run typecheck` | pass |
| Build | `npm run lint` | pass |
| Build | `npm run format:check` | pass |
| Build | `npm test` | pass |

## Output

`Run checker` - exit 0

```
 ✓ test/checker.test.ts > CHECK-07 transient > CHECK-07 marks the candidate transient when the re-check matches the baseline 389ms
 ✓ test/checker.test.ts > CHECK-08 superseded > CHECK-08 supersedes the old candidate and creates a new pending one 318ms
 ✓ test/checker.test.ts > CHECK-09 expired > CHECK-09 expires a candidate after three failed verifications 611ms
 ✓ test/checker.test.ts > CHECK-10 structural failure > CHECK-10 degrades immediately and does not create a baseline or candidate 289ms
 ✓ test/checker.test.ts > CHECK-11 network failure > CHECK-11 degrades after two consecutive network failures 397ms
 ✓ test/checker.test.ts > CHECK-12 recovery > CHECK-12 emits monitor.recovered when a degraded monitor succeeds 444ms
 ✓ test/checker.test.ts > CHECK-13 no duplicate degraded > CHECK-13 does not emit a second monitor.degraded for the same degraded period 387ms
 ✓ test/checker.test.ts > CHECK-15 daily stats > CHECK-15 upserts daily stats for each check 212ms
 ✓ test/checker.test.ts > CHECK-01 batch continues > CHECK-01 processes remaining monitors when one throws 212ms
 ✓ test/checker.test.ts > CHECK-16 webhook signature > CHECK-16 signs the webhook with HMAC-SHA256 over timestamp.body 295ms

 Test Files  1 passed (1)
      Tests  14 passed (14)
   Start at  14:54:56
   Duration  27.58s (transform 7.40s, setup 11.91s, import 487ms, tests 4.81s, environment 1ms)
```

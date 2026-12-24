# phase1-api proofs

**HEAD**: c3bb8df
**Tree**: clean
**Shell**: /usr/bin/bash -o pipefail
**Result**: 16 pass, 0 fail

| Check | Proof | Result |
| --- | --- | --- |
| API-01 | `run api` | pass |
| API-02 | `run api` | pass |
| API-03 | `run api` | pass |
| API-04 | `run api` | pass |
| API-05 | `run api` | pass |
| API-06 | `run api` | pass |
| API-07 | `run api` | pass |
| API-08 | `run api` | pass |
| API-09 | `run api` | pass |
| API-10 | `run api` | pass |
| API-11 | `run api` | pass |
| API-12 | `run api` | pass |
| Build | `npm run typecheck` | pass |
| Build | `npm run lint` | pass |
| Build | `npm run format:check` | pass |
| Build | `npm test` | pass |

## Output

`Run api` - exit 0

```
 ✓ test/api.test.ts > API-01 to API-07 API keys > API-03 authenticates a valid key and updates last_used_at 65ms
 ✓ test/api.test.ts > API-01 to API-07 API keys > API-04 uses the error envelope for failures 34ms
 ✓ test/api.test.ts > API-01 to API-07 API keys > API-05 lists keys without plaintext 58ms
 ✓ test/api.test.ts > API-01 to API-07 API keys > API-06 revokes an owned key and API-02 makes it unusable 101ms
 ✓ test/api.test.ts > API-01 to API-07 API keys > API-07 returns 404 when revoking another user key 63ms
 ✓ test/api.test.ts > API-08 to API-11 monitors > API-09 creates and API-08 lists monitors through the API 103ms
 ✓ test/api.test.ts > API-08 to API-11 monitors > API-10 reads, updates, pauses, resumes and deletes a monitor 206ms
 ✓ test/api.test.ts > API-08 to API-11 monitors > API-09 rejects invalid monitor data 62ms
 ✓ test/api.test.ts > API-08 to API-11 monitors > API-11 returns 404 for missing or foreign monitors 166ms
 ✓ test/api.test.ts > API-12 events > lists events scoped to the authenticated user 206ms

 Test Files  1 passed (1)
      Tests  12 passed (12)
   Start at  13:50:44
   Duration  14.41s (transform 4.20s, setup 7.17s, import 293ms, tests 1.25s, environment 0ms)
```

# phase1-auth proofs

**HEAD**: 7c5d685
**Tree**: clean
**Shell**: /usr/bin/bash -o pipefail
**Result**: 18 pass, 0 fail

| Check | Proof | Result |
| --- | --- | --- |
| AUTH-01 | `run auth` | pass |
| AUTH-02 | `run auth` | pass |
| AUTH-03 | `run auth` | pass |
| AUTH-04 | `run auth` | pass |
| AUTH-05 | `run auth` | pass |
| AUTH-06 | `run auth` | pass |
| AUTH-07 | `run auth` | pass |
| AUTH-08 | `run auth` | pass |
| AUTH-09 | `run auth` | pass |
| AUTH-10 | `run auth` | pass |
| AUTH-11 | `run auth` | pass |
| AUTH-12 | `run auth` | pass |
| AUTH-13 | `run auth` | pass |
| AUTH-14 | `run auth` | pass |
| Build | `npm run typecheck` | pass |
| Build | `npm run lint` | pass |
| Build | `npm run format:check` | pass |
| Build | `npm test` | pass |

## Output

`Run auth` - exit 0

```

 ✓ test/auth.test.ts > auth sign-in > AUTH-08 blocks every login when BETA_MODE is true and the allowlist is empty 64ms
 ✓ test/auth.test.ts > auth sign-in > AUTH-11 redirects /app for unknown, expired and revoked session cookies 51ms
stdout | test/auth.test.ts > auth sign-in > AUTH-10 logs out by revoking the session, clearing the cookie and redirecting to /
{"ts":"2026-12-24T12:29:14.721Z","level":"info","event":"auth.login","user_id":"usr_84fdc46c-5f88-4fef-ad39-18fe5c89e92f"}

 ✓ test/auth.test.ts > auth sign-in > AUTH-12 updates an existing GitHub user on repeat sign-in without duplicating it 64ms
 ✓ test/auth.test.ts > auth sign-in > AUTH-10 logs out by revoking the session, clearing the cookie and redirecting to / 46ms
 ✓ test/auth.test.ts > auth sign-in > AUTH-14 links the landing Start with GitHub control to /auth/github 30ms
 ✓ test/auth.test.ts > auth sign-in > AUTH-13 stores session tokens hashed and keeps tokens, codes, cookies and emails out of logs 50ms

 Test Files  1 passed (1)
      Tests  18 passed (18)
   Start at  12:29:01
   Duration  13.11s (transform 4.08s, setup 7.23s, import 350ms, tests 834ms, environment 0ms)
```

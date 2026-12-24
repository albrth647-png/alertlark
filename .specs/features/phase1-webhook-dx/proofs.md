# phase1-webhook-dx proofs

**HEAD**: a1b4a64
**Tree**: clean
**Shell**: /usr/bin/bash -o pipefail
**Result**: 8 pass, 0 fail

| Check | Proof | Result |
| --- | --- | --- |
| FR-4 | `run webhook-dx` | pass |
| FR-5 | `run webhook-dx` | pass |
| FR-6 | `run webhook-dx` | pass |
| FR-16 | `run webhook-dx` | pass |
| Build | `npm run typecheck` | pass |
| Build | `npm run lint` | pass |
| Build | `npm run format:check` | pass |
| Build | `npm test` | pass |

## Output

`Run webhook-dx` - exit 0

```
 ✓ test/webhook-dx.test.ts > FR-5 webhook payload contract > FR-5 health webhook data includes reason, error_code, since and last_success_at 145ms
 ✓ test/webhook-dx.test.ts > FR-5 webhook DX API > FR-5 test webhook sends a webhook.test event, logs a test delivery and signs it 137ms
 ✓ test/webhook-dx.test.ts > FR-5 webhook DX API > FR-5 replay keeps the same event_id, logs a replay delivery and increments replay_count 336ms
 ✓ test/webhook-dx.test.ts > FR-5 webhook DX API > FR-5 rotation signs with current and previous secrets during the 24h grace window 205ms
 ✓ test/webhook-dx.test.ts > FR-5 webhook DX API > FR-5 deliveries API lists the monitor delivery log and enforces ownership 190ms
 ✓ test/webhook-dx.test.ts > FR-5 webhook DX API > FR-5 API replays through the monitor-scoped endpoint and rebaselines through the API 373ms
 ✓ test/webhook-dx.test.ts > FR-6 dashboard and web actions > FR-6 dashboard shows pending candidates, overdue warning, events, deliveries and actions 375ms
 ✓ test/webhook-dx.test.ts > FR-6 dashboard and web actions > FR-6 monitor detail shows pending candidate, last diff, events, deliveries and action forms 187ms
 ✓ test/webhook-dx.test.ts > FR-6 dashboard and web actions > FR-6 web actions rebaseline, test, rotate and replay work for the owner 309ms
 ✓ test/webhook-dx.test.ts > FR-6 dashboard and web actions > FR-6 another user cannot run web actions on a monitor they do not own 91ms

 Test Files  1 passed (1)
      Tests  16 passed (16)
   Start at  18:16:47
   Duration  16.80s (transform 4.45s, setup 7.42s, import 313ms, tests 3.45s, environment 0ms)
```

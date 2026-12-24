# Phase 2 Noise Guard Specification

**Approved**: 2026-12-24 - user: "dale empezar la fase 2 por que yo voy a terminar la fase 0 cuando ya tebga algo vendible para ofrecer, carga las skills y trabajar bien, ojo no agas todo de golpe divide el trabajo okey"

## Problem Statement

Monitors already detect verified changes, but irrelevant lines still create noise. Users need per-monitor rules that remove known noise before hashing, a preview of the filtered text, and a way to turn one observed change into a rule without creating a false alert.

## Goals

- [ ] A signed-in user creates, lists, edits, and deletes Noise Guard rules for a monitor they own.
- [ ] Rules are validated before storage, including anti-ReDoS checks for regular expressions.
- [ ] Applying rules changes the filtered text, hash and diff without changing the stored raw text.
- [ ] Creating, editing, deleting or ignoring a change recalculates the baseline without emitting `change.detected`.
- [ ] Every criterion below is proven by a test named after its requirement ID.

## Out of Scope

| Feature | Reason |
| --- | --- |
| Feedback `useful`/`noise` on events | Next slice (`phase2-feedback`). |
| Evidence Reports | Next slice (`phase2-evidence`). |
| Billing, plans enforcement beyond existing limits, retention purge | Next slice (`phase2-billing`). |
| Playbooks and landing updates | Next slice (`phase2-playbooks`). |

---

## Must never

| # | Must never | Criterion |
| --- | --- | --- |
| N1 | A user reads or changes another user's rules. | NG-03 |
| N2 | An invalid, too long, duplicate or dangerous rule is stored. | NG-04, NG-05, NG-06, NG-07 |
| N3 | A monitor stores more than 20 active rules. | NG-06 |
| N4 | A rule change creates an event, candidate or webhook. | NG-09 |
| N5 | A rule that fails at runtime stops the monitor check. | NG-11 |

## External behavior

None - this slice uses no third-party service; it reads and writes D1 only.

## Assumptions & Open Questions

| Assumption / decision | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Literal rules are case-sensitive substring matches on a line | `ignore_line_contains` removes a line when it contains the literal text | Matches the PRD wording and keeps behavior predictable | y - delegated |
| Regex rules are applied line by line | A line is removed when the regex matches anywhere in that line | Simple and bounded by the 200 KB extraction limit | y - delegated |
| Recalculation uses the raw text of the current baseline | No fetch is performed when a rule changes | Matches `blueprint/SCHEMA.md` invariant for noise rules | y - delegated |
| A pending candidate is marked `superseded` when rules change | The baseline moves and the old candidate no longer matches | Prevents stale verification after the baseline changes | y - delegated |

**Open questions:** none - defaults follow `blueprint/PRD.md` FR-17 and `blueprint/SCHEMA.md`.

## Answers

- Q1 Scope and defaults: "dale empezar la fase 2 ... divide el trabajo okey" - criteria NG-01..NG-16 / Assumptions

## User Stories

### P1: Manage Noise Guard rules ⭐ MVP

**User Story**: As a signed-in user, I want to manage per-monitor noise rules so that recurring irrelevant lines do not create alerts.

**Why P1**: Noise Guard is the first Phase 2 differentiator and is required before Evidence Reports show suppressed noise.

**Acceptance Criteria**:

1. **NG-01** WHEN an authenticated user requests the rules for a monitor they own THEN the system SHALL return only that monitor's rules ordered by `created_at` ascending, and SHALL NOT include another user's rules.
2. **NG-02** WHEN an authenticated user creates a rule with a valid `type` and `pattern` for a monitor they own THEN the system SHALL insert an active rule with `created_by_user_id`, `created_at` and `updated_at`, and SHALL return the created rule.
3. **NG-03** IF an authenticated user requests, creates, updates or deletes a rule for a monitor they do not own THEN the system SHALL return status 404 and SHALL leave all rules unchanged.
4. **NG-04** IF `type` is not `ignore_line_contains` or `ignore_regex`, or `pattern` is empty or exceeds 500 characters for a literal or 200 characters for a regex THEN the system SHALL return status 400 and SHALL NOT store the rule.
5. **NG-05** IF `type` is `ignore_regex` and `pattern` is not a valid regular expression or contains a nested quantifier or backreference THEN the system SHALL return status 400 with code `pattern_too_complex` and SHALL NOT store the rule.
6. **NG-06** IF the monitor already has 20 active rules and the request would create another active rule THEN the system SHALL return status 400 with code `rule_limit` and SHALL NOT store the rule.
7. **NG-07** IF an active rule with the same `monitor_id`, `type` and `pattern` already exists THEN the system SHALL return status 400 with code `invalid_rule` and SHALL NOT create a duplicate.
8. **NG-08** WHEN an authenticated user updates a rule's `pattern` or `active` state with valid values THEN the system SHALL update `pattern`, `active` and `updated_at`, and SHALL apply validation and limits as on creation.
9. **NG-09** WHEN a rule is created, updated or deleted and the set of active rules changes THEN the system SHALL create a new `baseline` snapshot with reason `noise_rule` using the raw text of the current baseline, update `monitors.last_hash`, `monitors.baseline_snapshot_id` and `monitors.updated_at`, mark any pending `change_candidate` for that monitor as `superseded`, and SHALL NOT create an event, candidate or webhook.
10. **NG-10** WHEN rules are applied to extracted text THEN the system SHALL remove matching lines before calculating the filtered hash and diff, and SHALL leave the raw text unchanged.
11. **NG-11** IF a rule throws while being applied THEN the system SHALL skip that rule, record a structured error without PII, and continue applying the remaining rules.
12. **NG-12** WHEN an authenticated user requests a preview with text and rules THEN the system SHALL return the filtered text and the number of removed lines without storing data.
13. **NG-13** WHEN an authenticated user chooses "Ignore this change" with selected text for a monitor they own THEN the system SHALL create an active `ignore_line_contains` rule with that text and SHALL recalculate the baseline according to NG-09 without creating `change.detected`.
14. **NG-14** WHEN a check applies at least one rule that removes at least one line THEN the system SHALL increment `monitor_daily_stats.checks_noise_filtered` by the number of removed lines.

### P2: Rule management from the dashboard

**User Story**: As a signed-in user, I want to manage noise rules in `/app` so that I do not need the API.

**Why P2**: Dashboard support makes the feature usable in the closed beta.

**Acceptance Criteria**:

1. **NG-15** WHEN an authenticated user opens a monitor detail page THEN the system SHALL show active and inactive rules, a form to add a rule, controls to edit or delete each rule, and a preview area.
2. **NG-16** WHEN an authenticated user submits the add-rule form with valid data THEN the system SHALL create the rule and show the updated rule list; WHEN the data is invalid THEN the system SHALL show the validation error and leave the rules unchanged.

**Independent Test**: Sign in, open a monitor, add a literal rule, preview filtered text, delete the rule, and confirm the baseline hash changes without a `change.detected` event.

---

**Run noise-guard**: `npx vitest run test/noise-guard.test.ts --reporter=verbose 2>&1`
**Build**: `npm run typecheck; npm run lint; npm run format:check; npm test`

## Differences from the source

No binding source; no differences.

## Sources

- `blueprint/PRD.md` FR-17 (Noise Guard, preview, ignore this change, feedback metrics).
- `blueprint/SCHEMA.md` `monitor_rules`, snapshots, candidates, stats.
- `blueprint/SECURITY.md` rule limits and ReDoS mitigation.
- `blueprint/ARCHITECTURE.md` checker flow and baseline recalculation.
- `blueprint/MODULES.md` `monitors` and `checker` interfaces.

# Phase 2 Noise Guard Design

**Spec**: `.specs/features/phase2-noise-guard/spec.md`
**Status**: Draft
**Reviewed**: not run - single-agent environment; self-reviewed against existing code before tasks

---

## Architecture Overview

Noise Guard adds per-monitor rules. Rules are stored in `monitor_rules`. The checker applies active rules after HTML normalization and before hashing/diffing. Rule changes recalculate the baseline from the raw text already stored in the current baseline snapshot, so no fetch is needed. A pending candidate is marked `superseded` when the baseline moves.

```mermaid
flowchart TD
    A[User creates or edits rule] --> B[monitors/rules service]
    B --> C[shared rule validation]
    B --> D[checker.recalculateBaseline]
    D --> E[snapshots new baseline]
    D --> F[monitors updated]
    G[Checker scheduled run] --> H[fetchPage normalized text]
    H --> I[applyNoiseRules]
    I --> J[hash and diff filtered text]
```

---

## Code Reuse Analysis

### Existing Components to Leverage

| Component | Location | How to Use |
| --- | --- | --- |
| Monitor service | `src/modules/monitors/service.ts` | Reuse ownership checks and `getMonitor` |
| Checker | `src/modules/checker/index.ts` | Add `recalculateBaseline` and apply rules in `checkMonitor` |
| Diff | `src/modules/checker/diff.ts` | Unchanged; receives filtered text |
| Shared validation | `src/modules/shared/validation.ts` | Add rule validators |
| Shared errors | `src/modules/shared/errors.ts` | Reuse `DomainError` |
| Web monitor handlers | `src/modules/web/monitors.ts` | Add forms and actions |
| API monitor handlers | `src/modules/api/monitors.ts` | Add rule endpoints |

---

## Components

### shared/rule-validation

- **Purpose**: Validate rule type, length and regex safety.
- **Location**: `src/modules/shared/validation.ts`
- **Interfaces**: `validateRuleType`, `validateRulePattern`, `isDangerousRegex`
- **Dependencies**: none
- **Reuses**: existing `DomainError` callers

### monitors/rules

- **Purpose**: CRUD for `monitor_rules`, ownership checks, limits and recalculation triggers.
- **Location**: `src/modules/monitors/rules.ts`
- **Interfaces**: `listRules`, `createRule`, `updateRule`, `deleteRule`, `previewRules`, `ignoreChange`
- **Dependencies**: D1, `checker.recalculateBaseline`
- **Reuses**: monitor service ownership pattern

### checker/noise

- **Purpose**: Apply active rules to normalized text.
- **Location**: `src/modules/checker/noise.ts`
- **Interfaces**: `applyNoiseRules(text, rules)`, `previewNoiseRules(text, rules)`
- **Dependencies**: none
- **Reuses**: none

### checker.recalculateBaseline

- **Purpose**: Create a new baseline snapshot from raw baseline text without fetching.
- **Location**: `src/modules/checker/index.ts`
- **Interfaces**: `recalculateBaseline(db, userId, monitorId, reason, now)`
- **Dependencies**: D1, rules service
- **Reuses**: snapshot insert pattern from `confirmChange`

---

## Data Models

### RuleRow

```typescript
interface RuleRow {
  id: string;
  monitor_id: string;
  type: 'ignore_line_contains' | 'ignore_regex';
  pattern: string;
  active: number;
  created_from_event_id: string | null;
  created_by_user_id: string;
  created_at: number;
  updated_at: number;
}
```

---

## Must never

| # | Mechanism |
| --- | --- |
| N1 | Every rule query joins or filters by `monitor_id` and verifies `monitors.user_id = ?` first. |
| N2 | Validation runs before insert/update; unique active tuple and max 20 active rules are enforced in SQL. |
| N3 | The same SQL limit used for monitor creation: active rule count must be `< 20`. |
| N4 | Recalculation only inserts a `baseline` snapshot and updates monitor fields; no event or candidate insert. |
| N5 | Rule application is wrapped per rule; a thrown error is logged and skipped. |

---

## Risks & Concerns

| Concern | Location | Impact | Mitigation |
| --- | --- | --- | --- |
| Regex evaluation can still be slow | `src/modules/checker/noise.ts` | CPU budget on Workers | Max 200 chars, anti-ReDoS validation, 200 KB text cap |
| Baseline recalculation can race with a scheduled check | `src/modules/checker/index.ts` | Stale snapshot | Conditional SQL updates and idempotent operations |
| Pending candidate handling during recalculation | `src/modules/checker/index.ts` | Stale verification | Mark pending candidates `superseded` |

---

## Tech Decisions

| Decision | Choice | Rationale |
| --- | --- | --- |
| Rule application order | All active rules in `created_at` order | Predictable and easy to test |
| Recalculation source | `raw_content` of current baseline | Matches schema invariant and avoids fetch |
| Preview scope | Preview accepts text and optional rules | Allows UI preview before saving |

> **Project-level decisions:** none new; follows `blueprint/PRD.md` FR-17.

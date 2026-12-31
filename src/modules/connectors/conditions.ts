// F7 — Motor de umbrales/condiciones por adaptador.
//
// Evaluates a set of conditions (thresholds, comparisons, presence, regex)
// against the data extracted by a connector adapter. Used to decide whether
// a monitored change is "triggered" (worthy of an alert) beyond a plain
// content hash diff. Pure, synchronous, no I/O. ReDoS-safe regex.
//
// Limits (documented):
//   - Max 64 conditions per set.
//   - Max condition set nesting: flat list only (no nested groups) in v1.
//   - Regex patterns <= 256 chars; input <= 10_000 chars; nested quantifiers
//     are rejected to avoid catastrophic backtracking.
//   - Numeric comparisons require finite numbers; non-numeric operands make
//     the condition non-matching (never throw).
//   - Field paths support dot notation and array indexing: "items[0].price".

export type ConditionOperator =
  | 'eq'
  | 'ne'
  | 'gt'
  | 'gte'
  | 'lt'
  | 'lte'
  | 'contains'
  | 'not_contains'
  | 'regex'
  | 'not_regex'
  | 'is_empty'
  | 'not_empty'
  | 'changed';

export interface Condition {
  /** JSON path into the extracted data. Omitted => whole value. */
  field?: string;
  op: ConditionOperator;
  /** Threshold / comparison value. */
  value?: unknown;
  /** Case sensitivity for string ops. Default false (case-insensitive). */
  caseSensitive?: boolean;
}

export interface ConditionSet {
  /** 'all' = every condition must match; 'any' = at least one. */
  mode: 'all' | 'any';
  conditions: Condition[];
}

export interface ConditionResult {
  index: number;
  condition: Condition;
  matched: boolean;
  actual?: unknown;
  error?: string;
}

export interface EvaluationResult {
  triggered: boolean;
  matchedCount: number;
  totalCount: number;
  results: ConditionResult[];
}

const MAX_CONDITIONS = 64;
const MAX_REGEX_PATTERN = 256;
const MAX_INPUT_CHARS = 10_000;

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function toNumber(v: unknown): number | null {
  if (isFiniteNumber(v)) return v;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

function toString(v: unknown): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'string') return v;
  try {
    return JSON.stringify(v);
  } catch {
    return String(v);
  }
}

function isEmpty(v: unknown): boolean {
  if (v === null || v === undefined) return true;
  if (typeof v === 'string') return v.trim() === '';
  if (Array.isArray(v)) return v.length === 0;
  if (typeof v === 'object') return Object.keys(v as object).length === 0;
  return false;
}

// Safe field access with dot + array indexing.
export function getField(data: unknown, path?: string): unknown {
  if (!path || path.trim() === '') return data;
  const tokens = path
    .replace(/\[(\d+)\]/g, '.$1')
    .split('.')
    .map((t) => t.trim())
    .filter((t) => t !== '');
  let cur: unknown = data;
  for (const tok of tokens) {
    if (cur === null || cur === undefined) return undefined;
    if (Array.isArray(cur)) {
      const idx = Number(tok);
      if (!Number.isInteger(idx) || idx < 0 || idx >= cur.length) return undefined;
      cur = cur[idx];
    } else if (typeof cur === 'object') {
      cur = (cur as Record<string, unknown>)[tok];
    } else {
      return undefined;
    }
  }
  return cur;
}

function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== typeof b) return false;
  if (a === null || b === null) return false;
  if (typeof a !== 'object') return false;
  try {
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return false;
  }
}

function isReDoSSafe(pattern: string): boolean {
  if (pattern.length > MAX_REGEX_PATTERN) return false;
  // Reject nested quantifiers: ( ... +/* ) +/*  and similar catastrophic patterns.
  if (/\([^)]*[+*][^)]*\)[+*?]/.test(pattern)) return false;
  // Reject alternation groups that are quantified (any quantifier).
  if (/\([^)]*\|[^)]*\)[+*?]/.test(pattern)) return false;
  // Reject nested groups that contain a quantifier and are themselves quantified.
  if (/\([^()]*\([^()]*[+*][^()]*\)[^()]*\)[+*?]/.test(pattern)) return false;
  // Reject extremely long repetition counts.
  if (/\{[0-9]{4,}\}/.test(pattern)) return false;
  return true;
}

function safeRegexTest(pattern: string, flags: string, input: string): boolean {
  if (!isReDoSSafe(pattern)) return false;
  const text = input.length > MAX_INPUT_CHARS ? input.slice(0, MAX_INPUT_CHARS) : input;
  let re: RegExp;
  try {
    re = new RegExp(pattern, flags);
  } catch {
    return false;
  }
  // Guard against lastIndex state by using a fresh exec with timeout-ish bound:
  // JS has no native timeout; rely on ReDoS safety check + input cap.
  try {
    return re.test(text);
  } catch {
    return false;
  }
}

function evalOne(
  cond: Condition,
  data: unknown,
  baseline: unknown,
): { matched: boolean; actual: unknown; error?: string } {
  const actual = getField(data, cond.field);
  const cs = cond.caseSensitive === true;
  switch (cond.op) {
    case 'eq': {
      const a = actual;
      const b = cond.value;
      const an = toNumber(a);
      const bn = toNumber(b);
      if (an !== null && bn !== null) return { matched: an === bn, actual };
      return { matched: String(a) === String(b), actual };
    }
    case 'ne': {
      const a = actual;
      const b = cond.value;
      const an = toNumber(a);
      const bn = toNumber(b);
      if (an !== null && bn !== null) return { matched: an !== bn, actual };
      return { matched: String(a) !== String(b), actual };
    }
    case 'gt': {
      const a = toNumber(actual);
      const b = toNumber(cond.value);
      if (a === null || b === null) return { matched: false, actual, error: 'non_numeric' };
      return { matched: a > b, actual };
    }
    case 'gte': {
      const a = toNumber(actual);
      const b = toNumber(cond.value);
      if (a === null || b === null) return { matched: false, actual, error: 'non_numeric' };
      return { matched: a >= b, actual };
    }
    case 'lt': {
      const a = toNumber(actual);
      const b = toNumber(cond.value);
      if (a === null || b === null) return { matched: false, actual, error: 'non_numeric' };
      return { matched: a < b, actual };
    }
    case 'lte': {
      const a = toNumber(actual);
      const b = toNumber(cond.value);
      if (a === null || b === null) return { matched: false, actual, error: 'non_numeric' };
      return { matched: a <= b, actual };
    }
    case 'contains': {
      const hay = toString(actual);
      const needle = toString(cond.value);
      if (cs) return { matched: hay.includes(needle), actual };
      return { matched: hay.toLowerCase().includes(needle.toLowerCase()), actual };
    }
    case 'not_contains': {
      const hay = toString(actual);
      const needle = toString(cond.value);
      if (cs) return { matched: !hay.includes(needle), actual };
      return { matched: !hay.toLowerCase().includes(needle.toLowerCase()), actual };
    }
    case 'regex': {
      const pattern = toString(cond.value);
      const flags = cs ? '' : 'i';
      const input = toString(actual);
      return { matched: safeRegexTest(pattern, flags, input), actual };
    }
    case 'not_regex': {
      const pattern = toString(cond.value);
      const flags = cs ? '' : 'i';
      const input = toString(actual);
      return { matched: !safeRegexTest(pattern, flags, input), actual };
    }
    case 'is_empty':
      return { matched: isEmpty(actual), actual };
    case 'not_empty':
      return { matched: !isEmpty(actual), actual };
    case 'changed': {
      const baseActual = getField(baseline, cond.field);
      return { matched: !deepEqual(actual, baseActual), actual };
    }
    default:
      return { matched: false, actual, error: 'unknown_operator' };
  }
}

/** Normalize raw extracted content into a data object for condition evaluation. */
export function normalizeData(content: string): unknown {
  const trimmed = content.trim();
  if (trimmed === '') return { text: '' };
  try {
    const parsed = JSON.parse(trimmed);
    if (typeof parsed === 'object' && parsed !== null) return parsed;
    return { value: parsed, text: trimmed };
  } catch {
    return { text: trimmed };
  }
}

export function evaluateConditions(
  set: ConditionSet,
  data: unknown,
  baseline?: unknown,
): EvaluationResult {
  if (!set || !Array.isArray(set.conditions)) {
    return { triggered: false, matchedCount: 0, totalCount: 0, results: [] };
  }
  const conditions = set.conditions.slice(0, MAX_CONDITIONS);
  const results: ConditionResult[] = conditions.map((c, i) => {
    const r = evalOne(c, data, baseline);
    return { index: i, condition: c, matched: r.matched, actual: r.actual, error: r.error };
  });
  const matchedCount = results.filter((r) => r.matched).length;
  const totalCount = results.length;
  const triggered =
    totalCount === 0 ? false : set.mode === 'any' ? matchedCount > 0 : matchedCount === totalCount;
  return { triggered, matchedCount, totalCount, results };
}

export function parseConditionSet(raw: unknown): ConditionSet | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const mode = obj.mode === 'any' ? 'any' : 'all';
  const conds = obj.conditions;
  if (!Array.isArray(conds)) return null;
  const conditions: Condition[] = [];
  for (const c of conds) {
    if (!c || typeof c !== 'object' || Array.isArray(c)) continue;
    const co = c as Record<string, unknown>;
    if (typeof co.op !== 'string') continue;
    const cond: Condition = { op: co.op as ConditionOperator };
    if (typeof co.field === 'string') cond.field = co.field;
    if (co.value !== undefined) cond.value = co.value;
    if (typeof co.caseSensitive === 'boolean') cond.caseSensitive = co.caseSensitive;
    conditions.push(cond);
  }
  if (conditions.length === 0) return null;
  return { mode, conditions: conditions.slice(0, MAX_CONDITIONS) };
}

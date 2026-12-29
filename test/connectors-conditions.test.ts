import { describe, expect, it } from 'vitest';
import {
  evaluateConditions,
  normalizeData,
  parseConditionSet,
  getField,
} from '../src/modules/connectors/conditions';

describe('connectors conditions (F7)', () => {
  it('F7-01 equality on JSON field', () => {
    const data = { count: 5 };
    const set = {
      mode: 'all' as const,
      conditions: [{ field: 'count', op: 'eq' as const, value: 5 }],
    };
    const r = evaluateConditions(set, data);
    expect(r.triggered).toBe(true);
    expect(r.matchedCount).toBe(1);
  });

  it('F7-02 numeric gt/lt', () => {
    const data = { price: 120 };
    const set = {
      mode: 'all' as const,
      conditions: [
        { field: 'price', op: 'gt' as const, value: 100 },
        { field: 'price', op: 'lt' as const, value: 200 },
      ],
    };
    expect(evaluateConditions(set, data).triggered).toBe(true);
    expect(
      evaluateConditions(
        { mode: 'all', conditions: [{ field: 'price', op: 'gt', value: 200 }] },
        data,
      ).triggered,
    ).toBe(false);
  });

  it('F7-03 contains case-insensitive', () => {
    const data = normalizeData('Hello World');
    const set = {
      mode: 'all' as const,
      conditions: [{ field: 'text', op: 'contains' as const, value: 'world' }],
    };
    expect(evaluateConditions(set, data).triggered).toBe(true);
  });

  it('F7-04 any mode', () => {
    const data = { a: 1, b: 2 };
    const set = {
      mode: 'any' as const,
      conditions: [
        { field: 'a', op: 'eq' as const, value: 9 },
        { field: 'b', op: 'eq' as const, value: 2 },
      ],
    };
    expect(evaluateConditions(set, data).triggered).toBe(true);
  });

  it('F7-05 all mode requires all', () => {
    const data = { a: 1, b: 2 };
    const set = {
      mode: 'all' as const,
      conditions: [
        { field: 'a', op: 'eq' as const, value: 1 },
        { field: 'b', op: 'eq' as const, value: 9 },
      ],
    };
    expect(evaluateConditions(set, data).triggered).toBe(false);
  });

  it('F7-06 changed vs baseline', () => {
    const data = { count: 10 };
    const base = { count: 5 };
    const set = { mode: 'all' as const, conditions: [{ field: 'count', op: 'changed' as const }] };
    expect(evaluateConditions(set, data, base).triggered).toBe(true);
    expect(evaluateConditions(set, data, data).triggered).toBe(false);
  });

  it('F7-07 regex with ReDoS protection', () => {
    const data = normalizeData('abc123');
    const set = {
      mode: 'all' as const,
      conditions: [{ field: 'text', op: 'regex' as const, value: '^abc\\d+$' }],
    };
    expect(evaluateConditions(set, data).triggered).toBe(true);
    // catastrophic pattern rejected => non-match
    const bad = {
      mode: 'all' as const,
      conditions: [{ field: 'text', op: 'regex' as const, value: '(a+)+$' }],
    };
    expect(evaluateConditions(bad, normalizeData('aaaaaaaaaaaaaaaaaaaa!')).triggered).toBe(false);
  });

  it('F7-08 empty/non-empty', () => {
    expect(
      evaluateConditions(
        { mode: 'all', conditions: [{ field: 'text', op: 'is_empty' }] },
        normalizeData(''),
      ).triggered,
    ).toBe(true);
    expect(
      evaluateConditions(
        { mode: 'all', conditions: [{ field: 'text', op: 'not_empty' }] },
        normalizeData('hi'),
      ).triggered,
    ).toBe(true);
  });

  it('F7-09 field path with array index', () => {
    const data = { items: [{ price: 5 }, { price: 9 }] };
    expect(getField(data, 'items[1].price')).toBe(9);
    const set = {
      mode: 'all' as const,
      conditions: [{ field: 'items[0].price', op: 'eq' as const, value: 5 }],
    };
    expect(evaluateConditions(set, data).triggered).toBe(true);
  });

  it('F7-10 parseConditionSet', () => {
    const raw = { mode: 'any', conditions: [{ field: 'x', op: 'gt', value: 1 }] };
    const parsed = parseConditionSet(raw);
    expect(parsed).not.toBeNull();
    expect(parsed!.mode).toBe('any');
    expect(parsed!.conditions.length).toBe(1);
    expect(parseConditionSet(null)).toBeNull();
    expect(parseConditionSet({ mode: 'all', conditions: [] })).toBeNull();
  });

  it('F7-11 non-numeric comparison does not throw', () => {
    const data = { v: 'abc' };
    const set = { mode: 'all' as const, conditions: [{ field: 'v', op: 'gt' as const, value: 5 }] };
    const r = evaluateConditions(set, data);
    expect(r.triggered).toBe(false);
    expect(r.results[0]?.error).toBe('non_numeric');
  });

  it('F7-12 empty condition set not triggered', () => {
    const set = { mode: 'all' as const, conditions: [] };
    expect(evaluateConditions(set, { x: 1 }).triggered).toBe(false);
  });
});

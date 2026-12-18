import { describe, it, expect } from 'vitest';
import { evaluateConditional } from './conditional';
import type { ConditionalRule } from './conditional';

describe('evaluateConditional', () => {
  it('returns true when rule is undefined', () => {
    expect(evaluateConditional(undefined, {})).toBe(true);
  });

  it('returns true for an empty and-group (always shown)', () => {
    const rule: ConditionalRule = { logic: 'and', filters: [] };
    expect(evaluateConditional(rule, {})).toBe(true);
  });

  // Empty-group semantics are asymmetric by logic — documents the contract before
  // Task 6's editor picks a default logic. (and/nor → true, or/not → false.)
  it('returns false for an empty or-group', () => {
    expect(evaluateConditional({ logic: 'or', filters: [] }, {})).toBe(false);
  });

  it('returns true for an empty nor-group', () => {
    expect(evaluateConditional({ logic: 'nor', filters: [] }, {})).toBe(true);
  });

  it('returns false for an empty not-group', () => {
    expect(evaluateConditional({ logic: 'not', filters: [] }, {})).toBe(false);
  });

  describe('string condition (eq)', () => {
    const rule: ConditionalRule = {
      logic: 'and',
      filters: [{ field: 'role', dataType: 'string', operator: 'eq', value: 'admin' }],
    };

    it('returns true when field matches', () => {
      expect(evaluateConditional(rule, { role: 'admin' })).toBe(true);
    });

    it('returns false when field does not match', () => {
      expect(evaluateConditional(rule, { role: 'user' })).toBe(false);
    });

    it('returns false when field is missing', () => {
      expect(evaluateConditional(rule, {})).toBe(false);
    });
  });

  describe('numeric condition (gte)', () => {
    const rule: ConditionalRule = {
      logic: 'and',
      filters: [{ field: 'age', dataType: 'numeric', operator: 'gte', value: 18 }],
    };

    it('returns true when age >= 18', () => {
      expect(evaluateConditional(rule, { age: 18 })).toBe(true);
      expect(evaluateConditional(rule, { age: 30 })).toBe(true);
    });

    it('returns false when age < 18', () => {
      expect(evaluateConditional(rule, { age: 17 })).toBe(false);
    });

    // Regression guard: at runtime RHF numeric inputs yield STRING values (e.g. "30").
    // data-filter compares a numeric condition only with a stored number, so
    // evaluateConditional reads the input as a number first — lock that in.
    it('matches a numeric condition when the form value is a string (real RHF output)', () => {
      expect(evaluateConditional(rule, { age: '30' } as never)).toBe(true);
      expect(evaluateConditional(rule, { age: '10' } as never)).toBe(false);
    });
  });

  // A cleared Number input stores null, so it goes through data-filter's null/missing semantics.
  it('evaluates a cleared Number field (null) with null semantics', () => {
    const lt: ConditionalRule = {
      logic: 'and',
      filters: [{ field: 'amount', dataType: 'numeric', operator: 'lt', value: 100 }],
    };
    const isnull: ConditionalRule = {
      logic: 'and',
      filters: [{ field: 'amount', dataType: 'numeric', operator: 'isnull' }],
    };
    expect(evaluateConditional(lt, { amount: null })).toBe(false);
    expect(evaluateConditional(isnull, { amount: null })).toBe(true);
    expect(evaluateConditional(lt, { amount: '50' })).toBe(true);
  });

  it('text that is not a number matches nothing and does not throw; a cleared input counts as missing', () => {
    const lt: ConditionalRule = {
      logic: 'and',
      filters: [{ field: 'amount', dataType: 'numeric', operator: 'lt', value: 100 }],
    };
    const neq: ConditionalRule = { logic: 'and', filters: [{ ...lt.filters[0], operator: 'neq' } as never] };
    const isnull: ConditionalRule = { logic: 'and', filters: [{ field: 'amount', dataType: 'numeric', operator: 'isnull' }] };
    expect(evaluateConditional(lt, { amount: 'abc' })).toBe(false);
    expect(evaluateConditional(neq, { amount: 'abc' })).toBe(true);
    expect(evaluateConditional(lt, { amount: '' })).toBe(false);
    expect(evaluateConditional(isnull, { amount: '' })).toBe(true);
  });

  it('reads numeric inputs inside nested groups and leaves the caller\'s values untouched', () => {
    const rule: ConditionalRule = {
      logic: 'or',
      filters: [
        { logic: 'not', filters: [{ field: 'age', dataType: 'numeric', operator: 'lt', value: 18 }] },
        { field: 'name', dataType: 'string', operator: 'eq', value: '7' },
      ],
    } as never;
    const values = { age: '30', name: '7' };
    expect(evaluateConditional(rule, values)).toBe(true);
    expect(values).toEqual({ age: '30', name: '7' });
  });
});

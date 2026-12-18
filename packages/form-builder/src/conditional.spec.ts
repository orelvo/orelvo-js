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

// Form values are a flat record keyed by field key, and a field key may hold dots.
describe('evaluateConditional — a field key that contains a dot', () => {
  const eq = (field: string, value: string): ConditionalRule => ({
    logic: 'and',
    filters: [{ field, dataType: 'string', operator: 'eq', value }],
  });

  it('addresses the flat key exactly', () => {
    expect(evaluateConditional(eq('a.b', 'x'), { 'a.b': 'x' })).toBe(true);
    expect(evaluateConditional(eq('a.b', 'x'), { 'a.b': 'y' })).toBe(false);
    expect(evaluateConditional(eq('a.b', 'x'), {})).toBe(false);
  });

  it('works for a key with several dots, a trailing dot or two dots in a row', () => {
    expect(evaluateConditional(eq('billing.address.city', 'Taipei'), { 'billing.address.city': 'Taipei' })).toBe(true);
    expect(evaluateConditional(eq('a.', 'x'), { 'a.': 'x' })).toBe(true);
    expect(evaluateConditional(eq('a..b', 'x'), { 'a..b': 'x' })).toBe(true);
    // Not filled in yet: missing, not an error.
    expect(evaluateConditional(eq('a..b', 'x'), {})).toBe(false);
    expect(evaluateConditional({ logic: 'and', filters: [{ field: 'a.', dataType: 'string', operator: 'isnull' }] }, {})).toBe(true);
  });

  it('the flat key wins over a nested value of the same path', () => {
    const values = { 'a.b': 'flat', a: { b: 'nested' } };
    expect(evaluateConditional(eq('a.b', 'flat'), values)).toBe(true);
    expect(evaluateConditional(eq('a.b', 'nested'), values)).toBe(false);
  });

  it('still reads a nested value when there is no flat key of that name', () => {
    expect(evaluateConditional(eq('a.b', 'nested'), { a: { b: 'nested' } })).toBe(true);
  });

  it('converts a numeric input under a dotted key, and inside nested groups', () => {
    const rule: ConditionalRule = {
      logic: 'or',
      filters: [
        { logic: 'and', filters: [{ field: 'order.amount', dataType: 'numeric', operator: 'gte', value: 100 }] },
        { field: 'order.note', dataType: 'string', operator: 'eq', value: 'rush' },
      ],
    };
    const values = { 'order.amount': '150', 'order.note': '' };
    expect(evaluateConditional(rule, values)).toBe(true);
    expect(values).toEqual({ 'order.amount': '150', 'order.note': '' });
    expect(evaluateConditional(rule, { 'order.amount': '50', 'order.note': 'rush' })).toBe(true);
    expect(evaluateConditional(rule, { 'order.amount': '', 'order.note': 'slow' })).toBe(false);
  });

  it('does not collide with a value key that looks like an alias', () => {
    expect(evaluateConditional(eq('a.b', 'x'), { 'a.b': 'x', __field0: 'other', __field_0: 'other' })).toBe(true);
    expect(evaluateConditional(eq('__field0', 'other'), { 'a.b': 'x', __field0: 'other' })).toBe(true);
  });

  it('leaves the sub-conditions of an elemmatch alone: they are relative to the element', () => {
    const rule: ConditionalRule = {
      logic: 'and',
      filters: [
        {
          field: 'order.items',
          dataType: 'array',
          elementType: 'object',
          operator: 'elemmatch',
          filters: { logic: 'and', filters: [{ field: 'sku', dataType: 'string', operator: 'eq', value: 'x' }] },
        },
      ],
    };
    expect(evaluateConditional(rule, { 'order.items': [{ sku: 'x' }], sku: 'no' })).toBe(true);
    expect(evaluateConditional(rule, { 'order.items': [{ sku: 'y' }], sku: 'x' })).toBe(false);
  });
});

// The alias a dotted key travels under must not be a name the rule itself uses.
describe('evaluateConditional — an alias never collides with a field named in the rule', () => {
  const eq = (field: string, value: string) => ({ field, dataType: 'string', operator: 'eq', value }) as const;
  const and = (...filters: unknown[]): ConditionalRule => ({ logic: 'and', filters }) as never;

  it('a rule field spelled like an alias does not read the aliased value', () => {
    expect(evaluateConditional(and(eq('a.b', 'x'), eq('__field0', 'x')), { 'a.b': 'x' })).toBe(false);
    expect(evaluateConditional({ logic: 'or', filters: [eq('__field0', 'x')] } as never, { 'a.b': 'x' })).toBe(false);
  });

  it('isnull on a field spelled like an alias is true when that field is missing', () => {
    const isnull = { field: '__field0', dataType: 'string', operator: 'isnull' };
    expect(evaluateConditional(and(eq('a.b', 'x'), isnull), { 'a.b': 'x' })).toBe(true);
  });

  it('a path that starts like an alias does not read into the aliased value', () => {
    const values = { 'a.b': { z: 'x' } };
    const exists = { field: 'a.b', dataType: 'object', operator: 'exists' };
    expect(evaluateConditional(and(exists, eq('__field0.z', 'x')), values)).toBe(false);
    expect(evaluateConditional(and(exists, eq('__field_0.z', 'x'), eq('__field__0', 'x')), values)).toBe(false);
  });

  it('counts fields named in nested groups and inside elemmatch', () => {
    const nested = and(eq('a.b', 'x'), { logic: 'or', filters: [{ logic: 'not', filters: [eq('__field0', 'x')] }] });
    expect(evaluateConditional(nested, { 'a.b': 'x' })).toBe(true);
    const inElem = and(eq('a.b', 'x'), {
      field: 'items', dataType: 'array', elementType: 'object', operator: 'elemmatch',
      filters: { logic: 'and', filters: [eq('__field0', 'x')] },
    });
    expect(evaluateConditional(inElem, { 'a.b': 'x', items: [{ __field0: 'x' }] })).toBe(true);
    expect(evaluateConditional(inElem, { 'a.b': 'x', items: [{ other: 'x' }] })).toBe(false);
  });
});

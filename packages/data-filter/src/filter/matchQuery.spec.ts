import { describe, it, expect } from 'vitest';
import { typeTransfer, createMatchQuery, matchQuery } from './matchQuery';
import type { MatchQueryMetadata } from '../types';

describe('typeTransfer boolean coercion', () => {
  it('parses explicit false tokens to false', () => {
    expect(typeTransfer('false', 'boolean')).toBe(false);
    expect(typeTransfer('False', 'boolean')).toBe(false);
    expect(typeTransfer('FALSE', 'boolean')).toBe(false);
    expect(typeTransfer('0', 'boolean')).toBe(false);
    expect(typeTransfer('no', 'boolean')).toBe(false);
    expect(typeTransfer('off', 'boolean')).toBe(false);
  });

  it('keeps truthy tokens true', () => {
    expect(typeTransfer('true', 'boolean')).toBe(true);
    expect(typeTransfer('1', 'boolean')).toBe(true);
    expect(typeTransfer('yes', 'boolean')).toBe(true);
  });

  it('passes through actual booleans', () => {
    expect(typeTransfer(true, 'boolean')).toBe(true);
    expect(typeTransfer(false, 'boolean')).toBe(false);
  });
});

describe('createMatchQuery dataType validation', () => {
  it('throws on an unsupported dataType', () => {
    const bad = {
      field: 'a',
      dataType: 'mystery',
      operator: 'eq',
      value: 1,
    } as unknown as MatchQueryMetadata;
    expect(() => createMatchQuery({ a: 1 }, bad)).toThrow(/unsupported dataType/);
  });
});

// #318: coercion follows the legacy SQL dialect (`#>>` text, then cast by dataType).
describe('type coercion (#318)', () => {
  const m = (row: Record<string, unknown>, f: Record<string, unknown>) =>
    matchQuery(row as never, { logic: 'and', filters: [f as never] });

  describe('string only matches values stored as strings; neq is the complement of eq', () => {
    it.each([
      [{ n: 1 }, '1', false],
      [{ n: 1 }, '2', false],
      [{ n: true }, 'true', false],
      [{ n: '1' }, 1, true],
      [{ n: 'a' }, 'a', true],
    ])('%o eq %o → %s, neq → opposite', (row, value, expected) => {
      const f = { field: 'n', dataType: 'string', value };
      expect(m(row, { ...f, operator: 'eq' })).toBe(expected);
      expect(m(row, { ...f, operator: 'neq' })).toBe(!expected);
    });

    it('terms uses the same stored-string rule', () => {
      expect(m({ n: 1 }, { field: 'n', dataType: 'string', operator: 'terms', value: ['1', '2'] })).toBe(false);
      expect(m({ n: '1' }, { field: 'n', dataType: 'string', operator: 'terms', value: ['1', '2'] })).toBe(true);
    });

    it('ieq/ineq stay complements', () => {
      const f = { field: 'n', dataType: 'string', value: 'A' };
      expect(m({ n: 'a' }, { ...f, operator: 'ieq' })).toBe(true);
      expect(m({ n: 'a' }, { ...f, operator: 'ineq' })).toBe(false);
    });
  });

  it('numeric and boolean eq/neq are complements', () => {
    for (const [row, value] of [[{ n: '5' }, 5], [{ n: 5 }, '6']] as const) {
      const f = { field: 'n', dataType: 'numeric', value };
      expect(m(row, { ...f, operator: 'neq' })).toBe(!m(row, { ...f, operator: 'eq' }));
    }
    for (const [row, value] of [[{ b: 'yes' }, true], [{ b: 'off' }, true]] as const) {
      const f = { field: 'b', dataType: 'boolean', value };
      expect(m(row, { ...f, operator: 'neq' })).toBe(!m(row, { ...f, operator: 'eq' }));
    }
  });

  it('missing field: neq stays true, eq stays false (NULL semantics unchanged)', () => {
    const f = { field: 'dept', dataType: 'string', value: 'HR' };
    expect(m({}, { ...f, operator: 'neq' })).toBe(true);
    expect(m({}, { ...f, operator: 'eq' })).toBe(false);
  });

  describe('numeric compares only stored numbers; text never matches and never throws', () => {
    const cond = (operator: string) => ({ field: 'amount', dataType: 'numeric', operator, value: 100 });
    it.each(['', '   ', 'abc', '1a', '0x10', 'true', ' 42 ', '1e2', '-.5', '99.5', 'NaN', 'Infinity', true, new Date(0)])(
      'field %o: lt and eq are false, neq is true',
      (amount) => {
        expect(m({ amount }, cond('lt'))).toBe(false);
        expect(m({ amount }, cond('eq'))).toBe(false);
        expect(m({ amount }, cond('neq'))).toBe(true);
      },
    );
    it.each([[42, true], [99.5, true], [100, false], [-0.5, true]])('stored number %o lt 100 → %s', (amount, expected) => {
      expect(m({ amount }, cond('lt'))).toBe(expected);
    });
    it('a filter value that cannot be read as a number still throws', () => {
      expect(() => m({ amount: 1 }, { field: 'amount', dataType: 'numeric', operator: 'eq', value: '' })).toThrow(
        /to numeric/,
      );
    });
    it('isnull/isnotnull do not look at the type', () => {
      expect(m({ amount: 'abc' }, { field: 'amount', dataType: 'numeric', operator: 'isnotnull' })).toBe(true);
    });
    it('floating point is not rounded: 0.1 + 0.2 eq 0.3 is false (SQL double parity)', () => {
      expect(m({ a: 0.1 + 0.2 }, { field: 'a', dataType: 'numeric', operator: 'eq', value: 0.3 })).toBe(false);
    });
  });

  describe('boolean compares only stored booleans; anything else never matches and never throws', () => {
    const cond = (operator: string) => ({ field: 'ok', dataType: 'boolean', operator, value: true });
    it.each([[true, true], [false, false]])('stored %o eq true → %s', (ok, expected) => {
      expect(m({ ok }, cond('eq'))).toBe(expected);
      expect(m({ ok }, cond('neq'))).toBe(!expected);
    });
    it.each(['true', 'T', ' Yes ', 'y', 'ON', '1', 1, 'false', '0', 0, 2, '否', '', 'maybe'])(
      'field %o: eq is false, neq is true',
      (ok) => {
        expect(m({ ok }, cond('eq'))).toBe(false);
        expect(m({ ok }, cond('neq'))).toBe(true);
      },
    );
  });

  it('typeTransfer leaves null/undefined alone for string', () => {
    expect(typeTransfer(null, 'string')).toBeNull();
    expect(typeTransfer(undefined, 'string')).toBeUndefined();
    expect(typeTransfer(1, 'string')).toBe('1');
  });
});

describe('eq/neq on a field holding an array (see README)', () => {
  it('a stored array is not a string: eq is false and neq is true', () => {
    const f = { field: 'tags', dataType: 'string' as const, value: 'a' };
    const row = { tags: ['a', 'b'] };
    expect(matchQuery(row, { logic: 'and', filters: [{ ...f, operator: 'eq' }] })).toBe(false);
    expect(matchQuery(row, { logic: 'and', filters: [{ ...f, operator: 'neq' }] })).toBe(true);
  });
});

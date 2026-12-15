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
    matchQuery(row, { logic: 'and', filters: [f as never] });

  describe('string compares the text form; neq is the complement of eq', () => {
    it.each([
      [{ n: 1 }, '1', true],
      [{ n: 1 }, '2', false],
      [{ n: true }, 'true', true],
      [{ n: '1' }, 1, true],
      [{ n: 'a' }, 'a', true],
    ])('%o eq %o → %s, neq → opposite', (row, value, expected) => {
      const f = { field: 'n', dataType: 'string', value };
      expect(m(row, { ...f, operator: 'eq' })).toBe(expected);
      expect(m(row, { ...f, operator: 'neq' })).toBe(!expected);
    });

    it('terms uses the same text comparison', () => {
      expect(m({ n: 1 }, { field: 'n', dataType: 'string', operator: 'terms', value: ['1', '2'] })).toBe(true);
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

  describe('numeric casts like ::numeric and throws on what PG would refuse', () => {
    it.each(['', '   ', 'abc', '1a', '0x10', 'true'])('field %o throws', (amount) => {
      expect(() => m({ amount }, { field: 'amount', dataType: 'numeric', operator: 'lt', value: 100 })).toThrow(
        /\[data-filter\] cannot cast .* to numeric/,
      );
    });
    it('a filter value that cannot be cast throws too', () => {
      expect(() => m({ amount: 1 }, { field: 'amount', dataType: 'numeric', operator: 'eq', value: '' })).toThrow(
        /to numeric/,
      );
    });
    it.each([[' 42 ', true], ['1e2', false], ['-.5', true], ['99.5', true]])('field %o lt 100 → %s', (amount, expected) => {
      expect(m({ amount }, { field: 'amount', dataType: 'numeric', operator: 'lt', value: 100 })).toBe(expected);
    });
    it('isnull/isnotnull never cast, so they do not throw', () => {
      expect(m({ amount: 'abc' }, { field: 'amount', dataType: 'numeric', operator: 'isnotnull' })).toBe(true);
    });
    it('floating point is not rounded: 0.1 + 0.2 eq 0.3 is false (SQL double parity)', () => {
      expect(m({ a: 0.1 + 0.2 }, { field: 'a', dataType: 'numeric', operator: 'eq', value: 0.3 })).toBe(false);
    });
  });

  describe('boolean accepts what ::boolean accepts and throws on the rest', () => {
    it.each([
      ['true', true], ['T', true], [' Yes ', true], ['y', true], ['ON', true], ['1', true], [1, true], [true, true],
      ['false', false], ['f', false], ['NO', false], ['n', false], ['off', false], ['0', false], [0, false], [false, false],
    ])('field %o → %s', (ok, expected) => {
      expect(m({ ok }, { field: 'ok', dataType: 'boolean', operator: 'eq', value: true })).toBe(expected);
    });
    it.each(['否', '', 'maybe', 2])('field %o throws', (ok) => {
      expect(() => m({ ok }, { field: 'ok', dataType: 'boolean', operator: 'eq', value: true })).toThrow(
        /\[data-filter\] cannot cast .* to boolean/,
      );
    });
  });

  it('typeTransfer leaves null/undefined alone for string', () => {
    expect(typeTransfer(null, 'string')).toBeNull();
    expect(typeTransfer(undefined, 'string')).toBeUndefined();
    expect(typeTransfer(1, 'string')).toBe('1');
  });
});

describe('eq/neq on a field holding an array (intentional, see README)', () => {
  it('both are false when only some elements equal the value', () => {
    const f = { field: 'tags', dataType: 'string' as const, value: 'a' };
    const row = { tags: ['a', 'b'] };
    expect(matchQuery(row, { logic: 'and', filters: [{ ...f, operator: 'eq' }] })).toBe(false);
    expect(matchQuery(row, { logic: 'and', filters: [{ ...f, operator: 'neq' }] })).toBe(false);
  });
});

describe('numeric rejects non-decimal input (documented limits)', () => {
  const lt = (amount: unknown) => () =>
    matchQuery({ amount } as never, { logic: 'and', filters: [{ field: 'amount', dataType: 'numeric', operator: 'lt', value: 100 }] });
  it.each(['NaN', 'Infinity', new Date(0)])('%o throws', (amount) => {
    expect(lt(amount)).toThrow(/to numeric/);
  });
});

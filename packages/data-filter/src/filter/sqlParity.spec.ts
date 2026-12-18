import { describe, it, expect } from 'vitest';
import { matchQuery } from './matchQuery';
import type { FilterMatchQuery, ObjectData } from '../types';

// Places where the answer used to differ from the SQL engines of @orelvo/jsonb-query.
const one = (condition: unknown): FilterMatchQuery => ({ logic: 'and', filters: [condition as never] });
const match = (data: unknown, condition: unknown): boolean => matchQuery(data as ObjectData, one(condition));

describe('range keeps the two bounds in the order given (SQL BETWEEN)', () => {
  it('numeric', () => {
    expect(match({ n: 30 }, { field: 'n', dataType: 'numeric', operator: 'range', value: [1, 40] })).toBe(true);
    expect(match({ n: 30 }, { field: 'n', dataType: 'numeric', operator: 'range', value: [40, 1] })).toBe(false);
    expect(match({ ns: [30] }, { field: 'ns', dataType: 'array', elementType: 'numeric', operator: 'range', value: [40, 1] })).toBe(false);
  });
  it('date', () => {
    const d = { d: '2026-01-15' };
    expect(match(d, { field: 'd', dataType: 'date', operator: 'range', value: ['2026-01-01', '2026-01-31'] })).toBe(true);
    expect(match(d, { field: 'd', dataType: 'date', operator: 'range', value: ['2026-01-31', '2026-01-01'] })).toBe(false);
    expect(match({ ds: ['2026-01-15'] }, { field: 'ds', dataType: 'array', elementType: 'date', operator: 'range', value: ['2026-01-31', '2026-01-01'] })).toBe(false);
  });
});

describe('a stored empty array is a value, not null', () => {
  it.each(['string', 'numeric', 'boolean', 'date'])('%s isnull / isnotnull', (dataType) => {
    expect(match({ f: [] }, { field: 'f', dataType, operator: 'isnull' })).toBe(false);
    expect(match({ f: [] }, { field: 'f', dataType, operator: 'isnotnull' })).toBe(true);
    expect(match({ f: null }, { field: 'f', dataType, operator: 'isnull' })).toBe(true);
    expect(match({}, { field: 'f', dataType, operator: 'isnull' })).toBe(true);
    expect(match({}, { field: 'f', dataType, operator: 'isnotnull' })).toBe(false);
    expect(match({ f: [null] }, { field: 'f', dataType, operator: 'isnotnull' })).toBe(true);
  });
});

describe('an object condition needs an object value', () => {
  it.each(['eq', 'neq', 'contains'])('%s throws without one', (operator) => {
    const data = { o: { a: 1 } };
    for (const value of [undefined, null, 'x', 5, true, ['a'], new Date(0)]) {
      expect(() => match(data, { field: 'o', dataType: 'object', operator, value })).toThrow(/\[data-filter\].*object value/);
    }
    expect(() => match(data, { field: 'o', dataType: 'object', operator })).toThrow(/\[data-filter\].*object value/);
  });
  it('still takes an empty object, and no value for isnull / isnotnull / exists', () => {
    expect(match({ o: {} }, { field: 'o', dataType: 'object', operator: 'eq', value: {} })).toBe(true);
    expect(match({ o: { a: 1 } }, { field: 'o', dataType: 'object', operator: 'contains', value: {} })).toBe(true);
    expect(match({}, { field: 'o', dataType: 'object', operator: 'isnull' })).toBe(true);
    expect(match({ o: {} }, { field: 'o', dataType: 'object', operator: 'isnotnull' })).toBe(true);
    expect(match({ o: {} }, { field: 'o', dataType: 'object', operator: 'exists' })).toBe(true);
  });
});

describe('a bigint filter value is compared as a number', () => {
  const big = 9007199254740993n; // 2^53 + 1: no JS number holds it
  it('scalar conditions', () => {
    expect(match({ n: 5 }, { field: 'n', dataType: 'numeric', operator: 'eq', value: 5n })).toBe(true);
    expect(match({ n: 5 }, { field: 'n', dataType: 'numeric', operator: 'eq', value: 6n })).toBe(false);
    expect(match({ n: 5 }, { field: 'n', dataType: 'numeric', operator: 'neq', value: 5n })).toBe(false);
    expect(match({ n: 5 }, { field: 'n', dataType: 'numeric', operator: 'neq', value: 6n })).toBe(true);
    expect(match({ n: 5 }, { field: 'n', dataType: 'numeric', operator: 'gt', value: 4n })).toBe(true);
    expect(match({ n: 5 }, { field: 'n', dataType: 'numeric', operator: 'lte', value: 4n })).toBe(false);
    expect(match({ n: 5 }, { field: 'n', dataType: 'numeric', operator: 'range', value: [1n, 10] })).toBe(true);
    expect(match({ n: 5 }, { field: 'n', dataType: 'numeric', operator: 'terms', value: [1n, 5n] })).toBe(true);
    expect(match({ n: 5.5 }, { field: 'n', dataType: 'numeric', operator: 'gt', value: 5n })).toBe(true);
  });
  it('does not round the bigint to the nearest number', () => {
    expect(match({ n: 2 ** 53 }, { field: 'n', dataType: 'numeric', operator: 'eq', value: big })).toBe(false);
    expect(match({ n: 2 ** 53 }, { field: 'n', dataType: 'numeric', operator: 'lt', value: big })).toBe(true);
    expect(match({ n: 2 ** 53 }, { field: 'n', dataType: 'numeric', operator: 'neq', value: big })).toBe(true);
  });
  it('array elements', () => {
    expect(match({ ns: [1, 5] }, { field: 'ns', dataType: 'array', elementType: 'numeric', operator: 'eq', value: 5n })).toBe(true);
    expect(match({ ns: [1, 5] }, { field: 'ns', dataType: 'array', elementType: 'numeric', operator: 'containsall', value: [1n, 5n] })).toBe(true);
    expect(match({ ns: [1, 5] }, { field: 'ns', dataType: 'array', elementType: 'numeric', operator: 'gt', value: 5n })).toBe(false);
  });
});

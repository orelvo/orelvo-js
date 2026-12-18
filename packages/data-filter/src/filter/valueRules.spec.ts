import { describe, it, expect } from 'vitest';
import { matchQuery } from './matchQuery';
import { validateCondition, validateMatchQuery } from './vocabulary';
import type { FilterMatchQuery } from '../types';

const wrap = (condition: unknown): FilterMatchQuery => ({ logic: 'and', filters: [condition] }) as never;
const throwsOnEmptyRow = (condition: unknown): boolean => {
  try {
    matchQuery({}, wrap(condition));
    return false;
  } catch {
    return true;
  }
};

// Every condition value the engine throws on, validate reports — and nothing more.
describe('validate reports exactly the condition values the engine throws on', () => {
  const BAD: unknown[] = [
    { field: 'd', dataType: 'date', operator: 'eq', value: '2026/01/16' },
    { field: 'd', dataType: 'date', operator: 'lt', value: '2026-01-15T08:00:00+0000' },
    { field: 'd', dataType: 'date', operator: 'gte', value: 'garbage' },
    { field: 'd', dataType: 'date', operator: 'gte', value: '2026-02-30' },
    { field: 'd', dataType: 'date', operator: 'gte', value: '2026-01-15T24:00:00Z' },
    { field: 'd', dataType: 'date', operator: 'eq', value: ['2026-01-15', '2026-01-16'] },
    { field: 'd', dataType: 'date', operator: 'range', value: ['2026-01-15'] },
    { field: 'd', dataType: 'date', operator: 'terms', value: ['2026-01-15', 'x'] },
    { field: 'd', dataType: 'date', operator: 'eq', value: NaN },
    { field: 'd', dataType: 'date', operator: 'eq' },
    { field: 'ds', dataType: 'array', elementType: 'date', operator: 'eq', value: 'Jan 15 2026' },
    { field: 'ds', dataType: 'array', elementType: 'date', operator: 'containsall', value: ['2026-01-15'] },
    { field: 'n', dataType: 'numeric', operator: 'eq', value: 'abc' },
    { field: 'n', dataType: 'numeric', operator: 'gt', value: '' },
    { field: 'n', dataType: 'numeric', operator: 'eq', value: 1e308 },
    { field: 'n', dataType: 'numeric', operator: 'eq', value: Infinity },
    { field: 'n', dataType: 'numeric', operator: 'eq', value: 2 ** 53 + 2 },
    { field: 'n', dataType: 'numeric', operator: 'range', value: [1] },
    { field: 'ns', dataType: 'array', elementType: 'numeric', operator: 'gt', value: 'abc' },
    { field: 'b', dataType: 'boolean', operator: 'eq', value: 'maybe' },
    { field: 's', dataType: 'string', operator: 'eq', value: null },
    { field: 's', dataType: 'string', operator: 'terms', value: [] },
    { field: 'o', dataType: 'object', operator: 'eq', value: 'x' },
  ];
  const GOOD: unknown[] = [
    { field: 'd', dataType: 'date', operator: 'eq', value: '2026-01-15' },
    { field: 'd', dataType: 'date', operator: 'lt', value: 1768435200001 },
    { field: 'd', dataType: 'date', operator: 'gte', value: new Date(0) },
    { field: 'd', dataType: 'date', operator: 'range', value: ['2026-01-15', '2026-01-16T00:00:00.123456789+08:00'] },
    { field: 'd', dataType: 'date', operator: 'isnull' },
    { field: 'ds', dataType: 'array', elementType: 'date', operator: 'terms', value: ['2026-01-15'] },
    { field: 'n', dataType: 'numeric', operator: 'eq', value: '100' },
    { field: 'n', dataType: 'numeric', operator: 'eq', value: 12345.678 },
    { field: 'n', dataType: 'numeric', operator: 'range', value: [1, 2] },
    { field: 'ns', dataType: 'array', elementType: 'numeric', operator: 'containsall', value: [1, 2] },
    { field: 'b', dataType: 'boolean', operator: 'eq', value: 'yes' },
    { field: 's', dataType: 'string', operator: 'exists' },
    { field: 'o', dataType: 'object', operator: 'contains', value: { k: 1 } },
    { field: '=a + 1', dataType: 'numeric', operator: 'eq', value: 1 },
    { field: 'n', dataType: 'numeric', operator: 'eq', value: '=a + 1' },
  ];

  it.each(BAD)('%j: the engine throws and validate says so', (condition) => {
    expect(throwsOnEmptyRow(condition)).toBe(true);
    const result = validateCondition(condition);
    expect(result.ok).toBe(false);
    expect(validateMatchQuery(wrap(condition)).ok).toBe(false);
    // inside elemmatch too
    expect(
      validateCondition({ field: 'items', dataType: 'array', elementType: 'object', operator: 'elemmatch', filters: wrap(condition) }).ok,
    ).toBe(false);
  });

  it.each(GOOD)('%j: validate passes', (condition) => {
    expect(validateCondition(condition)).toEqual({ ok: true });
  });

  it('a numeric value past 2^53 passes as a BigInt', () => {
    const condition = { field: 'n', dataType: 'numeric', operator: 'eq', value: 2n ** 60n };
    expect(validateCondition(condition)).toEqual({ ok: true });
    expect(throwsOnEmptyRow(condition)).toBe(false);
  });

  it('gives the engine\'s own message, under code invalidValue', () => {
    const result = validateCondition({ field: 'd', dataType: 'date', operator: 'eq', value: '2026/01/16' });
    expect(result).toEqual({
      ok: false,
      issues: [{ code: 'invalidValue', path: '', message: expect.stringMatching(/operator 'eq' on 'd' needs a date/) }],
    });
  });
});

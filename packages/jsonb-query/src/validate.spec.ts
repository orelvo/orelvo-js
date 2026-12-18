import { describe, it, expect } from 'vitest';
import { buildJsonbQuery } from './build';
import { validateJsonbFilter } from './validate';
import type { JsonbFilterGroup } from './types';

const leaf = { field: 'a', dataType: 'string', operator: 'eq', value: 'x' };
const and = (...filters: unknown[]) => ({ logic: 'and', filters });
const elem = (filters: unknown) => ({ field: 'l', dataType: 'array', elementType: 'object', operator: 'elemmatch', filters });
const first = (filter: unknown, limits = {}) => {
  const result = validateJsonbFilter(filter, limits);
  return result.ok ? 'ok' : `${result.issues[0].kind} @ ${result.issues[0].path}`;
};

describe('validateJsonbFilter', () => {
  it.each([
    and(),
    and(leaf, { logic: 'nor', filters: [{ ...leaf, operator: 'isnull', value: undefined }] }),
    and({ ...leaf, dataType: 'numeric', operator: 'range', value: [1, 2] }),
    and({ ...leaf, dataType: 'numeric', value: 10n }),
    and({ ...leaf, dataType: 'date', value: new Date(0) }),
    and({ ...leaf, dataType: 'array', elementType: 'string', operator: 'containsall', value: ['a'] }),
    and({ ...leaf, dataType: 'object', operator: 'hasanykey', value: ['k'] }),
    and(elem(and(leaf))),
  ])('accepts valid filter %#, and so does the builder', (filter) => {
    expect(validateJsonbFilter(filter)).toEqual({ ok: true });
    expect(() => buildJsonbQuery('data', filter as JsonbFilterGroup)).not.toThrow();
  });

  it.each([
    ['invalid @ ', null],
    ['invalid @ logic', { logic: 'OR', filters: [] }],
    ['invalid @ filters', { logic: 'and' }],
    ['invalid @ filters[0]', and(null)],
    ['invalid @ filters[0].field', and({ ...leaf, field: '' })],
    ['invalid @ filters[0].field', and({ ...leaf, field: 'a..b' })],
    ['invalid @ filters[0].field', and({ ...leaf, field: '.a' })],
    ['invalid @ filters[0].field', and({ ...leaf, field: 'a.' })],
    ['invalid @ filters[0].field', and({ ...leaf, field: 7 })],
    ['unsupported @ filters[0].dataType', and({ ...leaf, dataType: 'constructor' })],
    ['unsupported @ filters[0].operator', and({ ...leaf, operator: 'haskey' })],
    ['unsupported @ filters[0].operator', and({ ...leaf, dataType: 'boolean', operator: 'gt', value: true })],
    ['unsupported @ filters[0].elementType', and({ ...leaf, dataType: 'array', elementType: 'toString' })],
    ['invalid @ filters[0].value', and({ ...leaf, value: null })],
    ['invalid @ filters[0].value', and({ field: 'a', dataType: 'string', operator: 'eq' })],
    ['type_mismatch @ filters[0].value', and({ ...leaf, dataType: 'numeric', value: '30' })],
    ['type_mismatch @ filters[0].value', and({ ...leaf, dataType: 'numeric', value: NaN })],
    ['type_mismatch @ filters[0].value', and({ ...leaf, dataType: 'numeric', value: 2 ** 53 })],
    ['type_mismatch @ filters[0].value', and({ ...leaf, value: 5 })],
    ['type_mismatch @ filters[0].value', and({ ...leaf, dataType: 'date', value: new Date('nope') })],
    ['type_mismatch @ filters[0].value[1]', and({ ...leaf, operator: 'terms', value: ['a', 1] })],
    ['invalid @ filters[0].value', and({ ...leaf, operator: 'terms', value: [] })],
    ['invalid @ filters[0].value', and({ ...leaf, dataType: 'numeric', operator: 'range', value: [1] })],
    ['invalid @ filters[0].value', and({ ...leaf, operator: 'contains', value: '' })],
    ['invalid @ filters[0].value', and({ ...leaf, value: 'a\u0000b' })],
    ['invalid @ filters[0].value', and({ ...leaf, value: 'a\uD800b' })],
    ['invalid @ filters[0].field', and({ ...leaf, field: 'a\uDC00' })],
    ['invalid @ filters[0].value', and({ ...leaf, dataType: 'object', operator: 'contains', value: 'x' })],
    ['invalid @ filters[0].value', and({ ...leaf, dataType: 'object', operator: 'haskey', value: ['k'] })],
    ['invalid @ filters[0].filters', and(elem(and()))],
    ['invalid @ filters[0].filters', and(elem(and(and(), and())))],
    ['invalid @ filters[0].filters', and({ ...elem(undefined), value: '' })],
    ['invalid @ filters[0].filters.filters[0].field', and(elem(and({ ...leaf, field: '' })))],
  ])('reports %s', (expected, filter) => {
    expect(first(filter)).toBe(expected);
  });

  it('collects every issue, not only the first', () => {
    const result = validateJsonbFilter({ logic: 'xor', filters: [{ ...leaf, field: '' }, { ...leaf, operator: 'nope' }] });
    expect(result.ok ? [] : result.issues.map((i) => i.path)).toEqual(['logic', 'filters[0].field', 'filters[1].operator']);
  });

  it('never throws, whatever it is given', () => {
    const cyclic: Record<string, unknown> = { logic: 'and' };
    cyclic.filters = [cyclic];
    for (const junk of [undefined, 1, 'x', [], () => 1, { logic: 'and', filters: 'no' }, Object.create(null)]) {
      expect(validateJsonbFilter(junk).ok).toBe(false);
    }
    expect(validateJsonbFilter(cyclic, { maxDepth: 10 }).ok).toBe(false);
  });

  describe('limits (off by default)', () => {
    const nest = (depth: number): unknown => (depth === 1 ? and(leaf) : and(nest(depth - 1)));
    it.each([
      ['too_large', { maxDepth: 3 }, nest(4)],
      ['too_large', { maxDepth: 2 }, and(elem(and(elem(and(leaf)))))],
      ['too_large', { maxConditions: 2 }, and(leaf, leaf, leaf)],
      ['too_large', { maxNodes: 3 }, and(leaf, leaf, leaf)],
      ['too_large', { maxValues: 2 }, and({ ...leaf, operator: 'terms', value: ['a', 'b', 'c'] })],
      ['too_large', { maxStringLength: 3 }, and({ ...leaf, value: 'abcd' })],
      ['invalid', { maxPathSegments: 2 }, and({ ...leaf, field: 'a.b.c' })],
      ['invalid', { fieldPattern: /^[a-z.]+$/ }, and({ ...leaf, field: "a'b" })],
      ['invalid', { rejectUnknownKeys: true }, and({ ...leaf, id: 'x1' })],
      ['invalid', { rejectUnknownKeys: true }, { ...and(leaf), note: 1 }],
    ])('%s (limit case %#)', (kind, limits, filter) => {
      expect(validateJsonbFilter(filter).ok).toBe(true);
      expect(first(filter, limits).split(' ')[0]).toBe(kind);
    });

    it('accepts a filter exactly at every limit', () => {
      const limits = { maxDepth: 3, maxConditions: 1, maxNodes: 4, maxValues: 2, maxStringLength: 1, maxPathSegments: 1 };
      expect(validateJsonbFilter(and(and(and({ ...leaf, operator: 'terms', value: ['a', 'b'] }))), limits)).toEqual({ ok: true });
    });
  });

  describe('dataTypeOptional', () => {
    const untyped = (operator: string, value?: unknown, extra: object = {}) => and({ field: 'a', operator, value, ...extra });
    const on = { dataTypeOptional: true };

    it('is off by default', () => {
      expect(first(untyped('eq', 'x'))).toBe('unsupported @ filters[0].dataType');
    });

    it.each([
      untyped('eq', 'x'),
      untyped('icontains', 'x'),
      untyped('gt', 5),
      untyped('eq', 10n),
      untyped('eq', true),
      untyped('range', [1, 2]),
      untyped('gte', '2026-01-01'),
      untyped('range', ['2026-01-01', '2026-06-30']),
      untyped('lt', '2026-01-01', { dataType: 'array' }),
      untyped('terms', ['a', 'b']),
      untyped('isnull'),
      untyped('isnotnull'),
      untyped('contains', { k: 1 }),
      untyped('haskey', 'k'),
      untyped('isempty'),
      untyped('containsall', [1, 2]),
      untyped('gt', 5, { dataType: 'array' }),
      and({ field: 'l', operator: 'elemmatch', filters: and({ field: 'q', operator: 'eq', value: 1 }) }),
      and(leaf),
    ])('accepts untyped condition %#', (filter) => {
      expect(validateJsonbFilter(filter, on)).toEqual({ ok: true });
    });

    it.each([
      ['unsupported @ filters[0].operator', untyped('gt', true)],
      ['unsupported @ filters[0].operator', untyped('contains', 5)],
      ['unsupported @ filters[0].operator', untyped('contains', true)],
      ['type_mismatch @ filters[0].value[1]', untyped('terms', ['a', 1])],
      ['type_mismatch @ filters[0].value', untyped('eq', [['a']])],
      ['invalid @ filters[0].value', untyped('eq')],
      ['invalid @ filters[0].value', untyped('terms', [])],
      ['invalid @ filters[0].filters', and({ field: 'l', operator: 'elemmatch' })],
      ['type_mismatch @ filters[0].value', and({ ...leaf, dataType: 'numeric', value: '30' })],
    ])('reports %s', (expected, filter) => {
      expect(first(filter, on)).toBe(expected);
    });
  });
});

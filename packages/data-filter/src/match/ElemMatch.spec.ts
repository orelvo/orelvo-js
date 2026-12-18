import { describe, it, expect } from 'vitest';
import { ElemMatch } from './ElemMatch';
import { matchQuery } from '../filter/matchQuery';
import type { FilterMatchQuery } from '../types';

const data = { items: [{ sku: 'A', qty: 1 }, { sku: 'B', qty: 5 }] };

describe('ElemMatch', () => {
  it('matches when the SAME element satisfies all sub-conditions', () => {
    const filters: FilterMatchQuery = {
      logic: 'and',
      filters: [
        { field: 'sku', dataType: 'string', operator: 'eq', value: 'A' },
        { field: 'qty', dataType: 'numeric', operator: 'gt', value: 1 },
      ],
    };
    expect(new ElemMatch('items', filters, data, matchQuery as never).isMatch).toBe(false); // A has qty 1
  });
  it('matches when one element satisfies all sub-conditions', () => {
    const filters: FilterMatchQuery = {
      logic: 'and',
      filters: [
        { field: 'sku', dataType: 'string', operator: 'eq', value: 'A' },
        { field: 'qty', dataType: 'numeric', operator: 'gt', value: 0 },
      ],
    };
    expect(new ElemMatch('items', filters, data, matchQuery as never).isMatch).toBe(true);
  });
  it('empty / non-array / missing → no match', () => {
    const filters: FilterMatchQuery = {
      logic: 'and',
      filters: [{ field: 'sku', dataType: 'string', operator: 'eq', value: 'A' }],
    };
    expect(new ElemMatch('items', filters, { items: [] }, matchQuery as never).isMatch).toBe(false);
    expect(new ElemMatch('items', filters, {}, matchQuery as never).isMatch).toBe(false);
  });
  it('tests object elements only: null, a scalar, a nested array or a Date never satisfies it', () => {
    const neq: FilterMatchQuery = { logic: 'and', filters: [{ field: 'sku', dataType: 'string', operator: 'neq', value: 'A' }] };
    const isnull: FilterMatchQuery = { logic: 'and', filters: [{ field: 'sku', dataType: 'string', operator: 'isnull' } as never] };
    const not: FilterMatchQuery = { logic: 'not', filters: [{ field: 'sku', dataType: 'string', operator: 'eq', value: 'A' }] };
    for (const filters of [neq, isnull, not]) {
      const match = (items: unknown[]): boolean => new ElemMatch('items', filters, { items }, matchQuery as never).isMatch;
      expect(match([null, 'x', 3, true, [{ sku: 'B' }], new Date(0)])).toBe(false);
      expect(match([{ sku: 'A' }, null])).toBe(false);
      expect(match([{}, null])).toBe(true);
    }
  });
  it('an object that is not a plain one (a class instance) is read by its own keys', () => {
    class Item {
      sku = 'B';
    }
    const filters: FilterMatchQuery = { logic: 'and', filters: [{ field: 'sku', dataType: 'string', operator: 'eq', value: 'B' }] };
    expect(new ElemMatch('items', filters, { items: [new Item()] }, matchQuery as never).isMatch).toBe(true);
  });
});

describe('a Date from another realm', () => {
  it('is not an object element either', async () => {
    const { runInNewContext } = await import('node:vm');
    const { isPlainObject } = await import('./objectCompare');
    expect(isPlainObject(runInNewContext('new Date()'))).toBe(false);
    expect(isPlainObject(new Date())).toBe(false);
    expect(isPlainObject({})).toBe(true);
  });
});

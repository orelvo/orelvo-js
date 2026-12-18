import { describe, it, expect } from 'vitest';
import { compileMatchQuery, matchQueryAsync } from './compileMatchQuery';
import type { FilterMatchQuery } from '../types';

// A filter usually arrives as JSON off the wire, where a field may be anything.
describe('a field that is not a string, on the async api', () => {
  const filter = (field: unknown): FilterMatchQuery =>
    ({ logic: 'and', filters: [{ field, dataType: 'string', operator: 'eq', value: 'x' }] }) as never;

  it.each([7, null, undefined, {}, ['a']])('%j is a usage error at compile time, not a TypeError', (field) => {
    expect(() => compileMatchQuery(filter(field))).toThrow(/\[data-filter\] condition field must be a string/);
  });

  it('a string field with wildcard characters is a plain key name', async () => {
    expect(await matchQueryAsync({ 'a[*]': 'x' }, filter('a[*]'))).toBe(true);
    expect(await matchQueryAsync({ a: ['x'] }, filter('a[*]'))).toBe(false);
  });
});

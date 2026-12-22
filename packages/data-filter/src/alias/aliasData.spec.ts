import { describe, it, expect } from 'vitest';
import { aliasData } from './aliasData';

describe('aliasData', () => {
  it('resolves ${...} placeholders against the source', () => {
    const result = aliasData<{ greeting: string }>(
      { greeting: '${name}' },
      { name: 'alice' },
    );
    expect(result.greeting).toBe('alice');
  });

  it('does not mutate the caller input object', () => {
    const input = { greeting: '${name}' };
    aliasData(input, { name: 'alice' });
    expect(input.greeting).toBe('${name}');
  });

  it('returns a new object rather than the same reference', () => {
    const input = { greeting: '${name}' };
    const result = aliasData(input, { name: 'alice' });
    expect(result).not.toBe(input);
  });

  it('resolves placeholders inside filters[], including nested groups', () => {
    const result = aliasData<any>(
      {
        logic: 'and',
        filters: [
          { field: 'dept', operator: 'eq', value: '${me.dept}' },
          { logic: 'or', filters: [{ field: 'code', operator: 'eq', value: '$me.code' }] },
        ],
      },
      { me: { dept: 'D1', code: 'C9' } },
    );
    expect(result.filters[0].value).toBe('D1');
    expect(result.filters[1].filters[0].value).toBe('C9');
  });

  it('resolves string elements of an array value', () => {
    const result = aliasData<any>({ terms: ['${a}', 'literal', '${missing}'] }, { a: 1 });
    expect(result.terms).toEqual([1, 'literal', '${missing}']);
  });

  it('stops at a cyclic array', () => {
    const list: unknown[] = ['${a}'];
    list.push(list);
    expect(aliasData<any>({ list }, { a: 1 }).list[0]).toBe(1);
  });
});

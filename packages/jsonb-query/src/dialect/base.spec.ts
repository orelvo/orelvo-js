import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
import {
  dateTextGuard,
  fieldAccess,
  assertField,
  renderNullCheck,
  renderJsonbContains,
  isFilterGroup,
  assertCondition,
  assertObjectValue,
  groupNeedsSqlFallback,
  DATE_SHAPE,
  jsonbText,
} from './base';
import { ParamBuilder } from '../param-builder';
import type { JsonbCondition, JsonbFilterGroup } from '../types';

describe('renderNullCheck', () => {
  it('renders is null / is not null with a parameterized path', () => {
    const p1 = new ParamBuilder();
    expect(renderNullCheck('"data"', 'a.b', 'isnull', p1)).toBe('(("data" #>> $1) is null)');
    expect(p1.values).toEqual([['a', 'b']]);

    const p2 = new ParamBuilder();
    expect(renderNullCheck('"data"', 'x', 'isnotnull', p2)).toBe('(("data" #>> $1) is not null)');
    expect(p2.values).toEqual([['x']]);
  });
});

describe('renderJsonbContains', () => {
  it('JSON-stringifies the value (node-postgres array-literal gotcha)', () => {
    const p = new ParamBuilder();
    expect(renderJsonbContains('"data"', 'tags', ['a', 'b'], p)).toBe(
      '(("data" #> $1) @> $2::jsonb)',
    );
    expect(p.values).toEqual([['tags'], '["a","b"]']);
  });
});

describe('isFilterGroup', () => {
  it('discriminates groups from conditions', () => {
    expect(isFilterGroup({ logic: 'and', filters: [] })).toBe(true);
    expect(
      isFilterGroup({ field: 'a', dataType: 'string', operator: 'eq', value: 'x' }),
    ).toBe(false);
  });
});

describe('assertObjectValue', () => {
  it('accepts a plain object', () => {
    expect(assertObjectValue('eq', { a: 1 })).toEqual({ a: 1 });
  });
  it.each([null, undefined, [1], new Date(), 'x', 1])('rejects %p', (bad) => {
    expect(() => assertObjectValue('eq', bad)).toThrow(/requires a plain object value/i);
  });
});

describe('assertCondition', () => {
  const c = (node: unknown) => () => assertCondition(node as JsonbCondition);

  it('delegates scalar validation unchanged', () => {
    expect(c({ field: 'x', dataType: 'boolean', operator: 'gt' })).toThrow(
      /unsupported operator "gt" for type "boolean"/i,
    );
    expect(c({ field: 'x', dataType: 'string', operator: 'eq', value: 'a' })).not.toThrow();
  });

  it('validates object operators', () => {
    expect(c({ field: 'p', dataType: 'object', operator: 'eq', value: {} })).not.toThrow();
    expect(c({ field: 'p', dataType: 'object', operator: 'gt', value: {} })).toThrow(
      /unsupported operator "gt" for type "object"/i,
    );
  });

  it('accepts key-existence object operators', () => {
    expect(c({ field: 'p', dataType: 'object', operator: 'haskey', value: 'vip' })).not.toThrow();
    expect(c({ field: 'p', dataType: 'object', operator: 'hasanykey', value: ['a'] })).not.toThrow();
    expect(c({ field: 'p', dataType: 'object', operator: 'hasallkeys', value: ['a', 'b'] })).not.toThrow();
  });

  it('accepts case-insensitive operators only for string', () => {
    expect(c({ field: 'x', dataType: 'string', operator: 'icontains', value: 'a' })).not.toThrow();
    expect(c({ field: 'x', dataType: 'string', operator: 'ieq', value: 'a' })).not.toThrow();
    expect(c({ field: 'x', dataType: 'numeric', operator: 'icontains', value: 1 })).toThrow(
      /unsupported operator "icontains" for type "numeric"/i,
    );
  });

  it('validates array element operators per elementType', () => {
    // a value of the element's own type: this test is about the operator
    const values: Record<string, unknown> = { numeric: 1, string: 'x', boolean: [true], date: '2026-01-01' };
    const arr = (elementType: string, operator: string) =>
      c({ field: 'a', dataType: 'array', elementType, operator, value: values[elementType] });
    expect(arr('numeric', 'gt')).not.toThrow();
    expect(arr('string', 'gt')).not.toThrow();
    expect(arr('string', 'icontains')).toThrow(/for array elements of type "string"/i);
    expect(arr('numeric', 'startswith')).toThrow(/for array elements of type "numeric"/i);
    expect(arr('string', 'neq')).not.toThrow();
    expect(arr('numeric', 'neq')).not.toThrow();
    expect(arr('boolean', 'terms')).not.toThrow();
    expect(arr('boolean', 'gt')).toThrow(/for array elements of type "boolean"/i);
    expect(arr('date', 'containsall')).toThrow(/for array elements of type "date"/i);
    expect(arr('bogus', 'eq')).toThrow(/unsupported elementtype "bogus"/i);
  });

  it('requires elemmatch (with a non-empty group) for arrays of objects', () => {
    const ok = {
      field: 'items', dataType: 'array', elementType: 'object', operator: 'elemmatch',
      filters: { logic: 'and', filters: [{ field: 's', dataType: 'string', operator: 'eq', value: 'x' }] },
    };
    expect(c(ok)).not.toThrow();
    expect(c({ ...ok, operator: 'eq' })).toThrow(/use "elemmatch"/i);
    expect(c({ ...ok, filters: { logic: 'and', filters: [] } })).toThrow(
      /requires a filter group with at least one condition/i,
    );
    expect(c({ ...ok, filters: undefined })).toThrow(/requires a filter group/i);
  });

  it('validates object and scalar-array conditions uniformly (no elemmatch scope)', () => {
    // Previously rejected inside elemmatch; now scope-independent.
    expect(c({ field: 'p', dataType: 'object', operator: 'eq', value: {} })).not.toThrow();
    expect(c({ field: 'a', dataType: 'array', elementType: 'string', operator: 'eq', value: 'x' })).not.toThrow();
    // Operator-set checks still apply.
    expect(c({ field: 'p', dataType: 'object', operator: 'gt', value: {} })).toThrow(
      /unsupported operator "gt" for type "object"/i,
    );
  });

  it('accepts isempty / isnotempty for every array element type', () => {
    for (const elementType of ['string', 'numeric', 'date', 'boolean'] as const) {
      expect(c({ field: 'a', dataType: 'array', elementType, operator: 'isempty' })).not.toThrow();
      expect(c({ field: 'a', dataType: 'array', elementType, operator: 'isnotempty' })).not.toThrow();
    }
  });
});

describe('groupNeedsSqlFallback', () => {
  const g = (filters: JsonbFilterGroup['filters']): JsonbFilterGroup => ({ logic: 'and', filters });

  it('false for scalar-only and path-expressible scalar-array groups', () => {
    expect(groupNeedsSqlFallback(g([{ field: 's', dataType: 'string', operator: 'eq', value: 'x' }]))).toBe(false);
    expect(groupNeedsSqlFallback(g([{ field: 't', dataType: 'array', elementType: 'string', operator: 'eq', value: 'a' }]))).toBe(false);
    expect(groupNeedsSqlFallback(g([{ field: 't', dataType: 'array', elementType: 'string', operator: 'isnull' }]))).toBe(false);
  });

  it('true for object conditions and scalar-array containsall', () => {
    expect(groupNeedsSqlFallback(g([{ field: 'p', dataType: 'object', operator: 'contains', value: {} }]))).toBe(true);
    expect(groupNeedsSqlFallback(g([{ field: 't', dataType: 'array', elementType: 'string', operator: 'containsall', value: ['a'] }]))).toBe(true);
  });

  it('recurses through nested groups and nested elemmatch', () => {
    expect(groupNeedsSqlFallback(g([{ logic: 'or', filters: [{ field: 'p', dataType: 'object', operator: 'eq', value: {} }] } as never]))).toBe(true);
    const nestedElem = g([
      {
        field: 'sub', dataType: 'array', elementType: 'object', operator: 'elemmatch',
        filters: { logic: 'and', filters: [{ field: 'p', dataType: 'object', operator: 'eq', value: {} }] },
      } as never,
    ]);
    expect(groupNeedsSqlFallback(nestedElem)).toBe(true);
    const nestedElemScalar = g([
      {
        field: 'sub', dataType: 'array', elementType: 'object', operator: 'elemmatch',
        filters: { logic: 'and', filters: [{ field: 's', dataType: 'string', operator: 'eq', value: 'x' }] },
      } as never,
    ]);
    expect(groupNeedsSqlFallback(nestedElemScalar)).toBe(false);
  });

  it('isempty / isnotempty force the SQL fallback', () => {
    expect(groupNeedsSqlFallback(g([{ field: 't', dataType: 'array', elementType: 'string', operator: 'isempty' }]))).toBe(true);
    expect(groupNeedsSqlFallback(g([{ field: 't', dataType: 'array', elementType: 'string', operator: 'isnotempty' }]))).toBe(true);
  });
});

describe('DATE_SHAPE', () => {
  // The same two shapes as toDateText / toDateTimeText in @orelvo/data-transform (src/dateText.ts).
  const shape = new RegExp(DATE_SHAPE);
  it.each([
    '2026-01-15',
    '2026-01-15T08:00:00Z',
    '2026-01-15T08:00:00.5Z',
    '2026-01-15T08:00:00.123456+08:00',
    '2026-01-15T08:00:00-05:30',
    '2024-02-29',
    '2000-02-29T23:59:59.123456789+15:59',
    '0001-01-01',
    '9999-12-31T23:59:59Z',
  ])('accepts %s', (text) => {
    expect(shape.test(text)).toBe(true);
  });
  it.each([
    '',
    'not a date',
    '20260115',
    '2026-1-5',
    '2026-01-15 08:00:00Z',
    '2026-01-15T08:00:00',
    '2026-01-15T08:00Z',
    '2026-01-15T08:00:00+0800',
    '2026-01-15T08:00:00.Z',
    '2026-01-15Z',
    ' 2026-01-15',
    '2026-01-15\n',
    'x2026-01-15',
    // A date or a time that does not exist would make the cast raise.
    '2026-02-30T00:00:00Z',
    '2026-02-29',
    '1900-02-29',
    '2026-04-31',
    '2026-13-01',
    '2026-00-10',
    '2026-01-00',
    '2026-01-32',
    '0000-01-01',
    '2026-01-15T24:00:00Z',
    '2026-01-15T23:60:00Z',
    '2026-01-15T23:59:60Z',
    '2026-01-15T08:00:00+16:00',
    '2026-01-15T08:00:00+08:60',
    '2026-01-15T08:00:00.1234567890Z',
  ])('refuses %j', (text) => {
    expect(shape.test(text)).toBe(false);
  });
  it('holds nothing a string setting or a placeholder rewrite could change', () => {
    expect(DATE_SHAPE).not.toMatch(/[\\?']|\$\d/);
  });
});

describe('jsonbText', () => {
  it('writes a bigint digit for digit, at any depth', () => {
    expect(jsonbText([1, 12345678901234567891n], 'INVALID_ARRAY_VALUE')).toBe('[1,12345678901234567891]');
    expect(jsonbText({ a: { b: [-9007199254740993n] }, c: 'x' }, 'INVALID_OBJECT_VALUE')).toBe('{"a":{"b":[-9007199254740993]},"c":"x"}');
  });
  it('leaves text that only looks like its bigint mark alone', () => {
    for (const text of ['\\u0000n12', '"\\u0000n12"', 'n12', '\\"\\u0000n12']) {
      expect(JSON.parse(jsonbText({ a: text, b: 5n }, 'INVALID_OBJECT_VALUE'))).toEqual({ a: text, b: 5 });
    }
  });
  it('refuses the real mark character, a cycle and a throwing toJSON with the given code', () => {
    const cyclic: unknown[] = [];
    cyclic.push(cyclic);
    const bad = [{ a: '\u0000n12' }, cyclic, { toJSON: () => { throw new Error('no'); } }, undefined];
    for (const value of bad) {
      expect(() => jsonbText(value, 'INVALID_OBJECT_VALUE')).toThrow(expect.objectContaining({ code: 'INVALID_OBJECT_VALUE' }));
    }
  });
});

describe('jsonbText and boxed strings', () => {
  it('checks a String object as the string it is written as', async () => {
    const { jsonbText } = await import('./base');
    expect(() => jsonbText({ k: new String('a\u0000') }, 'INVALID_OBJECT_VALUE')).toThrow();
    expect(() => jsonbText({ k: new String('\ud800') }, 'INVALID_OBJECT_VALUE')).toThrow();
    // Would otherwise come out as the bare number 5: the text of our own bigint mark.
    expect(() => jsonbText({ v: new String('\u0000n5') }, 'INVALID_OBJECT_VALUE')).toThrow();
    expect(jsonbText({ k: new String('plain') }, 'INVALID_OBJECT_VALUE')).toBe('{"k":"plain"}');
  });
});

describe('fieldAccess — a path is object keys only', () => {
  it('keeps #> / #>> with one text[] parameter when no segment looks like an array index', () => {
    const p = new ParamBuilder();
    expect(fieldAccess('"data"', 'a.b', p)).toEqual({ jsonb: '"data" #> $1', text: '("data" #>> $1)' });
    expect(p.values).toEqual([['a', 'b']]);
  });

  it.each(['a.0', 'a.-1', 'a.+0', 'a. 0', '0.b', 'a.007.b'])('chains -> with text keys for %j, so an array is never indexed', (field) => {
    const p = new ParamBuilder();
    const { jsonb, text } = fieldAccess('"data"', field, p);
    const segments = field.split('.');
    expect(p.values).toEqual(segments);
    const keys = segments.map((_, i) => `$${i + 1}::text`);
    expect(jsonb).toBe(['"data"', ...keys].join(' -> '));
    expect(text).toBe(`(${['"data"', ...keys.slice(0, -1)].join(' -> ')} ->> ${keys.at(-1)})`);
  });

  it('does not take a segment that merely holds digits for an index', () => {
    const p = new ParamBuilder();
    expect(fieldAccess('"data"', 'a.b2.3c.1e3.0x1', p).jsonb).toBe('"data" #> $1');
  });

  it('is what every renderer uses', () => {
    const p = new ParamBuilder();
    expect(renderNullCheck('"data"', 'a.0', 'isnull', p)).toBe('(("data" -> $1::text ->> $2::text) is null)');
    expect(p.values).toEqual(['a', '0']);
  });
});

describe('assertField — an empty path or segment is refused', () => {
  it.each(['', '.', 'a..b', '.a', 'a.'])('refuses %j', (field) => {
    expect(() => assertField(field)).toThrow(expect.objectContaining({ code: 'INVALID_FIELD' }));
  });
  it('refuses a field that is not a string with INVALID_FIELD, whatever it is', () => {
    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;
    for (const field of [7n, 7, null, undefined, {}, ['a'], Symbol('f'), cyclic, () => 'a']) {
      expect(() => assertField(field as never)).toThrow(expect.objectContaining({ code: 'INVALID_FIELD' }));
    }
  });
  it.each(['a', 'a.b', '$a', 'a[0]', 'a.0', ' '])('takes %j', (field) => {
    expect(assertField(field)).toBe(field);
  });
});

describe('DATE_SHAPE — one definition for every engine', () => {
  it('is the pattern the shared case file states, which data-filter checks its own copy against', () => {
    const file = JSON.parse(readFileSync(join(__dirname, '../../contract/date-dirty-values.json'), 'utf8')) as { dateShape: string };
    expect(DATE_SHAPE).toBe(file.dateShape);
  });
});

describe('dateTextGuard — the SQL form of DATE_SHAPE', () => {
  // That it accepts exactly what DATE_SHAPE accepts is proved against PostgreSQL in test/date-shape.e2e.spec.ts.
  const sql = dateTextGuard('T');
  it('checks the layout first and everything else inside the THEN of that CASE', () => {
    expect(sql).toMatch(/^\(case when T ~ '\^[^']+\$' then .* else false end\)$/);
    // The one cast in it, of the year, comes after the layout check.
    expect(sql.indexOf('::int')).toBeGreaterThan(sql.indexOf(' then '));
  });
  it('matches a pattern far smaller than DATE_SHAPE, with no bounded fraction (both are slow on every row)', () => {
    const pattern = /~ '([^']+)'/.exec(sql)![1];
    expect(pattern.length).toBeLessThan(DATE_SHAPE.length / 2);
    expect(pattern).not.toContain('{1,9}');
  });
  it('holds nothing a string setting or a placeholder rewrite could change', () => {
    expect(sql).not.toMatch(/[\\?]|\$\d/);
  });
});

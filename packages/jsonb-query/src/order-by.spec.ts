import { describe, it, expect } from 'vitest';
import { buildJsonbOrderBy, buildNamedJsonbOrderBy } from './order-by';
import { JsonbQueryError } from './errors';
import { dateTextGuard } from './dialect';

describe('buildJsonbOrderBy', () => {
  it('single column defaults to asc, casts by dataType behind a stored-type guard', () => {
    expect(buildJsonbOrderBy('data', [{ field: 'age', dataType: 'numeric' }])).toEqual({
      orderBy: `(case when jsonb_typeof("data" #> $1) = 'number' then ("data" #>> $1)::numeric end) asc`,
      values: [['age']],
    });
    expect(buildJsonbOrderBy('data', [{ field: 'name', dataType: 'string' }]).orderBy).toBe(
      `(case when jsonb_typeof("data" #> $1) = 'string' then ("data" #>> $1) COLLATE "C" end) asc`,
    );
  });

  it('honours direction and nulls ordering', () => {
    expect(
      buildJsonbOrderBy('data', [{ field: 'age', dataType: 'numeric', direction: 'desc', nulls: 'last' }]).orderBy,
    ).toBe(`(case when jsonb_typeof("data" #> $1) = 'number' then ("data" #>> $1)::numeric end) desc nulls last`);
    expect(
      buildJsonbOrderBy('data', [{ field: 'd', dataType: 'date', direction: 'asc', nulls: 'first' }]).orderBy,
    ).toBe(
      `(case when jsonb_typeof("data" #> $1) = 'string' and ${dateTextGuard('("data" #>> $1)')} then (case when char_length(("data" #>> $1)) = 10 then ("data" #>> $1) || 'T00:00:00Z' else ("data" #>> $1) end)::timestamptz end) asc nulls first`,
    );
  });

  it('joins multiple columns with contiguous params and honours paramOffset', () => {
    expect(
      buildJsonbOrderBy('data', [
        { field: 'age', dataType: 'numeric', direction: 'desc' },
        { field: 'name', dataType: 'string' },
      ]),
    ).toEqual({
      orderBy: `(case when jsonb_typeof("data" #> $1) = 'number' then ("data" #>> $1)::numeric end) desc, (case when jsonb_typeof("data" #> $2) = 'string' then ("data" #>> $2) COLLATE "C" end) asc`,
      values: [['age'], ['name']],
    });
    expect(
      buildJsonbOrderBy('data', [{ field: 'age', dataType: 'numeric' }], { paramOffset: 2 }).orderBy,
    ).toBe(`(case when jsonb_typeof("data" #> $3) = 'number' then ("data" #>> $3)::numeric end) asc`);
  });

  it('supports dot paths (multi-element text[] param)', () => {
    expect(buildJsonbOrderBy('data', [{ field: 'a.b', dataType: 'string' }])).toEqual({
      orderBy: `(case when jsonb_typeof("data" #> $1) = 'string' then ("data" #>> $1) COLLATE "C" end) asc`,
      values: [['a', 'b']],
    });
  });

  it('returns an empty fragment for no sorts', () => {
    expect(buildJsonbOrderBy('data', [])).toEqual({ orderBy: '', values: [] });
  });

  it('rejects invalid column / dataType / direction / nulls', () => {
    expect(() => buildJsonbOrderBy('bad-col', [{ field: 'a', dataType: 'string' }])).toThrow(
      /invalid jsonb column/i,
    );
    const code = (fn: () => unknown): string => {
      try {
        fn();
      } catch (e) {
        if (e instanceof JsonbQueryError) return e.code;
        throw e;
      }
      throw new Error('expected a JsonbQueryError');
    };
    expect(code(() => buildJsonbOrderBy('data', [{ field: 'a', dataType: 'bogus' as never }]))).toBe('INVALID_SORT');
    expect(code(() => buildJsonbOrderBy('data', [{ field: 'a', dataType: 'string', direction: 'up' as never }]))).toBe('INVALID_SORT');
    expect(code(() => buildJsonbOrderBy('data', [{ field: 'a', dataType: 'string', nulls: 'middle' as never }]))).toBe('INVALID_SORT');
  });
});

describe('buildNamedJsonbOrderBy', () => {
  it('emits :pN placeholders and a params object', () => {
    expect(
      buildNamedJsonbOrderBy('data', [{ field: 'age', dataType: 'numeric', direction: 'desc' }]),
    ).toEqual({
      orderBy: `(case when jsonb_typeof("data" #> :p1) = 'number' then ("data" #>> :p1)::numeric end) desc`,
      params: { p1: ['age'] },
    });
  });

  it('honours a custom prefix and paramOffset (shifts names)', () => {
    expect(
      buildNamedJsonbOrderBy('data', [{ field: 'age', dataType: 'numeric' }], { prefix: 'o' }),
    ).toEqual({
      orderBy: `(case when jsonb_typeof("data" #> :o1) = 'number' then ("data" #>> :o1)::numeric end) asc`,
      params: { o1: ['age'] },
    });
    expect(
      buildNamedJsonbOrderBy('data', [{ field: 'age', dataType: 'numeric' }], { paramOffset: 4 }).orderBy,
    ).toBe(`(case when jsonb_typeof("data" #> :p5) = 'number' then ("data" #>> :p5)::numeric end) asc`);
  });

  it('returns an empty fragment + empty params for no sorts', () => {
    expect(buildNamedJsonbOrderBy('data', [])).toEqual({ orderBy: '', params: {} });
  });
});

describe('buildJsonbOrderBy — field text PostgreSQL cannot hold', () => {
  it.each(['a\u0000', '\uD800', 'a.\uDFFF'])('refuses %j', (field) => {
    expect(() => buildJsonbOrderBy('data', [{ field, dataType: 'string' }])).toThrow(
      expect.objectContaining({ code: 'INVALID_FIELD' }),
    );
  });
});

describe('buildJsonbOrderBy — field path grammar', () => {
  it.each(['', 'a..b', '.a', 'a.'])('refuses the empty path or segment in %j', (field) => {
    expect(() => buildJsonbOrderBy('data', [{ field, dataType: 'string' }])).toThrow(
      expect.objectContaining({ code: 'INVALID_FIELD' }),
    );
  });

  it('a numeric segment sorts by an object key, never an array index', () => {
    expect(buildJsonbOrderBy('data', [{ field: 'a.0', dataType: 'numeric' }])).toEqual({
      orderBy: `(case when jsonb_typeof("data" -> $1::text -> $2::text) = 'number' then ("data" -> $1::text ->> $2::text)::numeric end) asc`,
      values: ['a', '0'],
    });
  });
});

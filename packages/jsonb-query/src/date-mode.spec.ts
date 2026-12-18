import { describe, it, expect } from 'vitest';
import { buildJsonbQuery } from './build';
import { buildNamedJsonbQuery } from './named-params';
import { buildJsonbOrderBy, buildNamedJsonbOrderBy } from './order-by';
import { JsonbQueryError } from './errors';
import { DATE_SHAPE } from './dialect';
import { validateJsonbFilter } from './validate';
import type { JsonbCondition, JsonbFilterGroup } from './types';

const iso = { dateMode: 'isoText' } as const;
const one = (c: JsonbCondition): JsonbFilterGroup => ({ logic: 'and', filters: [c] });
const date = (operator: string, value: unknown) =>
  one({ field: 'd', dataType: 'date', operator, value } as JsonbCondition);

function expectCode(fn: () => unknown, code: string) {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(JsonbQueryError);
    expect((e as JsonbQueryError).code).toBe(code);
    return;
  }
  throw new Error('expected a JsonbQueryError');
}

describe('dateMode: isoText (legacy)', () => {
  it.each([
    ['eq', '='],
    ['gt', '>'],
    ['gte', '>='],
    ['lt', '<'],
    ['lte', '<='],
  ])('%s compares text under COLLATE "C"', (op, sql) => {
    expect(buildJsonbQuery('data', date(op, '2024-01-02'), iso)).toEqual({
      where: `(("data" #>> $1) COLLATE "C" ${sql} $2)`,
      values: [['d'], '2024-01-02'],
      from: [],
    });
  });

  it('neq is the null-safe negation of eq under COLLATE "C"', () => {
    expect(buildJsonbQuery('data', date('neq', '2024-01-02'), iso)).toEqual({
      where: '(not coalesce((("data" #>> $1) COLLATE "C" = $2), false))',
      values: [['d'], '2024-01-02'],
      from: [],
    });
  });

  it('range renders between with string params', () => {
    expect(buildJsonbQuery('data', date('range', ['2024-01-01', '2024-12-31']), iso)).toEqual({
      where: '(("data" #>> $1) COLLATE "C" between $2 and $3)',
      values: [['d'], '2024-01-01', '2024-12-31'],
      from: [],
    });
  });

  it('terms renders = ANY($n::text[])', () => {
    expect(buildJsonbQuery('data', date('terms', ['2024-01-01', '2024-01-02']), iso)).toEqual({
      where: '(("data" #>> $1) COLLATE "C" = ANY($2::text[]))',
      values: [['d'], ['2024-01-01', '2024-01-02']],
      from: [],
    });
  });

  it('scalar-array date elements compare e1.v under COLLATE "C"', () => {
    const { where, values } = buildJsonbQuery(
      'data',
      one({ field: 'ds', dataType: 'array', elementType: 'date', operator: 'gte', value: '2024-01-01' }),
      iso,
    );
    expect(where).toContain('where (e1.v COLLATE "C" >= $2)');
    expect(where).not.toContain('timestamptz');
    expect(values).toEqual([['ds'], '2024-01-01']);
  });

  it('date conditions inside elemmatch use the same rule', () => {
    const { where } = buildJsonbQuery(
      'data',
      one({
        field: 'items',
        dataType: 'array',
        elementType: 'object',
        operator: 'elemmatch',
        filters: one({ field: 'ship', dataType: 'date', operator: 'lt', value: '2024-01-01T00:00:00.000Z' }),
      }),
      iso,
    );
    expect(where).toContain('((e1.value #>> $2) COLLATE "C" < $3)');
    expect(where).not.toContain('timestamptz');
  });

  it('leaves other dataTypes unchanged', () => {
    const f = one({ field: 'n', dataType: 'numeric', operator: 'gt', value: 1 });
    expect(buildJsonbQuery('data', f, iso)).toEqual(buildJsonbQuery('data', f));
  });

  it('named builder honours dateMode', () => {
    expect(buildNamedJsonbQuery('data', date('gt', '2024-01-01'), iso).where).toBe(
      '(("data" #>> :p1) COLLATE "C" > :p2)',
    );
  });

  it.each([
    ['gt', new Date('2024-01-01'), 'INVALID_SCALAR_VALUE'],
    ['eq', 20240101, 'INVALID_SCALAR_VALUE'],
    ['range', ['2024-01-01', new Date('2024-12-31')], 'INVALID_ARRAY_VALUE'],
    ['terms', [20240101], 'INVALID_ARRAY_VALUE'],
  ])('%s rejects non-string value %j', (op, value, code) => {
    expectCode(() => buildJsonbQuery('data', date(op, value), iso), code);
  });

  it('rejects non-string array-element values', () => {
    expectCode(
      () =>
        buildJsonbQuery(
          'data',
          one({ field: 'ds', dataType: 'array', elementType: 'date', operator: 'eq', value: new Date() }),
          iso,
        ),
      'INVALID_SCALAR_VALUE',
    );
  });

  it('throws INVALID_DIALECT with the jsonpath dialect', () => {
    expectCode(() => buildJsonbQuery('data', date('gt', '2024-01-01'), { ...iso, dialect: 'jsonpath' }), 'INVALID_DIALECT');
    expectCode(
      () => buildNamedJsonbQuery('data', date('gt', '2024-01-01'), { ...iso, dialect: 'jsonpath' }),
      'INVALID_DIALECT',
    );
  });

  it("dateMode 'cast' equals the default output", () => {
    const f = date('range', [new Date('2024-01-01'), '2024-12-31']);
    expect(buildJsonbQuery('data', f, { dateMode: 'cast' })).toEqual(buildJsonbQuery('data', f));
    expect(buildJsonbQuery('data', f).where).toBe(
      `(case when jsonb_typeof("data" #> $1) = 'string' and ("data" #>> $1) ~ '${DATE_SHAPE}' then (("data" #>> $1)::timestamptz between $2 and $3) else false end)`,
    );
  });
});

describe('dateMode: isoText ORDER BY', () => {
  it('sorts date fields as text under COLLATE "C" with nulls handling', () => {
    expect(
      buildJsonbOrderBy(
        'data',
        [
          { field: 'd', dataType: 'date', direction: 'desc', nulls: 'last' },
          { field: 'n', dataType: 'numeric' },
        ],
        iso,
      ),
    ).toEqual({
      orderBy: '("data" #>> $1) COLLATE "C" desc nulls last, (case when jsonb_typeof("data" #> $2) = \'number\' then ("data" #>> $2)::numeric end) asc',
      values: [['d'], ['n']],
    });
  });

  it('named variant honours dateMode', () => {
    expect(buildNamedJsonbOrderBy('data', [{ field: 'd', dataType: 'date' }], iso).orderBy).toBe(
      '("data" #>> :p1) COLLATE "C" asc',
    );
  });

  it("dateMode 'cast' equals the default output", () => {
    const sorts = [{ field: 'd', dataType: 'date' as const }];
    expect(buildJsonbOrderBy('data', sorts, { dateMode: 'cast' })).toEqual(buildJsonbOrderBy('data', sorts));
  });
});

describe('a date condition value must be shaped like a date', () => {
  const codeOf = (fn: () => unknown): string | undefined => {
    try {
      fn();
    } catch (error) {
      return (error as { code?: string }).code;
    }
    return undefined;
  };
  const elements = (operator: string, value: unknown) =>
    one({ field: 'ds', dataType: 'array', elementType: 'date', operator, value } as JsonbCondition);
  const inElem = (operator: string, value: unknown) =>
    one({
      field: 'items', dataType: 'array', elementType: 'object', operator: 'elemmatch',
      filters: date(operator, value),
    } as JsonbCondition);
  const BAD = ['garbage', '', '2026-01-15 08:00:00+00', '2026-01-15T08:00:00', '2026-1-5', ' 2026-01-15', '20260115'];
  const GOOD = ['2026-01-15', '2026-01-15T08:00:00Z', '2026-01-15T08:00:00.123+08:00', new Date(0)];

  describe.each(['legacy', 'jsonpath'] as const)('%s, dateMode cast', (dialect) => {
    it.each(BAD)('refuses %j', (value) => {
      expect(codeOf(() => buildJsonbQuery('data', date('gte', value), { dialect }))).toBe('INVALID_SCALAR_VALUE');
      expect(codeOf(() => buildJsonbQuery('data', date('range', ['2026-01-01', value]), { dialect }))).toBe('INVALID_ARRAY_VALUE');
      expect(codeOf(() => buildJsonbQuery('data', date('terms', [value]), { dialect }))).toBe('INVALID_ARRAY_VALUE');
      expect(codeOf(() => buildJsonbQuery('data', elements('eq', value), { dialect }))).toBe('INVALID_SCALAR_VALUE');
      expect(codeOf(() => buildJsonbQuery('data', inElem('lt', value), { dialect }))).toBe('INVALID_SCALAR_VALUE');
    });
    it.each(GOOD)('accepts %o', (value) => {
      expect(codeOf(() => buildJsonbQuery('data', date('gte', value), { dialect }))).toBeUndefined();
      expect(codeOf(() => buildJsonbQuery('data', date('range', [value, value]), { dialect }))).toBeUndefined();
      expect(codeOf(() => buildJsonbQuery('data', elements('eq', value), { dialect }))).toBeUndefined();
      expect(codeOf(() => buildJsonbQuery('data', inElem('lt', value), { dialect }))).toBeUndefined();
    });
  });

  it('isoText compares text, so it keeps taking any string (and only strings)', () => {
    for (const value of BAD) {
      expect(codeOf(() => buildJsonbQuery('data', date('gte', value), iso))).toBeUndefined();
      expect(codeOf(() => buildJsonbQuery('data', inElem('lt', value), iso))).toBeUndefined();
    }
    expect(codeOf(() => buildJsonbQuery('data', date('gte', new Date(0)), iso))).toBe('INVALID_SCALAR_VALUE');
  });

  it('validateJsonbFilter follows the same rule, by its dateMode option (default cast)', () => {
    for (const value of BAD) {
      expect(validateJsonbFilter(date('gte', value))).toMatchObject({ ok: false, issues: [{ kind: 'type_mismatch', path: 'filters[0].value' }] });
      expect(validateJsonbFilter(date('gte', value), { dateMode: 'isoText' })).toEqual({ ok: true });
    }
    for (const value of GOOD) expect(validateJsonbFilter(date('gte', value))).toEqual({ ok: true });
    expect(validateJsonbFilter(date('gte', new Date(0)), { dateMode: 'isoText' })).toMatchObject({ ok: false });
    expect(validateJsonbFilter(date('gte', '2024-01-01T00:00:00.000Z'), { dateMode: 'isoText' })).toEqual({ ok: true });
  });
});

import { describe, it, expect } from 'vitest';
import { buildJsonbQuery } from './build';
import { buildNamedJsonbQuery } from './named-params';
import { buildJsonbOrderBy, buildNamedJsonbOrderBy } from './order-by';
import { JsonbQueryError } from './errors';
import { dateTextGuard, ISO_TEXT_SHAPE, ISO_TEXT_SHAPES } from './dialect';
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
  const STRING = `jsonb_typeof("data" #> $1) = 'string'`;
  const DATE_FORM = `("data" #>> $1) ~ '${ISO_TEXT_SHAPES[10]}'`;

  it('eq compares text under COLLATE "C", with a stored string only', () => {
    expect(buildJsonbQuery('data', date('eq', '2024-01-02'), iso)).toEqual({
      where: `((("data" #>> $1) COLLATE "C" = $2) and ${STRING})`,
      values: [['d'], '2024-01-02'],
      from: [],
    });
  });

  it.each([
    ['gt', '>'],
    ['gte', '>='],
    ['lt', '<'],
    ['lte', '<='],
  ])('%s orders text under COLLATE "C", with a stored string of the same form only', (op, sql) => {
    expect(buildJsonbQuery('data', date(op, '2024-01-02'), iso)).toEqual({
      where: `((("data" #>> $1) COLLATE "C" ${sql} $2) and ${STRING} and ${DATE_FORM})`,
      values: [['d'], '2024-01-02'],
      from: [],
    });
  });

  it('a datetime value is ordered against stored datetimes only', () => {
    expect(buildJsonbQuery('data', date('gte', '2024-01-02T00:00:00.000Z'), iso).where).toBe(
      `((("data" #>> $1) COLLATE "C" >= $2) and ${STRING} and ("data" #>> $1) ~ '${ISO_TEXT_SHAPES[24]}')`,
    );
  });

  it('neq is the null-safe negation of eq', () => {
    expect(buildJsonbQuery('data', date('neq', '2024-01-02'), iso)).toEqual({
      where: `(not coalesce(((("data" #>> $1) COLLATE "C" = $2) and ${STRING}), false))`,
      values: [['d'], '2024-01-02'],
      from: [],
    });
  });

  it('range renders between with string params', () => {
    expect(buildJsonbQuery('data', date('range', ['2024-01-01', '2024-12-31']), iso)).toEqual({
      where: `((("data" #>> $1) COLLATE "C" between $2 and $3) and ${STRING} and ${DATE_FORM})`,
      values: [['d'], '2024-01-01', '2024-12-31'],
      from: [],
    });
  });

  it('terms renders = ANY($n::text[]) and may mix the two forms', () => {
    expect(buildJsonbQuery('data', date('terms', ['2024-01-01', '2024-01-02T00:00:00.000Z']), iso)).toEqual({
      where: `((("data" #>> $1) COLLATE "C" = ANY($2::text[])) and ${STRING})`,
      values: [['d'], ['2024-01-01', '2024-01-02T00:00:00.000Z']],
      from: [],
    });
  });

  it('scalar-array date elements follow the same rule, element by element', () => {
    const { where, values } = buildJsonbQuery(
      'data',
      one({ field: 'ds', dataType: 'array', elementType: 'date', operator: 'gte', value: '2024-01-01' }),
      iso,
    );
    expect(where).toContain(
      `as e1(v) where (((e1.v #>> '{}') COLLATE "C" >= $2) and jsonb_typeof(e1.v) = 'string' and (e1.v #>> '{}') ~ '${ISO_TEXT_SHAPES[10]}')`,
    );
    expect(where).not.toContain('timestamptz');
    expect(values).toEqual([['ds'], '2024-01-01']);
  });

  it.each([
    ['2024-01-01T00:00:00Z'],
    ['2024-01-01T00:00:00.000+00:00'],
    ['2024-01-01 00:00:00.000Z'],
    ['2024/01/01'],
    ['garbage'],
    [''],
  ])('refuses the value %j: it is neither of the two forms', (value) => {
    expectCode(() => buildJsonbQuery('data', date('gte', value), iso), 'INVALID_SCALAR_VALUE');
    expectCode(() => buildJsonbQuery('data', date('eq', value), iso), 'INVALID_SCALAR_VALUE');
    expectCode(() => buildJsonbQuery('data', date('terms', ['2024-01-01', value]), iso), 'INVALID_ARRAY_VALUE');
  });

  it('refuses a range from a date to a datetime', () => {
    expectCode(() => buildJsonbQuery('data', date('range', ['2024-01-01', '2024-01-02T00:00:00.000Z']), iso), 'INVALID_ARRAY_VALUE');
    expect(validateJsonbFilter(date('range', ['2024-01-01', '2024-01-02T00:00:00.000Z']), iso)).toMatchObject({
      ok: false,
      issues: [{ kind: 'invalid', path: 'filters[0].value' }],
    });
    expect(validateJsonbFilter(date('range', ['2024-01-01', '2024-01-02']), iso)).toEqual({ ok: true });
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
    expect(buildNamedJsonbQuery('data', date('eq', '2024-01-01'), iso).where).toBe(
      `((("data" #>> :p1) COLLATE "C" = :p2) and jsonb_typeof("data" #> :p1) = 'string')`,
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
      `(case when jsonb_typeof("data" #> $1) = 'string' and ${dateTextGuard('("data" #>> $1)')} then ((case when char_length(("data" #>> $1)) = 10 then ("data" #>> $1) || 'T00:00:00Z' else ("data" #>> $1) end)::timestamptz between $2 and $3) else false end)`,
    );
    // A plain date is sent as midnight UTC, whatever the session TimeZone; a Date is a moment already.
    expect(buildJsonbQuery('data', f).values).toEqual([['d'], new Date('2024-01-01'), '2024-12-31T00:00:00Z']);
    expect(buildJsonbQuery('data', date('terms', ['2024-01-01', '2024-01-02T08:00:00+08:00'])).values[1]).toEqual(
      ['2024-01-01T00:00:00Z', '2024-01-02T08:00:00+08:00'],
    );
  });
});

describe('dateMode: isoText ORDER BY', () => {
  it('sorts date fields as text under COLLATE "C"; a value in neither form sorts as NULL', () => {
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
      orderBy: `(case when jsonb_typeof("data" #> $1) = 'string' and ("data" #>> $1) ~ '${ISO_TEXT_SHAPE}' then ("data" #>> $1) COLLATE "C" end) desc nulls last, (case when jsonb_typeof("data" #> $2) = 'number' then ("data" #>> $2)::numeric end) asc`,
      values: [['d'], ['n']],
    });
  });

  it('named variant honours dateMode', () => {
    expect(buildNamedJsonbOrderBy('data', [{ field: 'd', dataType: 'date' }], iso).orderBy).toBe(
      `(case when jsonb_typeof("data" #> :p1) = 'string' and ("data" #>> :p1) ~ '${ISO_TEXT_SHAPE}' then ("data" #>> :p1) COLLATE "C" end) asc`,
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
  const BAD = ['garbage', '', '2026-01-15 08:00:00+00', '2026-01-15T08:00:00', '2026-1-5', ' 2026-01-15', '20260115', '2026-01-15T24:00:00Z', '2026-01-15T08:00:00+16:00'];
  const GOOD = ['2026-01-15', '2026-01-15T08:00:00Z', '2026-01-15T08:00:00.123+08:00', new Date(0)];

  describe.each(['legacy', 'jsonpath'] as const)('%s, dateMode cast', (dialect) => {
    // isoText casts nothing, so it checks the form only; with a cast the day must exist.
    it.each([...BAD, '2026-02-30', '2026-13-01'])('refuses %j', (value) => {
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

  it('isoText takes the two fixed-width forms only', () => {
    for (const value of [...BAD, '2026-01-15T08:00:00Z', '2026-01-15T08:00:00.123+08:00', new Date(0)]) {
      expect(codeOf(() => buildJsonbQuery('data', date('gte', value), iso))).toBe('INVALID_SCALAR_VALUE');
      expect(codeOf(() => buildJsonbQuery('data', inElem('lt', value), iso))).toBe('INVALID_SCALAR_VALUE');
    }
    for (const value of ['2026-01-15', '2026-01-15T08:00:00.123Z']) {
      expect(codeOf(() => buildJsonbQuery('data', date('gte', value), iso))).toBeUndefined();
      expect(codeOf(() => buildJsonbQuery('data', elements('eq', value), iso))).toBeUndefined();
      expect(codeOf(() => buildJsonbQuery('data', inElem('lt', value), iso))).toBeUndefined();
    }
  });

  it('validateJsonbFilter follows the same rule, by its dateMode option (default cast)', () => {
    for (const value of BAD) {
      expect(validateJsonbFilter(date('gte', value))).toMatchObject({ ok: false, issues: [{ kind: 'type_mismatch', path: 'filters[0].value' }] });
      expect(validateJsonbFilter(date('gte', value), { dateMode: 'isoText' })).toMatchObject({ ok: false, issues: [{ kind: 'type_mismatch', path: 'filters[0].value' }] });
    }
    for (const value of GOOD) expect(validateJsonbFilter(date('gte', value))).toEqual({ ok: true });
    expect(validateJsonbFilter(date('gte', new Date(0)), { dateMode: 'isoText' })).toMatchObject({ ok: false });
    expect(validateJsonbFilter(date('gte', '2024-01-01T00:00:00.000Z'), { dateMode: 'isoText' })).toEqual({ ok: true });
  });
});

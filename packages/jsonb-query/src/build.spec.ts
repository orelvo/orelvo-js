import { describe, it, expect } from 'vitest';
import { buildJsonbQuery } from './build';
import type { JsonbFilterGroup } from './types';
import { JsonbQueryError } from './errors';

describe('buildJsonbQuery', () => {
  it('builds a single-condition where with contiguous params (legacy default)', () => {
    const filter: JsonbFilterGroup = {
      logic: 'and',
      filters: [{ field: 'age', dataType: 'numeric', operator: 'gt', value: 18 }],
    };
    expect(buildJsonbQuery('data', filter)).toEqual({
      where: `(case when jsonb_typeof("data" #> $1) = 'number' then (("data" #>> $1)::numeric > $2) else false end)`,
      values: [['age'], 18],
      from: [],
    });
  });

  it('joins conditions with the group logic and numbers params globally', () => {
    const filter: JsonbFilterGroup = {
      logic: 'and',
      filters: [
        { field: 'name', dataType: 'string', operator: 'eq', value: 'bob' },
        { field: 'age', dataType: 'numeric', operator: 'gte', value: 18 },
      ],
    };
    expect(buildJsonbQuery('data', filter)).toEqual({
      where: `((("data" #>> $1) = $2) and jsonb_typeof("data" #> $1) = 'string') and (case when jsonb_typeof("data" #> $3) = 'number' then (("data" #>> $3)::numeric >= $4) else false end)`,
      values: [['name'], 'bob', ['age'], 18],
      from: [],
    });
  });

  it('wraps nested groups in parentheses', () => {
    const filter: JsonbFilterGroup = {
      logic: 'and',
      filters: [
        { field: 'name', dataType: 'string', operator: 'eq', value: 'bob' },
        {
          logic: 'or',
          filters: [
            { field: 'age', dataType: 'numeric', operator: 'gte', value: 18 },
            { field: 'vip', dataType: 'boolean', operator: 'eq', value: true },
          ],
        },
      ],
    };
    const r = buildJsonbQuery('data', filter);
    expect(r.where).toBe(
      `((("data" #>> $1) = $2) and jsonb_typeof("data" #> $1) = 'string') and ((case when jsonb_typeof("data" #> $3) = 'number' then (("data" #>> $3)::numeric >= $4) else false end) or (case when jsonb_typeof("data" #> $5) = 'boolean' then (("data" #>> $5)::boolean = $6) else false end))`,
    );
    expect(r.values).toEqual([['name'], 'bob', ['age'], 18, ['vip'], true]);
  });

  it('honours paramOffset', () => {
    const filter: JsonbFilterGroup = {
      logic: 'and',
      filters: [{ field: 'age', dataType: 'numeric', operator: 'gt', value: 18 }],
    };
    expect(buildJsonbQuery('data', filter, { paramOffset: 5 }).where).toBe(
      `(case when jsonb_typeof("data" #> $6) = 'number' then (("data" #>> $6)::numeric > $7) else false end)`,
    );
  });

  it('switches to the jsonpath dialect', () => {
    const filter: JsonbFilterGroup = {
      logic: 'and',
      filters: [{ field: 'name', dataType: 'string', operator: 'eq', value: 'bob' }],
    };
    expect(buildJsonbQuery('data', filter, { dialect: 'jsonpath' })).toEqual({
      where: 'jsonb_path_exists("data", $1::jsonpath, $2::jsonb, true)',
      values: ['strict $."name" ? (@ == $v)', { v: 'bob' }],
      from: [],
    });
  });

  it('emits the logic boolean identity for an empty group', () => {
    expect(buildJsonbQuery('data', { logic: 'and', filters: [] })).toEqual({ where: 'true', values: [], from: [] });
    expect(buildJsonbQuery('data', { logic: 'or', filters: [] }).where).toBe('false');
  });

  it('empty inner groups participate as their identity', () => {
    expect(
      buildJsonbQuery('data', {
        logic: 'and',
        filters: [
          { field: 'name', dataType: 'string', operator: 'eq', value: 'bob' },
          { logic: 'or', filters: [] },
        ],
      }).where,
    ).toBe(`((("data" #>> $1) = $2) and jsonb_typeof("data" #> $1) = 'string') and (false)`);
  });

  it('does not mutate across calls (fresh state each time)', () => {
    const filter: JsonbFilterGroup = {
      logic: 'and',
      filters: [{ field: 'age', dataType: 'numeric', operator: 'gt', value: 1 }],
    };
    const a = buildJsonbQuery('data', filter);
    const b = buildJsonbQuery('data', filter);
    expect(a).toEqual(b);
  });

  it('rejects an invalid column', () => {
    expect(() =>
      buildJsonbQuery('data; DROP', { logic: 'and', filters: [] }),
    ).toThrow(/invalid jsonb column/i);
  });

  it('throws for an unknown dialect', () => {
    expect(() =>
      buildJsonbQuery('data', { logic: 'and', filters: [] }, {
        dialect: 'nope' as never,
      }),
    ).toThrow(/unknown jsonb dialect/i);
  });

  it('rejects an operator that is invalid for the data type', () => {
    const bad = (dataType: never, operator: never) =>
      () => buildJsonbQuery('data', {
        logic: 'and',
        filters: [{ field: 'x', dataType, operator, value: 1 as never }],
      });
    expect(bad('boolean' as never, 'gt' as never)).toThrow(/unsupported operator "gt" for type "boolean"/i);
    expect(bad('string' as never, 'haskey' as never)).toThrow(/unsupported operator "haskey" for type "string"/i);
    expect(bad('numeric' as never, 'startswith' as never)).toThrow(/unsupported operator "startswith" for type "numeric"/i);
  });

  it('composes three levels of nesting with contiguous params', () => {
    const r = buildJsonbQuery('data', {
      logic: 'and',
      filters: [
        { field: 'a', dataType: 'string', operator: 'eq', value: 'x' },
        {
          logic: 'or',
          filters: [
            { field: 'b', dataType: 'numeric', operator: 'gt', value: 1 },
            {
              logic: 'and',
              filters: [
                { field: 'c', dataType: 'string', operator: 'eq', value: 'y' },
                { field: 'd', dataType: 'boolean', operator: 'eq', value: true },
              ],
            },
          ],
        },
      ],
    });
    // params run $1..$8 in order; each nested group is wrapped exactly once
    expect(r.where).toBe(
      `((("data" #>> $1) = $2) and jsonb_typeof("data" #> $1) = 'string') and ((case when jsonb_typeof("data" #> $3) = 'number' then (("data" #>> $3)::numeric > $4) else false end) or (((("data" #>> $5) = $6) and jsonb_typeof("data" #> $5) = 'string') and (case when jsonb_typeof("data" #> $7) = 'boolean' then (("data" #>> $7)::boolean = $8) else false end)))`,
    );
    expect(r.values).toEqual([['a'], 'x', ['b'], 1, ['c'], 'y', ['d'], true]);
  });

  // Phase 2 condition types (object / scalar-array / elemmatch) are dispatched
  // and rendered by buildJsonbQuery as of Task 13; full end-to-end coverage
  // lives in the "buildJsonbQuery — phase 2" describe block below. This block
  // only guards that scalar rendering on the same field is unaffected.
  describe('phase-2 condition types', () => {
    it('still renders scalar conditions on the same field (no scalar regression)', () => {
      expect(
        buildJsonbQuery('data', {
          logic: 'and',
          filters: [{ field: 'profile', dataType: 'string', operator: 'eq', value: 'a' }],
        }),
      ).toEqual({
        where: `((("data" #>> $1) = $2) and jsonb_typeof("data" #> $1) = 'string')`,
        values: [['profile'], 'a'],
        from: [],
      });
    });
  });
});

const GUARD = (col: string, ph: string) =>
  `case when jsonb_typeof(${col} #> ${ph}) = 'array' then ${col} #> ${ph} else '[]'::jsonb end`;

describe('buildJsonbQuery — phase 2', () => {
  it('object conditions render identically in both dialects', () => {
    const filter: JsonbFilterGroup = {
      logic: 'and',
      filters: [{ field: 'profile', dataType: 'object', operator: 'eq', value: { vip: true } }],
    };
    const legacy = buildJsonbQuery('data', filter);
    expect(legacy).toEqual({
      where: '(("data" #> $1) = $2::jsonb)',
      values: [['profile'], '{"vip":true}'],
      from: [],
    });
    expect(buildJsonbQuery('data', filter, { dialect: 'jsonpath' })).toEqual(legacy);
  });

  it('array element eq — legacy EXISTS vs jsonpath [*] filter', () => {
    const filter: JsonbFilterGroup = {
      logic: 'and',
      filters: [{ field: 'tags', dataType: 'array', elementType: 'string', operator: 'eq', value: 'a' }],
    };
    expect(buildJsonbQuery('data', filter)).toEqual({
      where: `(exists (select 1 from jsonb_array_elements(${GUARD('"data"', '$1')}) as e1(v) where (((e1.v #>> '{}') = $2) and jsonb_typeof(e1.v) = 'string')))`,
      values: [['tags'], 'a'],
      from: [],
    });
    expect(buildJsonbQuery('data', filter, { dialect: 'jsonpath' })).toEqual({
      where: 'jsonb_path_exists("data", $1::jsonpath, $2::jsonb, true)',
      values: ['strict $."tags"[*] ? (@ == $v)', { v: 'a' }],
      from: [],
    });
  });

  it('sibling array conditions get unique aliases and contiguous params (legacy)', () => {
    const r = buildJsonbQuery('data', {
      logic: 'and',
      filters: [
        { field: 'tags', dataType: 'array', elementType: 'string', operator: 'eq', value: 'a' },
        { field: 'nums', dataType: 'array', elementType: 'numeric', operator: 'gt', value: 5 },
      ],
    });
    expect(r.where).toBe(
      `(exists (select 1 from jsonb_array_elements(${GUARD('"data"', '$1')}) as e1(v) where (((e1.v #>> '{}') = $2) and jsonb_typeof(e1.v) = 'string'))) and ` +
        `(exists (select 1 from jsonb_array_elements(${GUARD('"data"', '$3')}) as e2(v) where (case when jsonb_typeof(e2.v) = 'number' then ((e2.v #>> '{}')::numeric > $4) else false end)))`,
    );
    expect(r.values).toEqual([['tags'], 'a', ['nums'], 5]);
  });

  it('containsall is identical in both dialects', () => {
    const filter: JsonbFilterGroup = {
      logic: 'and',
      filters: [{ field: 'tags', dataType: 'array', elementType: 'string', operator: 'containsall', value: ['a', 'b'] }],
    };
    const legacy = buildJsonbQuery('data', filter);
    expect(legacy).toEqual({
      where: '(("data" #> $1) @> $2::jsonb)',
      values: [['tags'], '["a","b"]'],
      from: [],
    });
    expect(buildJsonbQuery('data', filter, { dialect: 'jsonpath' })).toEqual(legacy);
  });

  it('elemmatch end-to-end (legacy)', () => {
    const filter: JsonbFilterGroup = {
      logic: 'and',
      filters: [
        {
          field: 'items', dataType: 'array', elementType: 'object', operator: 'elemmatch',
          filters: {
            logic: 'and',
            filters: [
              { field: 'sku', dataType: 'string', operator: 'eq', value: 'x' },
              { field: 'qty', dataType: 'numeric', operator: 'gt', value: 1 },
            ],
          },
        },
      ],
    };
    expect(buildJsonbQuery('data', filter)).toEqual({
      where:
        `(exists (select 1 from jsonb_array_elements(${GUARD('"data"', '$1')}) as e1 ` +
        `where case when jsonb_typeof(e1.value) = 'object' then (((e1.value #>> $2) = $3) and jsonb_typeof(e1.value #> $2) = 'string') and (case when jsonb_typeof(e1.value #> $4) = 'number' then ((e1.value #>> $4)::numeric > $5) else false end) else false end))`,
      values: [['items'], ['sku'], 'x', ['qty'], 1],
      from: [],
    });
  });

  it('elemmatch end-to-end (jsonpath)', () => {
    const filter: JsonbFilterGroup = {
      logic: 'and',
      filters: [
        {
          field: 'items', dataType: 'array', elementType: 'object', operator: 'elemmatch',
          filters: {
            logic: 'and',
            filters: [
              { field: 'sku', dataType: 'string', operator: 'eq', value: 'x' },
              {
                logic: 'or',
                filters: [
                  { field: 'qty', dataType: 'numeric', operator: 'gt', value: 10 },
                  { field: 'flag', dataType: 'boolean', operator: 'eq', value: true },
                ],
              },
            ],
          },
        },
      ],
    };
    expect(buildJsonbQuery('data', filter, { dialect: 'jsonpath' })).toEqual({
      where: 'jsonb_path_exists("data", $1::jsonpath, $2::jsonb, true)',
      values: [
        'strict $."items"[*] ? (@.type() == "object" && (@."sku" == $v0 && (@."qty" > $v1 || @."flag" == $v2)))',
        { v0: 'x', v1: 10, v2: true },
      ],
      from: [],
    });
  });

  it('nested elemmatch recurses in both dialects', () => {
    const filter: JsonbFilterGroup = {
      logic: 'and',
      filters: [
        {
          field: 'orders', dataType: 'array', elementType: 'object', operator: 'elemmatch',
          filters: {
            logic: 'and',
            filters: [
              { field: 'status', dataType: 'string', operator: 'eq', value: 'open' },
              {
                field: 'lines', dataType: 'array', elementType: 'object', operator: 'elemmatch',
                filters: { logic: 'and', filters: [{ field: 'sku', dataType: 'string', operator: 'eq', value: 'x' }] },
              },
            ],
          },
        },
      ],
    };
    expect(buildJsonbQuery('data', filter)).toEqual({
      where:
        `(exists (select 1 from jsonb_array_elements(${GUARD('"data"', '$1')}) as e1 ` +
        `where case when jsonb_typeof(e1.value) = 'object' then (((e1.value #>> $2) = $3) and jsonb_typeof(e1.value #> $2) = 'string') and ` +
        `(exists (select 1 from jsonb_array_elements(${GUARD('e1.value', '$4')}) as e2 where case when jsonb_typeof(e2.value) = 'object' then (((e2.value #>> $5) = $6) and jsonb_typeof(e2.value #> $5) = 'string') else false end)) else false end))`,
      values: [['orders'], ['status'], 'open', ['lines'], ['sku'], 'x'],
      from: [],
    });
    expect(buildJsonbQuery('data', filter, { dialect: 'jsonpath' }).values).toEqual([
      'strict $."orders"[*] ? (@.type() == "object" && (@."status" == $v0 && exists (@."lines"[*] ? (@.type() == "object" && (@."sku" == $v1)))))',
      { v0: 'open', v1: 'x' },
    ]);
  });

  it('mixes scalar and phase-2 conditions with contiguous params and honours paramOffset', () => {
    const r = buildJsonbQuery(
      'data',
      {
        logic: 'and',
        filters: [
          { field: 'name', dataType: 'string', operator: 'eq', value: 'bob' },
          { field: 'profile', dataType: 'object', operator: 'contains', value: { vip: true } },
          { field: 'tags', dataType: 'array', elementType: 'string', operator: 'eq', value: 'a' },
        ],
      },
      { paramOffset: 1 },
    );
    expect(r.where).toBe(
      `((("data" #>> $2) = $3) and jsonb_typeof("data" #> $2) = 'string') and (("data" #> $4) @> $5::jsonb) and ` +
        `(exists (select 1 from jsonb_array_elements(${GUARD('"data"', '$6')}) as e1(v) where (((e1.v #>> '{}') = $7) and jsonb_typeof(e1.v) = 'string')))`,
    );
    expect(r.values).toEqual([['name'], 'bob', ['profile'], '{"vip":true}', ['tags'], 'a']);
  });

  it('allows object and scalar-array conditions inside elemmatch (both dialects)', () => {
    const filter: JsonbFilterGroup = {
      logic: 'and',
      filters: [
        {
          field: 'items', dataType: 'array', elementType: 'object', operator: 'elemmatch',
          filters: {
            logic: 'and',
            filters: [
              { field: 'sku', dataType: 'string', operator: 'eq', value: 'x' },
              { field: 'meta', dataType: 'object', operator: 'contains', value: { vip: true } },
            ],
          },
        },
      ],
    };
    // legacy: a single EXISTS shell, object leaf via @>
    const legacy = buildJsonbQuery('data', filter);
    expect(legacy.where).toContain('jsonb_array_elements(');
    expect(legacy.where).toContain('@>');
    // jsonpath: the object leaf forces the SQL EXISTS hybrid fallback, whose
    // body still renders each leaf through the jsonpath dialect.
    const jp = buildJsonbQuery('data', filter, { dialect: 'jsonpath' });
    expect(jp.where).toContain('jsonb_array_elements(');
    expect(jp.where).toContain('jsonb_path_exists(e1.value,');
    expect(jp.where).toContain('@>');
  });

  it('scalar-array neq inside elemmatch negates existence (both dialects)', () => {
    const filter: JsonbFilterGroup = {
      logic: 'and',
      filters: [
        {
          field: 'items', dataType: 'array', elementType: 'object', operator: 'elemmatch',
          filters: {
            logic: 'and',
            filters: [{ field: 'codes', dataType: 'array', elementType: 'string', operator: 'neq', value: 'x' }],
          },
        },
      ],
    };
    // legacy: outer EXISTS over elements; the inner scalar-array neq is a
    // negated nested EXISTS.
    const legacy = buildJsonbQuery('data', filter).where;
    expect(legacy).toContain("as e1 where case when jsonb_typeof(e1.value) = 'object' then (not coalesce((exists");
    expect(legacy).toContain("where (((e2.v #>> '{}') = $3) and jsonb_typeof(e2.v) = 'string')");
    // jsonpath: native path predicate with the negated inner exists.
    const jp = buildJsonbQuery('data', filter, { dialect: 'jsonpath' });
    expect(jp.values[0]).toContain('((exists (@."codes"[*] ? (@ == $v0))) is unknown || !(exists (@."codes"[*] ? (@ == $v0))))');
  });

  it('elemmatch with empty OWN filters throws; empty NESTED group renders as identity', () => {
    const empty: JsonbFilterGroup = {
      logic: 'and',
      filters: [
        {
          field: 'items', dataType: 'array', elementType: 'object', operator: 'elemmatch',
          filters: { logic: 'and', filters: [] },
        },
      ],
    };
    expect(() => buildJsonbQuery('data', empty)).toThrow(/requires a filter group/i);

    const nestedEmpty: JsonbFilterGroup = {
      logic: 'and',
      filters: [
        {
          field: 'items', dataType: 'array', elementType: 'object', operator: 'elemmatch',
          filters: { logic: 'and', filters: [{ logic: 'or', filters: [] }] },
        },
      ],
    };
    // legacy renders `then (false)`; jsonpath renders the `1 == 0` identity.
    expect(buildJsonbQuery('data', nestedEmpty).where).toContain("where case when jsonb_typeof(e1.value) = 'object' then (false) else false end");
    expect(buildJsonbQuery('data', nestedEmpty, { dialect: 'jsonpath' }).values[0]).toContain('1 == 0');
  });

  it('rejects invalid phase-2 operator combinations', () => {
    const one = (f: unknown) => () =>
      buildJsonbQuery('data', { logic: 'and', filters: [f as never] });
    expect(one({ field: 'p', dataType: 'object', operator: 'gt', value: {} })).toThrow(
      /unsupported operator "gt" for type "object"/i,
    );
    expect(
      one({ field: 'i', dataType: 'array', elementType: 'object', operator: 'eq', value: {} }),
    ).toThrow(/use "elemmatch"/i);
  });
});

describe('buildJsonbQuery — nor/not logical operators', () => {
  const GUARD2 = (col: string, ph: string) =>
    `case when jsonb_typeof(${col} #> ${ph}) = 'array' then ${col} #> ${ph} else '[]'::jsonb end`;

  it('not negates the conjunction of its children', () => {
    expect(
      buildJsonbQuery('data', {
        logic: 'not',
        filters: [
          { field: 'name', dataType: 'string', operator: 'eq', value: 'bob' },
          { field: 'age', dataType: 'numeric', operator: 'gt', value: 18 },
        ],
      }),
    ).toEqual({
      where: `(not coalesce((((("data" #>> $1) = $2) and jsonb_typeof("data" #> $1) = 'string') and (case when jsonb_typeof("data" #> $3) = 'number' then (("data" #>> $3)::numeric > $4) else false end)), false))`,
      values: [['name'], 'bob', ['age'], 18],
      from: [],
    });
  });

  it('nor negates the disjunction of its children', () => {
    expect(
      buildJsonbQuery('data', {
        logic: 'nor',
        filters: [
          { field: 'name', dataType: 'string', operator: 'eq', value: 'bob' },
          { field: 'age', dataType: 'numeric', operator: 'gt', value: 18 },
        ],
      }).where,
    ).toBe(`(not coalesce((((("data" #>> $1) = $2) and jsonb_typeof("data" #> $1) = 'string') or (case when jsonb_typeof("data" #> $3) = 'number' then (("data" #>> $3)::numeric > $4) else false end)), false))`);
  });

  it('expresses array not-contains in both dialects', () => {
    const filter: JsonbFilterGroup = {
      logic: 'not',
      filters: [
        { field: 'tags', dataType: 'array', elementType: 'string', operator: 'eq', value: 'a' },
      ],
    };
    expect(buildJsonbQuery('data', filter)).toEqual({
      where: `(not coalesce(((exists (select 1 from jsonb_array_elements(${GUARD2('"data"', '$1')}) as e1(v) where (((e1.v #>> '{}') = $2) and jsonb_typeof(e1.v) = 'string')))), false))`,
      values: [['tags'], 'a'],
      from: [],
    });
    expect(buildJsonbQuery('data', filter, { dialect: 'jsonpath' })).toEqual({
      where: '(not coalesce((jsonb_path_exists("data", $1::jsonpath, $2::jsonb, true)), false))',
      values: ['strict $."tags"[*] ? (@ == $v)', { v: 'a' }],
      from: [],
    });
  });

  it('wraps a nested not group inside an and group', () => {
    expect(
      buildJsonbQuery('data', {
        logic: 'and',
        filters: [
          { field: 'name', dataType: 'string', operator: 'eq', value: 'bob' },
          {
            logic: 'not',
            filters: [{ field: 'vip', dataType: 'boolean', operator: 'eq', value: true }],
          },
        ],
      }).where,
    ).toBe(`((("data" #>> $1) = $2) and jsonb_typeof("data" #> $1) = 'string') and ((not coalesce(((case when jsonb_typeof("data" #> $3) = 'boolean' then (("data" #>> $3)::boolean = $4) else false end)), false)))`);
  });

  it('supports not groups inside elemmatch (legacy)', () => {
    expect(
      buildJsonbQuery('data', {
        logic: 'and',
        filters: [
          {
            field: 'items', dataType: 'array', elementType: 'object', operator: 'elemmatch',
            filters: {
              logic: 'and',
              filters: [
                { field: 'sku', dataType: 'string', operator: 'eq', value: 'x' },
                {
                  logic: 'not',
                  filters: [{ field: 'qty', dataType: 'numeric', operator: 'gt', value: 5 }],
                },
              ],
            },
          },
        ],
      }).where,
    ).toBe(
      `(exists (select 1 from jsonb_array_elements(${GUARD2('"data"', '$1')}) as e1 ` +
        `where case when jsonb_typeof(e1.value) = 'object' then (((e1.value #>> $2) = $3) and jsonb_typeof(e1.value #> $2) = 'string') and ((not coalesce(((case when jsonb_typeof(e1.value #> $4) = 'number' then ((e1.value #>> $4)::numeric > $5) else false end)), false))) else false end))`,
    );
  });

  it('emits identity for empty not/nor groups', () => {
    expect(buildJsonbQuery('data', { logic: 'not', filters: [] }).where).toBe('false');
    expect(buildJsonbQuery('data', { logic: 'nor', filters: [] }).where).toBe('true');
  });
});

describe('buildJsonbQuery — array element neq', () => {
  const one = (f: JsonbFilterGroup['filters'][number]): JsonbFilterGroup => ({ logic: 'and', filters: [f] });

  it('jsonpath renders not coalesce(jsonb_path_exists(... == ...), false)', () => {
    expect(
      buildJsonbQuery('data', one({ field: 'tags', dataType: 'array', elementType: 'string', operator: 'neq', value: 'a' }), { dialect: 'jsonpath' }),
    ).toEqual({
      where: '(not coalesce(jsonb_path_exists("data", $1::jsonpath, $2::jsonb, true), false))',
      values: ['strict $."tags"[*] ? (@ == $v)', { v: 'a' }],
      from: [],
    });
  });
});

describe('buildJsonbQuery — array emptiness', () => {
  const one = (f: JsonbFilterGroup['filters'][number]): JsonbFilterGroup => ({ logic: 'and', filters: [f] });

  it('isempty renders identical SQL in both dialects', () => {
    const filter = one({ field: 'tags', dataType: 'array', elementType: 'string', operator: 'isempty' });
    const expected =
      "(case when jsonb_typeof(\"data\" #> $1) = 'array' then jsonb_array_length(\"data\" #> $1) = 0 else false end)";
    expect(buildJsonbQuery('data', filter).where).toBe(expected);
    expect(buildJsonbQuery('data', filter, { dialect: 'jsonpath' }).where).toBe(expected);
  });
});

describe('buildJsonbQuery — key existence & case-insensitive end-to-end', () => {
  const one = (f: JsonbFilterGroup['filters'][number]): JsonbFilterGroup => ({ logic: 'and', filters: [f] });

  it('haskey renders identical SQL in both dialects', () => {
    const filter = one({ field: 'profile', dataType: 'object', operator: 'haskey', value: 'vip' });
    const expected = { where: `(jsonb_typeof(("data" #> $1)) = 'object' and ("data" #> $1) ? $2)`, values: [['profile'], 'vip'], from: [] };
    expect(buildJsonbQuery('data', filter)).toEqual(expected);
    expect(buildJsonbQuery('data', filter, { dialect: 'jsonpath' })).toEqual(expected);
  });

  it('icontains renders per-dialect (lower() vs like_regex flag "i")', () => {
    const filter = one({ field: 'name', dataType: 'string', operator: 'icontains', value: 'Bob' });
    expect(buildJsonbQuery('data', filter)).toEqual({
      where: `((position(lower($2) in lower(("data" #>> $1))) > 0) and jsonb_typeof("data" #> $1) = 'string')`,
      values: [['name'], 'Bob'],
      from: [],
    });
    expect(buildJsonbQuery('data', filter, { dialect: 'jsonpath' })).toEqual({
      where: `jsonb_path_exists("data", $1::jsonpath, '{}', true)`,
      values: ['strict $."name" ? (@ like_regex "Bob" flag "i")'],
      from: [],
    });
  });
});

describe('buildJsonbQuery — the value must fit the declared type', () => {
  const one = (f: unknown): JsonbFilterGroup => ({ logic: 'and', filters: [f as never] });
  const code = (filter: JsonbFilterGroup, dialect: 'legacy' | 'jsonpath'): string | undefined => {
    try {
      buildJsonbQuery('data', filter, { dialect });
    } catch (error) {
      return (error as { code?: string }).code;
    }
    return undefined;
  };
  const elem = (c: unknown): unknown => ({ field: 'items', dataType: 'array', elementType: 'object', operator: 'elemmatch', filters: { logic: 'and', filters: [c] } });
  const scalar = (dataType: string, operator: string, value: unknown): unknown => ({ field: 'f', dataType, operator, value });
  const array = (elementType: string, operator: string, value: unknown): unknown => ({ field: 'f', dataType: 'array', elementType, operator, value });

  const refused: Array<[string, unknown, string]> = [
    ['numeric eq a numeric string', scalar('numeric', 'eq', '30'), 'INVALID_SCALAR_VALUE'],
    ['numeric eq text', scalar('numeric', 'eq', 'abc'), 'INVALID_SCALAR_VALUE'],
    ['numeric eq a boolean', scalar('numeric', 'eq', true), 'INVALID_SCALAR_VALUE'],
    ['numeric eq a Date', scalar('numeric', 'eq', new Date(0)), 'INVALID_SCALAR_VALUE'],
    ['numeric gt Infinity', scalar('numeric', 'gt', Infinity), 'INVALID_SCALAR_VALUE'],
    ['string eq a number', scalar('string', 'eq', 7), 'INVALID_SCALAR_VALUE'],
    ['string contains a number', scalar('string', 'contains', 7), 'INVALID_SCALAR_VALUE'],
    ['string ieq a boolean', scalar('string', 'ieq', true), 'INVALID_SCALAR_VALUE'],
    ['boolean eq text', scalar('boolean', 'eq', 'true'), 'INVALID_SCALAR_VALUE'],
    ['boolean neq a number', scalar('boolean', 'neq', 1), 'INVALID_SCALAR_VALUE'],
    ['date eq a number', scalar('date', 'eq', 1766534400000), 'INVALID_SCALAR_VALUE'],
    ['date eq a boolean', scalar('date', 'eq', true), 'INVALID_SCALAR_VALUE'],
    ['date eq an invalid Date', scalar('date', 'eq', new Date('nope')), 'INVALID_SCALAR_VALUE'],
    ['numeric terms with a string', scalar('numeric', 'terms', [1, '2']), 'INVALID_ARRAY_VALUE'],
    ['numeric range with a string', scalar('numeric', 'range', ['1', 5]), 'INVALID_ARRAY_VALUE'],
    ['string terms with a number', scalar('string', 'terms', ['a', 1]), 'INVALID_ARRAY_VALUE'],
    ['boolean terms with text', scalar('boolean', 'terms', [true, 'false']), 'INVALID_ARRAY_VALUE'],
    ['date range with a number', scalar('date', 'range', ['2026-01-01', 5]), 'INVALID_ARRAY_VALUE'],
    ['numeric element eq a string', array('numeric', 'eq', '1'), 'INVALID_SCALAR_VALUE'],
    ['string element eq a number', array('string', 'eq', 1), 'INVALID_SCALAR_VALUE'],
    ['boolean element eq text', array('boolean', 'eq', 'true'), 'INVALID_SCALAR_VALUE'],
    ['date element gt a number', array('date', 'gt', 5), 'INVALID_SCALAR_VALUE'],
    ['numeric element terms with a string', array('numeric', 'terms', [1, 'x']), 'INVALID_ARRAY_VALUE'],
    ['string element containsall with a number', array('string', 'containsall', ['a', 1]), 'INVALID_ARRAY_VALUE'],
    ['numeric element range with a boolean', array('numeric', 'range', [1, true]), 'INVALID_ARRAY_VALUE'],
    ['a string value with U+0000', scalar('string', 'eq', 'a\u0000b'), 'INVALID_SCALAR_VALUE'],
    ['a string value with a lone high surrogate', scalar('string', 'contains', 'a\uD83D'), 'INVALID_SCALAR_VALUE'],
    ['a string value with a lone low surrogate', scalar('string', 'eq', '\uDE00a'), 'INVALID_SCALAR_VALUE'],
    ['a date value with U+0000', scalar('date', 'eq', '2026-01-01\u0000'), 'INVALID_SCALAR_VALUE'],
    ['a terms item with U+0000', scalar('string', 'terms', ['a', '\u0000']), 'INVALID_ARRAY_VALUE'],
    ['an element value with a lone surrogate', array('string', 'eq', '\uD800'), 'INVALID_SCALAR_VALUE'],
    ['a key with U+0000', { field: 'f', dataType: 'object', operator: 'haskey', value: 'k\u0000' }, 'INVALID_SCALAR_VALUE'],
    ['a key list with a lone surrogate', { field: 'f', dataType: 'object', operator: 'hasanykey', value: ['k', '\uDC00'] }, 'INVALID_ARRAY_VALUE'],
    ['an object value holding U+0000', { field: 'f', dataType: 'object', operator: 'contains', value: { a: ['x\u0000'] } }, 'INVALID_OBJECT_VALUE'],
    ['an object value with a lone surrogate in a key', { field: 'f', dataType: 'object', operator: 'eq', value: { 'k\uD800': 1 } }, 'INVALID_OBJECT_VALUE'],
    ['a field with U+0000', { field: 'a.b\u0000', dataType: 'string', operator: 'eq', value: 'x' }, 'INVALID_FIELD'],
    ['a field with a lone surrogate', { field: '\uD800.b', dataType: 'string', operator: 'isnull' }, 'INVALID_FIELD'],
  ];

  describe.each(['legacy', 'jsonpath'] as const)('%s', (dialect) => {
    it.each(refused)('refuses %s', (_name, condition, expected) => {
      expect(code(one(condition), dialect)).toBe(expected);
    });
    it.each(refused.filter(([, c]) => (c as { dataType: string }).dataType !== 'object' || (c as { elementType?: string }).elementType))(
      'refuses %s inside elemmatch',
      (_name, condition, expected) => {
        expect(code(one(elem(condition)), dialect)).toBe(expected);
      },
    );
    it.each([
      scalar('string', 'eq', 'a😀b'),
      scalar('numeric', 'eq', 12345678901234567890n),
      scalar('numeric', 'range', [1, 2.5]),
      scalar('boolean', 'terms', [true, false]),
      scalar('date', 'eq', '2026-01-01'),
      scalar('date', 'range', [new Date(0), '2026-01-01T00:00:00Z']),
      array('date', 'gt', new Date(0)),
      array('numeric', 'containsall', [1, 2n]),
      // no value is read for these, whatever is passed
      scalar('numeric', 'isnull', 'x'),
      array('numeric', 'isempty', 'x'),
    ])('accepts %o', (condition) => {
      expect(code(one(condition), dialect)).toBeUndefined();
      expect(code(one(elem(condition)), dialect)).toBeUndefined();
    });
  });
});

describe('buildJsonbQuery — an object value is checked in the form that is sent', () => {
  const codeOf = (fn: () => unknown): string | undefined => {
    try {
      fn();
    } catch (error) {
      return error instanceof JsonbQueryError ? error.code : `not a JsonbQueryError: ${String(error)}`;
    }
    return undefined;
  };
  const object = (operator: string, value: unknown): JsonbFilterGroup => ({
    logic: 'and',
    filters: [{ field: 'o', dataType: 'object', operator, value } as never],
  });
  const inElem = (filter: JsonbFilterGroup): JsonbFilterGroup => ({
    logic: 'and',
    filters: [{ field: 'items', dataType: 'array', elementType: 'object', operator: 'elemmatch', filters: filter }],
  });
  const cyclic: Record<string, unknown> = { a: 1 };
  cyclic.self = cyclic;

  describe.each(['legacy', 'jsonpath'] as const)('%s', (dialect) => {
    it.each(['eq', 'neq', 'contains'])('%s refuses text that only toJSON brings in', (operator) => {
      const value = { a: { toJSON: () => 'x\u0000' } };
      expect(codeOf(() => buildJsonbQuery('data', object(operator, value), { dialect }))).toBe('INVALID_OBJECT_VALUE');
      expect(codeOf(() => buildJsonbQuery('data', inElem(object(operator, value)), { dialect }))).toBe('INVALID_OBJECT_VALUE');
      const key = { a: { toJSON: () => ({ 'k\uD800': 1 }) } };
      expect(codeOf(() => buildJsonbQuery('data', object(operator, key), { dialect }))).toBe('INVALID_OBJECT_VALUE');
    });
    it.each(['eq', 'neq', 'contains'])('%s refuses a cyclic value with a JsonbQueryError', (operator) => {
      expect(codeOf(() => buildJsonbQuery('data', object(operator, cyclic), { dialect }))).toBe('INVALID_OBJECT_VALUE');
      expect(codeOf(() => buildJsonbQuery('data', inElem(object(operator, cyclic)), { dialect }))).toBe('INVALID_OBJECT_VALUE');
    });
    it('binds exactly the text it checked, serialising once', () => {
      let calls = 0;
      const value = { a: { toJSON: () => (calls += 1) } };
      const { values } = buildJsonbQuery('data', object('contains', value), { dialect });
      expect(values).toEqual([['o'], '{"a":1}']);
      expect(calls).toBe(1);
    });
    it('does not mind text that toJSON takes away', () => {
      const value = { a: { raw: 'x\u0000', toJSON: () => 'x' } };
      expect(buildJsonbQuery('data', object('eq', value), { dialect }).values).toEqual([['o'], '{"a":"x"}']);
    });
  });
});

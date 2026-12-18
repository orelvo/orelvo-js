# @orelvo/jsonb-query

Parameterized PostgreSQL JSONB query builder. Turns a filter-metadata tree into
a safe, parameterized `WHERE` expression (node-postgres `$1, $2` placeholders).

## Installation

```bash
npm install @orelvo/jsonb-query
```

## Usage

```typescript
import { buildJsonbQuery } from '@orelvo/jsonb-query';

const { where, values } = buildJsonbQuery('data', {
  logic: 'and',
  filters: [
    { field: 'name', dataType: 'string', operator: 'eq', value: 'bob' },
    {
      logic: 'or',
      filters: [
        { field: 'age', dataType: 'numeric', operator: 'gte', value: 18 },
        { field: 'profile.vip', dataType: 'boolean', operator: 'eq', value: true },
      ],
    },
  ],
});

// where: (("data" #>> $1) = $2) and ((("data" #>> $3)::numeric >= $4) or (("data" #>> $5)::boolean = $6))
// values: [['name'], 'bob', ['age'], 18, ['profile','vip'], true]
await client.query(`SELECT * FROM t WHERE ${where}`, values);
```

### Dialects

```typescript
buildJsonbQuery('data', filter, { dialect: 'jsonpath' });
```

- `legacy` (default) — `#>>` extraction with casts. Works on all supported
  PostgreSQL versions.
- `jsonpath` — `jsonb_path_exists` with SQL/JSON path. Requires PostgreSQL 12+.
  `date` conditions render `jsonb_path_exists_tz` with `.datetime()` and
  require PostgreSQL 13+.

Both dialects accept the same filter metadata.

### Embedding in a larger query

Use `paramOffset` when the fragment follows existing parameters:

```typescript
const { where, values } = buildJsonbQuery('data', filter, { paramOffset: 1 });
await client.query(`SELECT * FROM t WHERE org_id = $1 AND ${where}`, [orgId, ...values]);
```

An empty filter group renders its boolean identity (`and`/`nor` → `true`,
`or`/`not` → `false`) rather than an empty string, so `WHERE ${where}` is always
valid SQL. An `elemmatch` still requires at least one condition.

### Named parameters (TypeORM QueryBuilder, Knex)

The positional `$N` output feeds `pg`, TypeORM raw queries, Prisma
(`$queryRawUnsafe`) and Kysely (`CompiledQuery.raw`) directly. Query layers
with **named** bindings don't accept `$N` — use `buildNamedJsonbQuery`:

```typescript
import { buildNamedJsonbQuery } from '@orelvo/jsonb-query';

const { where, params } = buildNamedJsonbQuery('data', filter);
// where:  '(("data" #>> :p1) = :p2)'
// params: { p1: ['name'], p2: 'bob' }
qb.andWhere(where, params); // TypeORM QueryBuilder / knex.whereRaw(where, params)
```

It accepts every `buildJsonbQuery` option plus `prefix` (default `"p"`);
`paramOffset` shifts the parameter *names* (`:p5`, …), which also avoids key
collisions when composing several fragments. Repeated placeholder references
(e.g. `startswith`) stay pointed at a single named param — something naive
positional-`?` conversion cannot express. To convert an existing positional
result instead, use the underlying `toNamedParams(result, prefix?)`.

## Validating a filter

`validateJsonbFilter` checks a filter without building SQL. Use it in a browser before sending a
filter, and on a server before running one. It never throws and reports every problem with its place
in the tree:

```typescript
import { validateJsonbFilter } from '@orelvo/jsonb-query';

const result = validateJsonbFilter(filter, {
  maxDepth: 5,
  maxConditions: 50,
  maxNodes: 100,
  maxValues: 100,
  maxStringLength: 1000,
  maxPathSegments: 4,
  fieldPattern: /^[A-Za-z0-9_.]+$/,
  rejectUnknownKeys: true,
});
// { ok: true }
// { ok: false, issues: [{ kind: 'type_mismatch', path: 'filters[0].value', message: 'expected a finite number' }] }
```

`kind` is one of `invalid`, `unsupported`, `type_mismatch` and `too_large`.

**Every limit is off unless you set it.** A server that takes filters from clients should set all of
them: with no limits a filter of 100,000 conditions is accepted and builds megabytes of SQL. A field
allowlist is your job too: any path can be queried, so a caller can probe fields you did not mean to
expose.

With `dataTypeOptional: true` a condition may leave out `dataType` (and an array condition its
`elementType`); the type is then read from the value (a string under a
comparison such as `gt` counts as a date). That suits a client that does not know the field
types and leaves them to a server. `buildJsonbQuery` itself always needs them.

It refuses the same values `buildJsonbQuery` refuses: the value must have the type the condition
declares (`numeric` takes a number, not `"30"`), a date value must be shaped like a date, and no
text may hold U+0000 or half of a surrogate pair. Date values depend on the mode you build with:
pass `dateMode: 'isoText'` next to the limits if you build with it (the default is `'cast'`).
It is stricter in two ways only: a text match (`contains`, `startswith`, …) may not be an empty
string, and a field may not be empty.

The operator tables it uses are exported as `JSONB_OPERATORS_BY_TYPE`, `JSONB_OBJECT_OPERATORS`,
`JSONB_ARRAY_OPERATORS_BY_ELEMENT` and `JSONB_LOGICS`.

### Integers beyond 2^53

A JavaScript number cannot hold such an integer exactly, so `buildJsonbQuery` and the validator
refuse it (`INVALID_SCALAR_VALUE` / `INVALID_ARRAY_VALUE`) rather than compare the wrong value. Pass
a `bigint` instead; both dialects compare it digit for digit, also inside `containsall` and inside
an object value:

```typescript
{ field: 'serial', dataType: 'numeric', operator: 'eq', value: 12345678901234567891n }
```

`JSON.parse` has already rounded the number by the time you see it, so an identifier this large is
better stored as a string.

## Errors

Every caller-input problem throws a `JsonbQueryError` carrying a stable `code`;
any other thrown type signals an internal bug.

```typescript
import { JsonbQueryError } from '@orelvo/jsonb-query';

try {
  buildJsonbQuery('data', filter);
} catch (e) {
  if (e instanceof JsonbQueryError) {
    // e.code: 'INVALID_COLUMN' | 'INVALID_DIALECT' | 'UNSUPPORTED_OPERATOR'
    //       | 'INVALID_ELEMENT_TYPE' | 'INVALID_SCALAR_VALUE' | 'INVALID_ARRAY_VALUE'
    //       | 'INVALID_OBJECT_VALUE' | 'EMPTY_FILTER_GROUP' | 'INVALID_PREFIX'
    //       | 'PARAM_MISMATCH' | 'INVALID_SORT'
  }
}
```

## Indexing

| Operators | Index that helps |
| --- | --- |
| object `contains`/`containsall` (`@>`), `haskey`/`hasanykey`/`hasallkeys` (`?`/`?|`/`?&`) | default `GIN (col jsonb_ops)` |
| `jsonpath` dialect predicates (`jsonb_path_exists(...)`) | none: GIN serves the `@?` / `@@` operators, not function calls, so these scan |
| `legacy` scalar comparisons on a hot path | b-tree **expression** index, e.g. `CREATE INDEX ON t ((data #>> '{status}'))` |
| `legacy` `date` comparisons / sorts with `dateMode: 'isoText'` | `CREATE INDEX ON t (((data #>> '{d}') COLLATE "C"))` (see [Date as ISO text](#date-as-iso-text)) |

`contains` / `icontains` / `startswith` / `istartswith` / `endswith` /
`iendswith` are **not** index-served (they scan); for heavy substring search use
a `pg_trgm` GIN index.

## Date as ISO text

By default `date` conditions and sorts cast the extracted text to
`::timestamptz` (only where it is shaped like a date, see
[Date values](#date-values)). That cast is not `IMMUTABLE`, so PostgreSQL refuses it in an
expression index. With `dateMode: 'isoText'` the text is compared as-is under
an explicit `COLLATE "C"` (bytewise), which is indexable:

```ts
buildJsonbQuery('data', {
  logic: 'and',
  filters: [{ field: 'd', dataType: 'date', operator: 'gt', value: '2024-01-01T00:00:00.000Z' }],
}, { dateMode: 'isoText' });
// where:  (("data" #>> $1) COLLATE "C" > $2)

buildJsonbOrderBy('data', [{ field: 'd', dataType: 'date', direction: 'desc' }], { dateMode: 'isoText' });
// orderBy: ("data" #>> $1) COLLATE "C" desc
```

```sql
CREATE INDEX ON t (((data #>> '{d}') COLLATE "C"));
```

Bytewise order equals chronological order **only** if every stored value and
every filter value uses the same fixed-width format. The caller normalizes at
write time; the builder never rewrites values:

- date: `YYYY-MM-DD`
- datetime: UTC, `YYYY-MM-DDTHH:MM:SS.sssZ` (always milliseconds, always `Z`, no offsets)
- do not mix the two formats in one field

Rules:

- **Legacy dialect only** — `dialect: 'jsonpath'` with `dateMode: 'isoText'`
  throws `JsonbQueryError` (`INVALID_DIALECT`).
- Applies to `eq`, `neq`, `gt`, `gte`, `lt`, `lte`, `range`, `terms`
  (`= ANY($n::text[])`) and to date elements of scalar arrays / `elemmatch`.
- Values must be strings (`Date` or numbers throw `INVALID_SCALAR_VALUE` /
  `INVALID_ARRAY_VALUE`).
- `COLLATE "C"` is explicit so results and index matching do not depend on the
  database's default collation.
- Other data types, and the default `dateMode: 'cast'`, are unchanged.

## Sorting

`buildJsonbOrderBy` turns sort metadata into a parameterized `ORDER BY` fragment,
reusing the same path extraction and casts as the `WHERE` builder. It is
**dialect-independent** (ordering always extracts a scalar; there is no jsonpath
ordering construct), so it takes no `dialect` option. Use `paramOffset` to
compose it after a `WHERE`:

```typescript
import { buildJsonbQuery, buildJsonbOrderBy } from '@orelvo/jsonb-query';

const { where, values } = buildJsonbQuery('data', filter);
const ob = buildJsonbOrderBy('data', [
  { field: 'age', dataType: 'numeric', direction: 'desc', nulls: 'last' },
  { field: 'name', dataType: 'string' }, // direction defaults to 'asc'
], { paramOffset: values.length });
// ob.orderBy:
//   (case when jsonb_typeof("data" #> $3) = 'number' then ("data" #>> $3)::numeric end) desc nulls last,
//   (case when jsonb_typeof("data" #> $4) = 'string' then ("data" #>> $4) COLLATE "C" end) asc
await client.query(
  `SELECT * FROM t WHERE ${where} ORDER BY ${ob.orderBy}`,
  [...values, ...ob.values],
);
```

`nulls` is optional; omit it to use PostgreSQL's default (`NULLS LAST` for `asc`,
`NULLS FIRST` for `desc`). Empty `sorts` yields an empty `orderBy` string (just
omit the `ORDER BY` clause). Only scalar `dataType`s are orderable; an invalid
`dataType` / `direction` / `nulls` throws `JsonbQueryError` with code
`INVALID_SORT`.

A sort looks at the stored type, like a condition does. A value of another type
sorts as `NULL` and never fails the query:

| `dataType` | Sorted | Sorts as `NULL` |
| --- | --- | --- |
| `string` | stored strings, by code point (`COLLATE "C"`): `"B"` before `"a"`, `"10"` before `"9"` | a stored number, boolean, object or array |
| `numeric` / `boolean` | stored numbers / booleans | anything else, such as the text `"30"` |
| `date` | stored strings shaped like a date (see [Date values](#date-values)) | anything else, such as `"not a date"`, `""` or a number |

The sort key is a `CASE` expression, so a plain index on `data #>> '{name}'`
does not serve the `ORDER BY`.

`buildJsonbOrderBy` has no dialect, so a date sort always follows the rule of
the legacy dialect, whichever dialect built the `WHERE`. With
`dialect: 'jsonpath'` a row can therefore match a date condition and still sort
as `NULL`, because jsonpath's `.datetime()` reads spellings the sort does not:

- a space instead of `T`: `2026-01-15 08:00:00+00:00`
- no offset: `2026-01-15T08:00:00`
- a one-element array: `["2026-01-15"]` (jsonpath unwraps it)

Store dates in the two shapes of [Date values](#date-values) and the filter and
the sort agree.

For named-binding query layers (TypeORM QueryBuilder, Knex), use
`buildNamedJsonbOrderBy` (`:pN` output) — the ORDER BY counterpart to
`buildNamedJsonbQuery`:

```typescript
const { orderBy, params } = buildNamedJsonbOrderBy('data', [
  { field: 'age', dataType: 'numeric', direction: 'desc' },
], { prefix: 'o' });
// orderBy: '("data" #>> :o1)::numeric desc'   params: { o1: ['age'] }
qb.addOrderBy(orderBy).setParameters(params);
```

## Safety

Condition **values** and **field paths** are always parameterized — never
interpolated into SQL. The **column** argument is a developer-provided
identifier: it is validated and quoted (`data`, `t.payload`), and anything that
is not a plain (optionally qualified) column reference is rejected.

> **API stability:** the exact SQL text this builder emits (casts, parentheses,
> alias names, jsonpath variable names) is an implementation detail and may
> change between minor versions — only the query **semantics** and the
> **parameterization contract** are stable. Don't snapshot-assert the generated
> strings in consumer tests; assert query results instead.

## Supported types & operators

| dataType                          | operators                                                                  |
| --------------------------------- | -------------------------------------------------------------------------- |
| `string`                          | `eq` `neq` `isnull` `isnotnull` `exists` `gt` `gte` `lt` `lte` `range` `contains` `startswith` `endswith` `terms` `icontains` `istartswith` `iendswith` `ieq` `ineq` |
| `numeric`                         | `eq` `neq` `isnull` `isnotnull` `exists` `gt` `gte` `lt` `lte` `range` `terms`      |
| `date`                            | `eq` `neq` `isnull` `isnotnull` `exists` `gt` `gte` `lt` `lte` `range` `terms`      |
| `boolean`                         | `eq` `neq` `isnull` `isnotnull` `exists` `terms`                                    |
| `object`                          | `eq` `neq` `contains` `isnull` `isnotnull` `exists` `haskey` `hasanykey` `hasallkeys`               |
| `array` + scalar `elementType`    | element ops (`neq` = value not present) + `containsall` + `isempty` `isnotempty` + `isnull` `isnotnull` `exists` |
| `array` + `elementType: 'object'` | `elemmatch`                                                                |

`range` takes a 2-element `[lo, hi]` value; `terms` takes a non-empty array.

### Nested objects

Dot paths reach nested scalars (`profile.vip`). `dataType: 'object'` compares the
object value itself — `eq`/`neq` are structural jsonb equality, `contains` is
jsonb containment (`@>`):

```typescript
{ field: 'profile', dataType: 'object', operator: 'contains', value: { vip: true } }
// legacy & jsonpath: (("data" #> $1) @> $2::jsonb)   values: [['profile'], '{"vip":true}']
```

Object conditions render the same SQL in both dialects (SQL/JSON path predicates
cannot compare non-scalar values), and `@>` is GIN-indexable.

### Key existence (object)

`haskey` / `hasanykey` / `hasallkeys` test for the presence of object **keys**
(jsonb `?` / `?|` / `?&`), regardless of the value at that key — distinct from
`isnotnull`, which tests the value (a key present with a JSON `null` value is
`haskey: true` but `isnotnull: false`). They hold for **objects only**: an array
holding `"vip"` or the bare string `"vip"` does not have the key `vip`, although
the raw jsonb operators would say so.

```typescript
{ field: 'profile', dataType: 'object', operator: 'haskey', value: 'vip' }
//  (("data" #> $1) ? $2)              values: [['profile'], 'vip']
{ field: 'profile', dataType: 'object', operator: 'hasanykey', value: ['vip','premium'] }
//  (("data" #> $1) ?| $2::text[])
{ field: 'profile', dataType: 'object', operator: 'hasallkeys', value: ['vip','level'] }
//  (("data" #> $1) ?& $2::text[])
```

> **`?` placeholder collision:** these operators emit a literal `?` / `?|` / `?&`
> in the SQL. node-postgres uses `$N` placeholders, so this is safe there. Query
> layers that treat `?` as a bind placeholder (e.g. Knex `whereRaw`) will
> misparse it, in the positional and the named form alike. For Knex, escape it:
> `knex.whereRaw(where.replaceAll('?', '\\?'), params)` with `buildNamedJsonbQuery`.

### Case-insensitive text

`icontains` / `istartswith` / `iendswith` / `ieq` / `ineq` match strings
case-insensitively. The legacy dialect lowercases both sides (`lower()`); the
jsonpath dialect uses `like_regex … flag "i"`.

> Case folding differs slightly between dialects on non-ASCII text: `lower()`
> follows the database `LC_CTYPE`, while jsonpath `flag "i"` uses its own Unicode
> rules. ASCII text matches identically.

### Array emptiness

`isempty` / `isnotempty` test whether a scalar-element array field has zero /
at least one element (`jsonb_array_length`). A missing field or non-array value
is **neither** (both operators return false). They render identical SQL in both
dialects.

### JSON arrays (scalar elements)

Declare `dataType: 'array'` with the element type in `elementType`. Scalar
operators match with **"some element matches"** (∃) semantics; `isnull`/
`isnotnull` test the array field itself; `containsall` (string/numeric elements)
requires every listed value to be present.

`neq` means **"value not present"** (∀ element ≠ value) — the negation of `eq`'s
"some element matches"; a missing field counts as not-present and matches. It is
the inline equivalent of wrapping `eq` in a `not` group. (A *non-array* stored
value diverges between dialects — see the Semantics notes below.)

```typescript
{ field: 'tags', dataType: 'array', elementType: 'string', operator: 'eq', value: 'a' }
// legacy:   (exists (select 1 from jsonb_array_elements_text(...) as e1(v) where (e1.v = $2)))
// jsonpath: $."tags"[*] ? (@ == $v)

{ field: 'tags', dataType: 'array', elementType: 'string', operator: 'containsall', value: ['a', 'b'] }
// both: (("data" #> $1) @> $2::jsonb)
```

Element operators: string → `eq gt gte lt lte range contains startswith endswith terms`;
numeric → `eq gt gte lt lte range terms`; date → `eq gt gte lt lte range terms`;
boolean → `eq terms`.

### Arrays of objects (`elemmatch`)

All sub-conditions must hold on the **same element**. Sub-`field`s are relative
to the element; nested `and`/`or` groups and nested `elemmatch` are supported.
Object-valued and scalar-array conditions are supported inside `elemmatch`. In
the `jsonpath` dialect, an `elemmatch` whose body contains an object condition or
a scalar-array `containsall` (neither expressible as a SQL/JSON path predicate)
falls back to a SQL `EXISTS` sub-select for that fragment, with the same results.

```typescript
{
  field: 'items', dataType: 'array', elementType: 'object', operator: 'elemmatch',
  filters: {
    logic: 'and',
    filters: [
      { field: 'sku', dataType: 'string', operator: 'eq', value: 'x' },
      { field: 'qty', dataType: 'numeric', operator: 'gt', value: 1 },
    ],
  },
}
// legacy:   (exists (select 1 from jsonb_array_elements(...) as e1
//             where ((e1.value #>> $2) = $3) and ((e1.value #>> $4)::numeric > $5)))
// jsonpath: $."items"[*] ? (@."sku" == $v0 && @."qty" > $v1)
```

### Group logic (`and` / `or` / `nor` / `not`)

Group `logic` is aligned with `@orelvo/data-filter`'s `LogicalOperator`:

| logic | matches when | SQL |
|-------|--------------|-----|
| `and` | all children match | `A and B` |
| `or` | any child matches | `A or B` |
| `not` | NOT(all children match) | `not (A and B)` |
| `nor` | NOT(any child matches) | `not (A or B)` |

`not` with a single array condition expresses **"array does not contain"**
(∀ semantics), consistently in both dialects:

```typescript
{
  logic: 'not',
  filters: [
    { field: 'tags', dataType: 'array', elementType: 'string', operator: 'eq', value: 'a' },
  ],
}
// legacy:   (not coalesce((exists (select 1 from jsonb_array_elements_text(...) where (e1.v = $2))), false))
// jsonpath: (not coalesce(jsonb_path_exists("data", $1::jsonpath, $2::jsonb), false))
// A missing field counts as "does not contain" in both dialects. A non-array
// stored value diverges (legacy: treated as empty array; jsonpath lax mode
// wraps the scalar into a one-element array) — see the Semantics notes.
```

### Missing values and stored types

One rule covers `neq`, `ineq`, `not` and `nor`: **they match every row the
positive condition does not match**, including rows where the field is missing
or `null`. `not(eq)` always equals `neq`. The SQL is null-safe
(`not coalesce(…, false)`), so a missing field can no longer turn the whole
condition into SQL `NULL` and drop the row. `@orelvo/data-filter` gives the
same answers.

| Stored value | `eq 5` | `neq 5` | `gt 3` | `isnull` | `exists` |
|---|---|---|---|---|---|
| `5` | ✓ | | ✓ | | ✓ |
| `7` | | ✓ | ✓ | | ✓ |
| `"5"` (text) | | ✓ | | | ✓ |
| `null` | | ✓ | | ✓ | ✓ |
| key missing | | ✓ | | ✓ | |

- `numeric` and `boolean` conditions compare only values stored as a JSON
  number / boolean. Text such as `"30"` or `"true"` never matches a positive
  condition and never fails the query — the legacy dialect checks
  `jsonb_typeof` before casting. Store numbers as numbers.
- `string` conditions compare only values stored as a JSON string: a stored
  number `7` is not the text `"7"`. No cast is involved, so the legacy dialect
  adds `and jsonb_typeof(…) = 'string'` and an index on the `#>>` expression
  still applies.
- Text orders by code point for `gt` / `gte` / `lt` / `lte` / `range`
  (`COLLATE "C"` in the legacy dialect): `"B"` is before `"a"`, `"10"` is before
  `"9"`. PostgreSQL, JavaScript and Go agree on this order whatever the
  database locale is; a language-aware order would not be the same in all
  three. Fixed-width codes and ISO dates sort correctly this way.
- `exists` tells a missing key from a stored `null`; `isnull` is true for both.
  A stored empty array `[]` is a value: `isnull` is false for it.
- The condition value must have the declared type too, or `buildJsonbQuery`
  throws `INVALID_SCALAR_VALUE` / `INVALID_ARRAY_VALUE`: `string` takes a
  string, `numeric` a finite number or a `bigint` (not `"30"`), `boolean` a
  boolean, `date` a string or a valid `Date`. This holds for array elements,
  `terms` / `range` / `containsall` lists and conditions inside `elemmatch`.
- A string value, key or field that holds U+0000 or half of a surrogate pair is
  refused when the query is built (`INVALID_FIELD` for a field): PostgreSQL
  cannot store such text and would fail the query.
- The shared cases in `contract/*.json` (shipped with the package) pin this for
  both dialects and for `@orelvo/data-filter`. Where an engine still answers
  differently, the case says so under `expect.by`, with the reason.

### Date values

With the default `dateMode: 'cast'`, the legacy dialect and `buildJsonbOrderBy`
cast a stored value to `timestamptz` only when it is a JSON string in one of
two shapes:

- a date: `YYYY-MM-DD`
- a moment: `YYYY-MM-DDTHH:MM:SS`, optional `.` and digits, then `Z` or `±HH:MM`

These are the shapes `toDateText` / `toDateTimeText` of `@orelvo/data-transform`
write. Any other stored value — `"not a date"`, `""`, a number, a boolean, an
object, an array, or a time written another way such as `2026-01-15 08:00:00`
or without an offset — does not match a date condition, matches `neq` / `not`,
sorts as `NULL`, and does not fail the query. Array elements of
`elementType: 'date'` follow the same rule.

Stored spellings the bare `::timestamptz` cast used to read and this rule does
not (they no longer match and sort as `NULL`):

| Stored text | Example | Where it comes from |
| --- | --- | --- |
| a space instead of `T` | `2026-01-15 13:30:00+05:30` | `timestamptz::text`, `now()::text` |
| no offset | `2026-01-15T08:00:00` | `to_jsonb(timestamp)`, a local time |
| offset without a colon, or hours only | `…+0800`, `…+08` | other languages' formatters |
| no seconds | `2026-01-15T08:00Z` | |
| lowercase `t` / `z` | `2026-01-15t08:00:00z` | |
| spaces around the text | `" 2026-01-15 "` | |
| a year of five digits, `infinity`, a `BC` date | `12026-01-15T08:00:00Z` | |

What `to_jsonb(timestamptz)` writes (`2026-01-15T08:00:00+00:00`, with or
without a fraction) and what `to_jsonb(date)` writes (`2026-01-15`) still match,
and so does `Date#toISOString()`. If your rows hold one of the spellings in the
table, rewrite them before upgrading, or those rows drop out of date filters.

Only the shape is checked. A date that has the shape but does not exist, such
as `2026-02-30T00:00:00Z`, still makes PostgreSQL raise an error for the whole
query. Validate dates when you write them.

The condition value follows the same rule, in both dialects: a `date` value is
a valid `Date` or a string in one of the two shapes above. Anything else
(`"garbage"`, `""`, a time without an offset) throws `INVALID_SCALAR_VALUE` /
`INVALID_ARRAY_VALUE` when the query is built. With `dateMode: 'isoText'` the
value is compared as text, so any string is taken and a `Date` is not.
`validateJsonbFilter` checks the same thing; pass it `dateMode: 'isoText'` if
you build with that mode. As with stored values, only the shape is checked: a
value such as `2026-02-30` raises when the query runs in the legacy dialect, and
matches nothing in the jsonpath dialect.
- A *non-array stored value* under an array condition still diverges between
  dialects (jsonpath lax mode wraps the scalar — see the Semantics notes).

### Semantics notes

- Array element values destined for `::jsonb` parameters are `JSON.stringify`-ed
  by the builder; pass plain JS values as usual.
- When the stored value is **not** an array: the legacy dialect treats it as an
  empty array (no match); the jsonpath dialect (lax mode) auto-wraps a scalar as
  a one-element array. Keep stored shapes consistent to avoid the divergence.
- `containsall` on `date` elements is rejected: jsonb containment would compare
  ISO text, not datetimes.
- **jsonpath `date` format caveat:** PG's `.datetime()` does not recognize the
  trailing `Z` that JS `Date#toISOString()` emits. Query-side values are
  normalized by the builder (`Z` → `+00:00`, `Date` instances serialized with
  an offset), but **stored** `"…Z"` strings fail to parse and lax mode silently
  treats them as non-matching. Store offset formats (`+00:00`) — or use the
  legacy dialect, which reads both `Z` and `±HH:MM` (see
  [Date values](#date-values) for the shapes it accepts).
  PostgreSQL 17+ `.datetime()` does parse the trailing `Z`, so on PG 17 stored
  `"…Z"` strings match under jsonpath too.

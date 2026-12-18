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
- `jsonpath` — `jsonb_path_exists` with a strict-mode SQL/JSON path. Requires
  PostgreSQL 12+. `date` and `object` conditions are the same SQL in both
  dialects.

**Tested versions.** The test suite runs against PostgreSQL 11.16 (legacy
dialect only), 16, 17 and 18.7 (both dialects). PostgreSQL 12 to 15 are **not run**:
the jsonpath dialect uses only features documented from 12 (`strict` paths, the
`silent` argument), but nobody has executed it there.

Both dialects accept the same filter metadata and return the same rows.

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

The legacy dialect binds the path as a parameter (`data #>> $1`). PostgreSQL
can match that to an expression index only when it plans the statement with
the parameter values in hand, which is what it does for an ordinary
parameterized query. **Under a generic plan** (a server-side prepared statement
after its first executions, or `plan_cache_mode = force_generic_plan`) the path
is unknown at planning time and every condition below is a sequential scan.

What was observed with `EXPLAIN` on PostgreSQL 17 (200,000 rows, the SQL this
package emits, parameter values known to the planner):

| Condition (legacy dialect) | Index | Used? |
| --- | --- | --- |
| `string` `eq`, `terms` | `CREATE INDEX ON t ((data #>> '{status}'))` | yes |
| `string` `gt` `gte` `lt` `lte` `range` | the index above | no: they compare under `COLLATE "C"` |
| `string` `gt` `gte` `lt` `lte` `range` | `CREATE INDEX ON t (((data #>> '{status}') COLLATE "C"))` | yes |
| `isnull` | the `COLLATE "C"` index above (the one the planner chose with both present) | yes |
| `string` `neq`, `ineq`, `ieq`, `contains`, `startswith`, `endswith` and the `i…` forms | — | no, sequential scan |
| `numeric` and `boolean` comparisons, `date` comparisons (default `dateMode`) | — | no: the cast sits inside a `CASE` that checks the stored type first |
| `date` comparisons with `dateMode: 'isoText'` | `CREATE INDEX ON t (((data #>> '{d}') COLLATE "C"))` (see [Date as ISO text](#date-as-iso-text)) | yes |
| array `containsall`, object `contains`, `haskey` / `hasanykey` / `hasallkeys` | `CREATE INDEX ON t USING gin ((data #> '{tags}'))` — a GIN index on the same path | yes |
| the same three | `USING gin (data)` on the whole column | no: the condition is on `data #> '{tags}'`, not on `data` |
| array element conditions (`eq`, `gt`, …), `elemmatch` | — | no, sequential scan |
| any `ORDER BY` from `buildJsonbOrderBy` | the indexes above | no: the sort key is a `CASE` expression |
| every `jsonpath` dialect predicate (`jsonb_path_exists(...)`) | — | no: GIN serves the `@?` / `@@` operators, not function calls |

For heavy substring search use a `pg_trgm` GIN index and your own SQL.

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
// where:  ((("data" #>> $1) COLLATE "C" > $2) and jsonb_typeof("data" #> $1) = 'string' and ("data" #>> $1) ~ '^[0-9]{4}-…Z$')

buildJsonbOrderBy('data', [{ field: 'd', dataType: 'date', direction: 'desc' }], { dateMode: 'isoText' });
// orderBy: (case when jsonb_typeof("data" #> $1) = 'string' and ("data" #>> $1) ~ '…' then ("data" #>> $1) COLLATE "C" end) desc
```

```sql
-- serves the filter
CREATE INDEX ON t (((data #>> '{d}') COLLATE "C"));
```

Text order is date order only between two strings of the same fixed-width
form. `isoText` knows two forms, and the caller writes them; the builder never
rewrites a value:

- date: `YYYY-MM-DD` (exactly 10 characters)
- datetime: UTC, `YYYY-MM-DDTHH:MM:SS.sssZ` (exactly 24 characters: always
  milliseconds, always `Z`, no offsets)

Rules:

- **A value is compared only with stored strings of its own form.** A date
  value compares with stored dates, a datetime value with stored datetimes. A
  date and a datetime never match each other, not even for the same moment.
- **Any other stored value does not match** and does not fail the query:
  another string (`"2026-01-15T08:00:00+00:00"`, `"2026-01-15T08:00:00Z"`,
  `"not a date"`, `""`), a number, a boolean, an object, an array, `null`, a
  missing key. `neq` / `not` / `nor` therefore match it. Only the shape is
  checked, not the calendar.
- A condition value must be a string in one of the two forms; anything else
  (an offset, no milliseconds, a `Date`, a number) throws
  `INVALID_SCALAR_VALUE` / `INVALID_ARRAY_VALUE` when the query is built. The
  two bounds of a `range` must have the same form. `terms` may mix the forms.
- A sort treats a value in neither form as `NULL`. The sort key is a `CASE`
  expression, so the index above serves the filter but not the `ORDER BY`;
  index the same `CASE` expression if you need an index-ordered scan.
- **Legacy dialect only** — `dialect: 'jsonpath'` with `dateMode: 'isoText'`
  throws `JsonbQueryError` (`INVALID_DIALECT`).
- Applies to `eq`, `neq`, `gt`, `gte`, `lt`, `lte`, `range`, `terms`
  (`= ANY($n::text[])`) and to date elements of scalar arrays / `elemmatch`.
- `contract/date-text-dirty-values.json` pins these answers.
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

`buildJsonbOrderBy` has no dialect. A date filter and a date sort read the same
stored values as dates, in both dialects (see [Date values](#date-values)).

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
the inline equivalent of wrapping `eq` in a `not` group. A stored value that is
not an array counts as not-present too, in both dialects.

```typescript
{ field: 'tags', dataType: 'array', elementType: 'string', operator: 'eq', value: 'a' }
// legacy:   (exists (select 1 from jsonb_array_elements(
//             case when jsonb_typeof("data" #> $1) = 'array' then "data" #> $1 else '[]'::jsonb end) as e1(v)
//             where (((e1.v #>> '{}') = $2) and jsonb_typeof(e1.v) = 'string')))
// jsonpath: strict $."tags"[*] ? (@ == $v)

{ field: 'tags', dataType: 'array', elementType: 'string', operator: 'containsall', value: ['a', 'b'] }
// both: (("data" #> $1) @> $2::jsonb)
```

Element operators: string → `eq gt gte lt lte range contains startswith endswith terms`;
numeric → `eq gt gte lt lte range terms`; date → `eq gt gte lt lte range terms`;
boolean → `eq terms`.

### Arrays of objects (`elemmatch`)

`elemmatch` means: the array has an element that **is an object** and satisfies
every sub-condition. An element that is not an object (`null`, a string, a
number, a nested array) never satisfies an `elemmatch`, whatever the
sub-conditions are, and this holds for an `elemmatch` inside another one too.
It is the same principle as elsewhere: a condition looks only at values of the
right JSON type. Real arrays often hold a stray `null`, and
`items elemmatch { status neq "done" }` must not return a document just because
of that `null`. So `not(elemmatch …)` holds for an array with no object in it,
as it does for a missing value, an empty array and a value that is not an array.

All sub-conditions must hold on the **same element**. Sub-`field`s are relative
to the element; nested `and`/`or` groups and nested `elemmatch` are supported.
Object-valued and scalar-array conditions are supported inside `elemmatch`. In
the `jsonpath` dialect an `elemmatch` is one SQL/JSON path predicate, unless its
body (at any depth) holds a condition a path predicate cannot express: any
`object` condition, any `date` condition (scalar or array element), or an array
`containsall` / `isempty` / `isnotempty`. Then the `elemmatch` is a SQL `EXISTS`
sub-select over the elements, as in the legacy dialect, and each condition
inside it is still rendered by the jsonpath dialect. The rows are the same
either way.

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
// legacy:   (exists (select 1 from jsonb_array_elements(
//             case when jsonb_typeof("data" #> $1) = 'array' then "data" #> $1 else '[]'::jsonb end) as e1
//             where case when jsonb_typeof(e1.value) = 'object' then
//               (((e1.value #>> $2) = $3) and jsonb_typeof(e1.value #> $2) = 'string')
//               and (case when jsonb_typeof(e1.value #> $4) = 'number'
//                         then ((e1.value #>> $4)::numeric > $5) else false end)
//             else false end))
// jsonpath: strict $."items"[*] ? (@.type() == "object" && (@."sku" == $v0 && @."qty" > $v1))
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
// legacy:   (not coalesce(((exists (select 1 from jsonb_array_elements(
//             case when jsonb_typeof("data" #> $1) = 'array' then "data" #> $1 else '[]'::jsonb end) as e1(v)
//             where (((e1.v #>> '{}') = $2) and jsonb_typeof(e1.v) = 'string')))), false))
// jsonpath: (not coalesce((jsonb_path_exists("data", $1::jsonpath, $2::jsonb, true)), false))
// A missing field and a stored value that is not an array both count as
// "does not contain", in both dialects.
```

### Field paths

A `field` is **object keys separated by dots** (`profile.vip`), and nothing
else. The legacy dialect, the jsonpath dialect and `@orelvo/data-filter` read
it the same way:

- A numeric segment is a key name, never an array index: `tags.0` does not
  reach into `tags: ["a"]`, and `tags.-1` does not count from the end. To test
  the elements of an array, use `dataType: 'array'` or `elemmatch`.
- Brackets and `$` are ordinary characters of a key name: `a[0]` is the key
  `a[0]`, `$a` is the key `$a`.
- A key that itself contains a dot cannot be addressed.
- A path does not step through an array: `items.sku` does not look into
  `items: [{ "sku": "x" }]`.
- An empty path or an empty segment (`""`, `a..b`, `.a`, `a.`) throws
  `INVALID_FIELD`; `validateJsonbFilter` reports it as `invalid`.

The legacy dialect renders a path as `data #>> '{a,b}'`. PostgreSQL would read
a numeric segment there as an array index, so a path that holds one is rendered
as a chain of text keys instead (`data -> 'a' ->> '0'`), which is `NULL` on an
array. If you index such a path, index that expression.

### Stored shapes

**A value of the wrong JSON type does not match.** In both dialects, and in
`@orelvo/data-filter`:

- A scalar condition (`string`, `numeric`, `boolean`, `date`) never matches a
  stored array or object. `eq "7"` does not match `["7"]`.
- An array condition (`dataType: 'array'`) and `elemmatch` match a stored array
  only, never a scalar, an object or `null`. An element test does not look
  into a nested array: `[["7"]]` does not contain `"7"`.
- Inside `elemmatch` only an element that is an object is tested. `null`, a
  scalar or a nested array never satisfies it, not even with `neq` / `ineq` /
  `isnull` / `not` / `nor` inside. `not(elemmatch …)` holds for an array with
  no object in it. (Scalar-array conditions are about scalar elements and are
  not affected.)
- `neq`, `ineq`, `not` and `nor` match every such row (next section).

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

**A plain date is midnight UTC**, both as a stored value and as a condition
value: `2026-01-15` means `2026-01-15T00:00:00Z`. The session `TimeZone`
setting does not change which rows match or how they sort, and
`@orelvo/data-filter` reads a plain date the same way. A datetime states its
own offset. To filter a local calendar day, pass its two ends as datetimes
(`dayRange` of `@orelvo/data-transform` computes them).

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

The date and the time must exist. These are not dates either: they do not
match, sort as `NULL`, and never fail the query:

| Stored text | Example |
| --- | --- |
| a day the month does not have | `2026-02-30`, `2026-04-31`, `2026-02-29` (2026 is not a leap year) |
| month `00` or above `12`, day `00`, year `0000` | `2026-13-01`, `0000-01-01` |
| hour above `23`, minute or second above `59` | `2026-01-15T24:00:00Z`, `2026-01-15T23:59:60Z` |
| an offset beyond `±15:59` | `2026-01-15T08:00:00+16:00` |
| more than 9 fraction digits | `2026-01-15T08:00:00.1234567890Z` |

So no stored value can make a date condition or a date sort raise, in either
dialect. This is tested against the real cast on PostgreSQL 11, 16, 17 and 18 for
every day of the years 0001–9999 and every hour, minute, second and offset.

The condition value follows the same rule, in both dialects: a `date` value is
a valid `Date` or a string in one of the two shapes above. Anything else
(`"garbage"`, `""`, a time without an offset) throws `INVALID_SCALAR_VALUE` /
`INVALID_ARRAY_VALUE` when the query is built. With `dateMode: 'isoText'` the
value must be a string in one of the two fixed-width forms (see
[Date as ISO text](#date-as-iso-text)), and a `Date` is not taken.
`validateJsonbFilter` checks the same thing; pass it `dateMode: 'isoText'` if
you build with that mode. A value that is not a real date, such as
`2026-02-30`, is refused the same way.

### Semantics notes

- Array element values destined for `::jsonb` parameters are `JSON.stringify`-ed
  by the builder; pass plain JS values as usual.
- When the stored value is **not** an array, an array condition does not
  match, in both dialects (see [Stored shapes](#stored-shapes)).
- `containsall` on `date` elements is rejected: jsonb containment would compare
  ISO text, not datetimes.
- A stored datetime ending in `Z` (what `Date#toISOString()` writes) matches a
  `date` condition in both dialects, on every supported PostgreSQL version.

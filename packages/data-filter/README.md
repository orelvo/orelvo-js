# @orelvo/data-filter

In-memory data filtering with computed `=` expression slots, alias substitution, and filter mapping.

## Installation

```bash
npm install @orelvo/data-filter
```

## Usage

### Filter Matching

#### `matchQuery(data, filterQuery)`

Check if a single data object matches a filter query. Returns `boolean`.

```typescript
import { matchQuery, type FilterMatchQuery } from '@orelvo/data-filter';

const filter: FilterMatchQuery = {
  logic: 'and',
  filters: [
    { field: 'name', dataType: 'string', operator: 'eq', value: 'Alice' },
    { field: 'age', dataType: 'numeric', operator: 'gte', value: 18 },
  ],
};

matchQuery({ name: 'Alice', age: 25 }, filter); // true
```

#### `matchQueryArray(data, filters)`

Filter an array of objects against multiple filter queries.

```typescript
import { matchQueryArray } from '@orelvo/data-filter';

const results = matchQueryArray(items, [filter]);
```

### Filter Mapping

#### `matchAndMap(data, mappings, extraData, dataKey)`

Filter and map data using alias substitution. Supports dynamic field resolution via `${field.path}` (or `$field.path`) placeholders, resolved against the source data. In a filter, what a placeholder resolves to is only ever data: a `value` that starts with `=` is compared as text, and a placeholder outside `value` must resolve to plain text or the filter throws. To resolve a filter yourself, use `aliasFilter(filter, source)`, not `aliasData`, which gives no such guarantee.

```typescript
import { matchAndMap } from '@orelvo/data-filter';

const results = matchAndMap<T>(
  items,
  [{ filter, mappings }],
  extraData,
  'data'
);
```

The filter and mappings are templates: write them in trusted config, not from user input. Every `${path}` or `$path` in them is resolved against the source row and `extraData`, so a user who can supply a filter value can write `${data.dept}` and turn `dept eq <their input>` into `dept eq dept`, which matches every row, or reach any field of `extraData`. There is no escape syntax (`\$x` and `$$x` still resolve): reject `$` in user-supplied values, or build those conditions without alias resolution.

A placeholder replaces the whole string, not just its own span: `'price: $amount'` becomes the value of `amount`.

### Path Resolution

#### `resolvePath(data, path, options)`

Resolve a field path. A path is **object keys separated by dots** (`a.b.c`),
the same grammar the SQL engines use, and nothing else:

- A numeric segment is a key name, never an array index: `tags.0` does not
  reach into `tags: ["a"]`. Neither does `tags[0]`; brackets are ordinary
  characters of a key name.
- A key that itself contains a dot cannot be addressed: `a.b` always means key
  `b` inside key `a`.
- A key may start with `$` (`$a`).
- Only an object's own keys are read: `name.length` is missing.
- An empty path or an empty segment (`""`, `a..b`, `.a`, `a.`) throws.

`*`, `?`, commas and colons have no meaning either: `users[*].name` is the key
`name` inside the key `users[*]`. There is no wildcard path; to test the
elements of an array use `dataType: 'array'` / `elemmatch`, or an `=`
expression.

```typescript
import { resolvePath } from '@orelvo/data-filter';

resolvePath(data, 'a.b.c');
resolvePath(data, 'users[0].name');
resolvePath(data, 'user.missing', { fallbackOnEmpty: false }); // null instead of undefined
```

### Operators

| Category | Operators |
|----------|-----------|
| Default | `eq`, `neq`, `isnull`, `isnotnull` |
| Text | `contains`, `startswith`, `endswith`, `terms` |
| Text (case-insensitive) | `icontains`, `istartswith`, `iendswith`, `ieq`, `ineq` |
| Numeric | `gt`, `gte`, `lt`, `lte`, `range`, `terms` |
| Date | `gt`, `gte`, `lt`, `lte`, `range`, `terms` |
| Boolean | `eq`, `neq`, `isnull`, `isnotnull` |

The `i*` text operators are the case-insensitive counterparts of their base
operators (both sides are lower-cased before comparison); they match the
`contains`/`startswith`/`endswith`/`eq`/`neq` vocabulary exposed by the SQL and
JSONB engines, so a filter tree stays portable across engines.

**Logic operators**: `and`, `or`, `nor`, `not`

### Type coercion

A condition looks at the type the value is stored as, the same way the SQL
engines do, so the in-memory engine agrees with them:

| dataType | Rule | Example |
|----------|------|---------|
| `string` | Only a stored string is compared. A stored number or boolean never matches and never throws. `gt` / `lt` / `range` order by code point | `{ n: 1 }` `eq "1"` → false, `neq "1"` → true |
| `numeric` | Only a stored number is compared. Text, booleans and anything else never match and never throw | `amount: "30"` with `lt 100` → false, `neq 100` → true |
| `boolean` | Only a stored `true` / `false` is compared. `"true"`, `1`, `"yes"` never match and never throw | `ok: "true"` with `eq true` → false, `neq true` → true |
| `date` | Only a stored string shaped like a date is compared: `YYYY-MM-DD`, or `YYYY-MM-DDTHH:MM:SS` with an optional fraction and `Z` or `±HH:MM`. A plain date is midnight UTC. A number, a boolean, a time without an offset and any other text (`"Jan 15 2026"`, `"2026/01/15"`) never match and never throw. A `Date` object in memory is taken as the moment it is | `d: 20260115` with `gte "2026-01-01"` → false, `neq "2026-01-15"` → true |

- `neq` is always the opposite of `eq`.
- A stored array or object is not a string, a number, a boolean or a date. A
  scalar condition never looks inside it: `tags: ["a", "b"]` under
  `dataType: 'string'` is false for `eq "a"`, `contains "a"`, `terms` and every
  other operator, and true for `neq "a"`. To test the elements, use
  `dataType: 'array'`.
- Store numbers as numbers. `"30"` in a numeric field is silently left out of
  `gt` / `lt` / `eq` results, so convert on write (see `@orelvo/data-transform`).
- Dates compare to the microsecond, as PostgreSQL does: the seventh to ninth
  fraction digits are rounded to the nearest microsecond (`…00.9999999Z` is the
  next second), for stored values and condition values alike.
- A `date` condition value is a string in the shape of the table above, a valid
  `Date`, or a finite number of milliseconds since 1970 (`Date.now()`,
  `getTime()`). Any other string (`"garbage"`, `"2026/01/15"`, a time without an
  offset) throws. `@orelvo/jsonb-query` takes the string and the `Date` and
  refuses the number: SQL has no use for a JS timestamp, an in-memory engine
  does. Only a condition value may be a number; a stored number is not a date.
- A date comparison (`eq`, `neq`, `gt`, …) takes one value; `range` and `terms`
  take a list. `containsall` is not available for an array of dates.
- A numeric condition value must be finite, and an integer beyond 2^53 must be a
  `bigint` (`1e308` throws), as in `@orelvo/jsonb-query`.
- `validateCondition` / `validateMatchQuery` report every condition value the
  engine would throw on (code `invalidValue`), so a filter that validates does
  not throw on a value later.
- The filter value itself is still converted: `value: "100"` on a numeric
  condition works, and a value that is not a number (`""`, `"abc"`) throws.
- `isnull` / `isnotnull` do not look at the type. A stored empty array `[]` is
  a value, not null: `isnull` is false for it.
- `range` takes its two bounds in the order given, like SQL `BETWEEN`:
  `range [40, 1]` matches nothing.
- A numeric condition takes a `bigint` value and compares it exactly.
- An object `eq` / `neq` / `contains` needs a plain object as its value and
  throws without one.
- A missing or `null` field: `eq` is false, `neq` is true. `not` and `nor`
  follow the same rule, so `not(eq)` always equals `neq`.
- `exists` is true when the key is present, even if its value is `null`;
  `isnull` is true for both a missing key and `null`.
- No rounding: `0.1 + 0.2` `eq 0.3` is false, as in SQL.

### Condition vocabulary — validate before you evaluate

A condition can be perfectly well-*shaped* and still name a `dataType` or
`operator` the engine has never heard of. The evaluator throws on it, which for
a consumer that validated at authoring time and evaluated later means a 500 at
runtime rather than a 400 at save time:

```typescript
matchQuery(data, { logic: 'and', filters: [
  { field: 'x', dataType: 'wat', operator: 'eq', value: 1 },
]});
// Error: [data-filter] unsupported dataType 'wat'
```

The vocabulary the evaluator dispatches on is exported, so a consumer checks the
condition against the engine's own tables instead of hand-rolling a copy that
drifts:

```typescript
import { validateCondition, validateMatchQuery, supportedOperators } from '@orelvo/data-filter';

validateCondition({ field: 'x', dataType: 'wat', operator: 'eq', value: 1 });
// { ok: false, issues: [{ code: 'unsupportedDataType',
//                         message: "[data-filter] unsupported dataType 'wat'", path: '' }] }

validateMatchQuery(tree);          // walks nested groups and elemmatch sub-groups
supportedOperators('array', 'string');  // readonly ['eq', 'contains', …] — populate a picker
```

| Export | What it is |
|--------|------------|
| `validateCondition(condition)` | One leaf: `{ ok: true }` or `{ ok: false, issues }`. Descends into an `elemmatch` sub-group. |
| `validateMatchQuery(query)` | A whole `FilterMatchQuery`: walks nested groups, also checks each group's `logic`. Every issue carries a `path` (`filters[1].filters[0]`). |
| `supportedOperators(dataType, elementType?)` | The operators the engine accepts there, or `undefined` if the type combination itself is not evaluable. |
| `MATCH_QUERY_DATA_TYPES` | Every `dataType` a leaf may declare — `string`, `numeric`, `date`, `boolean`, `object`, `array`. |
| `MATCH_QUERY_ELEMENT_TYPES` | Every `elementType` an `array` leaf may declare (adds `object`). |
| `LOGICAL_OPERATORS` | `and`, `or`, `nor`, `not`. |
| `OPERATORS_BY_DATA_TYPE`, `ARRAY_OPERATORS_BY_ELEMENT`, `STRING_OPERATORS` … | The raw allowlists the matchers pass to `assertOperator`. |
| `assertOperator(dataType, operator, allowed)` | The throwing check the matchers use. |

These are the *same* arrays the matchers assert against, and
`MATCH_QUERY_DATA_TYPES` is what `createMatchQuery` gates on before it
dispatches — so the exported vocabulary cannot say "yes" to something the
engine then rejects. The lists are `Object.keys` of presence maps typed against
`MatchQueryMetadata`, so a dataType added to the union (and therefore to the
`never`-exhaustive dispatch switch) fails to compile until it is listed.

Scope: **vocabulary only**. It does not check the tree's shape (use
`parseFilterGroup` from [`@orelvo/filter-builder`](../filter-builder)) nor whether
`value` suits the operator (`range` wanting exactly two values is still a
runtime throw). One value is checked: an object `eq` / `neq` / `contains`
without a plain object value is reported as `invalidValue`, because the
evaluator throws on it.

> `MatchQueryDataType` is **not** this list — it is the narrower scalar/element
> vocabulary (`string | numeric | boolean | date`), which is what an `array`
> condition's `elementType` may be. The leaf-level set is
> `MatchQueryConditionDataType` (= `MatchQueryMetadata['dataType']`).

### Match Classes

Under-the-hood match classes for each data type:

- `TextMatch` — text comparison operators
- `NumericMatch` — numeric comparison operators
- `BooleanMatch` — boolean equality operators
- `DateMatch` — date range operators

### Collection dataTypes — object / array / elemmatch

```typescript
// object: whole-value match
matchQuery(data, wrap({ field: 'profile', dataType: 'object', operator: 'contains', value: { vip: true } }));

// array of scalars: element ops are ∃ ("some element matches"); containsall is ∀-membership
matchQuery(data, wrap({ field: 'tags', dataType: 'array', elementType: 'string', operator: 'contains', value: 'x' }));
matchQuery(data, wrap({ field: 'tags', dataType: 'array', elementType: 'string', operator: 'containsall', value: ['a', 'b'] }));

// arrays of objects: elemmatch — the SAME element must satisfy all sub-conditions
// Only an element that is an object is tested: null, a scalar or a nested array
// never satisfies it, even with neq / isnull / not inside (a stray null in
// `items` does not make `status neq "done"` match). A Date held in memory is not
// an object either (it is a string once stored); any other object is read by
// its own keys. not(elemmatch) holds for an array with no object in it.
matchQuery(data, wrap({
  field: 'items', dataType: 'array', elementType: 'object', operator: 'elemmatch',
  filters: { logic: 'and', filters: [
    { field: 'sku', dataType: 'string', operator: 'eq', value: 'A' },
    { field: 'qty', dataType: 'numeric', operator: 'gt', value: 1 },
  ] },
}));
```

#### `array` membership vs substring — pick the right operator

For an `array` dataType, choose the operator by intent — **`contains` is
substring, not membership**:

| Operator | Meaning | Semantics |
|----------|---------|-----------|
| `eq` | single membership / 單一成員 | `∃` element **exactly equal** to the value |
| `terms` | any-membership / 任一成員 | `∃` element exactly equal to **any** of the values (cross-engine portable) |
| `containsall` | all-membership / 全部成員 | **every** value has an exactly-equal element |
| `contains` | per-element substring / 逐元素子字串 (NOT membership) | `∃` element that **substring-contains** the value |

So `contains 'manager'` matches a `'skip_manager'` role (substring), whereas
`terms 'manager'` / `eq 'manager'` do not (exact membership). Use `terms` (any)
or `containsall` (all) for membership; reserve `contains` for genuine substring
search. `terms` is the membership operator that stays portable across the SQL
and JSONB engines.

`array` `neq` is excluded (use `not` + `eq` for "does not contain"). A `field`
has no wildcard form: `users[*].x` is a plain key name. Compose with
`elemmatch`/`array`, or use an `=` expression instead.

#### When to use collection dataTypes

| Need | Use |
|------|-----|
| Concise "some element/row loosely matches" | `dataType:'array'` (∃ over elements), or an `=` expression |
| Explicit, unambiguous array membership | `dataType:'array'` |
| Whole-object match / containment | `dataType:'object'` |
| "Same element satisfies multiple conditions" | `elemmatch` |
| Nested collections (some user's tags contain x) | `elemmatch` + `array` composed |

### Computed `=` expression slots (async)

A condition `field`/`value` — or a `matchAndMap` mapping `value` — that starts
with `=` is a computed [JSONata](https://jsonata.org) expression, powered by
[`@orelvo/data-expr`](../data-expr) (safe: no `eval`; DoS guards on by default).
Expressions require the **async** APIs; the sync APIs throw on `=`-slots.

```typescript
import { compileMatchQuery, matchQueryAsync, matchAndMapAsync } from '@orelvo/data-filter';

// compile once, run per row
const matches = compileMatchQuery({
  logic: 'and',
  filters: [{ field: '=$sum(items.amount)', dataType: 'numeric', operator: 'gt', value: 1000 }],
});
await matches(order);

// count-where on the value side
await matchQueryAsync(order, {
  logic: 'and',
  filters: [{ field: 'paidTarget', dataType: 'numeric', operator: 'eq', value: "=$count(items[status='paid'])" }],
});

// computed mapping values (replaces per-op mapping types like "times")
await matchAndMapAsync(rows, [{
  filter,
  mappings: [{ key: 'bonus', type: 'value', value: '=500 * data.qty' }],
}]);
```

Notes: inside an `=` expression use JSONata paths (not `${}` aliases); an
`undefined` result is a no-match (pass `onUndefined`/`strict` via the options
to observe or throw); `=` inside `elemmatch` sub-filters is not supported; a
literal value that must start with `=` can be written as `"='=foo'"`. See the
`@orelvo/data-expr` README for the JSONPath → JSONata mapping table.

## Types

```typescript
type FilterMatchQuery = {
  logic: 'and' | 'or' | 'nor' | 'not';
  filters: (MatchQueryMetadata | FilterMatchQuery)[];
};

// A discriminated union, one variant per dataType — an operator invalid for its
// dataType is a compile error. `MATCH_QUERY_DATA_TYPES` is the runtime list of
// the discriminants below.
type MatchQueryMetadata =
  | StringCondition   // dataType: 'string'
  | NumericCondition  // dataType: 'numeric'
  | DateCondition     // dataType: 'date'
  | BooleanCondition  // dataType: 'boolean'
  | ObjectCondition   // dataType: 'object'
  | StringArrayCondition | NumericArrayCondition | DateArrayCondition | BooleanArrayCondition
  | ElemMatchCondition;  // dataType: 'array', elementType: 'object'

// The scalar/element vocabulary — an `array` condition's `elementType`.
// NOT the leaf-level dataType set; that is `MatchQueryConditionDataType`.
type MatchQueryDataType = 'string' | 'numeric' | 'boolean' | 'date';
```

# @rfjs/jsonb-query

## 0.4.0

### Minor Changes

- 725eb0a: Text is text, keys belong to objects, and text can be ordered.

  **Changes query results:**

  - `string` conditions compare only values stored as a JSON string. A stored number `7` no longer equals the text `"7"` (legacy dialect and data-filter; the jsonpath dialect already behaved this way). It does not match, and does not fail.
  - `haskey` / `hasanykey` / `hasallkeys` hold for objects only. They used to match an array holding the key as an element, and a bare string equal to it.

  **New:**

  - `string`: `gt`, `gte`, `lt`, `lte`, `range`, for a field and for array elements. Text orders by code point (`COLLATE "C"`), the same in PostgreSQL, JavaScript and Go.
  - `boolean`: `terms`, for a field and for array elements.
  - `contract/string-rules.json`: 22 shared cases for the above.

## 0.3.0

### Minor Changes

- 792d753: Add `dateMode: 'cast' | 'isoText'` to `buildJsonbQuery`, `buildNamedJsonbQuery`, `buildJsonbOrderBy` and `buildNamedJsonbOrderBy`. `isoText` (legacy dialect only) compares `date` fields as text under `COLLATE "C"` instead of casting to `timestamptz`, so the expression `((data #>> '{d}') COLLATE "C")` can back an index. Callers must store fixed-width UTC ISO strings. The default `cast` output is unchanged.
- b4769fd: Add `validateJsonbFilter`, which checks a filter without building SQL and reports every problem with its place in the tree and one of four kinds (`invalid`, `unsupported`, `type_mismatch`, `too_large`). Optional limits cover depth, number of conditions and nodes, list length, string length, path segments, field form and unknown keys; all are off by default. With `dataTypeOptional` a condition may leave out `dataType`, which is then read from the value. The operator tables are exported.

  A `bigint` value now works in the `jsonpath` dialect. It used to throw inside the database driver and leave the connection unusable. Both dialects compare it digit for digit.

  `buildJsonbQuery` itself is unchanged.

- 659c81a: Malformed input now throws a typed error instead of building a query that means something else.

  - A top-level group with an unknown `logic` (such as `"OR"`) used to be treated as `and`; it throws `INVALID_GROUP`.
  - `paramOffset` must be a non-negative integer. A string used to be pasted into the SQL text.
  - sql-filter: `null` is refused by every operator that takes a value (`= NULL` never matches, and `contains null` searched for the text "null"). Use `isnull` / `isnotnull`. Text operators refuse a `Date`.
  - sql-filter: names such as `constructor` are unknown columns.
  - jsonb-query: a non-string `field`, an invalid `Date`, `NaN`, or an object or `null` where a scalar belongs throws a `JsonbQueryError`. Some of these used to throw a plain `TypeError` or `RangeError`.
  - jsonb-query README: Knex users must escape the `?` of the key operators, also with named parameters.

- 31af73b: **Query results change.** `neq`, `ineq`, `not` and `nor` now match every row the positive condition does not match, including rows where the field is missing or `null`. `not(eq)` always equals `neq`. Before, a missing field made the SQL evaluate to `NULL` and the row was dropped, while `@orelvo/data-filter` kept it; the three engines now agree.

  - `jsonb-query`: negations render as `not coalesce(…, false)`. `numeric` and `boolean` conditions, and `ORDER BY` on such fields, compare only values stored as a JSON number or boolean: text such as `"30"` or `"true"` no longer matches and no longer makes the query fail on a cast. New operator `exists` is true when the key is present, even with a `null` value. The shared cases ship in `contract/missing-values.json`.
  - `sql-filter`: `neq` renders `is distinct from`, `ineq` renders `lower(col) is distinct from lower($n)`, and `not`/`nor` groups render `not coalesce((…), false)`.
  - `jsonb-query` also applies the stored-type check to the elements of a numeric or boolean array, and to `ORDER BY` under `dateMode: 'isoText'`.
  - `data-filter`: `numeric` and `boolean` conditions compare only stored numbers and booleans; other stored values never match and no longer throw. New operator `exists`. An unknown group logic and an empty or `null` filter value throw.

  Store numbers as numbers and booleans as booleans; a stored `"30"` is left out of numeric results without an error.

  `form-builder`: `evaluateConditional` reads the live value of a field named by a numeric condition as a number before matching, because an input hands back text. `"30"` counts as `30`, a cleared input counts as missing, and other text matches nothing instead of throwing.

### Patch Changes

- 3edb523: README: correct the indexing table. The `jsonpath` dialect emits `jsonb_path_exists(...)` calls, which a GIN index cannot serve.
- e8a8948: docs: note that PostgreSQL 17+ jsonpath `.datetime()` parses a trailing `Z`, so stored `"…Z"` dates match under the jsonpath dialect on PG 17

## 0.2.0

### Minor Changes

- 8342ba9: Add three operator families.

  **Added**

  - Key-existence object operators `haskey` / `hasanykey` / `hasallkeys` (jsonb
    `?` / `?|` / `?&`), distinct from `isnull`/`isnotnull` (which test the value).
  - Case-insensitive text operators `icontains` / `istartswith` / `iendswith` /
    `ieq` / `ineq` for `string` conditions.
  - Array emptiness operators `isempty` / `isnotempty` for scalar-element arrays.
  - README "Indexing" section mapping operators to GIN / expression indexes.

- 1aa3795: Add an ORDER BY builder.

  **Added**

  - `buildJsonbOrderBy(column, sorts, options?)` — parameterized, dialect-
    independent `ORDER BY` fragment from sort metadata (per-column `direction`
    default `asc`, optional `nulls` first/last, `paramOffset` to compose after a
    WHERE).
  - `buildNamedJsonbOrderBy(...)` — `:pN` variant for named-binding query layers.
  - `INVALID_SORT` error code for invalid sort `dataType` / `direction` / `nulls`.

- 232870b: Complete elemmatch nesting, typed errors, array `neq`, and empty-group identity.

  **Added**

  - Object and scalar-array conditions are now supported inside `elemmatch`. In the
    `jsonpath` dialect, non-path-expressible leaves (object conditions,
    scalar-array `containsall`) fall back to a SQL `EXISTS` sub-select for that
    fragment.
  - `neq` is now valid on scalar array elements: "value not present" (∀), the
    negation of `eq`. Missing / non-array fields count as not-present.
  - `JsonbQueryError` (with a stable `code`) is thrown for all caller-input errors
    and is exported from the package entry point.

  **Changed**

  - Empty filter groups now render their boolean identity (`and`/`nor` → `true`,
    `or`/`not` → `false`) instead of an empty string. Previously an empty inner
    group was silently dropped; it now contributes its identity, which can change
    results for filters that relied on the old drop behavior.

### Patch Changes

- a72251f: chore(packages): add npm metadata for the public repo

  - Add `repository` (with per-package `directory`), `bugs`, and `homepage` fields so npm package pages link back to the now-public GitHub repo
  - Fill in `keywords` for npm search discoverability
  - Fix pg-toolkit README titles to the published `@rfjs/pg-toolkit` scope

## 0.1.0

### Minor Changes

- 646d163: feat(jsonb-query): first public release — parameterized PostgreSQL JSONB query builder

  - Dual dialects from one filter-metadata tree: `legacy` (`#>>` + casts, PostgreSQL 9.4+) and `jsonpath` (`jsonb_path_exists`, PostgreSQL 12+; date comparisons via `jsonb_path_exists_tz`, 13+)
  - Scalar conditions (string/numeric/date/boolean) plus nested objects (`eq`/`neq`/`contains`), scalar arrays (∃-semantics element operators, `containsall`) and arrays of objects (`elemmatch` with nested groups)
  - `and`/`or`/`nor`/`not` group logic aligned with @rfjs/data-filter
  - Fully parameterized output (`$1, $2` + values); `buildNamedJsonbQuery`/`toNamedParams` for named-binding query layers (TypeORM QueryBuilder, Knex)
  - Verified by 124 unit tests and a docker E2E matrix against PostgreSQL 11.16 and 16

- 70701ca: feat(jsonb-query)!: parameterized query builder with legacy/jsonpath dialects

  Replaces the string-interpolated SQL builder with `buildJsonbQuery`, which emits
  parameterized SQL (node-postgres `$1,$2`) and supports both a `legacy` (`#>>`)
  and a `jsonpath` (`jsonb_path_exists`) dialect. Scalar data types
  (string/numeric/date/boolean) are supported in this release; object/array
  support will follow. The previous string-returning API (`toJsonbQuery`,
  `genJsonbQuery`, `JsonbOperatorQuery`, …) is removed.

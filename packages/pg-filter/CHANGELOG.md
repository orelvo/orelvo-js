# @rfjs/pg-filter

## 0.3.0

### Minor Changes

- 337158d: New column type `integer` for PostgreSQL `integer` columns. A value with a fraction or outside -2147483648 to 2147483647 throws `ColumnQueryError` (`INVALID_VALUE`) when the query is built; with `numeric` on such a column PostgreSQL raises the error instead. It takes the operators of `numeric` and renders the same SQL. The other types are unchanged.

### Patch Changes

- Updated dependencies [337158d]
  - @orelvo/sql-filter@0.3.0

## 0.2.3

### Patch Changes

- 95b1f5d: Dependencies on other `@orelvo` packages are declared as a range (`^0.2.0`) instead of one exact version, so two of these packages installed together can share a copy.

## 0.2.2

### Patch Changes

- Updated dependencies [d4df849]
- Updated dependencies [76600ef]
  - @orelvo/jsonb-query@0.5.0

## 0.2.1

### Patch Changes

- Updated dependencies [725eb0a]
  - @orelvo/jsonb-query@0.4.0

## 0.2.0

### Minor Changes

- 1f15046: Reject a non-scalar value on a single-value column operator instead of coercing it.

  The column leaf renderer used to pass any value through `String(...)`, so a hand-built
  `FilterGroup` (one that bypasses `@orelvo/filter-builder`) with `value: ['a', 'b']` on a
  scalar operator compiled to `LIKE '%a,b%'` — valid SQL that runs, matches nothing, and
  signals nothing.

  `renderColumnCondition` now throws `ColumnQueryError` with the new `NON_SCALAR_VALUE`
  code when an operator of arity `one` (`eq`, `neq`, `contains`, `startswith`, `endswith`,
  `icontains`, `istartswith`, `iendswith`, `ieq`, `ineq`, `gt`, `gte`, `lt`, `lte`)
  receives anything other than a `string`, `number`, `boolean`, `bigint`, `Date` or `null`.
  The list-taking operators are unaffected: `terms` still takes a non-empty array, `range`
  a `[lo, hi]` pair, and `isnull`/`isnotnull` still take no value at all.

  **Behavior change:** input that previously compiled to a silently-wrong query now throws
  at build time. `@orelvo/pg-filter` inherits the guard for its `target: 'column'` leaves —
  it has no separate check of its own — and `NON_SCALAR_VALUE` is a new member of the
  `ColumnQueryErrorCode` union.

  Closes #288.

- 659c81a: Malformed input now throws a typed error instead of building a query that means something else.

  - A top-level group with an unknown `logic` (such as `"OR"`) used to be treated as `and`; it throws `INVALID_GROUP`.
  - `paramOffset` must be a non-negative integer. A string used to be pasted into the SQL text.
  - sql-filter: `null` is refused by every operator that takes a value (`= NULL` never matches, and `contains null` searched for the text "null"). Use `isnull` / `isnotnull`. Text operators refuse a `Date`.
  - sql-filter: names such as `constructor` are unknown columns.
  - jsonb-query: a non-string `field`, an invalid `Date`, `NaN`, or an object or `null` where a scalar belongs throws a `JsonbQueryError`. Some of these used to throw a plain `TypeError` or `RangeError`.
  - jsonb-query README: Knex users must escape the `?` of the key operators, also with named parameters.

### Patch Changes

- Updated dependencies [1f15046]
- Updated dependencies [792d753]
- Updated dependencies [3edb523]
- Updated dependencies [e8a8948]
- Updated dependencies [b4769fd]
- Updated dependencies [659c81a]
- Updated dependencies [31af73b]
  - @orelvo/sql-filter@0.2.0
  - @orelvo/jsonb-query@0.3.0

## 0.1.0

### Minor Changes

- 78451a2: buildPgFilter now accepts an optional `paramOffset` so its `$N` placeholders can start after an app-owned WHERE fragment (RLS, multi-tenancy, visibility pushdown).

## 0.0.1

### Patch Changes

- f2c1372: Column-target leaves transitively gain the new sql-filter operators
  (endswith/terms/range/iX); no API change.
- Updated dependencies [f2c1372]
  - @rfjs/sql-filter@0.1.0

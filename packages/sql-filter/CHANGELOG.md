# @rfjs/sql-filter

## 0.3.0

### Minor Changes

- 337158d: New column type `integer` for PostgreSQL `integer` columns. A value with a fraction or outside -2147483648 to 2147483647 throws `ColumnQueryError` (`INVALID_VALUE`) when the query is built; with `numeric` on such a column PostgreSQL raises the error instead. It takes the operators of `numeric` and renders the same SQL. The other types are unchanged.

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

- 31af73b: **Query results change.** `neq`, `ineq`, `not` and `nor` now match every row the positive condition does not match, including rows where the field is missing or `null`. `not(eq)` always equals `neq`. Before, a missing field made the SQL evaluate to `NULL` and the row was dropped, while `@orelvo/data-filter` kept it; the three engines now agree.

  - `jsonb-query`: negations render as `not coalesce(…, false)`. `numeric` and `boolean` conditions, and `ORDER BY` on such fields, compare only values stored as a JSON number or boolean: text such as `"30"` or `"true"` no longer matches and no longer makes the query fail on a cast. New operator `exists` is true when the key is present, even with a `null` value. The shared cases ship in `contract/missing-values.json`.
  - `sql-filter`: `neq` renders `is distinct from`, `ineq` renders `lower(col) is distinct from lower($n)`, and `not`/`nor` groups render `not coalesce((…), false)`.
  - `jsonb-query` also applies the stored-type check to the elements of a numeric or boolean array, and to `ORDER BY` under `dateMode: 'isoText'`.
  - `data-filter`: `numeric` and `boolean` conditions compare only stored numbers and booleans; other stored values never match and no longer throw. New operator `exists`. An unknown group logic and an empty or `null` filter value throw.

  Store numbers as numbers and booleans as booleans; a stored `"30"` is left out of numeric results without an error.

  `form-builder`: `evaluateConditional` reads the live value of a field named by a numeric condition as a number before matching, because an input hands back text. `"30"` counts as `30`, a cleared input counts as missing, and other text matches nothing instead of throwing.

## 0.1.0

### Minor Changes

- f2c1372: Column path: fix the LIKE wildcard bug (escape `%`/`_`/`\` + `ESCAPE` clause) and
  make `contains`/`startswith` case-sensitive; add `endswith`, `terms` (`= ANY`),
  `range` (`BETWEEN`) and the case-insensitive `iX` family (`ieq`/`ineq`/`icontains`/
  `istartswith`/`iendswith`), with per-type allow-lists.

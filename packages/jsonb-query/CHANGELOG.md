# @rfjs/jsonb-query

## 0.5.0

### Minor Changes

- d4df849: The three engines (jsonb-query `legacy`, jsonb-query `jsonpath`, data-filter) now return the same rows for a value of the wrong shape. The rule: **a value of the wrong JSON type does not match.**

  ## Results that change

  ### jsonb-query, `jsonpath` dialect

  - A scalar condition no longer matches a stored array. `eq "7"` used to match `["7"]`, `[["7"]]` and, for a path `a.b`, `{"a": [{"b": "7"}]}`. Now it does not, and `neq` / `ineq` / `not` / `nor` match those rows instead. This holds for string, numeric, boolean and date conditions and for every operator.
  - An array condition and `elemmatch` no longer match a stored value that is not an array. A stored `"7"` or `{"sku": "x"}` used to be read as a one-element array. An element test no longer looks into a nested array: `[["7"]]` does not contain `"7"`.
  - `elemmatch` gives the same answer with or without an object condition beside the others.
  - `elemmatch` no longer matches on an element that is not an object. `items elemmatch { status neq "done" }` used to return a row whose `items` held a `null`, a string, a number or a nested array, because such an element "has no `status`"; the same went for `ineq`, `isnull`, `not` and `nor` inside. Now only an object element can satisfy an `elemmatch`, at every nesting depth, so those rows are no longer returned, and `not(elemmatch …)` returns them instead.
  - A `date` condition now matches a stored datetime ending in `Z` (what `Date#toISOString()` writes) on PostgreSQL 12 to 16. Before, `eq` / `gte` / `range` / `terms` missed such a row and `neq` returned it.
  - A `date` condition no longer matches a stored time with a space instead of `T`, or with no offset. It reads the same two shapes as the legacy dialect and the sort.
  - `date` conditions work on PostgreSQL 12 (they needed 13).

  ### jsonb-query, `legacy` dialect

  - A numeric path segment no longer reaches into an array in a value comparison (`eq`, `gt`, `contains`, `terms`, …), an array-element condition or `elemmatch`. `a.0`, `a.-1` and `a.+0` used to read an element of a stored array; now they read the object key of that name only. (The jsonpath dialect already read them as keys for these conditions.)
  - `elemmatch` no longer matches on an element that is not an object, exactly as in the jsonpath dialect above: `neq` / `ineq` / `isnull` / `not` / `nor` inside it used to hold for a `null`, a scalar or a nested array in the array.

  ### jsonb-query, both dialects

  - A numeric path segment no longer reaches into an array, **in both dialects**, for the conditions the two render with the same SQL: `exists`, `isnull`, `isnotnull`, `isempty`, `isnotempty`, `containsall`, every `object` condition (`eq`, `neq`, `contains`, `haskey`, `hasanykey`, `hasallkeys`), and `ORDER BY`. With `{"a": [{"b": "7"}]}`, `a.0` `exists` used to be true and an object `eq {"b": "7"}` on `a.0` used to match; now `a.0` is the key `0` of an object and nothing else, so `exists` is false and `isnull` is true.
  - A plain date (`2026-01-15`) is now midnight UTC, as a stored value, as a condition value and in a date sort. Before, `::timestamptz` read it as midnight in the session `TimeZone`. **Only connections whose `TimeZone` is not UTC see a change**: there, a stored date compared with a datetime, or a date value compared with stored datetimes, moves by the zone's offset (in `Asia/Taipei`, `gte "2026-01-15"` used to start at `2026-01-14T16:00:00Z` and now starts at `2026-01-15T00:00:00Z`), and a date sorts among datetimes at UTC midnight. A date compared with a date is unchanged. Results no longer depend on the session setting and agree with data-filter.
  - A stored string that has the shape of a date but is not a real one no longer fails the query; it is not a date, so it does not match and sorts as `NULL`. This covers a day the month does not have (`2026-02-30`, `2026-04-31`, `2026-02-29` in a non-leap year), month `00` or above `12`, day `00`, year `0000`, hour above `23`, minute or second above `59`, an offset beyond `±15:59`, and more than 9 fraction digits. `2026-01-15T24:00:00Z` and a 60th second, which the cast used to read as the next day or minute, are refused too. No stored value can make a date condition or a date sort raise any more; there is no remaining spelling.
  - These `date` condition values used to pass `buildJsonbQuery` and now throw `INVALID_SCALAR_VALUE` / `INVALID_ARRAY_VALUE`:
    - a date that does not exist, such as `2026-02-30` or `2026-13-01` (it used to raise in PostgreSQL when the query ran, in the legacy dialect, and match nothing in jsonpath);
    - an offset beyond `±15:59`, such as `…+16:00` (the same);
    - `…T24:00:00Z` (the legacy dialect used to read it as the next day);
    - a 60th second, `…T23:59:60Z` (it used to be read as the next minute);
    - more than nine fraction digits (they used to be rounded).
  - An empty field or an empty path segment (`""`, `a..b`, `.a`, `a.`) throws `INVALID_FIELD`. `validateJsonbFilter` reports it as `invalid`.
  - A field that is not a string always throws `INVALID_FIELD`. A `bigint` field used to throw a raw `TypeError`.
  - `dateMode: 'isoText'`: a value is compared only with a stored string of its own form, a date `YYYY-MM-DD` or a datetime `YYYY-MM-DDTHH:MM:SS.sssZ`. Before, the raw text was compared, so `gt "2026-01-15"` also returned every datetime of that day, numbers, booleans, objects and any string that sorts after it. A date and a datetime never match each other now.
  - `dateMode: 'isoText'`: a condition value in neither form (an offset, no milliseconds, any other string) throws `INVALID_SCALAR_VALUE` / `INVALID_ARRAY_VALUE`. A `range` from a date to a datetime throws too.
  - `dateMode: 'isoText'`: a sort treats a stored value in neither form as `NULL`. The sort key is now a `CASE` expression, so an index on `(data #>> '{d}') COLLATE "C"` still serves the filter but no longer the `ORDER BY`.

  ### data-filter

  - A `date` condition takes a stored value as a date only when it is a string in the shape jsonb-query reads (`YYYY-MM-DD`, or `YYYY-MM-DDTHH:MM:SS` with an optional fraction and `Z` or `±HH:MM`) and a real date. Before, anything `new Date()` parses was a date: `"7"`, `"2026"`, `"Jan 15 2026"`, `"2026/01/15"`, numbers and booleans as milliseconds, and a time without an offset in the process time zone. Those no longer match; `neq` matches them. A `Date` object in memory is still read as the moment it is.
  - Dates compare to the microsecond, as PostgreSQL does. Before, `Date.parse` cut a value to the millisecond, so a stored `…00.0004Z` equalled `…00Z` and a stored `…00.9999999Z` did not equal the next second. The seventh to ninth fraction digits are now rounded to the nearest microsecond, with the carry. `DateMatch`'s `targets` / `values` / `matchs` are `bigint` microseconds instead of `number` milliseconds.
  - A `date` condition value must be a string in that shape, a valid `Date`, or a finite number (milliseconds since 1970). Any other string now throws. Before, a string `new Date()` could parse was compared as the moment it parsed to (`"2026/01/16"`, `"Jan 15 2026"`, `"2026"`, `"2026-01-15 00:00:00"`, `"…+0000"`, a time without an offset), and one it could not parse (`"garbage"`) matched nothing. A `Date` and an epoch-milliseconds number are accepted as before.
  - A date comparison (`eq`, `neq`, `gt`, `gte`, `lt`, `lte`) given a list throws; only `range` and `terms` take one. `containsall` on an array of dates throws. Both are what jsonb-query refuses.
  - A numeric condition value that is not finite, or is an integer of 2^53 or more held as a number (`1e308`), throws; pass a `BigInt`. This is jsonb-query's rule.
  - An array condition checks its value before it looks at the row, so a bad value throws for an empty array and a missing field too.
  - `validateCondition` / `validateMatchQuery` report, as `invalidValue`, every condition value the engine would throw on (a bad date or number, a missing value, the wrong number of `range` bounds), by asking the engine itself. Before, they checked only the value of an object condition.
  - A scalar condition no longer looks inside a stored array. `tags: ["a", "b"]` under `dataType: 'string'` used to be compared element by element. Now every operator is false for it, and `neq` is true. Use `dataType: 'array'` to test elements.
  - `elemmatch` tests only an element that is an object, as the SQL engines now do (above). A `null` or a scalar element was already skipped. A nested array and a `Date` held in memory used to be tested as if they were objects, so `neq` / `isnull` / `not` inside held for them; now they are skipped too (a `Date` is a string once stored). Any other object is read by its own keys.
  - A field path is object keys separated by dots, and nothing else. `a.0` and `a[0]` no longer read an array element. `a.b` no longer finds a key literally named `a.b`. `name.length` and other inherited properties are missing.
  - `$a` is an ordinary key. It used to throw.
  - `*`, `[1,2]`, `[1:2]`, `[?(@)]` and `[(1)]` in a field are ordinary characters of a key name, as in SQL. They used to throw "unsupported path syntax". **Check filters that still use the old wildcard-looking syntax**: a field such as `items[*].sku` no longer throws, it is read as the key `sku` inside a key literally named `items[*]`. That key does not exist in ordinary data, so a positive condition on it matches nothing and `neq` / `not` on it match every row. Use `dataType: 'array'` or `elemmatch` to test elements.
  - **Removed export:** `hasWildcardSyntax`. There is no wildcard syntax left to detect.
  - A field that is not a string throws the package's own error (`condition field must be a string`) instead of a `TypeError`.
  - An empty field or an empty path segment throws.

  ## Also

  - The jsonpath dialect uses strict-mode paths with `silent` on (`jsonb_path_exists(col, 'strict …', vars, true)`), and renders `date` conditions with the same guarded cast as the legacy dialect.
  - New shared cases, run by both dialects on real PostgreSQL and by data-filter: `contract/shape-mismatch.json`, `array-shape-mismatch.json`, `elemmatch-object-elements.json`, `field-paths.json`, and `date-text-dirty-values.json` (the `isoText` rule). `date-dirty-values.json` gains rows stored as `…Z`.
  - A case file may state the build options it runs with (`"options": { "dateMode": "isoText" }`).

  Tested on PostgreSQL 11.16 (legacy dialect), 16, 17 and 18.7 (both dialects). PostgreSQL 12 to 15 were not run; the statements about 12 above rest on the PostgreSQL documentation.

  `@orelvo/data-transform`: `toDateTimeText` now takes the same datetime form a `date` condition takes, so a value it accepts is a value a query accepts. Two inputs it used to convert are refused: a time zone offset beyond ±15:59 (PostgreSQL reads none wider; no real zone is beyond ±14:00) and more than nine fraction digits. `contract/date-values.json` has the cases (66).

  Cost: a `date` condition in the default mode now checks the stored text before casting it. Measured on PostgreSQL 17 with 200,000 rows (a loaded machine, so read the ratios, not the numbers): a scalar date condition and a date sort take about 1.2 to 1.5 times as long as before; a date condition on array elements or inside `elemmatch` takes about 3 to 4 times as long. None of these was served by an index before either.

  `elemmatch` now also checks that each element is an object. Same table shape (200,000 rows, three objects per array, the same loaded machine): the legacy dialect takes about 1.1 to 1.2 times as long for a string condition; the jsonpath dialect about 1.3 to 1.6 times (89 ms against 57 ms for the whole table). With a date condition inside, the date check dominates and the difference is not measurable.

- 76600ef: Fixes from the review of the published query packages. Read the first two
  sections before upgrading: some calls that worked now throw, and some stored
  dates stop matching.

  **Calls that worked and now throw**

  - `@orelvo/jsonb-query`: a condition value must have the declared type, or
    `buildJsonbQuery` throws `INVALID_SCALAR_VALUE` / `INVALID_ARRAY_VALUE`, in
    both dialects, including array elements, `terms` / `range` / `containsall`
    lists and conditions inside `elemmatch`.
    - **A numeric string such as `"30"` on a `numeric` condition and a boolean
      string such as `"true"` on a `boolean` condition used to work in the legacy
      dialect** (PostgreSQL cast the parameter) and are now refused. A caller that
      passes raw query-string or form values must convert them first.
    - `string` takes only a string (`string eq 7` used to match a stored number in
      the jsonpath dialect).
    - `numeric` takes a finite number or a `bigint`. An integer past 2^53 given as
      a JS number is refused, whether or not that particular number is exact:
      past 2^53 a JS number cannot tell neighbouring integers apart. Pass a `bigint`
      (`lt 1e18` becomes `lt 10n ** 18n`).
    - `date` takes a valid `Date`, or a string shaped as `YYYY-MM-DD` or
      `YYYY-MM-DDTHH:MM:SS[.fff]` followed by `Z` or `±HH:MM`. Other spellings
      PostgreSQL could read as a value (`2026-01-15 08:00:00+00`, no offset) are
      refused, as are `"garbage"` and `""`, which used to fail in PostgreSQL
      (legacy) or match nothing (jsonpath). With `dateMode: 'isoText'` the rule is
      unchanged: any string, no `Date`.
  - `@orelvo/jsonb-query`: a string value, key, field or object value holding
    U+0000 or a lone surrogate is refused when the query is built (`INVALID_FIELD`
    for a field, `INVALID_OBJECT_VALUE` for an object value) instead of failing in
    PostgreSQL. An object value that cannot be written as JSON (it refers to
    itself) throws `INVALID_OBJECT_VALUE` instead of a raw error.
  - `@orelvo/jsonb-query`: `validateJsonbFilter` refuses the same things: a date
    value of another shape, a lone surrogate, and such text inside an object
    value. It takes a new `dateMode` option (default `'cast'`); pass
    `dateMode: 'isoText'` if you build with it.
  - `@orelvo/data-filter`: object `eq` / `neq` / `contains` throw without a plain
    object value (a missing value used to compare as `{}`). `validateCondition` /
    `validateMatchQuery` report it with a new issue code, `invalidValue`.
  - `@orelvo/data-transform`: `dayRange` throws on a missing, empty or non-string
    time zone instead of using the zone of the machine.

  **Query results that change**

  - `@orelvo/jsonb-query` (legacy dialect, `dateMode: 'cast'`): a date condition
    and a date `ORDER BY` read a stored value as a date only when it is a string
    shaped as `YYYY-MM-DD` or `YYYY-MM-DDTHH:MM:SS[.fff]` followed by `Z` or
    `±HH:MM`. Array elements of `elementType: 'date'` follow the same rule. These
    stored spellings were read by the bare `::timestamptz` cast before and **no
    longer match, and sort as `NULL`**:

    - a space instead of `T`: `2026-01-15 13:30:00+05:30` (what
      `timestamptz::text` prints)
    - no offset: `2026-01-15T08:00:00` (what `to_jsonb(timestamp)` writes)
    - an offset without a colon or with hours only: `+0800`, `+08`
    - no seconds: `2026-01-15T08:00Z`
    - lowercase `t` / `z`
    - whitespace around the text
    - a year of five digits, `infinity`, a `BC` date

    What `to_jsonb(timestamptz)` writes (`2026-01-15T08:00:00+00:00`) and what
    `to_jsonb(date)` writes (`2026-01-15`) still match, and so does
    `Date#toISOString()`.

  - `@orelvo/jsonb-query`: `ORDER BY` on a `string` field sorts by code point
    (`COLLATE "C"`: `"B"` before `"a"`, `"10"` before `"9"`) whatever the database
    locale is, and a stored number, boolean, object or array sorts as `NULL`
    instead of by its text. A plain index on the `#>>` expression no longer serves
    this `ORDER BY`.
  - `@orelvo/data-filter`: numeric and date `range` take the two bounds in the
    order given, like SQL `BETWEEN`; `range [40, 1]` matches nothing (the bounds
    used to be reordered).
  - `@orelvo/data-filter`: `isnull` is false and `isnotnull` true for a stored
    empty array `[]` under string, numeric, boolean and date conditions.

  **Queries and calls that stop failing**

  - `@orelvo/jsonb-query` (legacy dialect): a date condition or date sort no
    longer fails the whole query on one stored value that is not a date
    (`"not a date"`, `""`, a number, a boolean, an object, an array). Such a value
    does not match and sorts as `NULL`. A date with the right shape that does not
    exist, such as `2026-02-30T00:00:00Z`, still raises.
  - `@orelvo/jsonb-query`: a `bigint` inside `containsall` and inside an object
    value is bound digit for digit; it used to throw a raw `TypeError`.
  - `@orelvo/data-filter`: a numeric condition with a `bigint` value is compared
    exactly instead of failing in `JSON.stringify`.
  - `@orelvo/data-transform`: `dayRange` for the day before a day the zone skipped
    (`dayRange('2011-12-29', 'Pacific/Apia')`, `Pacific/Kiritimati` 1994-12-30)
    returns a range that ends where the next existing day starts; it used to
    throw. A range that does not fit between years 0001 and 9999, such as
    `dayRange('9999-12-31', 'UTC')`, throws `dayRange`'s own error, not a raw
    `RangeError`.

  New shared cases: `contract/date-dirty-values.json` and
  `contract/range-and-empty-array.json` in `@orelvo/jsonb-query`.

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

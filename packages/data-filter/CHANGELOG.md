# @rfjs/data-filter

## 0.7.1

### Patch Changes

- d0366a5: README: the examples type-check and run when copied as they are.

## 0.7.0

### Minor Changes

- bcc08cf: `aliasData` now walks arrays, so `${...}` / `$name` placeholders inside `filters[]` (and array values in mappings) resolve. Before, `matchAndMap` / `matchAndMapAsync` compared such values as the literal placeholder text and matched nothing.

  In a filter, what a placeholder resolves to is always data. A resolved `value` that starts with `=` is compared as text and never run as an expression, also inside `elemmatch`. A placeholder anywhere else in the filter (`field`, or a whole condition) must resolve to plain text: an object, an array or a string starting with `=` throws. This includes `filters: '${conditions}'`, which used to resolve. A written `=` expression is left as it is, so its `$name(...)` is not taken for a placeholder.

  New export `aliasFilter(filter, source)` does this resolution. If you call `aliasData` on a filter and pass the result to `matchQueryAsync` or `compileMatchQuery`, switch to it: `aliasData` now resolves inside `filters[]` too, and a resolved `field` or whole condition could be an expression.

  A computed value may start with `=`, so the documented literal form `"='=foo'"` works; it used to throw.

### Patch Changes

- 1abfd3f: A placeholder such as `${constructor}` or `$toString` no longer resolves to a member inherited from `Object.prototype` or to a method; it stays as written, like any unknown name.
- 95b1f5d: Dependencies on other `@orelvo` packages are declared as a range (`^0.2.0`) instead of one exact version, so two of these packages installed together can share a copy.

## 0.6.0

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

## 0.5.0

### Minor Changes

- 725eb0a: Text is text, keys belong to objects, and text can be ordered.

  **Changes query results:**

  - `string` conditions compare only values stored as a JSON string. A stored number `7` no longer equals the text `"7"` (legacy dialect and data-filter; the jsonpath dialect already behaved this way). It does not match, and does not fail.
  - `haskey` / `hasanykey` / `hasallkeys` hold for objects only. They used to match an array holding the key as an element, and a bare string equal to it.

  **New:**

  - `string`: `gt`, `gte`, `lt`, `lte`, `range`, for a field and for array elements. Text orders by code point (`COLLATE "C"`), the same in PostgreSQL, JavaScript and Go.
  - `boolean`: `terms`, for a field and for array elements.
  - `contract/string-rules.json`: 22 shared cases for the above.

## 0.4.0

### Minor Changes

- e45b279: data-filter: coerce values like the legacy SQL dialect (`#>>` text, then cast by `dataType`) so `eq` and `neq` are complements (#318).

  - `string` compares the text form: `{ n: 1 }` `eq "1"` is true and `neq "1"` is now false (both used to be true).
  - `numeric` throws `[data-filter] cannot cast … to numeric` on text PG's `::numeric` refuses (`""`, `"abc"`, `"0x10"`, `"true"`). `""` used to be read as `0`; `"abc"` used to match nothing silently. Only decimal text is accepted, so `"NaN"` and `"Infinity"` are rejected although PG accepts them. A `Date` object in a numeric field now throws too; it used to compare as epoch milliseconds.
  - `boolean` accepts only what `::boolean` accepts (real booleans, `true/false/t/f/yes/no/y/n/on/off/1/0`, trimmed, any case) and throws on anything else. `"否"` used to read as `true`.
  - `isnull`/`isnotnull` never cast, so they never throw. Missing/`null` field behavior is unchanged.

  **Breaking for callers:** `matchQuery` and friends can now throw on rows whose values cannot be cast. Catch it where a row may hold dirty data.

  form-builder-ui: a cleared number input (component `Number`, or `Input` with `dataType: 'numeric'`) now stores `null` instead of `""`, and the `clear` action sets it to `null`, so a numeric conditional evaluates it as an empty value (`lt 100` false, `isnull` true) instead of throwing. Non-empty values are still strings. `defaultValues` holding `""` for such a field (old saved data) is read as `null`. The live `onPayloadChange` data shows `amount: null` where it used to show `""`.

  form-builder: `configToZod` treats `null` like `""`: an optional field is omitted (never coerced to `0`) and a required one fails with "Required".

- 31af73b: **Query results change.** `neq`, `ineq`, `not` and `nor` now match every row the positive condition does not match, including rows where the field is missing or `null`. `not(eq)` always equals `neq`. Before, a missing field made the SQL evaluate to `NULL` and the row was dropped, while `@orelvo/data-filter` kept it; the three engines now agree.

  - `jsonb-query`: negations render as `not coalesce(…, false)`. `numeric` and `boolean` conditions, and `ORDER BY` on such fields, compare only values stored as a JSON number or boolean: text such as `"30"` or `"true"` no longer matches and no longer makes the query fail on a cast. New operator `exists` is true when the key is present, even with a `null` value. The shared cases ship in `contract/missing-values.json`.
  - `sql-filter`: `neq` renders `is distinct from`, `ineq` renders `lower(col) is distinct from lower($n)`, and `not`/`nor` groups render `not coalesce((…), false)`.
  - `jsonb-query` also applies the stored-type check to the elements of a numeric or boolean array, and to `ORDER BY` under `dateMode: 'isoText'`.
  - `data-filter`: `numeric` and `boolean` conditions compare only stored numbers and booleans; other stored values never match and no longer throw. New operator `exists`. An unknown group logic and an empty or `null` filter value throw.

  Store numbers as numbers and booleans as booleans; a stored `"30"` is left out of numeric results without an error.

  `form-builder`: `evaluateConditional` reads the live value of a field named by a numeric condition as a number before matching, because an input hands back text. `"30"` counts as `30`, a cleared input counts as missing, and other text matches nothing instead of throwing.

### Patch Changes

- e249d9a: Remove the lodash dependency. Path reading and row copying behave as before. An alias under an object key that contains a dot is now replaced in place; it used to be left as is, with a stray nested key added next to it.
- 2338762: Fix two regular expressions that took quadratic time: a long digit string in a numeric field, or a long run of `[` in a field path, could block the process. What they accept is unchanged.
- Updated dependencies [c74a58b]
- Updated dependencies [b3b17c3]
- Updated dependencies [1859d23]
  - @orelvo/data-expr@0.2.0
  - @orelvo/object-utils@0.3.0

## 0.3.0

### Minor Changes

- 78451a2: Put the condition **vocabulary** on the public surface, so a consumer can ask
  "can the engine evaluate this condition?" before evaluating it — against the
  same tables the evaluator dispatches on.

  The gap this closes: a condition can be perfectly well-_shaped_ and still name a
  `dataType` the engine has never heard of. `{ field: 'x', dataType: 'wat',
operator: 'eq', value: 1 }` passes any shape check, and only throws
  `[data-filter] unsupported dataType 'wat'` at evaluation time — which for a
  consumer that validates at authoring time and evaluates later is a 500 at
  runtime instead of a 400 at save time. The operator allowlists existed as real
  `as const` arrays but were not exported; the dataType vocabulary had no runtime
  counterpart at all.

  **New exports**

  - `validateCondition(condition)` / `validateMatchQuery(query)` —
    `{ ok: true } | { ok: false, issues }`, where each issue carries a stable
    `code`, the evaluator's own `message`, and a `path` naming the offending node.
    `validateMatchQuery` walks nested groups and `elemmatch` sub-groups and also
    checks each group's `logic`. A leaf's `field` is checked against the
    evaluator's own path guards (`unsupportedPath`), so a wildcard or `$`-rooted
    path is rejected at authoring time rather than throwing at evaluation; an
    `=` expression field is left to the async api. Vocabulary membership is
    tested against the raw value, never its rendered token — `typeof {}` is
    `'object'`, which would otherwise pass as the legitimate `object` dataType.
  - `supportedOperators(dataType, elementType?)` — what the engine accepts there,
    or `undefined` when the type combination itself is not evaluable.
  - `MATCH_QUERY_DATA_TYPES`, `MATCH_QUERY_ELEMENT_TYPES`, `LOGICAL_OPERATORS`,
    `OPERATORS_BY_DATA_TYPE`, `ELEM_MATCH_OPERATORS`,
    `assertMatchQueryDataType`, and the previously-internal operator module
    (`STRING_OPERATORS`, `NUMERIC_OPERATORS`, `DATE_OPERATORS`,
    `BOOLEAN_OPERATORS`, `OBJECT_OPERATORS`, `*_ARRAY_OPERATORS`,
    `ARRAY_OPERATORS_BY_ELEMENT`, `operatorsForArrayElement`, `assertOperator`).
  - Types `MatchQueryConditionDataType` (= `MatchQueryMetadata['dataType']`),
    `MatchQueryElementType`, `ConditionIssue`, `ConditionIssueCode`,
    `VocabularyResult`.

  **No second copy.** The operator tables _are_ the arrays the matchers pass to
  `assertOperator`, and the dataType/elementType/logic lists are `Object.keys` of
  presence maps typed against `MatchQueryMetadata` / `LogicalOperator` — so a
  dataType added to the union (and therefore to the `never`-exhaustive
  `createMatchQuery` switch) fails to compile until it is listed.
  `createMatchQuery` now gates on `MATCH_QUERY_DATA_TYPES` before dispatching, so
  the exported list is load-bearing rather than descriptive: a dataType in the
  switch but missing from the list stops evaluating.

  **Behaviour**

  - `dataType: 'array'` with an unknown `elementType` now throws
    `[data-filter] unsupported elementType '…' for dataType 'array'` instead of a
    `TypeError` from indexing the operator table blind (only reachable from
    untyped JSON input).
  - Everything else is unchanged; the `unsupported dataType` message is identical.

  Scope is vocabulary only — it does not validate tree _shape_ (that is
  `parseFilterGroup` in `@rfjs/filter-builder`) nor operator/value arity (`range`
  still throws at runtime when not given two values).

- 78451a2: Add the full case-insensitive text operator family for the `string` dataType —
  `icontains`, `istartswith`, `iendswith`, `ieq`, `ineq` (both sides coerced with
  `String(...)` then lower-cased, so a numeric/boolean/date operand never throws),
  matching the vocabulary already exposed by the SQL/JSONB engines so filter trees
  stay portable. The `∃` substring i-ops (`icontains`/`istartswith`/`iendswith`)
  are also allowed on `string`-element arrays (evaluated per-element). Also
  document the `array` membership vocabulary (`terms` = any-membership,
  `containsall` = all-membership, `eq` = single membership, `contains` =
  per-element substring by design) in the README so membership isn't confused with
  substring matching.

## 0.2.1

### Patch Changes

- a72251f: chore(packages): add npm metadata for the public repo

  - Add `repository` (with per-package `directory`), `bugs`, and `homepage` fields so npm package pages link back to the now-public GitHub repo
  - Fill in `keywords` for npm search discoverability
  - Fix pg-toolkit README titles to the published `@rfjs/pg-toolkit` scope

- Updated dependencies [a72251f]
  - @rfjs/data-expr@0.1.1
  - @rfjs/object-utils@0.2.1

## 0.2.0

### Minor Changes

- 87cad34: Add `object`, `array` (scalar element types), and `elemmatch` (arrays of objects) dataTypes to the matcher (purely additive; existing scalar matching is unchanged).

  - `object`: `eq`/`neq` (deep-equal), `contains` (recursive `@>`-style containment), `isnull`/`isnotnull`.
  - `array` + `elementType: string|numeric|date|boolean`: element operators with ∃ ("some element matches") semantics, plus `containsall` (string/numeric/date) and `isnull`/`isnotnull`. `neq` is excluded — use `not` + `eq` for "does not contain".
  - `array` + `elementType: 'object'` + `elemmatch`: the same element must satisfy nested sub-conditions; supports nested groups, nested elemmatch, and nested array/object sub-conditions.

  A wildcard `field` (`users[*].x`) on these dataTypes throws — compose with `elemmatch` instead. Vocabulary is aligned with `@rfjs/jsonb-query`; semantics are in-memory-natural (not result-for-result identical).

- f8bd385: Computed `=` expression slots + jsonpath removal (breaking — pre-1.0 minor).

  **New:** a condition `field`/`value` or a `matchAndMap` mapping `value` starting with `=` is a
  computed JSONata expression (via `@rfjs/data-expr`; no eval, DoS guards default-on). New async
  APIs: `compileMatchQuery` (compile-once predicate), `matchQueryAsync`, `matchAndMapAsync`.
  Sync APIs throw on `=`-slots.

  **Breaking:** the jsonpath engine is removed. Wildcard/jsonpath `field` forms (`users[*].x`,
  `$..x`, `[?(...)]`, slices, unions, `$.` roots) now **throw** — use `dataType: 'array'`/
  `elemmatch`, or an `=` expression. `resolvePathDetail` and the `fallbackToLodash` option are
  removed; `jsonpath-plus` is no longer a dependency.

- b5154c5: Harden the matcher: correctness fixes, faster path resolution, stricter validation, and safer public types.

  **Behavior changes (review before upgrading):**

  - **`neq` on array / wildcard fields now uses "value-absent" semantics** — it matches only when the value is **not present** among the resolved elements. Previously `neq` on a multi-element field could match a row that _did_ contain the value. Single-value fields are unaffected.
  - **`range` now throws** when not given exactly two values (previously a single value silently matched nothing and extra values were ignored).
  - **An unsupported operator now throws** (e.g. `range` on a `boolean` field, or a typo) instead of silently returning "no match". This also closes a prototype-pollution footgun (`toString`/`constructor` as operator names).
  - **Boolean coercion fixed** — the strings `'false'`, `'0'`, `'no'`, `'off'`, `''` now coerce to `false` (previously `Boolean('false')` made them `true`).
  - **Date and numeric `neq` reject unparseable (NaN) values** — a garbage/typo filter value no longer silently passes; `Date` `eq`/`terms` no longer treat two unparseable dates as equal.

  **Improvements:**

  - `resolvePath` skips the JSONPath engine for plain (non-wildcard) paths — roughly 5× faster on the common hot path, behavior preserved.
  - `matchAndMap` defers the per-row deep clone until a row matches, drops a redundant double-clone of the filter/mappings, and de-duplicates by the source row (a row matched by several metadata is emitted once, last mapping wins).
  - `aliasValue` builds its lookup table once per `aliasData` call instead of per aliased leaf; new `buildAliasLookup` export.

  **Types:**

  - `ObjectData` widened to accept nested objects and arrays of objects (the flagship `users[*].name` wildcard case now type-checks).
  - `MatchQueryMetadata` is now a discriminated union (`StringCondition | NumericCondition | DateCondition | BooleanCondition`), so an operator that is invalid for its `dataType` is a compile error. Shaped so future object/array/elemmatch variants can be added without breaking existing ones.

### Patch Changes

- Updated dependencies [d3b9dcb]
- Updated dependencies [0985dc4]
  - @rfjs/data-expr@0.1.0
  - @rfjs/object-utils@0.2.0

## 0.1.0

### Minor Changes

- 9fabeb3: chore(packages): cleanup template boilerplate, refactor names, add DateFilterOperator

  - Remove template docs boilerplate from 6 packages
  - Clean redundant per-package config (husky, commitlint, pnpm-lock, pnpm-workspace, tpl-toolkit)
  - Remove per-package .github, .husky, .gitignore (redundant in monorepo)
  - Fix eslint.config.mjs ignores to exclude spec files across 7 packages
  - Fix object-utils eslint errors (flatten, keysToNested, toFlatString)
  - Add missing vitest imports to 8 spec files
  - Shorten function/class names: matchQuery, matchAndMap, resolvePath, TextMatch, NumericMatch, BooleanMatch, createMatchQuery, jsonbTransfer, genJsonbQuery, toJsonbQueryList
  - Add DateFilterOperator support to data-filter with DateMatch class (eq, neq, isnull, isnotnull, gt, gte, lt, lte, range, terms)

- e3aac79: feat: add @rfjs/\* packages — object-utils, data-transform, data-filter, jsonb-query, mongo-query, jwt, retry

  - @rfjs/object-utils: flatten, keysToNested, toJSONString, toFlatString
  - @rfjs/data-transform: typeTransfer, jsonbTypeTransfer, toBoolean, toDateString
  - @rfjs/data-filter: filter match query with JSONPath, alias substitution, filter mapping
  - @rfjs/jsonb-query: PostgreSQL JSONB SQL query builder
  - @rfjs/mongo-query: MongoDB query builder from filter metadata
  - @rfjs/jwt: JWT sign/verify/decode helper
  - @rfjs/retry: retry helper with configurable delay and max attempts

### Patch Changes

- a9f69ec: fix(data-filter): literal prefix/suffix matching and no input mutation

  - `startswith` / `endswith` built a `RegExp` from the raw filter value, so values
    containing regex metacharacters matched incorrectly and an invalid pattern
    (e.g. `(`) threw `SyntaxError`. They now compare literally with
    `String.prototype.startsWith` / `endsWith`.
  - `matchAndMap` wrote mapping results onto the caller's original objects via the
    shared `data[dataKey]` reference; it now operates on the deep clone so input
    is never mutated.
  - `aliasData` mutated and returned its input object; it now resolves placeholders
    on a clone and returns a new object.
  - Fixed the README alias placeholder syntax (`${field.path}` / `$field.path`,
    not `{{field.path}}`).

- 030e3e7: fix(data-filter): repair ESM build crash from lodash namespace import

  `lodash` is CommonJS and stays external in the ESM bundle. The source used
  `import * as _ from 'lodash'`, which resolves every lodash method to
  `undefined` under Node's ESM/CJS interop — so the published `dist/index.mjs`
  threw `TypeError: _.get is not a function` on the first lodash-backed call
  (e.g. `resolvePath` with a comma path, `matchAndMap`'s `cloneDeep`). The unit
  tests did not catch it because they run against the TypeScript source, not the
  built artifact.

  - Switch all nine source files to the default import `import _ from 'lodash'`
  - Add an ESLint `no-restricted-syntax` rule banning the lodash namespace import so the regression cannot return

- 48390ce: refactor(data-filter): type Match operator/value params, drop redundant unions

  - The public `TextMatch` / `NumericMatch` / `DateMatch` / `BooleanMatch`
    constructors now take `value: ValueType` instead of `any`.
  - Their `operator` params drop the redundant `| DefaultFilterOperator`
    (already included in each per-type operator union), and
    `MatchQueryMetadata.operator` is expressed as a flat, non-overlapping union —
    clearing the package's `no-redundant-type-constituents` lint errors. The
    resulting types are unchanged.

- a5ee5d7: docs(packages): add README.zh-TW.md and improve README.md across packages

  - Add Traditional Chinese README (README.zh-TW.md) for data-filter, data-transform, jsonb-query, jwt, mongo-query, object-utils, retry
  - Create initial README.md and README.zh-TW.md for tpl-toolkit
  - Improve existing README.md content with better formatting and operator tables

- a11796a: chore(packages): unify npm publish config and trim redundant runtime deps

  - Add `exports` map, `publishConfig.access: "public"`, and `sideEffects: false` to all seven packages so scoped packages publish publicly and consumers can tree-shake
  - Include README.md / README.zh-TW.md in the published `files`
  - Drop unused `tslib` runtime dependency (verified absent from built dist; pg-toolkit keeps it as it is still emitted there)
  - data-filter: remove unused `@rfjs/data-transform` dependency
  - data-transform: replace lodash `_.has` with native `Object.prototype.hasOwnProperty`, dropping `lodash` and `@types/lodash`

- Updated dependencies [9fabeb3]
- Updated dependencies [e3aac79]
- Updated dependencies [a5ee5d7]
- Updated dependencies [a11796a]
  - @rfjs/object-utils@0.1.0

---
"@orelvo/jsonb-query": minor
"@orelvo/data-filter": minor
"@orelvo/data-transform": minor
---

The three engines (jsonb-query `legacy`, jsonb-query `jsonpath`, data-filter) now return the same rows for a value of the wrong shape. The rule: **a value of the wrong JSON type does not match.**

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

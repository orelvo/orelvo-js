---
"@orelvo/jsonb-query": minor
"@orelvo/data-filter": minor
---

The three engines (jsonb-query `legacy`, jsonb-query `jsonpath`, data-filter) now return the same rows for a value of the wrong shape. The rule: **a value of the wrong JSON type does not match.**

## Results that change

### jsonb-query, `jsonpath` dialect

- A scalar condition no longer matches a stored array. `eq "7"` used to match `["7"]`, `[["7"]]` and, for a path `a.b`, `{"a": [{"b": "7"}]}`. Now it does not, and `neq` / `ineq` / `not` / `nor` match those rows instead. This holds for string, numeric, boolean and date conditions and for every operator.
- An array condition and `elemmatch` no longer match a stored value that is not an array. A stored `"7"` or `{"sku": "x"}` used to be read as a one-element array. An element test no longer looks into a nested array: `[["7"]]` does not contain `"7"`.
- `elemmatch` gives the same answer with or without an object condition beside the others.
- A `date` condition now matches a stored datetime ending in `Z` (what `Date#toISOString()` writes) on PostgreSQL 12 to 16. Before, `eq` / `gte` / `range` / `terms` missed such a row and `neq` returned it.
- A `date` condition no longer matches a stored time with a space instead of `T`, or with no offset. It reads the same two shapes as the legacy dialect and the sort.
- `date` conditions work on PostgreSQL 12 (they needed 13).

### jsonb-query, `legacy` dialect

- A numeric path segment no longer reaches into an array. `a.0`, `a.-1` and `a.+0` used to read an element of a stored array; now they read the object key of that name only.

### jsonb-query, both dialects

- An empty field or an empty path segment (`""`, `a..b`, `.a`, `a.`) throws `INVALID_FIELD`. `validateJsonbFilter` reports it as `invalid`.
- `dateMode: 'isoText'`: a value is compared only with a stored string of its own form, a date `YYYY-MM-DD` or a datetime `YYYY-MM-DDTHH:MM:SS.sssZ`. Before, the raw text was compared, so `gt "2026-01-15"` also returned every datetime of that day, numbers, booleans, objects and any string that sorts after it. A date and a datetime never match each other now.
- `dateMode: 'isoText'`: a condition value in neither form (an offset, no milliseconds, any other string) throws `INVALID_SCALAR_VALUE` / `INVALID_ARRAY_VALUE`. A `range` from a date to a datetime throws too.
- `dateMode: 'isoText'`: a sort treats a stored value in neither form as `NULL`. The sort key is now a `CASE` expression, so an index on `(data #>> '{d}') COLLATE "C"` still serves the filter but no longer the `ORDER BY`.

### data-filter

- A scalar condition no longer looks inside a stored array. `tags: ["a", "b"]` under `dataType: 'string'` used to be compared element by element. Now every operator is false for it, and `neq` is true. Use `dataType: 'array'` to test elements.
- `elemmatch` tests every element, not only objects. `neq` / `isnull` / `not` now hold for a scalar element, as they do in SQL.
- A field path is object keys separated by dots, and nothing else. `a.0` and `a[0]` no longer read an array element. `a.b` no longer finds a key literally named `a.b`. `name.length` and other inherited properties are missing.
- `$a` is an ordinary key. It used to throw.
- An empty field or an empty path segment throws.

## Also

- The jsonpath dialect uses strict-mode paths with `silent` on (`jsonb_path_exists(col, 'strict …', vars, true)`), and renders `date` conditions with the same guarded cast as the legacy dialect.
- New shared cases, run by both dialects on real PostgreSQL and by data-filter: `contract/shape-mismatch.json`, `array-shape-mismatch.json`, `field-paths.json`, and `date-text-dirty-values.json` (the `isoText` rule). `date-dirty-values.json` gains rows stored as `…Z`.
- A case file may state the build options it runs with (`"options": { "dateMode": "isoText" }`).

Tested on PostgreSQL 11.16 (legacy dialect), 16 and 17 (both dialects). PostgreSQL 12 to 15 were not run; the statements about 12 above rest on the PostgreSQL documentation.

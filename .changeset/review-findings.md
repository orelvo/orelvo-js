---
"@orelvo/jsonb-query": minor
"@orelvo/data-filter": minor
"@orelvo/data-transform": patch
---

Fixes from the review of the published query packages. Read the first two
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

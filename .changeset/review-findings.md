---
"@orelvo/jsonb-query": minor
"@orelvo/data-filter": minor
"@orelvo/data-transform": patch
---

Fixes from the review of the published query packages.

**Query results that change**

- `@orelvo/jsonb-query`: `ORDER BY` on a `string` field sorts by code point
  (`COLLATE "C"`: `"B"` before `"a"`, `"10"` before `"9"`) whatever the database
  locale is, and a stored number, boolean, object or array sorts as `NULL`
  instead of by its text.
- `@orelvo/jsonb-query` (legacy dialect, `dateMode: 'cast'`): a date condition
  and a date `ORDER BY` read a stored value as a date only when it is a string
  shaped as `YYYY-MM-DD` or `YYYY-MM-DDTHH:MM:SS[.fff]` followed by `Z` or
  `±HH:MM`. A stored time written another way that PostgreSQL used to accept
  (`2026-01-15 08:00:00+00`, no offset, `+0800`) no longer matches and sorts as
  `NULL`. Array elements of `elementType: 'date'` follow the same rule.
- `@orelvo/data-filter`: numeric and date `range` take the two bounds in the
  order given, like SQL `BETWEEN`; `range [40, 1]` matches nothing (the bounds
  used to be reordered).
- `@orelvo/data-filter`: `isnull` is false and `isnotnull` true for a stored
  empty array `[]` under string, numeric, boolean and date conditions.
- `@orelvo/data-transform`: `dayRange` for the day before a day the zone skipped
  (`dayRange('2011-12-29', 'Pacific/Apia')`, `Pacific/Kiritimati` 1994-12-30)
  returns a range that ends where the next existing day starts; it used to throw.

**Queries that stop failing in PostgreSQL**

- `@orelvo/jsonb-query` (legacy dialect): a date condition or date sort no
  longer fails the whole query on one stored value that is not a date
  (`"not a date"`, `""`, a number, a boolean, an object, an array). Such a value
  does not match and sorts as `NULL`. A date with the right shape that does not
  exist, such as `2026-02-30T00:00:00Z`, still raises.

**Calls that now throw**

- `@orelvo/jsonb-query`: `buildJsonbQuery` throws `INVALID_SCALAR_VALUE` /
  `INVALID_ARRAY_VALUE` when a condition value does not have the declared type
  (`string` → string, `numeric` → finite number or bigint, `boolean` → boolean,
  `date` → string or valid `Date`), in both dialects, including array elements,
  `terms` / `range` / `containsall` lists and conditions inside `elemmatch`.
  Before, `numeric eq "abc"` failed in PostgreSQL and `string eq 7` matched a
  stored number in the jsonpath dialect.
- `@orelvo/jsonb-query`: a string value, key or field holding U+0000 or a lone
  surrogate is refused when the query is built (`INVALID_FIELD` for a field)
  instead of failing in PostgreSQL. `validateJsonbFilter` reports a lone
  surrogate as `invalid` too.
- `@orelvo/data-filter`: object `eq` / `neq` / `contains` throw without a plain
  object value (a missing value used to compare as `{}`).
- `@orelvo/data-transform`: `dayRange` throws on a missing, empty or non-string
  time zone instead of using the zone of the machine, and throws its own error
  (not a raw `RangeError`) when the range does not fit between years 0001 and
  9999, such as `dayRange('9999-12-31', 'UTC')`.

**Calls that stop throwing**

- `@orelvo/data-filter`: a numeric condition with a `bigint` value is compared
  exactly instead of failing in `JSON.stringify`.

New shared cases: `contract/date-dirty-values.json` and
`contract/range-and-empty-array.json` in `@orelvo/jsonb-query`.

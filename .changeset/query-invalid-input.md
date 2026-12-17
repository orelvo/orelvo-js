---
"@orelvo/sql-filter": minor
"@orelvo/jsonb-query": minor
"@orelvo/pg-filter": minor
---

Malformed input now throws a typed error instead of building a query that means something else.

- A top-level group with an unknown `logic` (such as `"OR"`) used to be treated as `and`; it throws `INVALID_GROUP`.
- `paramOffset` must be a non-negative integer. A string used to be pasted into the SQL text.
- sql-filter: `null` is refused by every operator that takes a value (`= NULL` never matches, and `contains null` searched for the text "null"). Use `isnull` / `isnotnull`. Text operators refuse a `Date`.
- sql-filter: names such as `constructor` are unknown columns.
- jsonb-query: a non-string `field`, an invalid `Date`, `NaN`, or an object or `null` where a scalar belongs throws a `JsonbQueryError`. Some of these used to throw a plain `TypeError` or `RangeError`.
- jsonb-query README: Knex users must escape the `?` of the key operators, also with named parameters.

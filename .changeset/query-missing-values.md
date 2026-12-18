---
"@orelvo/jsonb-query": minor
"@orelvo/sql-filter": minor
"@orelvo/data-filter": minor
"@orelvo/form-builder": patch
---

**Query results change.** `neq`, `ineq`, `not` and `nor` now match every row the positive condition does not match, including rows where the field is missing or `null`. `not(eq)` always equals `neq`. Before, a missing field made the SQL evaluate to `NULL` and the row was dropped, while `@orelvo/data-filter` kept it; the three engines now agree.

- `jsonb-query`: negations render as `not coalesce(…, false)`. `numeric` and `boolean` conditions, and `ORDER BY` on such fields, compare only values stored as a JSON number or boolean: text such as `"30"` or `"true"` no longer matches and no longer makes the query fail on a cast. New operator `exists` is true when the key is present, even with a `null` value. The shared cases ship in `contract/missing-values.json`.
- `sql-filter`: `neq` renders `is distinct from`, `ineq` renders `lower(col) is distinct from lower($n)`, and `not`/`nor` groups render `not coalesce((…), false)`.
- `jsonb-query` also applies the stored-type check to the elements of a numeric or boolean array, and to `ORDER BY` under `dateMode: 'isoText'`.
- `data-filter`: `numeric` and `boolean` conditions compare only stored numbers and booleans; other stored values never match and no longer throw. New operator `exists`. An unknown group logic and an empty or `null` filter value throw.

Store numbers as numbers and booleans as booleans; a stored `"30"` is left out of numeric results without an error.

`form-builder`: `evaluateConditional` reads the live value of a field named by a numeric condition as a number before matching, because an input hands back text. `"30"` counts as `30`, a cleared input counts as missing, and other text matches nothing instead of throwing.

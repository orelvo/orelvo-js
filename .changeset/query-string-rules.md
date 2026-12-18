---
"@orelvo/jsonb-query": minor
"@orelvo/data-filter": minor
---

Text is text, keys belong to objects, and text can be ordered.

**Changes query results:**

- `string` conditions compare only values stored as a JSON string. A stored number `7` no longer equals the text `"7"` (legacy dialect and data-filter; the jsonpath dialect already behaved this way). It does not match, and does not fail.
- `haskey` / `hasanykey` / `hasallkeys` hold for objects only. They used to match an array holding the key as an element, and a bare string equal to it.

**New:**

- `string`: `gt`, `gte`, `lt`, `lte`, `range`, for a field and for array elements. Text orders by code point (`COLLATE "C"`), the same in PostgreSQL, JavaScript and Go.
- `boolean`: `terms`, for a field and for array elements.
- `contract/string-rules.json`: 22 shared cases for the above.

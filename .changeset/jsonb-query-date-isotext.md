---
"@orelvo/jsonb-query": minor
---

Add `dateMode: 'cast' | 'isoText'` to `buildJsonbQuery`, `buildNamedJsonbQuery`, `buildJsonbOrderBy` and `buildNamedJsonbOrderBy`. `isoText` (legacy dialect only) compares `date` fields as text under `COLLATE "C"` instead of casting to `timestamptz`, so the expression `((data #>> '{d}') COLLATE "C")` can back an index. Callers must store fixed-width UTC ISO strings. The default `cast` output is unchanged.

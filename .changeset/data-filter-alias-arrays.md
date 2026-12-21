---
'@orelvo/data-filter': patch
---

`aliasData` now walks arrays, so `${...}` / `$name` placeholders inside `filters[]` (and array values in mappings) resolve. Before, `matchAndMap` / `matchAndMapAsync` compared such values as the literal placeholder text and matched nothing.

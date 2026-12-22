---
'@orelvo/data-filter': patch
---

`aliasData` now walks arrays, so `${...}` / `$name` placeholders inside `filters[]` (and array values in mappings) resolve. Before, `matchAndMap` / `matchAndMapAsync` compared such values as the literal placeholder text and matched nothing.

In a filter, a resolved value is always data: `matchAndMapAsync` compares a value that starts with `=` as text and never runs it as an expression (a row or user name could otherwise supply code that matches everything). `matchAndMap` throws on such a value, as it does for any `=` string. A written `=` expression is left as it is, so its `$name(...)` is not taken for a placeholder.

The documented literal form `"='=foo'"` works now; it used to throw.

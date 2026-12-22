---
'@orelvo/data-filter': patch
---

`aliasData` now walks arrays, so `${...}` / `$name` placeholders inside `filters[]` (and array values in mappings) resolve. Before, `matchAndMap` / `matchAndMapAsync` compared such values as the literal placeholder text and matched nothing.

In a filter, what a placeholder resolves to is always data. A resolved `value` that starts with `=` is compared as text and never run as an expression, also inside `elemmatch`. A placeholder anywhere else in the filter (`field`, or a whole condition) must resolve to plain text: an object, an array or a string starting with `=` throws. This includes `filters: '${conditions}'`, which used to resolve. A written `=` expression is left as it is, so its `$name(...)` is not taken for a placeholder.

A computed value may start with `=`, so the documented literal form `"='=foo'"` works; it used to throw.

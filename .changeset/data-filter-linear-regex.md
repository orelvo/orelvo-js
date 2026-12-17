---
"@orelvo/data-filter": patch
---

Fix two regular expressions that took quadratic time: a long digit string in a numeric field, or a long run of `[` in a field path, could block the process. What they accept is unchanged.

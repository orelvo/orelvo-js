---
"@orelvo/data-filter": patch
---

Remove the lodash dependency. Path reading and row copying behave as before. An alias under an object key that contains a dot is now replaced in place; it used to be left as is, with a stray nested key added next to it.

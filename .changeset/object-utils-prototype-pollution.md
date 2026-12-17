---
"@orelvo/object-utils": minor
---

`keysToNested` no longer pollutes `Object.prototype`. It throws on a `__proto__` key and only descends into own properties, so `constructor` and `prototype` are ordinary keys. An empty key list throws a clear error instead of overflowing the stack.

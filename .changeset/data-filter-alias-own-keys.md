---
'@orelvo/data-filter': patch
---

A placeholder such as `${constructor}` or `$toString` no longer resolves to a member inherited from `Object.prototype` or to a method; it stays as written, like any unknown name.

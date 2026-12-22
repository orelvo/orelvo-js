---
"@orelvo/form-builder": minor
---

fix(form-builder)!: generated ids and field keys never collide with anything already in the form, so deleting a new item no longer deletes a saved one. `makeItem` now takes the form first: `makeItem(config, kind, seed?)` instead of `makeItem(kind, seed?)`. References such as a condition on `field_3.amount` count as used, and `meta` or default values that JSON cannot hold are accepted.

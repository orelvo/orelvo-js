---
"@orelvo/form-builder": patch
---

fix(form-builder): `moveItemToRow` and `splitToNewRow` no longer lose the item when the target does not exist (the config is returned unchanged), when the target row is empty, when the item is alone in the target row, or when a saved form holds the same id twice.

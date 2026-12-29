---
"@orelvo/form-builder": minor
---

fix(form-builder)!: `configToZod` applies rules by the value a component produces, not by `dataType`. Configs that `FormConfigSchema` accepts, such as a `Switch` with `dataType: "string"` or an `Email` with `dataType: "numeric"`, no longer throw a `TypeError`; a required `Number` with `dataType: "string"` accepts `0`; `minLength` is no longer an item count on a `TagList`. A required `object` or `array` field now rejects a missing, `null` or empty value, and a required single `FileUpload` rejects `null` and `""` as well.

---
"@orelvo/form-builder-ui": minor
---

fix(form-builder-ui)!: items, rows and sections added to a saved form get ids that the form does not use yet. `makeField` now takes the form first, `makeField(config, component)`, and returns a key that is unused in it.

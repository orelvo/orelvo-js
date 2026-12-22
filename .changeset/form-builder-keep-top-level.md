---
"@orelvo/form-builder": patch
---

fix(form-builder): every edit operation keeps the top-level fields of the form (`id`, `meta`, `responsive` and any other). Before, only `version` and `sections` survived. A v1 form still becomes sections, with `fields` and `columns` moved into the section.

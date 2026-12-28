---
"@orelvo/form-builder": minor
---

fix(form-builder)!: a field key must be unique in the form and cannot be `__proto__`. `FormConfigSchema` and `parseFormConfig` reject such a config, and `configToZod` returns a schema that fails on that key. Before, the last field with a key replaced the rules of the first, and a required `__proto__` field was skipped. Two fields that share a key and are shown one at a time by `conditional` need different keys now.

---
"@orelvo/form-builder": minor
---

feat(form-builder): `configToZod(config, { regexEngine })` runs every `validation.pattern` on an engine of your choice, such as RE2. Pass one when people you do not trust write the form, because a pattern can block the process for seconds. A pattern the engine does not support throws. The README now says what else to guard: the `fetcher` needs a URL allowlist, and a `jsonata` extract can be slow.

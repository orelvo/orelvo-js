---
"@orelvo/data-expr": minor
---

Use the timeout and depth limits built into jsonata 2.3.3 instead of undocumented hooks.

- Overlapping `evaluate()` calls on one compiled expression no longer fail with a false `depth` error.
- `timeoutMs` and `maxDepth` must be positive numbers (`Infinity` turns one off). `NaN` used to switch the guard off silently.
- New `regexEngine` option to run every regex through another engine, such as RE2.
- The README now says what the timeout cannot stop: a single regex match or a single built-in call.

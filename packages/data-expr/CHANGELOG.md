# @rfjs/data-expr

## 0.2.0

### Minor Changes

- c74a58b: Use the timeout and depth limits built into jsonata 2.3.3 instead of undocumented hooks.

  - Overlapping `evaluate()` calls on one compiled expression no longer fail with a false `depth` error.
  - `timeoutMs` and `maxDepth` must be positive numbers (`Infinity` turns one off). `NaN` used to switch the guard off silently.
  - New `regexEngine` option to run every regex through another engine, such as RE2.
  - The README now says what the timeout cannot stop: a single regex match or a single built-in call.

## 0.1.1

### Patch Changes

- a72251f: chore(packages): add npm metadata for the public repo

  - Add `repository` (with per-package `directory`), `bugs`, and `homepage` fields so npm package pages link back to the now-public GitHub repo
  - Fill in `keywords` for npm search discoverability
  - Fix pg-toolkit README titles to the published `@rfjs/pg-toolkit` scope

## 0.1.0

### Minor Changes

- d3b9dcb: Initial release. Safe JSON expression engine wrapping JSONata (no JS eval): `compile`/`evaluate` with compile-once reuse, timeout/depth DoS guards on by default, `strict`/`onUndefined` undefined-result handling, `isExpression`/`stripExpressionPrefix` slot helpers, and typed `DataExprError`s.

# @rfjs/decision-table

## 0.2.4

### Patch Changes

- 65177fd: fix(decision-table): an `elemmatch` whose inner condition is empty or incomplete is a rule error. `decisionTableSchema` / `parseTable` reject it and `evaluateTable` reports it as `invalid`, at any nesting depth. Before, it passed validation and matched every array that holds an object. A table saved with such a rule no longer parses until the rule is completed. An operator other than `elemmatch` on an array of objects, such as `isnull`, is a rule error as well: it was evaluated as an `elemmatch` and gave wrong results.

## 0.2.3

### Patch Changes

- @orelvo/filter-builder@0.2.4

## 0.2.2

### Patch Changes

- @orelvo/filter-builder@0.2.3

## 0.2.1

### Patch Changes

- @orelvo/filter-builder@0.2.2

## 0.2.0

### Minor Changes

- 527263f: A rule whose `when` is invalid — the engine throws on it, the group is empty, or a condition has no field/operator — is now a rule error (`kind: "invalid"`) instead of being skipped as "no match" (#315) or matching every context (#316). Evaluation stops at that rule under both hit policies (no fall-through to later rules or `defaultOutputs`; `outputs` is `null` / `[]`), and `strict: true` throws. `decisionTableSchema` / `parseTable` now reject empty or incomplete `when` trees; express "always" with `defaultOutputs`.

### Patch Changes

- 5a22938: Require zod 4.6.6 or later, which fixes a memory exhaustion problem when validating large constrained collections.
- Updated dependencies [c74a58b]
  - @orelvo/data-expr@0.2.0
  - @orelvo/filter-builder@0.2.1

## 0.1.1

### Patch Changes

- Updated dependencies [78451a2]
- Updated dependencies [78451a2]
  - @rfjs/filter-builder@0.2.0

## 0.1.0

### Minor Changes

- d5ec0f4: Add `@rfjs/decision-table` — DMN-style decision table over the @rfjs stack: rules are filter-builder condition trees, outputs are constants or data-expr `"="` expressions, with `first`/`collect` hit policies, `defaultOutputs`, and explicit uncoverable/expression error reporting.

### Patch Changes

- Updated dependencies [3b4cc8f]
- Updated dependencies [f2c1372]
  - @rfjs/filter-builder@0.1.0

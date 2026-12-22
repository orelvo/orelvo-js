---
"@orelvo/decision-table": patch
---

fix(decision-table): an `elemmatch` whose inner condition is empty or incomplete is a rule error. `decisionTableSchema` / `parseTable` reject it and `evaluateTable` reports it as `invalid`, at any nesting depth. Before, it passed validation and matched every array that holds an object. A table saved with such a rule no longer parses until the rule is completed. An operator other than `elemmatch` on an array of objects, such as `isnull`, is a rule error as well: it was evaluated as an `elemmatch` and gave wrong results.

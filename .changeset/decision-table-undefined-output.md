---
"@orelvo/decision-table": minor
---

fix(decision-table)!: an `"="` output that evaluates to nothing, such as a mistyped path or a filter without a hit, is reported in `ruleErrors` and throws in `strict` mode. Before, the output was silently `undefined`. Write `"= $exists(a.b) ? a.b : null"` for a value that may be missing. The new option `regexEngine` runs every regex in the outputs through an engine of your choice; the README says when you need one.

---
"@orelvo/decision-table": minor
---

A rule whose `when` is invalid — the engine throws on it, the group is empty, or a condition has no field/operator — is now a rule error (`kind: "invalid"`) instead of being skipped as "no match" (#315) or matching every context (#316). Evaluation stops at that rule under both hit policies (no fall-through to later rules or `defaultOutputs`; `outputs` is `null` / `[]`), and `strict: true` throws. `decisionTableSchema` / `parseTable` now reject empty or incomplete `when` trees; express "always" with `defaultOutputs`.

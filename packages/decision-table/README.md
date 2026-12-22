# @orelvo/decision-table

DMN-style decision table composed from the @orelvo stack: each rule's condition is a
[`@orelvo/filter-builder`](../filter-builder) tree (arbitrarily nested and/or/nor/not +
elemmatch), outputs are constants or [`@orelvo/data-expr`](../data-expr) `"="` expressions
evaluated against the context, with `first` / `collect` hit policies and optional
`defaultOutputs`.

## Usage

```ts
import { evaluateTable, type DecisionTable } from '@orelvo/decision-table';

const table: DecisionTable = {
  version: 1,
  outputs: [{ key: 'approver' }],
  hitPolicy: 'first',
  rules: [
    { id: 'big', when: /* BuilderGroup: amount > 100000 */ group, outputs: { approver: 'CFO' } },
  ],
  defaultOutputs: { approver: 'Direct Manager' },
};

const result = await evaluateTable(table, { amount: 200000 });
// result.outputs → { approver: 'CFO' }; result.matched → ['big']
```

- Async (data-expr / JSONata). Rules whose conditions use operators `data-filter`
  cannot evaluate in memory are **never silently treated as non-matching** — they are
  skipped and reported in `result.ruleErrors` (or thrown with `{ strict: true }`).
- A rule whose `when` is **invalid** is a rule error (`kind: "invalid"`), never "no
  match" and never "match everything": the engine throws on it (e.g. an `array`
  condition without `elementType`, or an `"="` expression as a condition value), the
  group is empty, or a condition has no `field` / `operator`. Groups inside `elemmatch`
  are checked the same way at every depth, and their values too; an array of objects
  takes no other operator than `elemmatch`. Evaluation **stops** at
  that rule under both hit policies — no later rule, no `defaultOutputs`; `matched` is
  `[]` and `outputs` is `null` (`first`) / `[]` (`collect`) — because the broken rule
  might have matched and changed the result. Rules before it in `first` still win as
  usual. `{ strict: true }` throws instead.
- `decisionTableSchema` / `parseTable` reject empty or incomplete `when` trees at parse
  time, including the inner group of an `elemmatch`. There is no "always" rule: express the fallback with **`defaultOutputs`**.
- Nested tables are out of scope by design: chain decisions by orchestration
  (e.g. two decision-table nodes in a flow), not inside the table.

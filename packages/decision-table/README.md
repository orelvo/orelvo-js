# @orelvo/decision-table

DMN-style decision table composed from the @orelvo stack: each rule's condition is a
[`@orelvo/filter-builder`](../filter-builder) tree (arbitrarily nested and/or/nor/not +
elemmatch), outputs are constants or [`@orelvo/data-expr`](../data-expr) `"="` expressions
evaluated against the context, with `first` / `collect` hit policies and optional
`defaultOutputs`.

## Installation

```bash
npm install @orelvo/decision-table
```

## Usage

```ts
import { evaluateTable, type DecisionTable } from '@orelvo/decision-table';

const table: DecisionTable = {
  version: 1,
  outputs: [{ key: 'approver' }],
  hitPolicy: 'first',
  rules: [
    {
      id: 'big',
      // a filter-builder tree: amount > 100000
      when: {
        id: 'root',
        kind: 'group',
        logic: 'and',
        children: [
          {
            id: 'c1',
            kind: 'condition',
            field: 'amount',
            dataType: 'numeric',
            operator: 'gt',
            value: 100000,
          },
        ],
      },
      outputs: { approver: 'CFO' },
    },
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
- An `"="` output that fails or evaluates to **nothing** (a mistyped path, a filter without a
  hit) is a rule error (`kind: "expression"`): the output is `undefined` and the problem is in
  `result.ruleErrors`, or thrown with `{ strict: true }`. `null`, `false`, `0` and `""` are
  values. When a value may be missing, say so: `"= $exists(user.nick) ? user.nick : null"`.
- Nested tables are out of scope by design: chain decisions by orchestration
  (e.g. two decision-table nodes in a flow), not inside the table.

## Security

Treat a table as configuration written by someone you trust. An `"="` output cannot run
JavaScript and sees only the context you pass, but it can keep the process busy: the 1000 ms
limit on an expression is checked between evaluation steps and **cannot interrupt a single
regex match or built-in call**. `$match(s, /^(a+)+$/)` on about 30 characters blocks for seconds.

If people you do not trust write tables, do both:

- pass a linear-time engine, which then runs every regex in the outputs:
  `evaluateTable(table, context, { regexEngine: RE2 })` (conditions never run a regex);
- evaluate in a worker thread or a separate process that you can terminate, because
  `regexEngine` does not cover slow built-in calls.

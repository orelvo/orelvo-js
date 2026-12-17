# @orelvo/data-expr

Safe JSON expression engine — a thin [JSONata](https://jsonata.org) wrapper with compile-once
evaluation, DoS guards, and typed errors. **No JavaScript `eval`** — expressions are parsed to an
AST and evaluated functionally, so an expression string can never execute arbitrary code.

## Installation

```bash
npm install @orelvo/data-expr
```

## Usage

```typescript
import { compile, evaluate } from '@orelvo/data-expr';

const order = {
  items: [
    { sku: 'A', status: 'paid', amount: 400 },
    { sku: 'B', status: 'open', amount: 700 },
  ],
};

// compile once, evaluate many (evaluation is async — jsonata v2)
const total = compile('$sum(items.amount) * 2');
await total.evaluate(order); // 2200

// one-shot convenience (not for hot paths)
await evaluate("$count(items[status='paid'])", order); // 1
await evaluate("items[0].sku & '-' & items[0].status", order); // 'A-paid'
```

### Slot helpers

Consumers (e.g. `@orelvo/data-filter`) mark a computed metadata slot with a leading `=`:

```typescript
import { isExpression, stripExpressionPrefix } from '@orelvo/data-expr';

isExpression('=$sum(items.amount)'); // true
stripExpressionPrefix('=$sum(items.amount)'); // '$sum(items.amount)'
```

## Options

```typescript
compile(expr, {
  timeoutMs: 1000,   // wall-clock budget per evaluate() call (default 1000)
  maxDepth: 100,     // evaluation-depth budget (default 100), counts the expression's own nesting
  strict: false,     // true → an undefined result rejects instead of resolving undefined
  onUndefined: (expression) => console.warn('undefined result:', expression),
  regexEngine: RE2,  // optional RegExp replacement used for every regex in the expression
});
```

`timeoutMs` and `maxDepth` must be positive numbers (`Infinity` turns one off); anything else throws
a `RangeError`. A compiled expression is reusable, and each `evaluate()` call has its own budget, so
calls may overlap.

## Errors

Every failure is a `DataExprError` with a `kind` discriminant:

| kind | meaning |
|------|---------|
| `compile` | the expression string failed to parse (thrown synchronously by `compile`) |
| `evaluate` | evaluation threw (type errors, bad function arguments, …) |
| `timeout` | the `timeoutMs` budget was exceeded (runaway expression) |
| `depth` | the `maxDepth` budget was exceeded (deep/non-terminating recursion) |
| `undefined` | `strict` mode and the expression evaluated to `undefined` |

## Security

- **No RCE:** JSONata does not execute JavaScript. This package also exposes **no custom
  bindings** to the expression beyond the data object you pass — do not put secrets in it.
- **The guards have a limit:** `timeoutMs` is checked *between* evaluation steps. It stops loops and
  recursion, but it **cannot interrupt a single regex match or a single built-in call** (for example
  `$distinct` over tens of thousands of objects). One hostile expression can still block the process for longer.
- **Expressions from people you do not trust:** pass a linear-time `regexEngine` (such as RE2), and run
  the evaluation in a worker thread or a separate process that you can terminate.

## JSONata gotchas

**Sequence collapse** — the same path expression changes shape with the hit count:

| hits | `items[status='paid']` returns |
|------|-------------------------------|
| 0 | `undefined` |
| 1 | the object itself (NOT a 1-element array) |
| n | an array |

**Coming from JSONPath?** Mapping table:

| JSONPath | JSONata |
|----------|---------|
| `items[*].amount` | `items.amount` (paths auto-map over arrays — no `[*]`) |
| `items[?(@.amount > 500)]` | `items[amount > 500]` |
| `$..name` | `**.name` |
| `$.a.b` | `a.b` (no `$.` root prefix) |
| — (not possible) | `$sum(items.amount)`, `$count(items[status='paid'])`, string functions, arithmetic |

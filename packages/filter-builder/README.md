# @orelvo/filter-builder

> 繁體中文 → [README.zh-TW.md](./README.zh-TW.md)

Framework-agnostic **canonical filter-tree** builder: an editable tree model with
stable node IDs, immutable tree-ops, schema inference, reverse-parse, live
in-memory matching, and a registry of **engines** that compile the same tree to
different execution targets (PostgreSQL, JSONB, MongoDB, in-memory).

This is the **orchestration layer** — it owns the shared tree shape and the
operator/arity contract, and it is the single place that knows about *every*
engine. It contains no UI.

---

## Where it sits

```
 execution engines  (each standalone, independently publishable)
 ┌───────────────┬──────────────┬─────────────┬──────────────┬─────────────┐
 │ @orelvo/        │ @orelvo/       │ @orelvo/      │ @orelvo/       │ @orelvo/      │
 │ data-filter   │ jsonb-query  │ sql-filter  │ mongo-query  │ pg-filter   │
 │ (in-memory)   │ (PG JSONB)   │ (columns)   │ (MongoDB)    │ (col+jsonb) │
 └───────┬───────┴──────┬───────┴──────┬──────┴──────┬───────┴──────┬──────┘
         └──────────────┴──────────────┼─────────────┴──────────────┘
                                       ▼
                          @orelvo/filter-builder          ← you are here
              canonical tree · tree-ops · schema infer · reverse
              · live match · engine registry (compile to any target)
                                       ▼
                         @orelvo/filter-builder-ui
                React editor (<FilterTreeEditor>) over this package
```

- **This package** = the brain: data model + logic + compile. Framework-agnostic
  (pure TS, no React). Consumed as built `dist/` (rebuild after `src` edits).
- **[@orelvo/filter-builder-ui](../filter-builder-ui)** = the face: a React
  `<FilterTreeEditor>` that edits the tree and delegates *all* logic back here.
- **Engines** = the standalone executors. `filter-builder` depends on **all** of
  them (see install note below).

---

## Install

**You only need a single engine's behaviour, no visual builder** — install just
that engine and call it directly; you do *not* need `filter-builder`:

```bash
npm i @orelvo/data-filter      # in-memory matching only
# or @orelvo/jsonb-query / @orelvo/sql-filter / @orelvo/mongo-query / @orelvo/pg-filter
```

**You want the canonical tree + compile-to-any-engine (headless)** — install this
package. It pulls in **all** engines as dependencies:

```bash
npm i @orelvo/filter-builder
```

**You want a ready-made React editor** — install the UI layer (it brings
`filter-builder` with it):

```bash
npm i @orelvo/filter-builder @orelvo/filter-builder-ui   # + peer: react, react-dom
```

> ⚠️ `@orelvo/filter-builder` hard-depends on every engine
> (`pg-filter`, `jsonb-query`, `sql-filter`, `mongo-query`, `es-query`, `data-filter`,
> `data-transform`). Using it — or the UI — pulls them all in, even if you only
> compile to one target. For a minimal footprint with a single engine and no
> visual builder, install that engine alone.

---

## Core concepts

### The canonical tree

A nestable group whose leaves are field conditions, with **stable IDs** for
editing:

```ts
type BuilderGroup = { kind: "group"; id: string; logic: "and"|"or"|"nor"|"not"; children: BuilderItem[] };
type BuilderCondition = { kind: "condition"; id: string; field: string; dataType: FieldType; elementType?: ElementType; operator: string; value?: unknown; filters?: BuilderGroup };
```

`treeToFilterGroup(tree)` strips the IDs to the shared `FilterGroupLike` shape
that engines consume.

### The arity model — a value's *shape* is decided by its operator

`arity.ts` is the single source of truth for how many values an operator takes:

| arity  | value shape   | operators |
|--------|---------------|-----------|
| `none` | *(no value)*  | `isnull` `isnotnull` `isempty` `isnotempty` `elemmatch` |
| `one`  | single value  | `eq` `neq` `gt` `gte` `lt` `lte` `contains` `startswith` `endswith` `ieq` `haskey` … |
| `two`  | `[min, max]`  | `range` |
| `list` | array         | `terms` `containsall` `nin` `hasanykey` `hasallkeys` |

`arityOf(op)` returns the arity (defaults to `"one"`). Build value editors and
validation off this — don't hard-code per-operator value handling.

> So `eq` is **single-value**; to match "any of several values" use `terms`
> (compiles to SQL `IN` / Mongo `$in`), not `eq` with an array.

---

## Usage

```ts
import {
  emptyGroup, addCondition, updateNode,
  treeToFilterGroup, getEngine,
  inferSchema, runLiveMatch,
} from "@orelvo/filter-builder";

const id = () => crypto.randomUUID(); // Node.js 18 has no global crypto: import it from "node:crypto"

// 1. build / edit the canonical tree (immutable ops return a new tree)
let tree = emptyGroup(id);
tree = addCondition(tree, tree.id, id);
const condId = tree.children[0]!.id;
tree = updateNode(tree, condId, { field: "age", dataType: "numeric", operator: "gt", value: 18 });

// 2a. compile to an engine
const out = getEngine("jsonb").compile(treeToFilterGroup(tree), {
  fields: [{ path: "age", kind: "jsonb", dataType: "numeric" }],
});
// → { ok: true, primary, secondary }
// primary:   (case when jsonb_typeof("data" #> $1) = 'number' then (("data" #>> $1)::numeric > $2) else false end)
// secondary: the parameters as JSON, [["age"], 18]

// 2b. …or evaluate it in memory
const { matched } = runLiveMatch([{ age: 36 }, { age: 12 }], tree); // → [{ age: 36 }]

// schema inference from sample rows
const schema = inferSchema([{ age: 36, name: "Ada" }]); // → FieldSchema[]
```

Engine ids for `getEngine(id)`: `"data-filter"`, `"jsonb"`, `"sql-filter"`,
`"mongo"`, `"pg-filter"`, `"es-query"`. Each returns an `Engine` with
`operators(dataType, elementType?, kind?)` and `compile(group, ctx)`.

### Check a tree before you store or run it

`validateTree(tree, schema, options?)` returns `{ ok: true, tree }`, or
`{ ok: false, errors }` with one `{ code, nodeId?, path? }` per problem, so an editor
can point at the row.

```ts
import { getEngine, validateTree } from "@orelvo/filter-builder";

const ops = (type: string) => getEngine("jsonb").operators(type).map((o) => o.op);
const result = validateTree(input, schema, {
  operators: { string: ops("string"), numeric: ops("numeric") }, // what your engine offers
});
if (!result.ok) console.log(result.errors); // [{ nodeId: "c1", path: "age", code: "invalidValue" }]
```

| `code` | Meaning |
|--------|---------|
| `notAGroup` `invalidNode` `invalidLogic` | not a tree of groups and conditions, or a condition without `field`, `operator` or a known type |
| `emptyGroup` | fewer children than `minChildren` (default 1), or an `elemmatch` without inner conditions |
| `nestedGroupNotAllowed` | a group in a group while `allowNestedGroups` is `false` |
| `unknownField` | not in the schema, or there with `include: false` |
| `dataTypeMismatch` `elementTypeMismatch` `missingElementType` | the condition's type is not the field's |
| `unknownOperator` | no engine has this operator for the type |
| `operatorNotAllowed` | not in `options.operators` |
| `missingValue` | no value: also `""` (except for comparing a string) and an empty list |
| `invalidValue` | the wrong shape (`range` takes two values, a list operator an array) or type |

- Values must have the field's type: `"5"` is not a number and `"true"` is not a boolean.
  A date is a `Date` or an ISO 8601 string: a day, or a date and time with a time zone.
- `=` expressions, which only `matchQueryAsync` of `@orelvo/data-filter` resolves, are
  refused outside `string` fields. Check such trees with its `validateMatchQuery`.
- The inside of an `elemmatch` is checked by the types its conditions declare. Its fields
  are not looked up, because the schema does not list the fields of array elements.
- An operator that only some engines have is accepted unless you pass `options.operators`.

---

## Operator matrix

Which operator each engine exposes, and the value shape (arity). For an
operator's exact **semantics and compiled output**, see that engine's own README
(linked below) — this table is the cross-engine map, not a re-statement of each
engine's behaviour.

| Operator | Arity | data-filter | jsonb-query | sql-filter¹ | mongo-query | Meaning |
|----------|-------|:-----------:|:-----------:|:-----------:|:-----------:|---------|
| `eq` | one | ✓ | ✓ | ✓ | ✓ | equals (mongo: `$eq`) |
| `neq` | one | ✓ | ✓ | ✓ | ✓ | not equals |
| `gt` `gte` `lt` `lte` | one | ✓ | ✓ | ✓ | ✓ | comparisons |
| `range` | two `[min,max]` | ✓ | ✓ | ✓⁴ | ✓ | inclusive between |
| `contains` | one² | ✓ | ✓⁵ | ✓ | ✓ | substring (sql: case-sensitive `LIKE`; mongo: `$regex`) |
| `startswith` | one | ✓ | ✓ | ✓ | ✓ | prefix |
| `endswith` | one | ✓ | ✓ | ✓⁴ | ✓ | suffix |
| `icontains` `istartswith` `iendswith` `ieq` `ineq` | one | ✓ | ✓⁵ | ✓⁴ | – | case-insensitive variants |
| `terms` | list | ✓ | ✓ | ✓⁴ | ✓ | in a set (sql: `= ANY`; mongo: `$in`) |
| `nin` | list | – | – | – | ✓ | not in a set (`$nin`) |
| `containsall` | list | ✓ | ✓⁵ | – | – | array contains every value |
| `isnull` `isnotnull` | none | ✓ | ✓ | ✓ | ✓ | null checks (mongo: `$eq`/`$ne null`) |
| `isempty` `isnotempty` | none | – | ✓ | – | – | array empty / non-empty |
| `haskey` | one | – | ✓ | – | – | object has key |
| `hasanykey` `hasallkeys` | list | – | ✓ | – | – | object has any / all keys |
| `elemmatch` | none³ | ✓ | ✓ | – | – | match an element of an array-of-objects |

¹ **`sql-filter`** is the plain-column layer. `pg-filter` composes it with
`jsonb-query`: a leaf with `target: 'column'` uses the **sql-filter** column set
above; a leaf with `target: 'jsonb'` uses the **jsonb-query** set.

² `contains` is single-value in every engine here. **data-filter** itself also takes a
list (contains-**any**), but the SQL engines do not, so `validateTree` refuses one.

³ `elemmatch` carries a nested `BuilderGroup` (in `condition.filters`) rather
than a scalar value.

⁴ **sql-filter**'s column layer gates `range`/`terms`/the `iX` family per column
`type` — e.g. `range` is numeric/integer/timestamp only (not `text`), `terms` is
unavailable on `boolean`; see the per-type table in
[@orelvo/sql-filter](../sql-filter#column-operators--types).

⁵ On arrays, **jsonb-query** has no case-insensitive operators, `contains` only for
`string` elements, and `containsall` only for `string` and `numeric` elements.

Arity comes from the shared `arity.ts` (the single source of truth); the
per-engine ✓ marks are maintained against each engine's `operators()`. A
drift-guard test in `@orelvo/filter-builder-ui` (`operators.spec.ts`) asserts
every operator any engine returns is present in `OPERATOR_KEYS`, so a *new*
operator can't slip in unnoticed — but the ✓/– cells here are hand-checked, so
verify against the engine's own README if in doubt.

---

## Public API (by module)

- **`types`** — `BuilderGroup`, `BuilderCondition`, `FieldSchema`, `LogicOp`, `FieldType`, `ElementType`, `FieldKind`
- **`tree-ops`** — `emptyGroup`, `addCondition`, `addGroup`, `removeNode`, `updateNode`, `setLogic`; they reach the conditions inside an `elemmatch` too
- **`schema-infer`** — `inferSchema`
- **`field-create`** / **`field-kind`** — `addInferredField`, `mapColumnType`, …
- **`reverse`** — `parseFilterGroup`, `filterGroupToTree`, `mergeFieldsFromTree`
- **`compile`** — `treeToFilterGroup`, `FilterGroupLike`
- **`pg-group`** — `treeToPgFilterGroup`
- **`live-match`** — `runLiveMatch`
- **`validate`** — `validateTree`, `ValidateError`, `ValidateErrorCode`, `ValidateOptions`
- **`value-coerce`** — value coercion helpers
- **`engines`** — `getEngine`, `ENGINE_IDS`, `Engine`, `OperatorSpec`, `OperatorArity`, `CompileContext`

## Related packages

- **[@orelvo/filter-builder-ui](../filter-builder-ui)** — React `<FilterTreeEditor>` over this package.
- Engines (for per-operator semantics & compiled output):
  [@orelvo/data-filter](../data-filter) ·
  [@orelvo/jsonb-query](../jsonb-query) ·
  [@orelvo/sql-filter](../sql-filter) ·
  [@orelvo/mongo-query](../mongo-query) ·
  [@orelvo/pg-filter](../pg-filter)

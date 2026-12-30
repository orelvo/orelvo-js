# @orelvo/flow-core

> 繁體中文 → [README.zh-TW.md](./README.zh-TW.md)

Framework-agnostic **FlowDoc contract** + pure projection + a pure
**state-machine runtime** for approval/workflow flows. It does the minimal,
scenario-agnostic core any sign-off flow needs — sequential advancement +
decision branching + timeout routing — as plain functions with no React, no
IO, no persistence.

```
schema.ts       FlowDoc / FlowNode / FlowEdge — the zod contract, and (de)serialization
projection.ts   projectFlow — node-type-filtering view, contracting edges through
validate.ts     validateFlow — can this graph run to its end?
runtime.ts      FlowState / FlowEvent / startFlow / advance / FlowError — the engine
condition.ts    resolveCondition / resolveHandle / validateFlowConditions — the
                @orelvo/data-filter bridge (evaluate, and validate against the
                same copy that evaluates)
```

Originally the FlowDoc contract lived inside `apps/web`'s `flow-builder` tool;
it now lives here so a runtime can consume it — the tool imports it back via
this package.

## Installation

```bash
npm install @orelvo/flow-core
```

## Quick start

A flow is a `FlowDoc`: nodes (`start` / `form` / `condition` / `action` /
`end`) + edges. `startFlow` locates `start` and advances to the first
"blocking" node; `advance` walks one step per external event and returns the
next `FlowState`.

```ts
import { startFlow, advance, type FlowDoc } from "@orelvo/flow-core";

// leave-request flow: start → form → condition(yes/no) → action → end
// the form also has a node-level timeout → an escalation condition node
const doc: FlowDoc = {
  version: 1,
  nodes: [
    { id: "start", type: "start", position: { x: 0, y: 0 } },
    { id: "form1", type: "form", position: { x: 0, y: 0 }, timeout: { target: "esc" } }, // conditional timeout
    { id: "cond1", type: "condition", position: { x: 0, y: 0 } },
    { id: "approve", type: "action", position: { x: 0, y: 0 } },
    { id: "reject", type: "action", position: { x: 0, y: 0 } },
    { id: "esc", type: "condition", position: { x: 0, y: 0 } },
    { id: "end", type: "end", position: { x: 0, y: 0 } },
  ],
  edges: [
    { id: "e0", source: "start", target: "form1" },
    { id: "e1", source: "form1", target: "cond1", trigger: "onSubmit" },
    { id: "e2", source: "cond1", target: "approve", sourceHandle: "yes" },
    { id: "e3", source: "cond1", target: "reject", sourceHandle: "no" },
    { id: "e4", source: "approve", target: "end" },
    { id: "e5", source: "reject", target: "end" },
    { id: "e6", source: "esc", target: "end", sourceHandle: "auto" },
  ],
};

let state = startFlow(doc);
// { at: "form1", status: "running", awaiting: "submit", context: {} }

state = advance(doc, state, { type: "submit", data: { days: 5 } });
// { at: "cond1", status: "running", awaiting: "decision", options: ["yes","no"], context: { days: 5 } }

state = advance(doc, state, { type: "decide", handle: "yes" });
// { at: "approve", status: "running", awaiting: "action", context: { days: 5 } }

state = advance(doc, state, { type: "complete", result: { ticket: "T-1" } });
// { at: "end", status: "done", awaiting: null, context: { days: 5, ticket: "T-1" } }
```

`state.context` accumulates every `submit.data` / `complete.result` (shallow
merge) — when `status === 'done'`, `context` **is** the flow's result.
Persisting `FlowState` between events (DB, session, …) is the consumer's job;
the engine is pure and stateless.

### Timeout & conditional timeout

The engine has no clock. A consumer-owned scheduler decides when a `form`,
`action` or `condition` node's deadline has passed and feeds a
`{ type: "timeout" }` event — the engine just routes it to that node's
`timeout.target`:

```ts
const escalated = advance(
  doc,
  { at: "form1", status: "running", awaiting: "submit", context: {} },
  { type: "timeout" },
);
// → { at: "esc", status: "running", awaiting: "decision", options: ["auto"], context: {} }
```

A **conditional timeout** is nothing more than a `timeout.target` that is a
`condition` node instead of a plain escalation node — the engine treats it
exactly like any other condition, no separate feature needed. A node with no
`timeout` setting throws `FlowError('no-edge')` on a `timeout` event.

The timeout is a **node setting, not an edge**: a node's out-edges are only its
normal paths, so `options`, `decide` and `resolveHandle` can never pick the
timeout path.

> **Deprecated:** `trigger: "timeout"` edges (the 0.2 shape). They still load:
> `parseFlow` / `flowDocSchema` (and the runtime entry points, for unparsed
> docs) run `normalizeFlow`, which moves each one onto its source node as
> `timeout: { target, label }` and drops the edge. The first such edge per node
> wins; an existing `node.timeout` wins over any edge. `doc.version` stays `1`.

### resolveCondition / resolveHandle

`advance` never evaluates conditions itself — `event.handle` must already be
decided. `resolveCondition`/`resolveHandle` (in `condition.ts`, depends on
`@orelvo/data-filter`) are optional helpers for consumers who'd rather have
`edge.condition` evaluated against `context` automatically:

```ts
import { resolveHandle } from "@orelvo/flow-core";

const handle = await resolveHandle(doc, "cond1", { days: 5 }); // → "yes" | "no" | null
if (handle) state = advance(doc, state, { type: "decide", handle });
```

`edge.condition` follows `@orelvo/data-filter`'s `FilterMatchQuery` shape. Edges
tried in order; the first whose condition matches `context` wins; an edge
with **no** `condition` is treated as always-true (a handy default/fallback
branch). `resolveHandle` returns `null` if nothing matches or the node has no
condition edges.

### validateFlow — check that a flow can run before you publish it

`parseFlow` and `flowDocSchema` accept an unfinished flow, so that a draft can be saved
and opened again. The one graph problem they refuse is two nodes with the same `id`:
nothing says which of them an edge means. Everything else would only throw once a user
reaches it, so run `validateFlow` before publishing:

```ts
import { validateFlow } from "@orelvo/flow-core";

const result = validateFlow(doc);
if (!result.ok) return badRequest(result.issues);
// [{ code: 'unknownNode', edgeId: 'e4', message: 'edge e4 refers to a missing node: ghost' }]
```

| `code` | Meaning |
| --- | --- |
| `startCount` | not exactly one `start` node |
| `duplicateNodeId` / `duplicateEdgeId` | an `id` used more than once |
| `unknownNode` | an edge, or a node's `timeout`, refers to a node that does not exist |
| `outEdgeCount` | a `start`, `form` or `action` without exactly one out-edge, or a `condition` without any |
| `missingHandle` / `duplicateHandle` | a branch that can never be taken: no `sourceHandle`, or one an earlier branch has |

Each issue names its `nodeId` or `edgeId`. The contents of `edge.condition` are checked
by `validateFlowConditions`, below.

### validateFlowConditions — reject a bad condition at save time

An `edge.condition` is `unknown` in the schema, so a leaf naming a `dataType` or
`operator` the evaluator doesn't know saves and publishes fine and then throws
inside `resolveCondition` — at the moment a user submits, not at the moment an
author saves. Check it before persisting:

```ts
import { validateFlowConditions } from "@orelvo/flow-core";

const result = validateFlowConditions(doc);
if (!result.ok) return badRequest(result.issues);
// [{ edgeId: 'e2', code: 'unsupportedDataType',
//    message: "[data-filter] unsupported dataType 'wat'", path: 'filters[0]' }]
```

flow-core also re-exports the underlying condition vocabulary —
`validateCondition`, `validateMatchQuery`, `supportedOperators`,
`MATCH_QUERY_DATA_TYPES`, `MATCH_QUERY_ELEMENT_TYPES`, `LOGICAL_OPERATORS`,
`OPERATORS_BY_DATA_TYPE`, `ARRAY_OPERATORS_BY_ELEMENT`.

**Import them from here, not from `@orelvo/data-filter` directly.**
`resolveCondition` evaluates with the `@orelvo/data-filter` copy in *flow-core's*
dependency tree. A consumer that depends on `@orelvo/data-filter` separately can
end up resolving a different copy — pnpm will happily install both — and then
the vocabulary it validates against is not the vocabulary that evaluates. Taking
it from flow-core makes that physically impossible.

Scope: the operators, types and values that the evaluator would throw on. An `=`
expression is not a value yet, so it is not checked.

## Contract

### `FlowState`

| Field | Type | Notes |
| --- | --- | --- |
| `at` | `string` | current node id |
| `status` | `'running' \| 'done' \| 'failed'` | |
| `awaiting` | `'submit' \| 'decision' \| 'action' \| null` | what the current node needs; `null` once `done`/`failed` |
| `options` | `string[]` (optional) | present when `awaiting === 'decision'` — the out-edges' `sourceHandle`s |
| `context` | `Record<string, unknown>` | accumulated data; equals the flow's result when `status === 'done'` |

### `FlowEvent`

| Variant | Valid at node type | Effect |
| --- | --- | --- |
| `{ type: 'submit', data }` | `form` | `data` shallow-merged into `context`; advances on the node's single out-edge |
| `{ type: 'decide', handle }` | `condition` | advances on the out-edge whose `sourceHandle === handle` |
| `{ type: 'complete', result? }` | `action` | `result` shallow-merged into `context`; advances on the node's single out-edge |
| `{ type: 'fail', error? }` | `action` | terminal: `status: 'failed'`, `awaiting: null`; `error` stored at `context.__error` |
| `{ type: 'timeout' }` | `form` \| `action` \| `condition` | advances to the node's `timeout.target` |

### `FlowError`

An `Error` subclass named `FlowError`, with a `kind`:

| Kind | When |
| --- | --- |
| `wrong-event` | the event's type doesn't match the current node's `awaiting` (incl. any event sent to a `done`/`failed` flow) |
| `no-edge` | the node has no out-edge matching the event (e.g. no `timeout` setting, or more/less than one out-edge on a `form`/`action`) |
| `unknown-handle` | a `decide` handle doesn't match any out-edge's `sourceHandle` |
| `no-path` | no `start` node, `start` has no out-edge, or an edge or `timeout` points to a node that does not exist |

### Other exports

- **`startFlow(doc)`** — locates `start`, advances along its out-edge to the
  first blocking node.
- **`normalizeFlow(doc)`** — migrates deprecated `trigger: "timeout"` edges
  onto `node.timeout` (returns the same object when there is nothing to do).
- **`projectFlow(doc, { keep })`** — node-type-filtering projection: drops
  intermediate nodes not in `keep` and "contracts" their in/out edges
  through so the graph stays connected (e.g. project down to just
  `action`/`end` nodes for a summary view). Each branch of a kept `condition`
  stays a separate edge with its `sourceHandle`. A path that leads back to the
  node it left is dropped.
- **`parseFlow(json)`** / **`flowToJson(doc)`** / **`emptyFlow()`** —
  zod-validated (de)serialization, and a fresh single-`start` document.

## Non-goals (for now)

This is deliberately the **minimal** engine: sequencing, branching, and
timeout *routing*. The following are intentionally deferred until a concrete
downstream scenario pulls them in:

- Parallel / multi-approver join (AND/OR/M-of-N) — needs a multi-token state
  model, not just a single `at` cursor.
- Back-transitions / retries after a `fail`.
- Timeout **scheduling** itself — measuring elapsed time and firing the
  event is the consumer's job; the engine only routes a `timeout` event once
  it arrives.
- Sub-flows.
- A dedicated result-mapping layer — `context` *is* the result; renaming or
  shaping output fields is left to the consumer.
- Persistence or scheduling of `FlowState` between events.

## Related packages

- **[@orelvo/data-filter](../data-filter)** — powers `resolveCondition` /
  `resolveHandle`'s evaluation of `edge.condition` against `context`.
- `apps/web`'s `flow-builder` tool — the visual editor that authors the
  `FlowDoc`s this runtime executes.

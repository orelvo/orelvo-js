---
"@orelvo/flow-core": minor
"web": patch
---

Move timeout off the edges into a node-level setting (#317). A node now carries `timeout?: { target, label? }`, and its out-edges are only normal paths, so `resolveHandle` and `decide` can no longer pick the timeout path (previously a condition-less `trigger: "timeout"` edge won `resolveHandle`, and `decide` accepted its handle even though `options` hid it).

`trigger: "timeout"` edges are deprecated but still load: the new `normalizeFlow(doc)` moves each onto its source node and drops the edge. It runs in `flowDocSchema`/`parseFlow` and at the runtime entry points (`startFlow`, `advance`, `resolveHandle`, `projectFlow`, graph traversal) for unparsed docs. `doc.version` stays `1`. Graph traversal still follows timeout paths as a virtual `trigger: "timeout"` edge with id `${nodeId}:timeout`, so existing `follow` filters keep working; `outgoingEdges` no longer lists them. `projectFlow` retargets a timeout past removed nodes, and contracts a removed node's timeout path into a normal edge to the next kept node (as before).

Type note: `flowDocSchema` is now a zod transform (pipe) rather than a plain `z.object`, so `.shape` / `.extend` / `.pick` are no longer available on it.

web: the flow-builder round-trips `node.timeout`, migrates legacy timeout edges on load, and draws a node-level timeout in the BPMN export as a `timeout` sequence flow.

---
"@orelvo/flow-core": minor
---

feat(flow-core)!: `validateFlow` reports a graph that cannot run: edges and timeouts to missing nodes, not exactly one start, missing or surplus out-edges, and branches that can never be taken. `parseFlow` and `flowDocSchema` refuse two nodes with the same id. Before, the runtime used the first one and `reachableNodes` the last; both now use the first.

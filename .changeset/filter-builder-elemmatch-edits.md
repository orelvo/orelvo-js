---
"@orelvo/filter-builder": patch
---

fix(filter-builder): `updateNode`, `removeNode`, `addCondition`, `addGroup` and `setLogic` reach the conditions inside an `elemmatch`. Before, they did nothing there. `treeToFilterGroup` drops a value left on an operator that takes none, which `sql-filter` and `pg-filter` refused. The `jsonb` engine no longer offers array operators that `jsonb-query` cannot run.

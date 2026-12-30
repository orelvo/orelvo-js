# @rfjs/filter-builder

## 0.3.0

### Minor Changes

- c4b5650: feat(filter-builder)!: `validateTree` refuses trees that an engine would throw on or misread. New codes: `unknownOperator`, `invalidValue` and `elementTypeMismatch`. An empty value or list is `missingValue`, a field with `include: false` is `unknownField`, and the inside of an `elemmatch` is checked, also against `operators`.

### Patch Changes

- c4b5650: fix(filter-builder): `updateNode`, `removeNode`, `addCondition`, `addGroup` and `setLogic` reach the conditions inside an `elemmatch`. Before, they did nothing there. `treeToFilterGroup` drops a value left on an operator that takes none, which `sql-filter` and `pg-filter` refused. The `jsonb` engine no longer offers array operators that `jsonb-query` cannot run.
- d0366a5: README: the examples type-check and run when copied as they are.
- ce1ae1b: The package declares that it needs Node.js 18 or later, and depends on other `@orelvo` packages by range instead of one exact version.
- Updated dependencies [81dceb1]
- Updated dependencies [a5e05f8]
- Updated dependencies [d0366a5]
- Updated dependencies [337158d]
- Updated dependencies [ce1ae1b]
  - @orelvo/es-query@0.3.0
  - @orelvo/mongo-query@0.3.0
  - @orelvo/data-filter@0.7.1
  - @orelvo/sql-filter@0.3.0
  - @orelvo/pg-filter@0.3.0

## 0.2.4

### Patch Changes

- Updated dependencies [bcc08cf]
- Updated dependencies [1abfd3f]
- Updated dependencies [95b1f5d]
  - @orelvo/data-filter@0.7.0
  - @orelvo/pg-filter@0.2.3

## 0.2.3

### Patch Changes

- Updated dependencies [d4df849]
- Updated dependencies [76600ef]
  - @orelvo/jsonb-query@0.5.0
  - @orelvo/data-filter@0.6.0
  - @orelvo/data-transform@0.3.0
  - @orelvo/pg-filter@0.2.2
  - @orelvo/es-query@0.2.1
  - @orelvo/mongo-query@0.2.1

## 0.2.2

### Patch Changes

- Updated dependencies [725eb0a]
  - @orelvo/jsonb-query@0.4.0
  - @orelvo/data-filter@0.5.0
  - @orelvo/pg-filter@0.2.1

## 0.2.1

### Patch Changes

- Updated dependencies [e249d9a]
- Updated dependencies [2338762]
- Updated dependencies [e45b279]
- Updated dependencies [b3b17c3]
- Updated dependencies [bb1063d]
- Updated dependencies [1f15046]
- Updated dependencies [792d753]
- Updated dependencies [3edb523]
- Updated dependencies [e8a8948]
- Updated dependencies [b4769fd]
- Updated dependencies [659c81a]
- Updated dependencies [31af73b]
  - @orelvo/data-filter@0.4.0
  - @orelvo/data-transform@0.2.0
  - @orelvo/mongo-query@0.2.0
  - @orelvo/es-query@0.2.0
  - @orelvo/sql-filter@0.2.0
  - @orelvo/pg-filter@0.2.0
  - @orelvo/jsonb-query@0.3.0

## 0.2.0

### Minor Changes

- 78451a2: Add `validateTree(tree, schema, options?)` with per-node error reporting;
  unify `contains` arity to `one` across all engine adapters (cross-engine
  portability); expose the full case-insensitive i-family
  (`icontains`/`istartswith`/`iendswith`/`ieq`/`ineq`) in the data-filter engine
  for cross-engine parity; and surface a malformed condition from `runLiveMatch`
  as a distinct `invalid` flag instead of collapsing it into `uncoverable`.

### Patch Changes

- 78451a2: Stop the data-filter engine adapter from offering an operator the engine
  rejects, and derive its coverage set from `@rfjs/data-filter`'s exported
  vocabulary instead of a hand-maintained copy.

  `operators('array', 'boolean')` advertised `containsall`, which
  `BOOLEAN_ARRAY_OPERATORS` does not carry (`containsall` is string/numeric/date
  by design) — so picking it in the editor produced a condition the evaluator
  throws on: the validator says fine, the engine throws. Removed, and pinned by a
  new subset guard that fails whenever the adapter offers anything
  `supportedOperators()` does not accept. The adapter's lists stay hand-written
  (offering a deliberate _subset_ is legitimate — `ieq`/`ineq` are still withheld
  on string arrays); only offering a _superset_ is now impossible.

  `DATA_FILTER_OPS` (the live-match coverage set) is now computed from
  `MATCH_QUERY_DATA_TYPES` × `supportedOperators()` rather than re-listed, so it
  cannot drift from what `matchQuery` accepts.

- Updated dependencies [78451a2]
- Updated dependencies [78451a2]
- Updated dependencies [78451a2]
- Updated dependencies [78451a2]
  - @rfjs/es-query@0.1.1
  - @rfjs/data-filter@0.3.0
  - @rfjs/pg-filter@0.1.0

## 0.1.0

### Minor Changes

- 3b4cc8f: Add the `es-query` engine: compile the canonical filter-tree to an Elasticsearch / OpenSearch `bool` query via `@rfjs/es-query`. Available through `getEngine('es-query')`.
- f2c1372: The sql-filter engine adapter now offers the new column operators
  (endswith/terms/iX for text, terms/range for numeric/date) in the editor.

### Patch Changes

- Updated dependencies [ddf2103]
- Updated dependencies [f2c1372]
- Updated dependencies [f2c1372]
  - @rfjs/es-query@0.1.0
  - @rfjs/pg-filter@0.0.1
  - @rfjs/sql-filter@0.1.0

# @rfjs/table-builder

## 0.1.2

### Patch Changes

- 2d2130e: fix(table-builder): `sortRows` puts values that are not a number or a date, including an empty string, at the bottom of a `numeric` or `date` column; one such value used to leave the whole column unsorted. `formatCell` shows a date without a time as the same day in every time zone (it was the day before west of UTC), and shows a value that is not a number as it is instead of `NaN` or `0`.
- ce1ae1b: The package declares that it needs Node.js 18 or later, and depends on other `@orelvo` packages by range instead of one exact version.

## 0.1.1

### Patch Changes

- 5a22938: Require zod 4.6.6 or later, which fixes a memory exhaustion problem when validating large constrained collections.
- Updated dependencies [b3b17c3]
- Updated dependencies [5a22938]
  - @orelvo/data-schema@0.2.0

## 0.1.0

### Minor Changes

- 1aa5a4c: `TableColumnConfig` gains an optional `filterable` flag (carried through by `deriveTableConfig` from `DataFieldMeta.filterable`) so a column can be marked as available to a table's runtime filter.
- 9855008: New package: config-driven read-only data table engine over @rfjs/data-schema — `TableConfig`/`TableColumnConfig` types + zod schema, `deriveTableConfig` to compile a `DataResourceMeta` into an editable table config, plus the pure functions that drive rendering: `sortRows` (dataType-aware, nullish-last, stable), `formatCell` (Intl number/date + options lookup), and pagination math (`pageCount`/`pageToOffset`/`offsetToPage`/`hasNextCursor`).
- e8ff5da: add `tableConfigToResourceMeta(config, request?, response?)` — reverse projection from a TableConfig back to a DataResourceMeta (display-only column keys dropped), so the inferred/edited data description becomes a referenceable artifact

### Patch Changes

- Updated dependencies [246901f]
- Updated dependencies [f3fc709]
- Updated dependencies [1036caf]
  - @rfjs/data-schema@0.1.0

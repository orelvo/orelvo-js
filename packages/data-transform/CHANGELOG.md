# @rfjs/data-transform

## 0.2.0

### Minor Changes

- b3b17c3: Values are no longer silently turned into something else.

  **data-transform**

  - `null` and `undefined` stay as they are. They used to become `0`, `false` or 1970-01-01.
  - A value that cannot convert throws. `''` and `'abc'` used to become `0` and `NaN`; any unknown text used to become `true`; an invalid date came back as an `Invalid Date`.
  - `integer` refuses a fraction.
  - Booleans accept the text PostgreSQL accepts (`yes`, `off`, `1`, any case).
  - New exports: `toNumber`, `toInteger`, `toDate`. The undocumented `regex` type is gone.

  **object-utils**

  - `flatten` keeps `Date`, `Map`, `Set` and empty objects; they used to disappear. A circular reference throws a clear error.
  - `getByPath` returns `undefined` for inherited names such as `constructor` and for methods. Class getters still work.

  **data-label**

  - Paths that normalize to the same key (`a.b` and `ab`), or an `aliasKey` equal to another path, no longer show each other's value.
  - Unknown tokens such as `${constructor}` render as an empty string, as documented. A value that cannot become a string does too.
  - The README no longer suggests `_.template`, which runs the template as code.

  **data-schema**

  - `makeHttpFetcher` handles an endpoint that already has a query string or a fragment.
  - Request parameter names must be non-empty and distinct.

  **mongo-query, es-query**

  - They convert values through data-transform, so a value that does not fit its `dataType` now throws instead of querying for `NaN` or `false`, and `null` stays `null`.

- bb1063d: Add `toDateText` and `toDateTimeText`, which check a date or a moment in time and return the form it is stored in: `YYYY-MM-DD`, or 24 characters of UTC text with milliseconds. Unlike `new Date()`, they refuse a missing time zone, a date that does not exist, and a date where a moment is expected. Add `dayRange`, which turns a day (or a run of days) in an IANA time zone into two moments, start included and end excluded. The rule ships as 62 shared cases in `contract/date-values.json`.

## 0.1.1

### Patch Changes

- 333b1b5: Internal type-safety cleanup with no behavior or public API change: replace an unsafe `JSON.parse` return in `toBoolean` with an explicit `value === 'true'` check, and collapse the redundant `MgoDataType | DataType` union in `typeTransfer` to `DataType` (`MgoDataType` is a literal alias of `DataType`, so the signature is semantically identical). All 38 existing tests pass unchanged.
- a72251f: chore(packages): add npm metadata for the public repo

  - Add `repository` (with per-package `directory`), `bugs`, and `homepage` fields so npm package pages link back to the now-public GitHub repo
  - Fill in `keywords` for npm search discoverability
  - Fix pg-toolkit README titles to the published `@rfjs/pg-toolkit` scope

## 0.1.0

### Minor Changes

- e3aac79: feat: add @rfjs/\* packages — object-utils, data-transform, data-filter, jsonb-query, mongo-query, jwt, retry

  - @rfjs/object-utils: flatten, keysToNested, toJSONString, toFlatString
  - @rfjs/data-transform: typeTransfer, jsonbTypeTransfer, toBoolean, toDateString
  - @rfjs/data-filter: filter match query with JSONPath, alias substitution, filter mapping
  - @rfjs/jsonb-query: PostgreSQL JSONB SQL query builder
  - @rfjs/mongo-query: MongoDB query builder from filter metadata
  - @rfjs/jwt: JWT sign/verify/decode helper
  - @rfjs/retry: retry helper with configurable delay and max attempts

### Patch Changes

- 9fabeb3: chore(packages): cleanup template boilerplate, refactor names, add DateFilterOperator

  - Remove template docs boilerplate from 6 packages
  - Clean redundant per-package config (husky, commitlint, pnpm-lock, pnpm-workspace, tpl-toolkit)
  - Remove per-package .github, .husky, .gitignore (redundant in monorepo)
  - Fix eslint.config.mjs ignores to exclude spec files across 7 packages
  - Fix object-utils eslint errors (flatten, keysToNested, toFlatString)
  - Add missing vitest imports to 8 spec files
  - Shorten function/class names: matchQuery, matchAndMap, resolvePath, TextMatch, NumericMatch, BooleanMatch, createMatchQuery, jsonbTransfer, genJsonbQuery, toJsonbQueryList
  - Add DateFilterOperator support to data-filter with DateMatch class (eq, neq, isnull, isnotnull, gt, gte, lt, lte, range, terms)

- f335e5b: fix(data-transform): throw a clear error on invalid dates and correct toBoolean return type

  - `toDateString` now throws a descriptive `invalid date value` error instead of the opaque native `RangeError: Invalid time value` when given an unparseable input
  - `toBoolean` return type narrowed from `boolean | object` to `boolean` to match its runtime behaviour (it always returns a boolean)

- a5ee5d7: docs(packages): add README.zh-TW.md and improve README.md across packages

  - Add Traditional Chinese README (README.zh-TW.md) for data-filter, data-transform, jsonb-query, jwt, mongo-query, object-utils, retry
  - Create initial README.md and README.zh-TW.md for tpl-toolkit
  - Improve existing README.md content with better formatting and operator tables

- a11796a: chore(packages): unify npm publish config and trim redundant runtime deps

  - Add `exports` map, `publishConfig.access: "public"`, and `sideEffects: false` to all seven packages so scoped packages publish publicly and consumers can tree-shake
  - Include README.md / README.zh-TW.md in the published `files`
  - Drop unused `tslib` runtime dependency (verified absent from built dist; pg-toolkit keeps it as it is still emitted there)
  - data-filter: remove unused `@rfjs/data-transform` dependency
  - data-transform: replace lodash `_.has` with native `Object.prototype.hasOwnProperty`, dropping `lodash` and `@types/lodash`

- 9a727d3: docs: update root README.md and CLAUDE.md to reflect current package list

  - Rewrite root README.md with full package table, app list, and template registry
  - Update CLAUDE.md packages section to include all 9 publishable packages
  - Fix data-transform package.json description (jsonbTypeTransfer → jsonbTransfer)
  - Remove stale VitePress docs section from CLAUDE.md

- 583a968: refactor(types): drop `any` from the public value types

  - `@rfjs/data-transform`: `ValueType` and `JsonbValueType` no longer include
    `any` (which collapsed the whole union), so consumers get the real
    `string | number | boolean | Date | RegExp | null | undefined` surface. This
    was unblocked now that `@rfjs/jsonb-query` no longer imports these types.
  - `@rfjs/mongo-query`: `toQuery` accepts `ValueType | ValueType[]` and threads
    `ValueType[]` through its handlers (no more `Array<any>`); `LogicalQuery`
    nodes are typed `MgoQueryNode` instead of `any`; `MgoFieldCondition.value`
    accepts an array for `terms`/`nin`. This clears the package's outstanding
    `no-unsafe-*` lint errors.

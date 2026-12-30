# @rfjs/es-query

## 0.3.0

### Minor Changes

- 81dceb1: fix(es-query)!: invalid input throws an `EsQueryError` instead of building a query that means something else. This covers an unknown `logic` (it became `and`), an unrecognized node, a value that is an object, `null` or `NaN`, the wrong number of values, and an unknown `dataType` or `dialect`. An empty `or` group matches nothing instead of everything. New options: `allowedConditions` and `maxPatternLength` (default 1000).

### Patch Changes

- ce1ae1b: The package declares that it needs Node.js 18 or later, and depends on other `@orelvo` packages by range instead of one exact version.

## 0.2.1

### Patch Changes

- Updated dependencies [d4df849]
- Updated dependencies [76600ef]
  - @orelvo/data-transform@0.3.0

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

### Patch Changes

- Updated dependencies [b3b17c3]
- Updated dependencies [bb1063d]
  - @orelvo/data-transform@0.2.0

## 0.1.1

### Patch Changes

- 78451a2: Escape `*`/`?`/`\` in the search term for `contains` and `endsWith` (which compile
  to ES `wildcard` queries) so a literal term containing those characters is matched
  verbatim instead of being interpreted as wildcards. `startsWith` was already safe
  (it compiles to a `prefix` query).

## 0.1.0

### Minor Changes

- ddf2103: Add `@rfjs/es-query` — compile a filter-tree to Elasticsearch / OpenSearch Query DSL bool queries, with a `dialect` flag and a `buildSearchBody` sort/pagination wrapper.

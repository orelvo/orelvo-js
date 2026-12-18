# @rfjs/data-schema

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

- 5a22938: Require zod 4.6.6 or later, which fixes a memory exhaustion problem when validating large constrained collections.

## 0.1.0

### Minor Changes

- 246901f: add the remote-filter contract: `DataFieldMeta.kind` ('column' | 'jsonb', authored only), `RequestMeta.filter` (`FilterRequestMeta { style: 'pg', param }`), and an opaque `BuiltRequest.filter` attached by `buildRequestParams(request, state, filter?)`
- f3fc709: New package: data resource metadata contract — field metadata (key/label/dataType/format/options/sortable), request protocol (offset/page/cursor pagination + sort encodings), response envelope paths, with zod validation and infer/build/extract helpers.
- 1036caf: Move `makeHttpFetcher` into `@rfjs/data-schema` — the RequestMeta-driven HTTP transport is pure fetch logic and belongs to the engine. `@rfjs/table-builder-ui` re-exports it, so its public API is unchanged.

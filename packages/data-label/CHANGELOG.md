# @rfjs/data-label

## 0.2.1

### Patch Changes

- 95b1f5d: Dependencies on other `@orelvo` packages are declared as a range (`^0.2.0`) instead of one exact version, so two of these packages installed together can share a copy.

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
- Updated dependencies [1859d23]
  - @orelvo/object-utils@0.3.0

## 0.1.1

### Patch Changes

- a72251f: chore(packages): add npm metadata for the public repo

  - Add `repository` (with per-package `directory`), `bugs`, and `homepage` fields so npm package pages link back to the now-public GitHub repo
  - Fill in `keywords` for npm search discoverability
  - Fix pg-toolkit README titles to the published `@rfjs/pg-toolkit` scope

- Updated dependencies [a72251f]
  - @rfjs/object-utils@0.2.1

## 0.1.0

### Minor Changes

- 2fa846f: Initial release. Compose display label strings from data paths with optional value translation and a safe `${path}` template (plus a `render` hook for custom engines). Depends on `@rfjs/object-utils` for path resolution.

### Patch Changes

- Updated dependencies [0985dc4]
  - @rfjs/object-utils@0.2.0

# @rfjs/jwt

## 0.3.0

### Minor Changes

- 6e35c6b: fix(jwt): a token for an object payload always expires. When the constructor options had no `expiresIn`, `createToken` threw or signed a token without `exp`; it now falls back to one hour. An `exp` claim in the payload is kept. The types of `jsonwebtoken` are now a dependency, so TypeScript users no longer get `any`, and the package declares that it needs Node.js 18 or later.

## 0.2.1

### Patch Changes

- 78451a2: Fix ESM build to default-import CJS-only `jsonwebtoken` so ESM consumers no longer hit `SyntaxError: Named export 'sign' not found`.

## 0.2.0

### Minor Changes

- 029af65: Add `Jwt.decodeComplete(token)` — a static, no-secret full decode returning `{ header, payload, signature } | null` (wraps `jsonwebtoken.decode` with `{ complete: true }`).

## 0.1.1

### Patch Changes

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

- 29815ee: fix(jwt): make decode/verify result types sound

  - `decodeToken` now returns `T | null`, reflecting that `jsonwebtoken.decode` returns `null` for a malformed token
  - `VerifyJWTResult` is now a discriminated union on `success`; on failure `payload` is typed `T | null` to model the case where the token could not be decoded
  - `errMsg` is typed `string` (runtime messages embed dynamic values such as the expected audience/issuer/subject, so the literal-union type was inaccurate)
  - `createToken` payload typed as `string | Buffer | object` instead of `any`
  - Default generic for decode/verify is now `JwtPayload` instead of `any`
  - Added tests covering the malformed-token decode (`null`) and verify-failure paths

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

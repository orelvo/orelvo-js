# @rfjs/es-client

## 0.2.0

### Minor Changes

- d92b838: fix(es-client)!: `paginateAll` returns every document or throws. It used to stop early without an error when the hits had no sort values, when documents tied on OpenSearch, and when a shard failed; a sort value above 2^53 repeated documents or never ended. The adapters now add a tiebreaker to the sort (new optional `tiebreaker` of `SearchTransport`). `msearch` returns `{ error, status }` for a request that failed instead of throwing for all of them, and nothing is sent for an empty list. `SearchResult.total` is optional: it is missing when the server did not count. An error while closing the PIT no longer replaces the search error.

### Patch Changes

- ce1ae1b: fix(es-client): `fromElasticClient` and `fromOpenSearchClient` accept the official clients in TypeScript without a cast. Before, the type check failed for every version of both.
- ce1ae1b: The package declares that it needs Node.js 18 or later, and depends on other `@orelvo` packages by range instead of one exact version.
- Updated dependencies [81dceb1]
- Updated dependencies [ce1ae1b]
  - @orelvo/es-query@0.3.0

## 0.1.3

### Patch Changes

- @orelvo/es-query@0.2.1

## 0.1.2

### Patch Changes

- Updated dependencies [b3b17c3]
  - @orelvo/es-query@0.2.0

## 0.1.1

### Patch Changes

- Updated dependencies [78451a2]
  - @rfjs/es-query@0.1.1

## 0.1.0

### Minor Changes

- 5e6f6ac: Add `@rfjs/es-client` — a client-agnostic execution layer over `@rfjs/es-query`: `SearchTransport` contract, Elasticsearch/OpenSearch adapters, search/count/msearch wrappers, search_after + PIT pagination, and generic highlight helpers.

### Patch Changes

- Updated dependencies [ddf2103]
  - @rfjs/es-query@0.1.0

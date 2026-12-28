---
"@orelvo/es-client": minor
---

fix(es-client)!: `paginateAll` returns every document or throws. It used to stop early without an error when the hits had no sort values, when documents tied on OpenSearch, and when a shard failed; a sort value above 2^53 repeated documents or never ended. The adapters now add a tiebreaker to the sort (new optional `tiebreaker` of `SearchTransport`). `msearch` returns `{ error, status }` for a request that failed instead of throwing for all of them, and nothing is sent for an empty list. `SearchResult.total` is optional: it is missing when the server did not count. An error while closing the PIT no longer replaces the search error.

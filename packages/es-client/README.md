# @orelvo/es-client

> [English](./README.md) · [繁體中文](./README.zh-TW.md)

A **client-agnostic execution layer** over [`@orelvo/es-query`](../es-query). It never imports
a concrete Elasticsearch / OpenSearch client — instead you wrap your own client into a
`SearchTransport`, and the package builds `search` / `count` / `msearch`, deep pagination
(`search_after` + Point-In-Time), and generic highlight helpers on top of it.

Works with **Elasticsearch (8.x / 9.x)** and **OpenSearch (2.x / 3.x)**.

## Install

```bash
pnpm add @orelvo/es-client @orelvo/es-query
# bring your own client, e.g. @elastic/elasticsearch or @opensearch-project/opensearch
```

## Wrap a client

```ts
import { Client } from '@elastic/elasticsearch';
import { fromElasticClient } from '@orelvo/es-client';

const transport = fromElasticClient(new Client({ node: 'http://localhost:9200' }));
```

```ts
import { Client } from '@opensearch-project/opensearch';
import { fromOpenSearchClient } from '@orelvo/es-client';

const transport = fromOpenSearchClient(new Client({ node: 'http://localhost:9200' }));
```

Both return the same `SearchTransport`, so everything below is identical regardless of target.
The adapters normalize the two clients' response shapes (Elasticsearch returns the body
directly; OpenSearch returns `{ body }`) and their Point-In-Time APIs.

## Search / count / msearch

Pair with `buildSearchBody` from `@orelvo/es-query`:

```ts
import { buildSearchBody } from '@orelvo/es-query';
import { search } from '@orelvo/es-client';

const body = buildSearchBody(
  { logic: 'and', filters: [{ field: 'status', condition: 'eq', value: 'open' }] },
  { size: 20, sort: [{ field: 'createdAt', order: 'desc' }] },
);

const { total, hits, sources } = await search<{ id: string }>(transport, { index: 'tickets', body });
```

`count(transport, { index, body })` returns a number.

- `total` is `undefined` when the server did not count (`track_total_hits: false`). By default the
  servers stop counting at 10,000; send `track_total_hits: true` for an exact number.
- `search` does not check for partial results. Call `transport.search` to read `timed_out` and
  `_shards`.

`msearch(transport, requests)` returns one entry per request, in the same order. A request that
failed does not throw: its entry is the `{ error, status }` of the server, next to the good results.

```ts
import { msearch } from '@orelvo/es-client';

for (const result of await msearch(transport, requests)) {
  if ('error' in result) console.error(result.status, result.error.type, result.error.reason);
  else console.log(result.total, result.sources);
}
```

## Deep pagination (`search_after` + PIT)

`paginateAll` opens a Point-In-Time, walks every matching document in batches using
`search_after`, and closes the PIT when done (even on error).

```ts
import { paginateAll } from '@orelvo/es-client';

for await (const batch of paginateAll<{ id: string }>(transport, {
  index: 'tickets',
  body: { query: { match_all: {} }, sort: [{ createdAt: 'asc' }] },
  pageSize: 1000,
})) {
  // process up to 1000 hits per batch
}
```

**Sort.** Any `sort` works, or none. The adapters append a tiebreaker, because OpenSearch skips the
documents that tie with the last one of a page: `_shard_doc` on Elasticsearch, `_index` and `_id` on
OpenSearch. Without a `sort` the order is that of the tiebreaker, not relevance. On OpenSearch,
sorting by `_id` loads the ids into heap memory.

**It throws rather than leave documents out.** The batches you already received stay valid, but the
walk is not complete, so treat an export as failed when:

- a page is partial: a shard failed or the search timed out;
- a sort value is an integer above 2^53, from a large `long` or a `date_nanos` field. `JSON.parse`
  rounds it, and the next page would repeat or skip documents. Sort by another field; on
  Elasticsearch you can also give a `date_nanos` sort
  `format: 'strict_date_optional_time_nanos'`;
- the pages held fewer documents than the exact total. The servers count exactly up to 10,000; send
  `track_total_hits: true` to extend this check to larger results;
- the server refuses the cursor. This happens for a `date` field that some documents lack: give the
  sort a `missing` value, e.g. `{ createdAt: { order: 'asc', missing: 0 } }`.

## Highlight

```ts
import { buildHighlight, parseHighlight } from '@orelvo/es-client';

const body = { query: { match: { body: 'refund' } }, ...buildHighlight({ fields: ['body'] }) };
const { hits } = await search(transport, { index: 'tickets', body });
const snippets = parseHighlight(hits[0]); // { body: ['… <em>refund</em> …'] }
```

## `SearchTransport`

If you target a different runtime (a proxy, a serverless function, raw HTTP), implement the
contract directly:

```ts
interface SearchTransport {
  search<T>(req): Promise<EsSearchResponse<T>>;
  count(req): Promise<number>;
  msearch<T>(req): Promise<(EsSearchResponse<T> | EsErrorResponse)[]>;
  openPit(req): Promise<string>;
  closePit(id): Promise<void>;
  tiebreaker?: string[];
}
```

Set `tiebreaker` to what `paginateAll` should append to the sort: `['_shard_doc']` for Elasticsearch,
`['_index', '_id']` for OpenSearch. Without it you must send a `sort` that is unique per document.

## Tests against real servers

`pnpm -F @orelvo/es-client test:e2e` needs Docker and Node.js 22. It runs the adapters with the 8.x and
9.x Elasticsearch clients and the 2.x and 3.x OpenSearch clients.

## License

ISC

# @orelvo/es-client

> [English](./README.md) · [繁體中文](./README.zh-TW.md)

建構在 [`@orelvo/es-query`](../es-query) 之上、**與 client 無關**的執行層。它不直接 import 任何
Elasticsearch / OpenSearch client —— 你把自己的 client 包成一個 `SearchTransport`，本套件就在
其上提供 `search` / `count` / `msearch`、深分頁（`search_after` + Point-In-Time），以及通用
highlight 工具。

支援 **Elasticsearch（8.x / 9.x）**與 **OpenSearch（2.x / 3.x）**。

## 安裝

```bash
pnpm add @orelvo/es-client @orelvo/es-query
# 自備 client，例如 @elastic/elasticsearch 或 @opensearch-project/opensearch
```

## 包裝 client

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

兩者都回傳相同的 `SearchTransport`，所以下面的用法不論目標都一致。adapter 會把兩個 client 的回應
形狀（Elasticsearch 直接回 body；OpenSearch 回 `{ body }`）與各自的 Point-In-Time API 正規化。

## Search / count / msearch

搭配 `@orelvo/es-query` 的 `buildSearchBody`：

```ts
import { buildSearchBody } from '@orelvo/es-query';
import { search } from '@orelvo/es-client';

const body = buildSearchBody(
  { logic: 'and', filters: [{ field: 'status', condition: 'eq', value: 'open' }] },
  { size: 20, sort: [{ field: 'createdAt', order: 'desc' }] },
);

const { total, hits, sources } = await search<{ id: string }>(transport, { index: 'tickets', body });
```

`count(transport, { index, body })` 回傳數字。

- 伺服器沒有計數時（`track_total_hits: false`），`total` 是 `undefined`。伺服器預設數到 10,000 就停；
  要確切的數字，請送 `track_total_hits: true`。
- `search` 不檢查結果是否完整。要看 `timed_out` 與 `_shards`，請直接呼叫 `transport.search`。

`msearch(transport, requests)` 依請求的順序，每個請求回傳一項。單一請求失敗時不會丟錯：那一項是伺服器給的
`{ error, status }`，其他成功的結果照樣拿得到。

```ts
import { msearch } from '@orelvo/es-client';

for (const result of await msearch(transport, requests)) {
  if ('error' in result) console.error(result.status, result.error.type, result.error.reason);
  else console.log(result.total, result.sources);
}
```

## 深分頁（`search_after` + PIT）

`paginateAll` 開一個 Point-In-Time，用 `search_after` 分批走過所有符合的文件，完成時關閉 PIT
（即使發生錯誤也會關閉）。

```ts
import { paginateAll } from '@orelvo/es-client';

for await (const batch of paginateAll<{ id: string }>(transport, {
  index: 'tickets',
  body: { query: { match_all: {} }, sort: [{ createdAt: 'asc' }] },
  pageSize: 1000,
})) {
  // 每批最多處理 1000 筆 hit
}
```

**排序。** 任何 `sort` 都可以，不給也可以。OpenSearch 會跳過與該頁最後一筆排序值相同的文件，所以 adapter 會在
排序後面補上能分出先後的欄位：Elasticsearch 用 `_shard_doc`，OpenSearch 用 `_index` 與 `_id`。沒給 `sort` 時，
順序就是這些欄位的順序，不是相關度。在 OpenSearch 依 `_id` 排序會把 id 載入 heap 記憶體。

**寧可丟錯，也不漏文件。** 已經收到的批次仍然有效，但沒有走完，所以遇到下列情況請把匯出當成失敗：

- 某一頁不完整：有分片失敗，或搜尋逾時。
- 排序值是大於 2^53 的整數，來自很大的 `long` 或 `date_nanos` 欄位。`JSON.parse` 會把它四捨五入，下一頁就會重複或
  漏掉文件。請改用別的欄位排序；在 Elasticsearch 也可以替 `date_nanos` 的排序加上
  `format: 'strict_date_optional_time_nanos'`。
- 各頁加起來比確切的總數少。伺服器只會確切數到 10,000；要讓更大的結果也受檢查，請送 `track_total_hits: true`。
- 伺服器拒絕游標。有些文件缺少排序用的 `date` 欄位時會這樣：請給排序一個 `missing` 值，例如
  `{ createdAt: { order: 'asc', missing: 0 } }`。

## Highlight

```ts
import { buildHighlight, parseHighlight } from '@orelvo/es-client';

const body = { query: { match: { body: 'refund' } }, ...buildHighlight({ fields: ['body'] }) };
const { hits } = await search(transport, { index: 'tickets', body });
const snippets = parseHighlight(hits[0]); // { body: ['… <em>refund</em> …'] }
```

## `SearchTransport`

若你的目標是其他執行環境（proxy、serverless function、原始 HTTP），可直接實作此契約：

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

`tiebreaker` 是 `paginateAll` 要補在排序後面的欄位：Elasticsearch 用 `['_shard_doc']`，OpenSearch 用
`['_index', '_id']`。不設的話，你送的 `sort` 必須能讓每筆文件的排序值都不同。

## 對真的伺服器測試

`pnpm -F @orelvo/es-client test:e2e` 需要 Docker 與 Node.js 22，會用 Elasticsearch 8.x、9.x 與 OpenSearch 2.x、3.x 的
client 跑各個 adapter。

## 授權

ISC

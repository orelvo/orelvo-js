# @orelvo/es-query

> [English](./README.md) · [繁體中文](./README.zh-TW.md)

把與框架無關的 **filter-tree** 編譯成 Elasticsearch / OpenSearch 的
**Query DSL `bool` query**。純函式、無 client、無網路 —— 是
[`@orelvo/mongo-query`](../mongo-query) 與 [`@orelvo/jsonb-query`](../jsonb-query) 的
Elasticsearch 版手足。

支援**現代 Elasticsearch（8.x / 9.x）**與 **OpenSearch（2.x / 3.x）**。以 `dialect`
旗標閘住兩者之間少數有差異的子句。

## 安裝

```bash
pnpm add @orelvo/es-query
```

## filter-tree 結構

一棵樹是一個 `logic` 群組（`and` / `or` / `not` / `nor`），其 `filters` 可以是欄位條件或
巢狀群組：

```ts
import { buildEsQuery, type EsFilterMetadata } from '@orelvo/es-query';

const tree: EsFilterMetadata = {
  logic: 'and',
  filters: [
    { field: 'status', condition: 'eq', value: 'open' },
    {
      logic: 'or',
      filters: [
        { field: 'age', condition: 'gt', dataType: 'number', value: 18 },
        { field: 'vip', condition: 'eq', dataType: 'boolean', value: true },
      ],
    },
  ],
};

buildEsQuery(tree);
// {
//   bool: {
//     must: [
//       { term: { status: 'open' } },
//       { bool: {
//           should: [{ range: { age: { gt: 18 } } }, { term: { vip: true } }],
//           minimum_should_match: 1,
//       } },
//     ],
//   },
// }
```

## `buildEsQuery` vs `buildSearchBody`

- `buildEsQuery(tree, opts?)` → 只回 `bool` query 物件（自己再組合）。
- `buildSearchBody(tree, opts?)` → 完整 search body（不含 `index`）：把 query 包起來並加上
  `sort` / `size` / `from` / `search_after`。

```ts
import { buildSearchBody } from '@orelvo/es-query';

buildSearchBody(tree, {
  sort: [{ field: 'createdAt', order: 'desc' }],
  size: 20,
  searchAfter: ['2020-01-01', 'id-1'],
});
// { query: { bool: { … } },
//   sort: [{ createdAt: { order: 'desc' } }],
//   size: 20,
//   search_after: ['2020-01-01', 'id-1'] }
```

## 群組邏輯 → `bool`

| 群組 | 意義 | bool 子句 |
|---|---|---|
| `and` | 全部成立 | `must: [...]` |
| `or`  | 擇一成立 | `should: [...]`（+ `minimum_should_match: 1`） |
| `not` | 非全部 —— `¬(a ∧ b)` | `must_not: [{ bool: { must: [...] } }]` |
| `nor` | 皆不成立 —— `¬(a ∨ b)` | `must_not: [...]` |

`not` 與 `nor` 在群組有兩個以上子節點時才不同（單一子節點時兩者都化簡為 `must_not: [child]`）—— 與 `@orelvo/jsonb-query` / `@orelvo/sql-filter` 一致（`not (a and b)` vs `not (a or b)`）。

## 運算子 → 子句

`condition` 直接對映到 Elasticsearch 子句。`eq` / `neq` 設定 `fieldType: 'text'` 會改用
`match` 而非 `term`。值會透過選填的 `dataType` 以
[`@orelvo/data-transform`](../data-transform) 轉換。

| 運算子 | 子句 |
|---|---|
| `eq` / `neq` | `term`（keyword）或 `match`（text）；`neq` 包進 `must_not` |
| `in` / `notIn` | `terms` |
| `lt` / `lte` / `gt` / `gte` / `between` | `range` |
| `contains` / `startsWith` / `endsWith` | `wildcard` / `prefix` |
| `exists` / `isNull` | `exists`（`isNull` 包進 `must_not`） |
| `match` / `matchPhrase` / `multiMatch` | `match` / `match_phrase` / `multi_match` |
| `combinedFields` | `combined_fields`（僅 Elasticsearch） |
| `fuzzy` | `fuzzy` |
| `regex` | `regexp` |

`multiMatch` / `combinedFields` 讀取條件上的 `fields` 陣列。

## 不合法的輸入與限制

`buildEsQuery`、`buildSearchBody` 與 `toClause` 遇到下列輸入會丟出 `EsQueryError`，不會產生意思不同的查詢：

- `logic` 不是小寫的 `and`、`or`、`not`、`nor`；節點既不是群組也不是條件，或兩者都是
- 不認得的 `condition`、`dataType` 或 `dialect`，或值無法轉成 `dataType`
- 值不是字串、有限的數字、布林或有效的 `Date`；物件與 `null` 都不行（要比對 null 請用 `isNull`）
- 值的個數不對：`between` 要兩個，`in`／`notIn` 不限個數，其餘都是一個
- `fields` 不是由欄位名稱組成的非空陣列
- `contains`、`startsWith`、`endsWith`、`fuzzy`、`regex` 的字串超過 1000 個字元

空群組會編成它的布林單位元：`and`／`nor` 符合所有文件，`or`／`not` 一筆都不符合。
如果空的條件不該回傳全部資料，請在編譯前先檢查。

`contains` 與 `endsWith` 以萬用字元開頭，`regex` 的成本則由寫的人決定，兩者都會掃過大量 term。
條件來自外部時，請傳入你要支援的條件：

```ts
buildEsQuery(tree, { allowedConditions: ['eq', 'in', 'between', 'match'], maxPatternLength: 100 });
```

套件不知道你的 mapping：呼叫端能不能查某個 `field`（與 `fields`），請自行檢查。

## Dialect

```ts
buildEsQuery(tree, { dialect: 'opensearch' });
```

共用的 `bool` / `term` / `terms` / `range` / `match` / `wildcard` / `fuzzy` / `exists`
DSL 在兩個目標上完全相同。有差異的子句會被閘控：例如 `combined_fields` 僅
Elasticsearch 支援，因此用 `dialect: 'opensearch'` 編譯它會丟出 `UnsupportedClauseError`。

## 授權

ISC

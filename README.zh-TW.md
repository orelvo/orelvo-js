# orelvo-js

`@orelvo/*` 的 TypeScript 套件：同一棵過濾樹可以在記憶體內執行，也可以編譯成 PostgreSQL、MongoDB、Elasticsearch 查詢；另外有建立在它之上的表單、表格、流程與決策表工具。

展示站與互動工具：[js.orelvo.com](https://js.orelvo.com)（原始碼在 `apps/web`）。

> **狀態：**目前還沒有任何套件在 npm 上。每個套件在所屬的 review 組通過之前都是 `"private": true`。

## 套件

### 函式庫

| 套件 | 說明 |
|------|------|
| [@orelvo/ai-assist](packages/ai-assist) | 自帶金鑰（BYOK）的編輯期 AI 輔助 — 設定、串流 client、儲存 adapter、伺服器 proxy handler |
| [@orelvo/data-expr](packages/data-expr) | 安全的 JSON 運算式引擎（JSONata 封裝）— 編譯一次重複求值、DoS 防護、不使用 `eval` |
| [@orelvo/data-filter](packages/data-filter) | 記憶體內過濾與映射 — scalar/object/array/elemmatch 條件、`=` 計算式、邏輯運算子 |
| [@orelvo/data-label](packages/data-label) | 從資料路徑、值對照表與模板組合顯示用標籤字串 |
| [@orelvo/data-schema](packages/data-schema) | 資料來源 metadata 契約 — 欄位、分頁／排序協定、回應路徑，附推斷／組請求／取值工具 |
| [@orelvo/data-transform](packages/data-transform) | 資料型別轉換工具 — typeTransfer、jsonbTransfer、toBoolean、toDateString |
| [@orelvo/decision-table](packages/decision-table) | DMN 式決策表 — 條件用 filter-builder，輸出為常數或 `=` 運算式，支援 first／collect 命中策略 |
| [@orelvo/es-client](packages/es-client) | Elasticsearch／OpenSearch 執行層 — 建立在 `es-query` 之上的搜尋、分頁、highlight，不綁特定 client |
| [@orelvo/es-query](packages/es-query) | 把過濾樹編譯成 Elasticsearch／OpenSearch Query DSL |
| [@orelvo/filter-builder](packages/filter-builder) | 框架無關的 canonical 過濾樹 — 編輯模型、schema 推斷、反向解析，並可編譯到下列 SQL／記憶體引擎 |
| [@orelvo/flow-core](packages/flow-core) | 簽核流程的文件契約與純狀態機 runtime |
| [@orelvo/form-builder](packages/form-builder) | 框架無關、設定驅動的表單模型，可推導 zod schema |
| [@orelvo/jsonb-query](packages/jsonb-query) | PostgreSQL JSONB SQL 查詢建構器（WHERE/ORDER BY；legacy 與 jsonpath 兩種 dialect） |
| [@orelvo/jwt](packages/jwt) | JWT 簽發、驗證與解碼輔助工具 |
| [@orelvo/mongo-query](packages/mongo-query) | 由結構化過濾 metadata 建構 MongoDB 查詢 |
| [@orelvo/object-utils](packages/object-utils) | 物件工具 — flatten、keysToNested、toJSONString、toFlatString |
| [@orelvo/pg-filter](packages/pg-filter) | 統一的 PostgreSQL 過濾建構器 — 在同一棵樹中巢狀組合欄位條件與 JSONB 條件，並支援排序與分頁 |
| [@orelvo/pg-toolkit](packages/pg-toolkit) | 適用於 Drizzle、Prisma、Kysely、TypeORM 的 PostgreSQL 工具 |
| [@orelvo/retry](packages/retry) | 可設定延遲與最大次數的重試輔助工具 |
| [@orelvo/sql-filter](packages/sql-filter) | 通用的布林過濾群組 → 參數化 SQL，可插拔 leaf renderer |
| [@orelvo/table-builder](packages/table-builder) | 建立在 `data-schema` 之上、設定驅動的唯讀資料表引擎 |

四個過濾套件分層組合：`sql-filter`（通用引擎）← `pg-filter` / `jsonb-query`（Postgres 特化），`filter-builder` 則是高階樹模型，可編譯到上述任一引擎（或記憶體內的 `data-filter`）。

### 內部套件（不會發布）

| 套件 | 說明 |
|------|------|
| @orelvo/ai-assist-ui、bpmn-ui、data-schema-ui、filter-builder-ui、form-builder-ui、table-builder-ui | 對應函式庫的 React 元件，供 `apps/web` 使用 |
| @orelvo/web-core | `apps/web` 的工具／套件 registry 與 zod schema |
| @orelvo/web-ui | 設計 token、Tailwind preset 與 shadcn 元件 |

## 開發

```bash
pnpm install
pnpm build        # typecheck／test 之前要先 build 套件
pnpm test
pnpm dev -F web   # 展示站，http://localhost:3000
```

## 歷史

本 repo 延續 [royfw/rfjs](https://github.com/royfw/rfjs) 並保留其歷史。npm 上的 `@rfjs/*` 套件來自該 repo。

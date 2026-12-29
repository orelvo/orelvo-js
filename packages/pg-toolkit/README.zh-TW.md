# @orelvo/pg-toolkit

PostgreSQL 工具庫，提供跨 ORM (Drizzle, Prisma, Kysely, TypeORM) 共用的基礎功能與管理腳本。

## 功能特色

### Admin (管理工具)
提供資料庫層級的管理功能，通常用於 CI/CD 或開發環境初始化。
- `ensureSeedHistoryTable`: 建立並管理種子資料執行紀錄表 (`__seed_history`)。
- `checkSeedExecuted`: 檢查特定種子資料是否已執行。
- `recordSeedExecution`: 紀錄種子資料執行狀態。
- `checkAndCreateDB`: 檢查並自動建立資料庫。管理連線沿用 Connection String 的所有參數，只改資料庫名稱：TLS 設定會生效，`statement_timeout`、`query_timeout` 與 `options` 也會套用到 `CREATE DATABASE`。連線字串沒寫資料庫名稱時，用的是 `pg` 會連的那一個：`PGDATABASE`，沒有的話是使用者名稱。
- `checkAndCreateSchema`: 檢查並自動建立 Schema。

### Pure (純函數)
不依賴資料庫連線的工具函數。
- `getConnectionStringInfo`: 解析 Connection String，處理 `schema` 參數與 `search_path` options 的合併邏輯。
- `getOptionsSchemas`: 讀出 `options` 裡 `search_path` 的 schema 名稱。
- `quoteIdent`: 為識別字加上引號，供 SQL 使用。

### Schema 名稱

- `?schema=App` 與 `targetSchema` 參數都是原樣的名稱。`getConnectionStringInfo` 寫進 `search_path` 時會視需要加引號與跳脫，所以名稱有大寫或空白時，連線用的也是 `checkAndCreateSchema` 建立的那個 schema。
- `options` 裡的 `search_path` 照伺服器的規則讀：`-c search_path=App` 是 `app`，`-c search_path="App"` 是 `App`；重複設定時以最後一個為準；也支援 `--search_path=app`。`finalSchema` 與 `optionsSchemas` 是不含引號的名稱。
- 名稱裡的空白要加反斜線：`-c search_path="My\ Schema"`。伺服器會拒絕的清單，`getConnectionStringInfo` 與 `getOptionsSchemas` 會丟錯。
- `"$user"` 代表目前角色的名稱，會列在 `optionsSchemas`，但不會成為 `finalSchema`。
- `finalConnectionString` 給 `pg` 與 ORM 使用。`psql` 等 libpq 工具不接受 `schema` 參數。

## 安裝

```bash
npm install @orelvo/pg-toolkit pg
# 或
pnpm add @orelvo/pg-toolkit pg
```

只有 `@orelvo/pg-toolkit/admin` 需要 `pg`；TypeScript 專案另外需要 `@types/pg`。

## 使用範例

### 管理種子紀錄

```typescript
import { ensureSeedHistoryTable, checkSeedExecuted, recordSeedExecution } from '@orelvo/pg-toolkit/admin';
import { Client } from 'pg';

const client = new Client(process.env.DATABASE_URL);
await client.connect();

try {
  // 確保紀錄表存在
  await ensureSeedHistoryTable(client);

  // 檢查並執行
  if (!await checkSeedExecuted(client, 'init_data')) {
    // await runMySeed();
    await recordSeedExecution(client, 'init_data');
  }
} finally {
  await client.end(); // 要關閉連線，否則程式不會結束
}
```

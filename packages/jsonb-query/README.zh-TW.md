# @orelvo/jsonb-query

參數化 PostgreSQL JSONB 查詢建構器。將過濾條件樹轉換為安全的參數化 `WHERE` 表達式（node-postgres `$1, $2` 佔位符）。

## 安裝

```bash
npm install @orelvo/jsonb-query
```

## 使用方式

```typescript
import { buildJsonbQuery } from '@orelvo/jsonb-query';

const { where, values } = buildJsonbQuery('data', {
  logic: 'and',
  filters: [
    { field: 'name', dataType: 'string', operator: 'eq', value: 'bob' },
    {
      logic: 'or',
      filters: [
        { field: 'age', dataType: 'numeric', operator: 'gte', value: 18 },
        { field: 'profile.vip', dataType: 'boolean', operator: 'eq', value: true },
      ],
    },
  ],
});

// where: (("data" #>> $1) = $2) and ((("data" #>> $3)::numeric >= $4) or (("data" #>> $5)::boolean = $6))
// values: [['name'], 'bob', ['age'], 18, ['profile','vip'], true]
await client.query(`SELECT * FROM t WHERE ${where}`, values);
```

### 方言（Dialects）

```typescript
buildJsonbQuery('data', filter, { dialect: 'jsonpath' });
```

- `legacy`（預設）— 使用 `#>>` 提取並加型別轉換，相容所有支援的 PostgreSQL 版本。
- `jsonpath` — 使用 `jsonb_path_exists` 搭配 strict 模式的 SQL/JSON 路徑，需要 PostgreSQL 12+。`date` 與 `object` 條件在兩種方言是同一段 SQL。

**實際測過的版本。** 測試在 PostgreSQL 11.16（只有 legacy 方言）、16、17、18.7（兩種方言）上執行。PostgreSQL 12 到 15 **沒有實際跑過**：jsonpath 方言只用到官方文件寫明 12 起就有的功能（`strict` 路徑、`silent` 參數），但沒有人在那幾版上執行過。

兩種方言接受相同的過濾條件格式，查到的資料也相同。

### 嵌入較大的查詢

當片段跟隨現有參數之後時，請使用 `paramOffset`：

```typescript
const { where, values } = buildJsonbQuery('data', filter, { paramOffset: 1 });
await client.query(`SELECT * FROM t WHERE org_id = $1 AND ${where}`, [orgId, ...values]);
```

### 具名參數（TypeORM QueryBuilder、Knex）

位置型 `$N` 輸出可直接餵給 `pg`、TypeORM raw query、Prisma
（`$queryRawUnsafe`）與 Kysely（`CompiledQuery.raw`）。使用**具名**綁定的
查詢層不接受 `$N`——改用 `buildNamedJsonbQuery`：

```typescript
import { buildNamedJsonbQuery } from '@orelvo/jsonb-query';

const { where, params } = buildNamedJsonbQuery('data', filter);
// where:  '(("data" #>> :p1) = :p2)'
// params: { p1: ['name'], p2: 'bob' }
qb.andWhere(where, params); // TypeORM QueryBuilder / knex.whereRaw(where, params)
```

它接受 `buildJsonbQuery` 的所有選項，外加 `prefix`（預設 `"p"`）；
`paramOffset` 會位移參數**名稱**（`:p5`、…），組合多個片段時可避免 key
撞名。同一佔位符被重複引用時（如 `startswith`）仍指向同一個具名參數——
這是 naive 的位置型 `?` 轉換做不到的。若要轉換既有的位置型結果，可使用
底層的 `toNamedParams(result, prefix?)`。

## 檢查條件

`validateJsonbFilter` 只檢查條件，不產生 SQL。瀏覽器送出前、伺服器執行前都可以用。它不會丟錯，會回報
每一個問題與它在樹裡的位置：

```typescript
import { validateJsonbFilter } from '@orelvo/jsonb-query';

const result = validateJsonbFilter(filter, {
  maxDepth: 5,
  maxConditions: 50,
  maxNodes: 100,
  maxValues: 100,
  maxStringLength: 1000,
  maxPathSegments: 4,
  fieldPattern: /^[A-Za-z0-9_.]+$/,
  rejectUnknownKeys: true,
});
// { ok: true }
// { ok: false, issues: [{ kind: 'type_mismatch', path: 'filters[0].value', message: 'expected a finite number' }] }
```

`kind` 是 `invalid`、`unsupported`、`type_mismatch`、`too_large` 四種之一。

**所有上限預設都是關的。** 收外部條件的伺服器應該全部設定：沒有上限時，十萬個條件的過濾器會被接受，
並產生數 MB 的 SQL。欄位白名單也要自己做：任何路徑都能查，呼叫端可以用條件去猜你沒打算公開的欄位。

設 `dataTypeOptional: true` 時，條件可以不寫 `dataType`（陣列條件可以不寫 `elementType`），型別改從值
推斷（字串配上 `gt` 這類比較運算子時視為日期）。適合不知道欄位型別、交給伺服器決定的用戶端。`buildJsonbQuery` 本身一定需要型別。

`buildJsonbQuery` 會拒絕的值，它也會拒絕：值的型別必須符合條件宣告的型別（`numeric` 要給數字，
不是 `"30"`），日期的值要是日期的寫法，文字裡不能有 U+0000 或只有半個的代理字元。日期的值跟建構時用的
模式有關：如果你用 `dateMode: 'isoText'` 建構，也要把它跟上限一起傳進來（預設是 `'cast'`）。
它只有兩個地方比較嚴格：文字比對（`contains`、`startswith`…）不能是空字串，欄位不能是空的。

它用的運算子表有匯出：`JSONB_OPERATORS_BY_TYPE`、`JSONB_OBJECT_OPERATORS`、
`JSONB_ARRAY_OPERATORS_BY_ELEMENT`、`JSONB_LOGICS`。

### 超過 2^53 的整數

JavaScript 的 number 無法精確表示這種整數，所以 `buildJsonbQuery` 與檢查函式都會拒絕它
（`INVALID_SCALAR_VALUE` / `INVALID_ARRAY_VALUE`），不拿錯的值去比。請改傳 `bigint`，
兩種方言都會逐位比較，放在 `containsall` 或物件的值裡面也一樣：

```typescript
{ field: 'serial', dataType: 'numeric', operator: 'eq', value: 12345678901234567891n }
```

`JSON.parse` 讀進來時數字就已經被捨入了，所以這麼大的編號建議存成字串。

## 錯誤

每個來自呼叫端輸入的問題都會丟出帶有穩定 `code` 的 `JsonbQueryError`；丟出其他型別代表內部 bug。

```typescript
import { JsonbQueryError } from '@orelvo/jsonb-query';

try {
  buildJsonbQuery('data', filter);
} catch (e) {
  if (e instanceof JsonbQueryError) {
    // e.code: 'INVALID_COLUMN' | 'INVALID_DIALECT' | 'UNSUPPORTED_OPERATOR'
    //       | 'INVALID_ELEMENT_TYPE' | 'INVALID_SCALAR_VALUE' | 'INVALID_ARRAY_VALUE'
    //       | 'INVALID_OBJECT_VALUE' | 'EMPTY_FILTER_GROUP' | 'INVALID_PREFIX'
    //       | 'PARAM_MISMATCH' | 'INVALID_SORT'
  }
}
```

## 索引

legacy 方言把路徑當成參數綁定（`data #>> $1`）。PostgreSQL 要在規劃查詢時就知道參數的值，
才對得上 expression 索引；一般的參數化查詢就是這樣規劃的。**用通用計畫（generic plan）時**
（伺服器端的 prepared statement 執行幾次之後，或 `plan_cache_mode = force_generic_plan`），
規劃時不知道路徑，下表所有條件都是循序掃描。

以下是在 PostgreSQL 17 上用 `EXPLAIN` 實際看到的結果（20 萬筆資料、本套件產生的 SQL、
規劃時知道參數的值）：

| 條件（legacy 方言） | 索引 | 有沒有用到 |
| --- | --- | --- |
| `string` 的 `eq`、`terms` | `CREATE INDEX ON t ((data #>> '{status}'))` | 有 |
| `string` 的 `gt` `gte` `lt` `lte` `range` | 上面那個索引 | 沒有：這些是用 `COLLATE "C"` 比較 |
| `string` 的 `gt` `gte` `lt` `lte` `range` | `CREATE INDEX ON t (((data #>> '{status}') COLLATE "C"))` | 有 |
| `isnull` | 上面的 `COLLATE "C"` 索引（兩個都在時，規劃器選的是它） | 有 |
| `string` 的 `neq`、`ineq`、`ieq`、`contains`、`startswith`、`endswith` 與 `i…` 開頭的幾個 | — | 沒有，循序掃描 |
| `numeric`、`boolean` 的比較，`date` 的比較（預設 `dateMode`） | — | 沒有：轉型包在先檢查儲存型別的 `CASE` 裡 |
| `dateMode: 'isoText'` 的 `date` 比較 | `CREATE INDEX ON t (((data #>> '{d}') COLLATE "C"))`（見 [日期以 ISO 文字比較](#日期以-iso-文字比較)） | 有 |
| 陣列 `containsall`、物件 `contains`、`haskey` / `hasanykey` / `hasallkeys` | `CREATE INDEX ON t USING gin ((data #> '{tags}'))`——建在同一個路徑上的 GIN 索引 | 有 |
| 同上三種 | 建在整個欄位上的 `USING gin (data)` | 沒有：條件是對 `data #> '{tags}'`，不是對 `data` |
| 陣列元素條件（`eq`、`gt`…）、`elemmatch` | — | 沒有，循序掃描 |
| `buildJsonbOrderBy` 產生的任何 `ORDER BY` | 上面的索引 | 沒有：排序用的是 `CASE` 運算式 |
| `jsonpath` 方言的所有述詞（`jsonb_path_exists(...)`） | — | 沒有：GIN 只服務 `@?` / `@@` 運算子，不服務函式呼叫 |

大量的子字串搜尋，請用 `pg_trgm` GIN 索引搭配自己寫的 SQL。

## 日期以 ISO 文字比較

預設 `date` 條件與排序會把取出的文字轉型為 `::timestamptz`（只轉寫法像日期的字串，
見[日期的值](#日期的值)）。這個轉型不是
`IMMUTABLE`，PostgreSQL 不允許用在 expression 索引。使用
`dateMode: 'isoText'` 時，文字直接以明確的 `COLLATE "C"`（逐位元組）比較，
因此可以建索引：

```ts
buildJsonbQuery('data', {
  logic: 'and',
  filters: [{ field: 'd', dataType: 'date', operator: 'gt', value: '2024-01-01T00:00:00.000Z' }],
}, { dateMode: 'isoText' });
// where:  ((("data" #>> $1) COLLATE "C" > $2) and jsonb_typeof("data" #> $1) = 'string' and ("data" #>> $1) ~ '^[0-9]{4}-…Z$')

buildJsonbOrderBy('data', [{ field: 'd', dataType: 'date', direction: 'desc' }], { dateMode: 'isoText' });
// orderBy: (case when jsonb_typeof("data" #> $1) = 'string' and ("data" #>> $1) ~ '…' then ("data" #>> $1) COLLATE "C" end) desc
```

```sql
-- 給篩選條件用
CREATE INDEX ON t (((data #>> '{d}') COLLATE "C"));
```

只有兩個「同一種固定寬度寫法」的字串之間，文字順序才等於時間順序。`isoText` 只認兩種寫法，
由呼叫端在寫入時寫好；builder 不會改寫任何值：

- 日期：`YYYY-MM-DD`（剛好 10 個字元）
- 日期時間：UTC、`YYYY-MM-DDTHH:MM:SS.sssZ`（剛好 24 個字元：一律帶毫秒、一律 `Z`、不帶時區偏移）

規則：

- **條件的值只跟同一種寫法的儲存字串比。**日期只跟存成日期的值比，日期時間只跟存成日期時間的值比。
  日期與日期時間永遠不會互相符合，就算是同一個時刻也不會。
- **其他的儲存值一律不符合**，也不會讓查詢報錯：別種字串（`"2026-01-15T08:00:00+00:00"`、
  `"2026-01-15T08:00:00Z"`、`"not a date"`、`""`）、數字、布林、物件、陣列、`null`、沒有這個鍵。
  所以 `neq` / `not` / `nor` 會符合它們。這裡只檢查寫法，不檢查日期是否真的存在。
- 條件的值必須是這兩種寫法之一的字串；其他的（帶時區偏移、沒有毫秒、`Date`、數字）在建構查詢時就會丟
  `INVALID_SCALAR_VALUE` / `INVALID_ARRAY_VALUE`。`range` 的兩端必須是同一種寫法。`terms` 可以混用。
- 排序時，兩種寫法都不是的值當成 `NULL`。排序用的是一個 `CASE` 運算式，所以上面的索引幫得到篩選、
  幫不到 `ORDER BY`；需要照索引順序掃描的話，請把同一個 `CASE` 運算式建成索引。
- **僅限 legacy 方言** — `dialect: 'jsonpath'` 搭配 `dateMode: 'isoText'`
  會拋出 `JsonbQueryError`（`INVALID_DIALECT`）。
- 適用 `eq`、`neq`、`gt`、`gte`、`lt`、`lte`、`range`、`terms`
  （`= ANY($n::text[])`），以及純量陣列 / `elemmatch` 中的日期元素。
- `contract/date-text-dirty-values.json` 把這些答案固定下來。
- 明確寫出 `COLLATE "C"`，結果與索引比對才不受資料庫預設 collation 影響。
- 其他資料型別與預設的 `dateMode: 'cast'` 行為不變。

## 排序

`buildJsonbOrderBy` 把排序中繼資料轉成參數化的 `ORDER BY` 片段，重用與 `WHERE`
建構器相同的路徑萃取與型別轉換。它**與方言無關**（排序一律萃取純量，jsonpath
沒有排序構造），所以不接受 `dialect` 選項。用 `paramOffset` 接在 `WHERE` 之後組合：

```typescript
import { buildJsonbQuery, buildJsonbOrderBy } from '@orelvo/jsonb-query';

const { where, values } = buildJsonbQuery('data', filter);
const ob = buildJsonbOrderBy('data', [
  { field: 'age', dataType: 'numeric', direction: 'desc', nulls: 'last' },
  { field: 'name', dataType: 'string' }, // direction 預設 'asc'
], { paramOffset: values.length });
// ob.orderBy:
//   (case when jsonb_typeof("data" #> $3) = 'number' then ("data" #>> $3)::numeric end) desc nulls last,
//   (case when jsonb_typeof("data" #> $4) = 'string' then ("data" #>> $4) COLLATE "C" end) asc
await client.query(
  `SELECT * FROM t WHERE ${where} ORDER BY ${ob.orderBy}`,
  [...values, ...ob.values],
);
```

`nulls` 可省略；省略則用 PostgreSQL 預設（`asc` → `NULLS LAST`，`desc` →
`NULLS FIRST`）。空的 `sorts` 會回傳空字串 `orderBy`（直接省略 `ORDER BY`）。
只有純量 `dataType` 可排序；不合法的 `dataType` / `direction` / `nulls` 會丟
`JsonbQueryError`（code `INVALID_SORT`）。

排序跟條件一樣會看值存成什麼型別。型別不對的值當成 `NULL` 排，不會讓查詢失敗：

| `dataType` | 會排序的值 | 當成 `NULL` 的值 |
| --- | --- | --- |
| `string` | 存成字串的值，照字元編號排（`COLLATE "C"`）：`"B"` 在 `"a"` 前面，`"10"` 在 `"9"` 前面 | 存成數字、布林、物件、陣列的值 |
| `numeric` / `boolean` | 存成數字／布林的值 | 其他的值，例如文字 `"30"` |
| `date` | 寫法像日期的字串（見[日期的值](#日期的值)） | 其他的值，例如 `"not a date"`、`""`、數字 |

排序用的是一個 `CASE` 運算式，所以單純建在 `data #>> '{name}'` 上的索引幫不到這個 `ORDER BY`。

`buildJsonbOrderBy` 不分方言。日期條件與日期排序把同樣的儲存值當成日期，兩種方言都一樣（見[日期的值](#日期的值)）。

對具名綁定的查詢層（TypeORM QueryBuilder、Knex），用 `buildNamedJsonbOrderBy`
（`:pN` 輸出）—— 即 `buildNamedJsonbQuery` 的 ORDER BY 對應版：

```typescript
const { orderBy, params } = buildNamedJsonbOrderBy('data', [
  { field: 'age', dataType: 'numeric', direction: 'desc' },
], { prefix: 'o' });
// orderBy: '("data" #>> :o1)::numeric desc'   params: { o1: ['age'] }
qb.addOrderBy(orderBy).setParameters(params);
```

## 安全性

條件的**值**與**欄位路徑**一律透過參數化處理，永遠不會插值到 SQL 中。**column** 引數是由開發者提供的識別符：系統會對其進行驗證並加上引號（`data`、`t.payload`），任何不符合純（選擇性限定）欄位參考的輸入都會被拒絕。

> **API 穩定性：**本建構器輸出的 SQL 文字細節（型別轉換、括號、別名、
> jsonpath 變數名稱）屬於實作細節，可能在 minor 版本之間變動——穩定的只有
> 查詢**語意**與**參數化契約**。請勿在使用端測試中對產出的字串做 snapshot
> 斷言；應改為斷言查詢結果。

## 支援的型別與運算子

| dataType                          | operators                                                                  |
| --------------------------------- | -------------------------------------------------------------------------- |
| `string`                          | `eq` `neq` `isnull` `isnotnull` `exists` `gt` `gte` `lt` `lte` `range` `contains` `startswith` `endswith` `terms` `icontains` `istartswith` `iendswith` `ieq` `ineq` |
| `numeric`                         | `eq` `neq` `isnull` `isnotnull` `exists` `gt` `gte` `lt` `lte` `range` `terms`      |
| `date`                            | `eq` `neq` `isnull` `isnotnull` `exists` `gt` `gte` `lt` `lte` `range` `terms`      |
| `boolean`                         | `eq` `neq` `isnull` `isnotnull` `exists` `terms`                                    |
| `object`                          | `eq` `neq` `contains` `isnull` `isnotnull` `exists` `haskey` `hasanykey` `hasallkeys` |
| `array` + 純量 `elementType`      | 元素運算子（見下方，`neq` = 值不存在）+ `containsall` + `isempty` `isnotempty` + `isnull` `isnotnull` `exists` |
| `array` + `elementType: 'object'` | `elemmatch`                                                                |

`range` 接受 2 個元素的 `[lo, hi]` 陣列；`terms` 接受非空陣列。

### 巢狀物件

點記號路徑可存取巢狀純量（`profile.vip`）。`dataType: 'object'` 則比較物件值
本身 — `eq`/`neq` 為 jsonb 結構相等比較，`contains` 為 jsonb 包含（`@>`）：

```typescript
{ field: 'profile', dataType: 'object', operator: 'contains', value: { vip: true } }
// legacy 與 jsonpath 皆為: (("data" #> $1) @> $2::jsonb)   values: [['profile'], '{"vip":true}']
```

物件條件在兩種方言中產生相同 SQL（SQL/JSON path 述詞無法比較非純量值），
且 `@>` 可使用 GIN 索引。

### 物件鍵存在

`haskey` / `hasanykey` / `hasallkeys` 測試物件**鍵**是否存在（jsonb `?` / `?|`
/ `?&`），不論該鍵的值 —— 與測試「值」的 `isnotnull` 不同（鍵存在但值為 JSON
`null` 時，`haskey: true` 但 `isnotnull: false`）。三者**只對物件成立**：內含 `"vip"` 的
陣列或單一字串 `"vip"` 不算有 `vip` 這個鍵，雖然 jsonb 原本的運算子會說有。

```typescript
{ field: 'profile', dataType: 'object', operator: 'haskey', value: 'vip' }
//  (("data" #> $1) ? $2)              values: [['profile'], 'vip']
{ field: 'profile', dataType: 'object', operator: 'hasanykey', value: ['vip','premium'] }
//  (("data" #> $1) ?| $2::text[])
{ field: 'profile', dataType: 'object', operator: 'hasallkeys', value: ['vip','level'] }
//  (("data" #> $1) ?& $2::text[])
```

> **`?` 佔位符衝突：**這些運算子會在 SQL 裡輸出字面的 `?` / `?|` / `?&`。
> node-postgres 用 `$N` 佔位符，所以沒問題。把 `?` 當綁定佔位符的查詢層
> （如 Knex `whereRaw`）會誤判，具名輸出也一樣。用 Knex 時請跳脫：
> `knex.whereRaw(where.replaceAll('?', '\\?'), params)`，搭配 `buildNamedJsonbQuery`。

### 不分大小寫文字

`icontains` / `istartswith` / `iendswith` / `ieq` / `ineq` 以不分大小寫比對字串。
legacy 方言對兩側做 `lower()`；jsonpath 方言用 `like_regex … flag "i"`。

> 兩種方言在非 ASCII 文字上的大小寫折疊略有差異：`lower()` 依資料庫 `LC_CTYPE`，
> jsonpath `flag "i"` 用自己的 Unicode 規則。ASCII 文字結果相同。

### 陣列是否為空

`isempty` / `isnotempty` 測試純量元素陣列欄位是否有零個 / 至少一個元素
（`jsonb_array_length`）。欄位不存在或非陣列值則**兩者皆非**（兩個運算子都回
false）。兩種方言產生相同 SQL。

### JSON 陣列（純量元素）

宣告 `dataType: 'array'` 並以 `elementType` 指定元素型別。純量運算子採
**「任一元素符合」**（∃）語意；`isnull`/`isnotnull` 檢查陣列欄位本身；
`containsall`（限 string/numeric 元素）要求所有列出的值皆存在。

`neq` 的意思是**「這個值不在裡面」**（每個元素都不等於它），也就是 `eq` 的相反，
等於把 `eq` 包在 `not` 群組裡。欄位不存在、或存的不是陣列，都算「不在裡面」，兩種方言都一樣。

```typescript
{ field: 'tags', dataType: 'array', elementType: 'string', operator: 'eq', value: 'a' }
// legacy:   (exists (select 1 from jsonb_array_elements(
//             case when jsonb_typeof("data" #> $1) = 'array' then "data" #> $1 else '[]'::jsonb end) as e1(v)
//             where (((e1.v #>> '{}') = $2) and jsonb_typeof(e1.v) = 'string')))
// jsonpath: strict $."tags"[*] ? (@ == $v)

{ field: 'tags', dataType: 'array', elementType: 'string', operator: 'containsall', value: ['a', 'b'] }
// 兩種方言皆為: (("data" #> $1) @> $2::jsonb)
```

元素運算子：string → `eq gt gte lt lte range contains startswith endswith terms`；
numeric → `eq gt gte lt lte range terms`；date → `eq gt gte lt lte range terms`；
boolean → `eq terms`。

### 物件陣列（`elemmatch`）

`elemmatch` 的意思是：陣列裡有一個元素**是物件**，而且符合所有子條件。
不是物件的元素（`null`、字串、數字、巢狀陣列）永遠不算符合，不管子條件是什麼；
`elemmatch` 裡面再包一層 `elemmatch` 也一樣。道理跟其他地方相同：條件只看 JSON 型別對的值。
實際資料的陣列裡常會混進一個 `null`，`items elemmatch { status neq "done" }`
不應該只因為那個 `null` 就把整筆資料查出來。所以陣列裡如果一個物件都沒有，
`not(elemmatch …)` 會成立；欄位不存在、空陣列、值不是陣列時也一樣成立。

所有子條件必須在**同一個元素**上成立。子條件的 `field` 為相對於元素的路徑；
支援巢狀 `and`/`or` 群組與巢狀 `elemmatch`。`elemmatch` 裡也可以放物件條件與純量陣列條件。
在 `jsonpath` 方言裡，一個 `elemmatch` 就是一段 SQL/JSON 路徑述詞；但只要它裡面（不管第幾層）
有路徑述詞寫不出來的條件——任何 `object` 條件、任何 `date` 條件（單值或陣列元素）、
陣列的 `containsall` / `isempty` / `isnotempty`——這個 `elemmatch` 就改成對元素做 SQL `EXISTS`
子查詢，跟 legacy 方言一樣，裡面的每個條件仍由 jsonpath 方言產生。兩種寫法查到的資料相同。

```typescript
{
  field: 'items', dataType: 'array', elementType: 'object', operator: 'elemmatch',
  filters: {
    logic: 'and',
    filters: [
      { field: 'sku', dataType: 'string', operator: 'eq', value: 'x' },
      { field: 'qty', dataType: 'numeric', operator: 'gt', value: 1 },
    ],
  },
}
// legacy:   (exists (select 1 from jsonb_array_elements(
//             case when jsonb_typeof("data" #> $1) = 'array' then "data" #> $1 else '[]'::jsonb end) as e1
//             where case when jsonb_typeof(e1.value) = 'object' then
//               (((e1.value #>> $2) = $3) and jsonb_typeof(e1.value #> $2) = 'string')
//               and (case when jsonb_typeof(e1.value #> $4) = 'number'
//                         then ((e1.value #>> $4)::numeric > $5) else false end)
//             else false end))
// jsonpath: strict $."items"[*] ? (@.type() == "object" && (@."sku" == $v0 && @."qty" > $v1))
```

### 群組邏輯（`and` / `or` / `nor` / `not`）

群組的 `logic` 與 `@orelvo/data-filter` 的 `LogicalOperator` 對齊：

| logic | 符合條件 | SQL |
|-------|---------|-----|
| `and` | 所有子條件皆符合 | `A and B` |
| `or` | 任一子條件符合 | `A or B` |
| `not` | NOT（所有子條件皆符合） | `not (A and B)` |
| `nor` | NOT（任一子條件符合） | `not (A or B)` |

`not` 包住單一陣列條件即可表達**「陣列不包含」**（∀ 語意），兩種方言行為一致：

```typescript
{
  logic: 'not',
  filters: [
    { field: 'tags', dataType: 'array', elementType: 'string', operator: 'eq', value: 'a' },
  ],
}
// legacy:   (not coalesce(((exists (select 1 from jsonb_array_elements(
//             case when jsonb_typeof("data" #> $1) = 'array' then "data" #> $1 else '[]'::jsonb end) as e1(v)
//             where (((e1.v #>> '{}') = $2) and jsonb_typeof(e1.v) = 'string')))), false))
// jsonpath: (not coalesce((jsonb_path_exists("data", $1::jsonpath, $2::jsonb, true)), false))
// 欄位缺失或非陣列值在兩種方言都視為「不包含」（符合條件）。
```

### 欄位路徑

`field` 就是**用點隔開的物件鍵**（`profile.vip`），沒有別的。legacy 方言、jsonpath 方言與
`@orelvo/data-filter` 的讀法相同：

- 數字段是鍵名，不是陣列索引：`tags.0` 不會讀進 `tags: ["a"]`，`tags.-1` 也不會從尾端數。
  要比對陣列裡的元素，請用 `dataType: 'array'` 或 `elemmatch`。
- 方括號與 `$` 只是鍵名裡的普通字元：`a[0]` 是名叫 `a[0]` 的鍵，`$a` 是名叫 `$a` 的鍵。
- 鍵名本身含點的，無法指到。
- 路徑不會穿過陣列：`items.sku` 不會去看 `items: [{ "sku": "x" }]` 裡面。
- 空路徑或空的段（`""`、`a..b`、`.a`、`a.`）會丟 `INVALID_FIELD`；`validateJsonbFilter` 回報為 `invalid`。

legacy 方言把路徑寫成 `data #>> '{a,b}'`。PostgreSQL 在這種寫法裡會把數字段當成陣列索引，
所以含數字段的路徑改寫成一串文字鍵（`data -> 'a' ->> '0'`），遇到陣列時結果是 `NULL`。
要替這種路徑建索引，請照這個運算式建。

### 儲存值的形狀

**JSON 型別不對的值，一律不符合。**兩種方言與 `@orelvo/data-filter` 都一樣：

- 單值條件（`string`、`numeric`、`boolean`、`date`）不會符合存成陣列或物件的值。`eq "7"` 不符合 `["7"]`。
- 陣列條件（`dataType: 'array'`）與 `elemmatch` 只符合存成陣列的值，不會符合單值、物件或 `null`。
  比對元素時不會往巢狀陣列裡看：`[["7"]]` 不算含有 `"7"`。
- `elemmatch` 只比對是物件的元素。`null`、單值、巢狀陣列永遠不算符合，
  就算裡面用的是 `neq` / `ineq` / `isnull` / `not` / `nor` 也一樣。陣列裡一個物件都沒有時，
  `not(elemmatch …)` 成立。（純量陣列條件看的本來就是單值元素，不受影響。）
- `neq`、`ineq`、`not`、`nor` 會符合這些資料（見下一節）。

### 缺值與儲存型別

`neq`、`ineq`、`not`、`nor` 共用一條規則：**正向條件不符合的 row，它們全部符合**，
包含欄位不存在或為 `null` 的 row。`not(eq)` 一定等於 `neq`。產生的 SQL 不受 NULL 影響
（`not coalesce(…, false)`），欄位不存在不會再讓整個條件變成 SQL `NULL` 而漏掉那筆 row。
`@orelvo/data-filter` 的結果相同。

| 儲存的值 | `eq 5` | `neq 5` | `gt 3` | `isnull` | `exists` |
|---|---|---|---|---|---|
| `5` | ✓ | | ✓ | | ✓ |
| `7` | | ✓ | ✓ | | ✓ |
| `"5"`（文字） | | ✓ | | | ✓ |
| `null` | | ✓ | | ✓ | ✓ |
| 鍵不存在 | | ✓ | | ✓ | |

- `numeric` 與 `boolean` 條件只比對存成 JSON 數字／布林的值。`"30"`、`"true"` 這類文字
  不會符合正向條件，也不會讓查詢失敗——legacy 方言轉型前會先檢查 `jsonb_typeof`。
  數字請存成數字。
- `string` 條件只比對存成 JSON 字串的值：存成數字的 `7` 不是文字 `"7"`。這裡不需要轉型，
  所以 legacy 方言是加上 `and jsonb_typeof(…) = 'string'`，建在 `#>>` 運算式上的索引仍然可用。
- 文字的 `gt` / `gte` / `lt` / `lte` / `range` 照字元編號（code point）排序（legacy 方言用
  `COLLATE "C"`）：`"B"` 在 `"a"` 前面，`"10"` 在 `"9"` 前面。不論資料庫的語系設定，
  PostgreSQL、JavaScript、Go 的順序都相同；照語言習慣的排序三邊做不到一致。
  固定寬度的代號與 ISO 日期用這個順序剛好正確。
- `exists` 用來分辨「鍵不存在」與「存了 `null`」；`isnull` 兩者都為 true。
  存成空陣列 `[]` 是有值，`isnull` 為 false。
- 條件的值也要是宣告的型別，否則 `buildJsonbQuery` 會丟 `INVALID_SCALAR_VALUE` /
  `INVALID_ARRAY_VALUE`：`string` 要字串，`numeric` 要有限的數字或 `bigint`（`"30"` 不行），
  `boolean` 要布林，`date` 要字串或有效的 `Date`。陣列元素、`terms` / `range` /
  `containsall` 的清單、`elemmatch` 裡的條件都一樣。
- 字串的值、鍵、欄位裡如果有 U+0000 或只有半個的代理字元（surrogate），建構時就會丟錯
  （欄位是 `INVALID_FIELD`）：PostgreSQL 存不了這種文字，查詢會失敗。
- 套件內附的 `contract/*.json` 是共用案例，兩種方言與 `@orelvo/data-filter` 都要通過。
  哪個引擎的答案還不一樣，案例會寫在 `expect.by`，並說明原因。

### 日期的值

預設的 `dateMode: 'cast'` 下，legacy 方言與 `buildJsonbOrderBy` 只有在值是 JSON 字串、
而且是下面兩種寫法之一時，才會轉成 `timestamptz`：

- 日期：`YYYY-MM-DD`
- 時間點：`YYYY-MM-DDTHH:MM:SS`，可加 `.` 與小數，最後是 `Z` 或 `±HH:MM`

這就是 `@orelvo/data-transform` 的 `toDateText` / `toDateTimeText` 寫出來的樣子。
其他的值——`"not a date"`、`""`、數字、布林、物件、陣列，或是別種寫法的時間（例如
`2026-01-15 08:00:00`，或沒寫時區）——不會符合日期條件，會符合 `neq` / `not`，
排序時當成 `NULL`，也不會讓查詢失敗。`elementType: 'date'` 的陣列元素也是同樣的規則。

**只有日期的值一律當成 UTC 午夜**，存的值與條件的值都一樣：`2026-01-15` 就是
`2026-01-15T00:00:00Z`。連線的 `TimeZone` 設定不會改變哪些資料符合、也不會改變排序，
`@orelvo/data-filter` 的讀法也相同。有時間的值自己帶著時區偏移。要查「當地的某一天」，
請把那一天的頭尾用帶時區的時間傳進來（`@orelvo/data-transform` 的 `dayRange` 會算）。

下面這些存法，原本單純的 `::timestamptz` 轉型讀得懂，現在這條規則不收（不再符合，排序時當成 `NULL`）：

| 存的文字 | 例子 | 通常怎麼來的 |
| --- | --- | --- |
| 用空格而不是 `T` | `2026-01-15 13:30:00+05:30` | `timestamptz::text`、`now()::text` |
| 沒寫時區 | `2026-01-15T08:00:00` | `to_jsonb(timestamp)`、當地時間 |
| 時區沒有冒號，或只寫小時 | `…+0800`、`…+08` | 其他語言的格式化函式 |
| 沒寫秒 | `2026-01-15T08:00Z` | |
| 小寫的 `t` / `z` | `2026-01-15t08:00:00z` | |
| 前後有空白 | `" 2026-01-15 "` | |
| 五位數的年份、`infinity`、`BC` 的日期 | `12026-01-15T08:00:00Z` | |

`to_jsonb(timestamptz)` 寫出來的（`2026-01-15T08:00:00+00:00`，有沒有小數都可以）、
`to_jsonb(date)` 寫出來的（`2026-01-15`），以及 `Date#toISOString()` 的結果，仍然符合。
如果你的資料是表裡的任何一種存法，升級前請先改寫，否則那些資料會從日期查詢的結果裡消失。

日期與時間必須真的存在。下面這些也不算日期：不會符合、排序時當成 `NULL`，也不會讓查詢失敗：

| 存的文字 | 例子 |
| --- | --- |
| 那個月沒有的日子 | `2026-02-30`、`2026-04-31`、`2026-02-29`（2026 不是閏年） |
| 月份 `00` 或超過 `12`、日 `00`、年 `0000` | `2026-13-01`、`0000-01-01` |
| 小時超過 `23`，分或秒超過 `59` | `2026-01-15T24:00:00Z`、`2026-01-15T23:59:60Z` |
| 時區偏移超過 `±15:59` | `2026-01-15T08:00:00+16:00` |
| 小數秒超過 9 位 | `2026-01-15T08:00:00.1234567890Z` |

所以不管存了什麼，日期條件與日期排序都不會報錯，兩種方言都一樣。這一點已經在
PostgreSQL 11、16、17、18 上對著實際的轉型測過：0001–9999 年的每一天，以及每一個時、分、秒與時區偏移。

條件自己的值也是同樣的規則，兩種方言都一樣：`date` 的值要是有效的 `Date`，或是上面兩種寫法
之一的字串。其他的值（`"garbage"`、`""`、沒寫時區的時間）在建構查詢時就會丟
`INVALID_SCALAR_VALUE` / `INVALID_ARRAY_VALUE`。`dateMode: 'isoText'` 的值必須是兩種固定寬度寫法之一的字串
（見[日期當成 ISO 文字](#日期以-iso-文字比較)），`Date` 不收。`validateJsonbFilter` 檢查的是同一件事；如果你用 `isoText`
建構，也要傳 `dateMode: 'isoText'` 給它。不是真實日期的值（例如 `2026-02-30`）一樣會被拒絕。

### 語意注意事項

- 進入 `::jsonb` 參數的陣列／物件值會由建構器自動 `JSON.stringify`；照常傳入
  一般 JS 值即可。
- 當儲存的值**不是**陣列時，陣列條件不符合，兩種方言都一樣（見[儲存值的形狀](#儲存值的形狀)）。
- `date` 元素不支援 `containsall`：jsonb 包含比較的是 ISO 文字而非時間值。
- 以 `Z` 結尾的儲存時間（`Date#toISOString()` 的寫法）會符合 `date` 條件，兩種方言、所有支援的 PostgreSQL 版本都一樣。

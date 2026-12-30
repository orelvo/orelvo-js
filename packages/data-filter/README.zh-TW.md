# @orelvo/data-filter

具備計算型 `=` 運算式槽位的記憶體資料過濾工具，支援別名替換與欄位映射。

## 安裝

```bash
npm install @orelvo/data-filter
```

## 使用方式

### 過濾比對

#### `matchQuery(data, filterQuery)`

檢查單一資料物件是否符合過濾條件。回傳 `boolean`。

```typescript
import { matchQuery, type FilterMatchQuery } from '@orelvo/data-filter';

const filter: FilterMatchQuery = {
  logic: 'and',
  filters: [
    { field: 'name', dataType: 'string', operator: 'eq', value: 'Alice' },
    { field: 'age', dataType: 'numeric', operator: 'gte', value: 18 },
  ],
};

matchQuery({ name: 'Alice', age: 25 }, filter); // true
```

#### `matchQueryArray(data, filters)`

用多個過濾條件篩選物件陣列。

```typescript
import { matchQueryArray } from '@orelvo/data-filter';

const results = matchQueryArray(items, [filter]);
```

### 過濾與映射

#### `matchAndMap(data, mappings, extraData, dataKey)`

過濾資料同時進行欄位映射。支援 `${field.path}`（或 `$field.path`）格式的動態欄位解析，會對照來源資料解析。在 filter 裡，佔位符換進來的一律只是資料：開頭是 `=` 的 `value` 會當文字比對，`value` 以外的佔位符必須換成純文字，否則會丟錯。要自己解析 filter 時用 `aliasFilter(filter, source)`，不要用沒有這層保證的 `aliasData`。

```typescript
import { matchAndMap } from '@orelvo/data-filter';

const results = matchAndMap<T>(
  items,
  [{ filter, mappings }],
  extraData,
  'data'
);
```

filter 與 mappings 是範本：要寫在可信的設定裡，不能來自使用者輸入。裡面每個 `${path}` 或 `$path` 都會對照來源資料列與 `extraData` 解析；能自己填 filter 值的使用者，只要填 `${data.dept}`，就能把 `dept eq <輸入>` 變成 `dept eq dept`，比中每一列，也能讀到 `extraData` 的任何欄位。沒有跳脫語法（`\$x` 和 `$$x` 一樣會被解析）：使用者提供的值要擋掉 `$`，或那些條件不要走別名解析。

佔位符會換掉整個字串，不只它自己那一段：`'price: $amount'` 會整串變成 `amount` 的值。

### 路徑解析

#### `resolvePath(data, path, options)`

解析欄位路徑。路徑就是**用點隔開的物件鍵**(`a.b.c`),跟 SQL 引擎同一套寫法,沒有別的:

- 數字段是鍵名,不是陣列索引:`tags.0` 不會讀進 `tags: ["a"]`。`tags[0]` 也不會,
  方括號只是鍵名裡的普通字元。
- 鍵名本身含點的,無法指到:`a.b` 一律是鍵 `a` 裡面的鍵 `b`。
- 鍵名可以用 `$` 開頭(`$a`)。
- 只讀物件自己的鍵:`name.length` 視為不存在。
- 空路徑或空的段(`""`、`a..b`、`.a`、`a.`)會丟錯。

`*`、`?`、逗號、冒號也都沒有特殊意義:`users[*].name` 是鍵 `users[*]` 裡面的鍵 `name`。
沒有 wildcard 路徑這種東西;要比對陣列裡的元素,請用 `dataType: 'array'`／`elemmatch`,或 `=` 運算式。

```typescript
import { resolvePath } from '@orelvo/data-filter';

resolvePath(data, 'a.b.c');
resolvePath(data, 'users[0].name');
resolvePath(data, 'user.missing', { fallbackOnEmpty: false }); // null instead of undefined
```

### 運算子

| 分類 | 運算子 |
|------|--------|
| 預設 | `eq`, `neq`, `isnull`, `isnotnull` |
| 文字 | `contains`, `startswith`, `endswith`, `terms` |
| 文字(不分大小寫) | `icontains`, `istartswith`, `iendswith`, `ieq`, `ineq` |
| 數值 | `gt`, `gte`, `lt`, `lte`, `range`, `terms` |
| 日期 | `gt`, `gte`, `lt`, `lte`, `range`, `terms` |
| 布林 | `eq`, `neq`, `isnull`, `isnotnull` |

`i*` 文字運算子是對應基礎運算子的不分大小寫版本(比對前兩側都轉小寫),與 SQL、JSONB
引擎所提供的 `contains`／`startswith`／`endswith`／`eq`／`neq` 詞彙一致,讓過濾樹能跨引擎沿用。

**邏輯運算子**：`and`, `or`, `nor`, `not`

### 型別轉換

條件看的是值實際存成什麼型別,跟 SQL 引擎相同,所以記憶體引擎的結果和 SQL 引擎一致:

| dataType | 規則 | 範例 |
|----------|------|------|
| `string` | 只比對存成字串的值。存成數字或布林的值一律不符合,也不拋錯。`gt` / `lt` / `range` 照字元編號排序 | `{ n: 1 }` `eq "1"` → false,`neq "1"` → true |
| `numeric` | 只比對存成數字的值。文字、布林等其他型別一律不符合,也不拋錯 | `amount: "30"` 配 `lt 100` → false,配 `neq 100` → true |
| `boolean` | 只比對存成 `true` / `false` 的值。`"true"`、`1`、`"yes"` 一律不符合,也不拋錯 | `ok: "true"` 配 `eq true` → false,配 `neq true` → true |
| `date` | 只比對寫法像日期的字串:`YYYY-MM-DD`,或 `YYYY-MM-DDTHH:MM:SS`,可帶小數秒,結尾是 `Z` 或 `±HH:MM`。只有日期的值當成 UTC 午夜。數字、布林、沒寫時區的時間、其他文字(`"Jan 15 2026"`、`"2026/01/15"`)一律不符合,也不拋錯。記憶體裡的 `Date` 物件照它代表的時刻比 | `d: 20260115` 配 `gte "2026-01-01"` → false,配 `neq "2026-01-15"` → true |

- `neq` 永遠是 `eq` 的相反。
- 存成陣列或物件的值,不是字串、數字、布林,也不是日期。單值條件不會往裡面看:
  `dataType: 'string'` 配 `tags: ["a", "b"]`,`eq "a"`、`contains "a"`、`terms` 等所有運算子
  都是 false,`neq "a"` 是 true。要比對陣列裡的元素,請用 `dataType: 'array'`。
- 數字請存成數字。數值欄位裡的 `"30"` 不會出現在 `gt` / `lt` / `eq` 的結果裡,也不會報錯,
  所以要在寫入時轉型(見 `@orelvo/data-transform`)。
- 日期比到微秒,跟 PostgreSQL 一樣:小數秒的第 7 到第 9 位會四捨五入到最接近的微秒
  (`…00.9999999Z` 就是下一秒),存的值與條件的值都一樣。
- `date` 條件的值可以是上表寫法的字串、有效的 `Date`,或一個有限的數字(1970 年起算的毫秒數,
  也就是 `Date.now()`、`getTime()` 的結果)。其他字串(`"garbage"`、`"2026/01/15"`、沒寫時區的時間)會拋錯。
  `@orelvo/jsonb-query` 收字串與 `Date`,不收數字:SQL 用不到 JS 的時間戳,記憶體引擎用得到。
  只有條件的值可以是數字;存成數字的值不算日期。
- 日期的比較(`eq`、`neq`、`gt`…)只收一個值;`range` 與 `terms` 才收清單。日期陣列沒有 `containsall`。
- 數值條件的值必須是有限的數字;超過 2^53 的整數要用 `bigint`(`1e308` 會拋錯),跟 `@orelvo/jsonb-query` 一樣。
- `validateCondition` / `validateMatchQuery` 會回報引擎會拋錯的每一個條件值(代碼 `invalidValue`),
  所以驗證通過的條件,之後不會因為值而拋錯。
- 條件的值本身仍會轉型:數值條件給 `value: "100"` 可以用;給的不是數字(`""`、`"abc"`)會拋錯。
- `isnull` / `isnotnull` 不看型別。存成空陣列 `[]` 是有值,不是 null:`isnull` 為 false。
- `range` 的兩個值照給的順序用,跟 SQL 的 `BETWEEN` 一樣:`range [40, 1]` 什麼都不符合。
- 數值條件的值可以給 `bigint`,會照實際大小比較。
- 物件的 `eq` / `neq` / `contains` 一定要給一個物件當值,沒給會拋錯。
- 欄位不存在或為 `null` 時:`eq` 為 false,`neq` 為 true。`not` 與 `nor` 照同一條規則,
  所以 `not(eq)` 一定等於 `neq`。
- `exists` 在鍵存在時為 true,值是 `null` 也算;`isnull` 則是鍵不存在或值為 `null` 都為 true。
- 不做四捨五入:`0.1 + 0.2` `eq 0.3` 為 false,跟 SQL 一樣。

### 條件詞彙——求值前先驗證

條件的**形狀**完全合法,卻寫了引擎不認得的 `dataType` 或 `operator`,是兩回事。後者引擎
會丟例外——對「編輯時驗證、之後才求值」的消費端來說,那是執行期的 500,而不是存檔當下
的 400:

```typescript
matchQuery(data, { logic: 'and', filters: [
  { field: 'x', dataType: 'wat', operator: 'eq', value: 1 },
]});
// Error: [data-filter] unsupported dataType 'wat'
```

引擎派送時依據的詞彙表已對外開放,消費端可直接拿引擎那份來驗,不必自己抄一份、然後
慢慢走鐘:

```typescript
import { validateCondition, validateMatchQuery, supportedOperators } from '@orelvo/data-filter';

validateCondition({ field: 'x', dataType: 'wat', operator: 'eq', value: 1 });
// { ok: false, issues: [{ code: 'unsupportedDataType',
//                         message: "[data-filter] unsupported dataType 'wat'", path: '' }] }

validateMatchQuery(tree);          // 會走進巢狀群組與 elemmatch 子群組
supportedOperators('array', 'string');  // readonly ['eq', 'contains', …] — 可直接餵給選單
```

| 匯出 | 說明 |
|------|------|
| `validateCondition(condition)` | 單一葉節點:`{ ok: true }` 或 `{ ok: false, issues }`;會下探 `elemmatch` 子群組。 |
| `validateMatchQuery(query)` | 整棵 `FilterMatchQuery`:走訪巢狀群組,並檢查每個群組的 `logic`。每個 issue 都帶 `path`(`filters[1].filters[0]`)。 |
| `supportedOperators(dataType, elementType?)` | 該型別組合下引擎接受的運算子;型別組合本身不可求值時回 `undefined`。 |
| `MATCH_QUERY_DATA_TYPES` | 葉節點可宣告的所有 `dataType`——`string`、`numeric`、`date`、`boolean`、`object`、`array`。 |
| `MATCH_QUERY_ELEMENT_TYPES` | `array` 葉節點可宣告的所有 `elementType`(多一個 `object`)。 |
| `LOGICAL_OPERATORS` | `and`、`or`、`nor`、`not`。 |
| `OPERATORS_BY_DATA_TYPE`、`ARRAY_OPERATORS_BY_ELEMENT`、`STRING_OPERATORS` … | 比對類別丟給 `assertOperator` 的原始允許清單。 |
| `assertOperator(dataType, operator, allowed)` | 比對類別自己用的那個會丟例外的檢查。 |

這些就是比對類別實際拿來斷言的**同一批**陣列,而 `MATCH_QUERY_DATA_TYPES` 是
`createMatchQuery` 派送前把關的那份——所以詞彙表不可能說 OK、引擎卻拒收。清單本身是
以 `MatchQueryMetadata` 定型的 presence map 取 `Object.keys` 而來,union(以及因此
`never` 窮盡的派送 switch)新增一個 dataType 時,沒補進來就編不過。

範圍:**只驗詞彙**。不驗樹的形狀(那是
[`@orelvo/filter-builder`](../filter-builder) 的 `parseFilterGroup`),也不驗 `value`
與運算子的搭配(`range` 需要剛好兩個值,仍是執行期例外)。只有一種值會驗:物件的
`eq` / `neq` / `contains` 沒給物件當值時,會回報 `invalidValue`,因為執行時會拋錯。

> `MatchQueryDataType` **不是**這份清單,它是較窄的純量/元素詞彙
> (`string | numeric | boolean | date`),也就是 `array` 條件的 `elementType` 可用值。
> 葉節點層級的集合叫 `MatchQueryConditionDataType`(= `MatchQueryMetadata['dataType']`)。

### 比對類別

各資料型別底層的比對類別：

- `TextMatch` — 文字比對運算子
- `NumericMatch` — 數值比對運算子
- `BooleanMatch` — 布林比對運算子
- `DateMatch` — 日期範圍運算子

### Collection dataType — object / array / elemmatch

```typescript
// object: whole-value match
matchQuery(data, wrap({ field: 'profile', dataType: 'object', operator: 'contains', value: { vip: true } }));

// array of scalars: element ops are ∃ ("some element matches"); containsall is ∀-membership
matchQuery(data, wrap({ field: 'tags', dataType: 'array', elementType: 'string', operator: 'contains', value: 'x' }));
matchQuery(data, wrap({ field: 'tags', dataType: 'array', elementType: 'string', operator: 'containsall', value: ['a', 'b'] }));

// arrays of objects: elemmatch — the SAME element must satisfy all sub-conditions
// 只比對是物件的元素:null、單值、巢狀陣列永遠不算符合,就算裡面用 neq / isnull / not
// 也一樣(`items` 裡混進一個 null,不會讓 `status neq "done"` 成立)。記憶體裡的 Date
// 也不算物件(存起來就是字串);其他物件照它自己的鍵來讀。
// 陣列裡一個物件都沒有時,not(elemmatch) 成立。
matchQuery(data, wrap({
  field: 'items', dataType: 'array', elementType: 'object', operator: 'elemmatch',
  filters: { logic: 'and', filters: [
    { field: 'sku', dataType: 'string', operator: 'eq', value: 'A' },
    { field: 'qty', dataType: 'numeric', operator: 'gt', value: 1 },
  ] },
}));
```

#### `array` 成員 vs 子字串——選對運算子

`array` dataType 請依語意選運算子——**`contains` 是子字串,不是成員判定**:

| 運算子 | 意義 | 語意 |
|--------|------|------|
| `eq` | 單一成員 | `∃` 某元素**完全等於**該值 |
| `terms` | 任一成員 | `∃` 某元素完全等於**任一個**值(跨引擎可攜) |
| `containsall` | 全部成員 | **每個**值都有一個完全相等的元素 |
| `contains` | 逐元素子字串(**非**成員) | `∃` 某元素以**子字串**包含該值 |

所以 `contains 'manager'` 會命中 `'skip_manager'` 角色(子字串),而 `terms 'manager'`／
`eq 'manager'` 不會(精確成員)。成員判定請用 `terms`(任一)或 `containsall`(全部);
`contains` 只保留給真正的子字串搜尋。`terms` 是能跨 SQL、JSONB 引擎沿用的成員運算子。

`array` 的 `neq` 已排除(「不含」用 `not` + `eq`)。`field` 沒有 wildcard 寫法:
`users[*].x` 只是普通的鍵名。請用 `elemmatch`／`array` 組合,或 `=` 運算式。

#### 何時用 collection dataType

| 需求 | 用 |
|------|-----|
| 簡潔的「某元素/列鬆散符合」 | `dataType:'array'`(對元素 ∃),或 `=` 運算式 |
| 明確、無歧義的陣列成員判斷 | `dataType:'array'` |
| 整個物件比對 / 包含 | `dataType:'object'` |
| 「同一元素滿足多條件」 | `elemmatch` |
| 巢狀集合(某 user 的 tags 含 x) | `elemmatch` + `array` 組合 |

### 計算型 `=` 運算式槽位(async)

條件的 `field`／`value`——或 `matchAndMap` 映射的 `value`——以 `=` 開頭即為計算型
[JSONata](https://jsonata.org) 運算式,由 [`@orelvo/data-expr`](../data-expr) 驅動(安全:
無 `eval`;DoS 護欄預設開啟)。運算式必須使用 **async** API;sync API 遇 `=` 槽位會丟錯。

```typescript
import { compileMatchQuery, matchQueryAsync, matchAndMapAsync } from '@orelvo/data-filter';

// compile once, run per row
const matches = compileMatchQuery({
  logic: 'and',
  filters: [{ field: '=$sum(items.amount)', dataType: 'numeric', operator: 'gt', value: 1000 }],
});
await matches(order);

// count-where on the value side
await matchQueryAsync(order, {
  logic: 'and',
  filters: [{ field: 'paidTarget', dataType: 'numeric', operator: 'eq', value: "=$count(items[status='paid'])" }],
});

// computed mapping values (replaces per-op mapping types like "times")
await matchAndMapAsync(rows, [{
  filter,
  mappings: [{ key: 'bonus', type: 'value', value: '=500 * data.qty' }],
}]);
```

說明:`=` 運算式內請用 JSONata 路徑(不用 `${}` 別名);結果為 `undefined` 視為不匹配
(可透過 options 傳入 `onUndefined`／`strict` 來觀察或丟錯);`elemmatch` 子條件內不支援
`=`;字面值若必須以 `=` 開頭,可寫成 `"='=foo'"`。JSONPath → JSONata 對照表見
`@orelvo/data-expr` README。

## 型別

```typescript
type FilterMatchQuery = {
  logic: 'and' | 'or' | 'nor' | 'not';
  filters: (MatchQueryMetadata | FilterMatchQuery)[];
};

// 以 dataType 區分的 discriminated union,一個 dataType 一個變體——用錯運算子會編譯失敗。
// `MATCH_QUERY_DATA_TYPES` 就是下面這些判別值的執行期清單。
type MatchQueryMetadata =
  | StringCondition   // dataType: 'string'
  | NumericCondition  // dataType: 'numeric'
  | DateCondition     // dataType: 'date'
  | BooleanCondition  // dataType: 'boolean'
  | ObjectCondition   // dataType: 'object'
  | StringArrayCondition | NumericArrayCondition | DateArrayCondition | BooleanArrayCondition
  | ElemMatchCondition;  // dataType: 'array', elementType: 'object'

// 純量/元素詞彙——即 `array` 條件的 `elementType`。
// 這不是葉節點層級的 dataType 集合,那個叫 `MatchQueryConditionDataType`。
type MatchQueryDataType = 'string' | 'numeric' | 'boolean' | 'date';
```

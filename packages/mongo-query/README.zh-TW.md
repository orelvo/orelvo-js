# @orelvo/mongo-query

MongoDB 查詢建構器，從結構化的過濾條件產生 MongoDB 查詢文件。

## 安裝

```bash
npm install @orelvo/mongo-query
```

## 使用方式

### `toQuery(field, type, condition, value, options?)`

為單一欄位條件產生 MongoDB 查詢。

```typescript
import { toQuery } from '@orelvo/mongo-query';

toQuery('name', 'string', 'eq', 'Alice');
// { name: { '$eq': 'Alice' } }

toQuery('age', 'number', 'gte', 18);
// { age: { '$gte': 18 } }

toQuery('tags', 'string', 'terms', ['admin', 'active']);
// { tags: { '$in': ['admin', 'active'] } }
```

條件：`'eq' | 'neq' | 'nin' | 'terms' | 'term' | 'gt' | 'gte' | 'lt' | 'lte' | 'range' | 'regex'`

### `genFilterQuery(filterMetadata, options?)`

從過濾條件樹建立巢狀 MongoDB 查詢。

```typescript
import { genFilterQuery } from '@orelvo/mongo-query';

const result = genFilterQuery({
  logic: 'and',
  filters: [
    { field: 'name', condition: 'eq', dataType: 'string', value: 'test' },
    {
      logic: 'or',
      filters: [
        { field: 'age', condition: 'gt', dataType: 'number', value: 18 },
        { field: 'address', condition: 'eq', dataType: 'string', value: null },
      ],
    },
  ],
});
// { '$and': [ { name: { '$eq': 'test' } }, { '$or': [ { age: { '$gt': 18 } }, { address: { '$eq': null } } ] } ] }
```

### 不合法的輸入與限制

兩個函式遇到下列輸入會丟出 `MongoQueryError`，不會產生意思不同的查詢：

- `logic` 不是小寫的 `and`、`or`、`nor`；節點既不是群組也不是條件，或兩者都是
- 不認得的 `condition` 或 `dataType`，或值無法轉成 `dataType`
- 欄位名稱是空字串、以 `$` 開頭，或是 `__proto__`
- 沒有給值，或值的個數不對：`range` 要兩個；`terms`、`term`、`nin` 不限個數；其餘都是一個
- `gt`、`gte`、`lt`、`lte`、`range` 的值是 `null`（`eq` 與 `neq` 可以）
- `regex` 不是字串或 `RegExp`、無法編譯，或超過 1000 個字元

空群組會編成它的布林單位元，與其他查詢套件一致：`and`／`nor` 符合所有文件，`or` 一筆都不符合。如果空的條件不該回傳全部資料，請在編譯前先檢查。

條件來自外部時，請傳入你要支援的條件：

```typescript
genFilterQuery(filter, { allowedConditions: ['eq', 'terms', 'range'], maxPatternLength: 100 });
```

`maxPatternLength` 限制的是 `regex` 的長度，不是成本：`^(a+)+$` 這種很短的寫法仍可能很慢，公開的端點請不要開放 `regex`。套件也不知道你的資料結構：呼叫端能不能查某個 `field`，請自行檢查。

### 查詢類別

內建的查詢類別，用於常見操作：

- `EqQuery`、`NeQuery`、`NinQuery`、`TermsQuery` — 相等與成員比對
- `GTQuery`、`GTEQuery`、`LTQuery`、`LTEQuery`、`RangeQuery` — 範圍比較
- `RegexQuery` — 正規表示式比對
- `LogicalQuery` — `$and`、`$or`、`$nor` 組合

## 型別

```typescript
interface MgoFieldCondition {
  field: string;
  condition: MgoConditionType;
  dataType: MgoDataType;
  value: ValueType | ValueType[];
}

interface MgoFilterMetadata {
  logic: 'and' | 'or' | 'nor';
  filters: Array<MgoFieldCondition | MgoFilterMetadata>;
}
```

# @orelvo/data-transform

資料型別轉換工具，用於在字串、數值、布林、日期之間進行轉換。

## 安裝

```bash
npm install @orelvo/data-transform
```

## 使用方式

### `typeTransfer(value, type)`

將數值轉換為指定的資料型別。

```typescript
import { typeTransfer } from '@orelvo/data-transform';

typeTransfer('42', 'number');       // 42
typeTransfer('true', 'boolean');    // true
typeTransfer('2024-01-01', 'date'); // Date 物件
typeTransfer('hello', 'string');    // 'hello'
```

`null` 與 `undefined` 維持原樣。轉不了的值會丟出錯誤：`''` 與 `'abc'` 不是數字、`'1.5'` 不是整數、`true` 不是日期。

支援型別：`'string' | 'number' | 'integer' | 'boolean' | 'date' | 'any'`

### `jsonbTransfer(value, type)`

為 PostgreSQL JSONB 查詢情境轉換數值。支援 16 種型別變體，涵蓋一般、物件、陣列形式。

```typescript
import { jsonbTransfer } from '@orelvo/data-transform';

jsonbTransfer('42', 'numeric');         // 42
jsonbTransfer('2024-01-01', 'date');    // '2024-01-01T00:00:00...'
jsonbTransfer('true', 'boolean');       // true
jsonbTransfer('42', 'arrayNumeric');    // 42
```

支援型別：`'string' | 'numeric' | 'date' | 'boolean'` 及其 `object*` / `array*` / `arrayObject*` 變體。

### `toBoolean(value)`

從字串解析布林值，或直接透過已存在的布林值。

```typescript
import { toBoolean } from '@orelvo/data-transform';

toBoolean('true');    // true
toBoolean('false');   // false
toBoolean(true);      // true
toBoolean('No');      // false
toBoolean('maybe');   // throws
```

### `toDateString(value)`

將日期字串或時間戳轉換為 ISO 格式字串。

```typescript
import { toDateString } from '@orelvo/data-transform';

toDateString('2024-01-15');      // '2024-01-15T00:00:00.000Z'
toDateString(1705276800000);     // '2024-01-15T00:00:00.000Z'
```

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

`toDateString` 走的是 `new Date()`，它很寬鬆：沒帶時區的日期會照機器的時區解讀，
`2026-02-30` 會變成 3 月 2 日。要儲存、要比較的值請用下面嚴格的函式。

### `toDateText(text)` / `toDateTimeText(value)`

日期與時間點的儲存寫法。不符合就丟錯。

```typescript
import { toDateText, toDateTimeText } from '@orelvo/data-transform';

toDateText('2026-12-24');                          // '2026-12-24'（檢查後原樣回傳）
toDateText('2026-02-30');                          // 丟錯：沒有這一天

toDateTimeText('2026-12-24T08:00:00+08:00');       // '2026-12-24T00:00:00.000Z'
toDateTimeText('2026-12-24T00:00:00.1239Z');       // '2026-12-24T00:00:00.123Z'（截掉，不進位）
toDateTimeText(new Date());                        // 同樣是 24 字的 UTC 文字
toDateTimeText('2026-12-24');                      // 丟錯：日期不是時間點
toDateTimeText('2026-12-24T08:00:00');             // 丟錯：沒有時區
toDateTimeText('2026-12-24T08:00:00+16:00');       // 拋錯：時區偏移最多到 ±15:59
toDateTimeText('2026-12-24T00:00:00.1234567890Z'); // 拋錯：小數最多 9 位
```

| 種類 | 存成 | 長度 |
|---|---|---|
| 日期 | `YYYY-MM-DD` | 10 |
| 時間點 | `YYYY-MM-DDTHH:mm:ss.sssZ`，一律 UTC | 24 |

長度固定、時區一律 UTC，所以不管哪種語言或資料庫，文字順序都等於時間順序。
日期沒有時區：全程當文字處理，不要經過 `Date`。規則由套件內附的
`contract/date-values.json`（62 個案例）釘住，其他語言的伺服器也跑同一份。

### `dayRange(from, timeZone, to?)`

把某個時區的一天換成兩個時間點，用來查存時間點的欄位。
含 `start`、不含 `end`：查詢用 `gte start` 加 `lt end`。

```typescript
import { dayRange } from '@orelvo/data-transform';

dayRange('2026-12-18', 'Asia/Taipei');
// { start: '2026-12-17T16:00:00.000Z', end: '2026-12-18T16:00:00.000Z' }

dayRange('2026-12-01', 'Asia/Taipei', '2026-12-31');   // 整個月
```

- 時區用 IANA 名稱，而且一定要給：沒給或給空字串會丟錯。一天只有 23 或 25 小時的日子有處理。
- 少數時區在跨過換日線時跳過了一整天（`Pacific/Apia` 沒有 2011-12-30）。
  前一天的結束就是下一個存在的日子的開始；直接查被跳過的那一天會丟錯。
- 結果要落在西元 0001 到 9999 年之間，所以 `9999-12-31` 會丟錯。
- 不要拿來查只存日期的欄位；那種欄位直接用日期文字比。
- 時區規則來自執行環境（`Intl`），剛改過規則的時區在舊的執行環境可能算出不同結果。

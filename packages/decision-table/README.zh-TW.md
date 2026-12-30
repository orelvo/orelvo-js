# @orelvo/decision-table

以 @orelvo 既有套件組合出的 DMN 風格決策表:每列規則的條件是
[`@orelvo/filter-builder`](../filter-builder) 條件樹(任意巢狀 and/or/nor/not + elemmatch),
輸出為常值或 [`@orelvo/data-expr`](../data-expr) 的 `"="` 表達式(對 context 運算),
支援 `first` / `collect` 兩種 hit policy 與可選的 `defaultOutputs`。

## 安裝

```bash
npm install @orelvo/decision-table
```

## 用法

```ts
import { evaluateTable, type DecisionTable } from '@orelvo/decision-table';

const table: DecisionTable = {
  version: 1,
  outputs: [{ key: 'approver' }],
  hitPolicy: 'first',
  rules: [
    {
      id: 'big',
      // filter-builder 條件樹：amount > 100000
      when: {
        id: 'root',
        kind: 'group',
        logic: 'and',
        children: [
          {
            id: 'c1',
            kind: 'condition',
            field: 'amount',
            dataType: 'numeric',
            operator: 'gt',
            value: 100000,
          },
        ],
      },
      outputs: { approver: 'CFO' },
    },
  ],
  defaultOutputs: { approver: 'Direct Manager' },
};

const result = await evaluateTable(table, { amount: 200000 });
// result.outputs → { approver: 'CFO' };result.matched → ['big']
```

- **async**(data-expr / JSONata 本質)。
- 條件用了 data-filter 無法在記憶體評估的運算子時,該列**絕不靜默視為不命中** ——
  會跳過並記入 `result.ruleErrors`(`{ strict: true }` 時直接 throw)。
- `when` **無效**的規則是規則錯誤(`kind: "invalid"`),絕不當作「不命中」,也絕不當作
  「全部命中」:引擎評估時 throw(例如 `array` 條件缺 `elementType`、條件值是 `"="`
  表達式)、群組為空、或條件缺 `field` / `operator`。`elemmatch` 內層群組不論多深都做
  同樣檢查,並一併檢查條件值;物件陣列只能用 `elemmatch`。兩種 hit policy 都會在該列**中止**
  評估 —— 不往後找、不套用 `defaultOutputs`;`matched` 為 `[]`,`outputs` 為 `null`
  (`first`)/ `[]`(`collect`)—— 因為壞掉的規則本來可能命中而改變結果。`first` 下
  排在它之前的命中照常生效。`{ strict: true }` 時直接 throw。
- `decisionTableSchema` / `parseTable` 在解析時即拒絕空的或不完整的 `when`,包含 `elemmatch` 的內層群組。沒有
  「永遠命中」的規則:兜底請用 **`defaultOutputs`** 表達。
- `"="` 輸出運算失敗,或結果是**空的**(路徑打錯、篩選沒有命中),都是規則錯誤
  (`kind: "expression"`):該輸出為 `undefined`,問題記入 `result.ruleErrors`,
  `{ strict: true }` 時直接 throw。`null`、`false`、`0`、`""` 是正常的值。值可能不存在時
  請寫明:`"= $exists(user.nick) ? user.nick : null"`。
- 表巢狀(表呼叫表)刻意不做:決策鏈交給編排層(例如 flow 串兩個 decision-table 節點)。

## 安全性

請把決策表當成由可信任的人撰寫的設定。`"="` 輸出不能執行 JavaScript,也只看得到你傳入的
context,但它能讓程序忙到停不下來:表達式的 1000 ms 上限只在求值步驟之間檢查,**無法中斷單一次
正規表示式比對或內建函式呼叫**。`$match(s, /^(a+)+$/)` 遇到約 30 個字元就會卡住數秒。

如果表是由不信任的人撰寫,兩件事都要做:

- 傳入線性時間的引擎,輸出裡的每個正規表示式都會改用它:
  `evaluateTable(table, context, { regexEngine: RE2 })`(條件不會執行正規表示式);
- 在可以終止的 worker thread 或獨立程序中評估,因為 `regexEngine` 管不到緩慢的內建函式呼叫。

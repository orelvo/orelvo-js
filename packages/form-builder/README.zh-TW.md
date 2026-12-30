# @orelvo/form-builder

> English → [README.md](./README.md)

不綁框架的**設定驅動表單模型**:用一份 `FormConfig`(一組有型別的欄位描述)宣告表單,`configToZod` 會推導出
對應的 Zod v4 驗證 schema,包含必填與選填、選項限制與型別轉換,可以直接接任何表單函式庫
(`react-hook-form`、單純的 `safeParse` 等)。

本套件不含 UI。現成的 React 編輯器見 [`@orelvo/form-builder-ui`](../form-builder-ui)。

---

## 安裝

```bash
npm i @orelvo/form-builder
```

---

## 使用

```ts
import { configToZod } from '@orelvo/form-builder';
import type { FormConfig } from '@orelvo/form-builder';

const config: FormConfig = {
  version: 1,
  fields: [
    { key: 'name',  label: 'Name',  component: 'Input',    dataType: 'string',  required: true },
    { key: 'age',   label: 'Age',   component: 'Input',    dataType: 'numeric' },
    { key: 'agree', label: 'Agree', component: 'Checkbox', dataType: 'boolean', required: true },
    {
      key: 'role', label: 'Role', component: 'Select', dataType: 'string',
      options: [{ label: 'Admin', value: 'admin' }, { label: 'User', value: 'user' }],
    },
  ],
};

const schema = configToZod(config);

// 成功:數字字串會轉成數字
schema.parse({ name: 'Ada', age: '30', agree: true, role: 'admin' });
// => { name: 'Ada', age: 30, agree: true, role: 'admin' }

// 選填的數字留空 → undefined(不是 0)
schema.safeParse({ name: 'Ada', age: '', agree: true, role: 'user' });
// => { success: true, data: { name: 'Ada', age: undefined, agree: true, role: 'user' } }

// 必填欄位留空 → 失敗
schema.safeParse({ name: '', agree: true, role: 'user' });
// => { success: false, error: ZodError }
```

### 欄位元件

值的型別由元件決定,型別再決定套用哪些 `validation` 規則。`dataType` 只對 `Input` 這類本身不固定型別的元件
有作用;兩者不一致時(例如 `Switch` 配 `dataType: 'string'`)以元件為準。

| `component` | 值 | 會套用的 `validation` 規則 |
|---|---|---|
| `Input`、`Textarea`、`Date`、`DatePicker`、`Select`、`Radio` | 看 `dataType`:`string`/`date` → 字串,`numeric` → 數字,`boolean` → 布林,`object`/`array` → 任何值 | 字串:`minLength`、`maxLength`、`pattern`;數字:`min`、`max` |
| 同上,或 `Number`、`Email`,且有 `options` | 其中一個選項值(字串) | 無 |
| `Email` | 符合 email 格式的字串 | `minLength`、`maxLength`、`pattern` |
| `Signature` | 字串(data URL) | `minLength`、`maxLength`、`pattern` |
| `Number` | 數字,會從文字轉換 | `min`、`max` |
| `Checkbox`、`Switch` | 布林 | 無 |
| `CheckboxGroup`、`TagList` | 選項值的陣列;`TagList` 設 `creatable` 時可以是任何字串 | 無(`minLength` 不是項目數) |
| `FileUpload` | 任何值;`fileUpload.multiple` 時是陣列 | 無 |

日期保留 `<input type="date">` 給的字串,不檢查格式。

### 主要語意

- **必填的字串/日期**:空字串失敗。
- **必填的數字**:空字串 `''` 失敗(先轉成 `undefined`,再由數字檢查拒絕)。
- **選填欄位**:`''` 會轉成 `undefined`,輸出中的值就是 `undefined`(不會變成 `0` 或 `''`),`JSON.stringify` 會略過它。
- **Select/選項**:一律對照 `options`;必填欄位遇到不在清單裡的值(包含 `''`)一定失敗。
- **必填的清單**(`CheckboxGroup`、`TagList`、多檔 `FileUpload`):空陣列失敗。
- **必填的物件/陣列/單一檔案**:缺值、`null`、`''` 都失敗。
- **必填的 `Checkbox`**:必須是 `true`。必填的 `Switch` 接受 `false`。

### 欄位 key

值以欄位的 `key` 存放,所以 key 在整張表單裡必須唯一,也不能是 `__proto__`。

- `FormConfigSchema`/`parseFormConfig` 會拒絕這種設定並指出是哪個 key。兩個同 key 的欄位用 `conditional`
  輪流顯示也算重複,請改用不同的 key。
- `configToZod` 不會丟錯,因為編輯器在 key 還沒打完時就要畫出表單。含有這種 key 的表單會在該 key 上驗證失敗,
  不會有欄位默默失去規則。

### 型別轉換與空值處理

這兩件事容易混淆,但刻意分開:

- **布林/`Switch` 不從字串轉換。** 只有 `Number` 與 `dataType: 'numeric'` 的欄位會用 `z.coerce.number()`。
  `Switch`(或 `dataType: 'boolean'`)是單純的 `z.boolean()`,送字串 `"true"` 會驗證失敗,UI 層要送真正的布林值。
- **`emptyToUndefined` 是內建的空值處理。** 空字串與 `null` 在驗證前先變成 `undefined`:必填的 `Number` 因此被拒絕,
  選填欄位在輸出中是 `undefined`。送出前**不需要**自己清空字串。

## 編輯表單

`moveItemToRow` 與 `splitToNewRow` 在項目、目標列或目標區段不存在時,回傳原本的 config 物件。把項目移進空的列,
或移進只有它自己的那一列,項目與列都會保留。

## 安全性

用 `configToZod` 驗證不可信的**值**是安全的。如果**設定**是由你不信任的人撰寫,就要多做幾件事。先用
`parseFormConfig` 檢查,然後:

- **`validation.pattern` 能卡住整個程序。** 內建的 RegExp 遇到 `^(a+)+$` 與約 30 個字元就要好幾秒。在伺服器端驗證時,
  請傳入線性時間的引擎,每個 pattern 都會改用它:

  ```ts
  import RE2 from 're2';

  configToZod(config, { regexEngine: RE2 });
  ```

  傳了 `regexEngine` 之後,引擎不支援的 pattern(RE2 沒有 lookahead)會丟錯並指出欄位;可以在儲存表單時先呼叫一次,
  提早回報。沒傳時,不合法的正規表示式會被忽略,`parseFormConfig` 則會拒絕它。email 檢查用的是 zod 自己的正規表示式。
- **請求只有你的 `fetcher` 能把關。** `dataSource.request`(`url`、`method`、`headers`、`body`)以及 `api` 按鈕的
  `url` 與 `method` 都直接來自設定,沒有檢查;schema 接受任何字串當網址。請在 `fetcher` 裡解析網址,把來源(與路徑)
  對照白名單,不要跟隨轉址到其他來源,而且只對所屬的主機附上憑證。在伺服器端,這也能避免請求打到內部位址。
- **`jsonata` 擷取能讓程序忙到停不下來。** 它不能執行 JavaScript,但 1000 ms 的上限無法中斷單一次正規表示式比對。
  在伺服器端處理不可信的設定時,只允許 `path` 語法,或放在可以終止的 worker thread 或獨立程序裡執行。

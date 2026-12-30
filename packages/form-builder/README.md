# @orelvo/form-builder

> 繁體中文 → [README.zh-TW.md](./README.zh-TW.md)

Framework-agnostic **config-driven form model**: declare a `FormConfig` (an array of typed field descriptors), and `configToZod` derives the matching Zod v4 validation schema — required/optional semantics, enum constraints, and correct coercion — ready to drop into any form library (`react-hook-form`, plain `safeParse`, etc.).

This package contains no UI. For a ready-made React editor, see [`@orelvo/form-builder-ui`](../form-builder-ui).

---

## Install

```bash
npm i @orelvo/form-builder
```

---

## Usage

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

// success — numeric string coerced, optional age omitted
schema.parse({ name: 'Ada', age: '30', agree: true, role: 'admin' });
// => { name: 'Ada', age: 30, agree: true, role: 'admin' }

// empty optional numeric → undefined (not 0)
schema.safeParse({ name: 'Ada', age: '', agree: true, role: 'user' });
// => { success: true, data: { name: 'Ada', age: undefined, agree: true, role: 'user' } }

// required field empty → fails
schema.safeParse({ name: '', agree: true, role: 'user' });
// => { success: false, error: ZodError }
```

### Field components

The component decides the type of the value, and the type decides which `validation` rules apply.
`dataType` matters only for `Input` and the other components that do not fix a type themselves, so a
config where the two disagree (`Switch` with `dataType: 'string'`) follows the component.

| `component` | Value | `validation` rules that apply |
|---|---|---|
| `Input`, `Textarea`, `Date`, `DatePicker`, `Select`, `Radio` | by `dataType`: `string` / `date` → string, `numeric` → number, `boolean` → boolean, `object` / `array` → anything | string: `minLength`, `maxLength`, `pattern`; number: `min`, `max` |
| the same, `Number` or `Email`, with `options` | one of the option values, as a string | none |
| `Email` | string in e-mail format | `minLength`, `maxLength`, `pattern` |
| `Signature` | string (data URL) | `minLength`, `maxLength`, `pattern` |
| `Number` | number, converted from text | `min`, `max` |
| `Checkbox`, `Switch` | boolean | none |
| `CheckboxGroup`, `TagList` | list of option values; any strings when `TagList` is `creatable` | none (`minLength` is not an item count) |
| `FileUpload` | anything; a list when `fileUpload.multiple` | none |

A date is kept as the string from `<input type="date">`; its format is not checked.

### Key semantics

- **Required string / date**: `.min(1)` — empty string fails.
- **Required numeric**: empty string `''` fails (preprocessed to `undefined` before `z.coerce.number()` rejects it).
- **Optional fields**: any `''` input is coerced to `undefined`; the parsed output has `undefined` there, never `0` or `''`, so `JSON.stringify` leaves the key out.
- **Select / enum**: validated against `options` at all times; an invalid value (including `''`) always fails a required field.
- **Required list** (`CheckboxGroup`, `TagList`, multiple `FileUpload`): an empty list fails.
- **Required object / array / single file**: a missing, `null` or `''` value fails.
- **Required `Checkbox`**: must be `true`. A required `Switch` accepts `false`.

### Field keys

A value is stored under its field `key`, so a key must be unique in the whole form and cannot be `__proto__`.

- `FormConfigSchema` / `parseFormConfig` reject such a config and name the key. This includes two fields
  with the same key of which a `conditional` shows only one at a time: give them different keys.
- `configToZod` does not throw, because an editor renders a form while a key is being typed. A form
  with such a key fails validation on that key, so no field silently loses its rules.

### Coercion vs. empty-value handling

Two behaviours are easy to conflate but are deliberately separate:

- **Boolean / `Switch` — no string coercion.** Only `Number` / `dataType: 'numeric'` fields get
  `z.coerce.number()`. A `Switch` (or any `dataType: 'boolean'`) field maps to a plain `z.boolean()`,
  which does **not** coerce strings — sending the string `"true"` fails validation. The delivery/UI
  layer must send a real JSON boolean (e.g. back a controlled boolean value in the form), not a string.
- **`emptyToUndefined` — built-in empty-value guard.** `configToZod` preprocesses every field so an
  empty string `''` becomes `undefined` before validation. For a required `Number` this means
  `'' → undefined → rejected by required`; an optional field is `undefined` in the output. This is
  generic empty-value handling (not type coercion), so consumers **don't** need their own pre-submit
  empty-string cleanup — the schema already covers it.

## Editing a form

`moveItemToRow` and `splitToNewRow` return the same config object when the item, the target row or the
target section does not exist. Moving an item into an empty row, or into the row it is alone in, keeps both.

## Security

Validating with `configToZod` is safe for untrusted **values**. A **config** written by someone you do not
trust needs more care. Run it through `parseFormConfig` first, then:

- **`validation.pattern` can block the process.** The built-in RegExp needs seconds for `^(a+)+$` on about
  30 characters. When you validate on a server, pass a linear-time engine, which then runs every pattern:

  ```ts
  import RE2 from 're2';

  configToZod(config, { regexEngine: RE2 });
  ```

  With `regexEngine`, a pattern the engine does not support (RE2 has no lookahead) throws, naming the field.
  Call it once when a form is saved to report that early. Without `regexEngine`, a pattern that is not a
  valid regex is ignored; `parseFormConfig` rejects it. The e-mail check uses zod's own regex.
- **Your `fetcher` is the only guard on requests.** `dataSource.request` (`url`, `method`, `headers`, `body`)
  and the `url` and `method` of an `api` button come from the config unchecked; the schema accepts any string
  as a URL. In the `fetcher`, resolve the URL, compare its origin (and path) with an allowlist, do not follow
  redirects to other origins, and add credentials only for the hosts they belong to. On a server this also
  prevents requests to internal addresses.
- **A `jsonata` extract can keep the process busy.** It cannot run JavaScript, but its 1000 ms limit cannot
  interrupt a single regex match. For untrusted configs on a server, allow only the `path` dialect, or
  run it in a worker thread or process that you can terminate.

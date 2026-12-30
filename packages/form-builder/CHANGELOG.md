# @rfjs/form-builder

## 0.3.0

### Minor Changes

- e403a35: fix(form-builder)!: a field key must be unique in the form and cannot be `__proto__`. `FormConfigSchema` and `parseFormConfig` reject such a config, and `configToZod` returns a schema that fails on that key. Before, the last field with a key replaced the rules of the first, and a required `__proto__` field was skipped. Two fields that share a key and are shown one at a time by `conditional` need different keys now.
- e403a35: feat(form-builder): `configToZod(config, { regexEngine })` runs every `validation.pattern` on an engine of your choice, such as RE2. Pass one when people you do not trust write the form, because a pattern can block the process for seconds. A pattern the engine does not support throws. The README now says what else to guard: the `fetcher` needs a URL allowlist, and a `jsonata` extract can be slow.
- e403a35: fix(form-builder)!: `configToZod` applies rules by the value a component produces, not by `dataType`. Configs that `FormConfigSchema` accepts, such as a `Switch` with `dataType: "string"` or an `Email` with `dataType: "numeric"`, no longer throw a `TypeError`; a required `Number` with `dataType: "string"` accepts `0`; `minLength` is no longer an item count on a `TagList`. A required `object` or `array` field now rejects a missing, `null` or empty value, and a required single `FileUpload` rejects `null` and `""` as well.

### Patch Changes

- e403a35: fix(form-builder): `moveItemToRow` and `splitToNewRow` no longer lose the item when the target does not exist (the config is returned unchanged), when the target row is empty, when the item is alone in the target row, or when a saved form holds the same id twice.
- d0366a5: The types no longer fail in a project without the DOM lib or `@types/node` 20: `UploadHandler` takes a `File` where that type exists and a `Blob` otherwise.
- ce1ae1b: The package declares that it needs Node.js 18 or later, and depends on other `@orelvo` packages by range instead of one exact version.
- Updated dependencies [d0366a5]
- Updated dependencies [2d2130e]
- Updated dependencies [ce1ae1b]
  - @orelvo/data-filter@0.7.1
  - @orelvo/table-builder@0.1.2

## 0.2.0

### Minor Changes

- 65177fd: fix(form-builder)!: generated ids and field keys never collide with anything already in the form, so deleting a new item no longer deletes a saved one. `makeItem` now takes the form first: `makeItem(config, kind, seed?)` instead of `makeItem(kind, seed?)`. References such as a condition on `field_3.amount` count as used, and `meta` or default values that JSON cannot hold are accepted.

### Patch Changes

- 65177fd: fix(form-builder): every edit operation keeps the top-level fields of the form (`id`, `meta`, `responsive` and any other). Before, only `version` and `sections` survived. A v1 form still becomes sections, with `fields` and `columns` moved into the section.

## 0.1.5

### Patch Changes

- Updated dependencies [bcc08cf]
- Updated dependencies [1abfd3f]
- Updated dependencies [95b1f5d]
  - @orelvo/data-filter@0.7.0

## 0.1.4

### Patch Changes

- Updated dependencies [d4df849]
- Updated dependencies [76600ef]
  - @orelvo/data-filter@0.6.0
  - @orelvo/data-transform@0.3.0

## 0.1.3

### Patch Changes

- Updated dependencies [725eb0a]
  - @orelvo/data-filter@0.5.0

## 0.1.2

### Patch Changes

- e45b279: data-filter: coerce values like the legacy SQL dialect (`#>>` text, then cast by `dataType`) so `eq` and `neq` are complements (#318).

  - `string` compares the text form: `{ n: 1 }` `eq "1"` is true and `neq "1"` is now false (both used to be true).
  - `numeric` throws `[data-filter] cannot cast … to numeric` on text PG's `::numeric` refuses (`""`, `"abc"`, `"0x10"`, `"true"`). `""` used to be read as `0`; `"abc"` used to match nothing silently. Only decimal text is accepted, so `"NaN"` and `"Infinity"` are rejected although PG accepts them. A `Date` object in a numeric field now throws too; it used to compare as epoch milliseconds.
  - `boolean` accepts only what `::boolean` accepts (real booleans, `true/false/t/f/yes/no/y/n/on/off/1/0`, trimmed, any case) and throws on anything else. `"否"` used to read as `true`.
  - `isnull`/`isnotnull` never cast, so they never throw. Missing/`null` field behavior is unchanged.

  **Breaking for callers:** `matchQuery` and friends can now throw on rows whose values cannot be cast. Catch it where a row may hold dirty data.

  form-builder-ui: a cleared number input (component `Number`, or `Input` with `dataType: 'numeric'`) now stores `null` instead of `""`, and the `clear` action sets it to `null`, so a numeric conditional evaluates it as an empty value (`lt 100` false, `isnull` true) instead of throwing. Non-empty values are still strings. `defaultValues` holding `""` for such a field (old saved data) is read as `null`. The live `onPayloadChange` data shows `amount: null` where it used to show `""`.

  form-builder: `configToZod` treats `null` like `""`: an optional field is omitted (never coerced to `0`) and a required one fails with "Required".

- f6e5a21: Fix typecheck: declare the conditional-rule schema as `ZodType<ConditionalRule>` instead of `ZodTypeAny` so it satisfies `ZodType<FormConfig>`, and add `DOM` to the package `lib` so the `File`/`AbortSignal` globals already in the published types resolve.
- 31af73b: **Query results change.** `neq`, `ineq`, `not` and `nor` now match every row the positive condition does not match, including rows where the field is missing or `null`. `not(eq)` always equals `neq`. Before, a missing field made the SQL evaluate to `NULL` and the row was dropped, while `@orelvo/data-filter` kept it; the three engines now agree.

  - `jsonb-query`: negations render as `not coalesce(…, false)`. `numeric` and `boolean` conditions, and `ORDER BY` on such fields, compare only values stored as a JSON number or boolean: text such as `"30"` or `"true"` no longer matches and no longer makes the query fail on a cast. New operator `exists` is true when the key is present, even with a `null` value. The shared cases ship in `contract/missing-values.json`.
  - `sql-filter`: `neq` renders `is distinct from`, `ineq` renders `lower(col) is distinct from lower($n)`, and `not`/`nor` groups render `not coalesce((…), false)`.
  - `jsonb-query` also applies the stored-type check to the elements of a numeric or boolean array, and to `ORDER BY` under `dateMode: 'isoText'`.
  - `data-filter`: `numeric` and `boolean` conditions compare only stored numbers and booleans; other stored values never match and no longer throw. New operator `exists`. An unknown group logic and an empty or `null` filter value throw.

  Store numbers as numbers and booleans as booleans; a stored `"30"` is left out of numeric results without an error.

  `form-builder`: `evaluateConditional` reads the live value of a field named by a numeric condition as a number before matching, because an input hands back text. `"30"` counts as `30`, a cleared input counts as missing, and other text matches nothing instead of throwing.

- 5a22938: Require zod 4.6.6 or later, which fixes a memory exhaustion problem when validating large constrained collections.
- Updated dependencies [c74a58b]
- Updated dependencies [e249d9a]
- Updated dependencies [2338762]
- Updated dependencies [e45b279]
- Updated dependencies [b3b17c3]
- Updated dependencies [bb1063d]
- Updated dependencies [1859d23]
- Updated dependencies [31af73b]
- Updated dependencies [5a22938]
  - @orelvo/data-expr@0.2.0
  - @orelvo/data-filter@0.4.0
  - @orelvo/data-transform@0.2.0
  - @orelvo/object-utils@0.3.0
  - @orelvo/table-builder@0.1.1

## 0.1.1

### Patch Changes

- 78451a2: Docs: document `configToZod`'s boolean/`Switch` coercion behaviour — `Switch` /
  `dataType: 'boolean'` fields map to a plain `z.boolean()` with no string coercion
  (consumers must send a real JSON boolean), and clarify the built-in
  `emptyToUndefined` empty-value guard so consumers don't rebuild that layer.
- Updated dependencies [78451a2]
- Updated dependencies [78451a2]
  - @rfjs/data-filter@0.3.0

## 0.1.0

### Minor Changes

- 1dac428: Add configurable button items: `ButtonItem` (`kind: 'button'`) with a `ButtonAction` union (`submit` / `reset` / `clear` / `custom` / `api`), plus optional top-level `FormConfig.id` and `FormConfig.meta` for the action payload envelope. `DataSourceRequest.method` now also accepts `PATCH`.
- d246663: Form rich inputs (F1 + F1-rich).

  `@rfjs/form-builder`: add `CheckboxGroup`, `TagList`, `FileUpload`, and `Signature` field components; add `description` (LocalizedLabel), `disabled`, `readOnly`, and `creatable` to `FieldConfig`, plus a `fileUpload` config sub-object. New exported types `FileRef`, `UploadHandler`, `SignatureTransport`, `SignatureCaptureHandle`. Multi-value components validate as arrays (`required` ⇒ at least one); single required Checkbox must be `true`.

  `@rfjs/form-builder-ui`: render the new components; honor `description`/`disabled`/`readOnly` across all controls (radix controls use `disabled` + `aria-readonly` for read-only); two new injected runtime seams `uploadHandler` and `signatureTransport` (the latter async + cancelable so a future ws/wss remote signature capture needs no schema change); submit is gated while a capture is pending.

  `@rfjs/web-ui`: add `TagInput` (options + creatable, built on command/popover) and `SignaturePad` (wraps `signature_pad`).

- a42f73d: Form preview enhancements.

  `@rfjs/form-builder`: add `FormConfig.responsive.stackBelow` — the container-width breakpoint (px) below which the form collapses to a single column.

  `@rfjs/form-builder-ui`: `ConfigForm` now reflows by **container** width (ResizeObserver-driven via the new `useContainerBreakpoint` hook; configurable `stackBelow`, default 640) — grid-mode and flow layouts collapse to a single column on narrow containers, so linear forms become container-responsive too. New live `onPayloadChange` seam emits `{ data, meta: SubmissionMeta }` (validated over the currently-visible fields, matching submit).

- 2dff4e6: Add `ResultItem` (`kind: 'result'`): an api-response display area with `mode: 'card' | 'json' | 'table'` (table reserved for @rfjs/table-builder), optional source button binding, dot-path extraction, and card item cap.
- 4cac893: Type and validate the result item `table` field as `TableConfig` (was `unknown`), backing the form result `mode:'table'` renderer.

### Patch Changes

- Updated dependencies [1aa5a4c]
- Updated dependencies [9855008]
- Updated dependencies [e8ff5da]
  - @rfjs/table-builder@0.1.0

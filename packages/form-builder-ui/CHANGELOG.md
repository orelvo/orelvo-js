# @rfjs/form-builder-ui

## 0.2.1

### Patch Changes

- Updated dependencies [e403a35]
- Updated dependencies [e403a35]
- Updated dependencies [e403a35]
- Updated dependencies [d0366a5]
- Updated dependencies [e403a35]
- Updated dependencies [2d2130e]
- Updated dependencies [ce1ae1b]
  - @orelvo/form-builder@0.3.0
  - @orelvo/table-builder@0.1.2
  - @orelvo/table-builder-ui@0.1.7

## 0.2.0

### Minor Changes

- 65177fd: fix(form-builder-ui)!: items, rows and sections added to a saved form get ids that the form does not use yet. `makeField` now takes the form first, `makeField(config, component)`, and returns a key that is unused in it.

### Patch Changes

- 65177fd: fix(form-builder-ui): adding the first item to an empty form keeps the `id`, `meta` and `responsive` of the form.
- Updated dependencies [65177fd]
- Updated dependencies [65177fd]
- Updated dependencies [65177fd]
  - @orelvo/form-builder@0.2.0
  - @orelvo/table-builder-ui@0.1.6

## 0.1.5

### Patch Changes

- @orelvo/form-builder@0.1.5
  - @orelvo/table-builder-ui@0.1.5

## 0.1.4

### Patch Changes

- @orelvo/form-builder@0.1.4
  - @orelvo/table-builder-ui@0.1.4

## 0.1.3

### Patch Changes

- @orelvo/form-builder@0.1.3
  - @orelvo/table-builder-ui@0.1.3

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

- 5a22938: Require zod 4.6.6 or later, which fixes a memory exhaustion problem when validating large constrained collections.
- Updated dependencies [e45b279]
- Updated dependencies [b3b17c3]
- Updated dependencies [f6e5a21]
- Updated dependencies [31af73b]
- Updated dependencies [5a22938]
  - @orelvo/form-builder@0.1.2
  - @orelvo/data-schema@0.2.0
  - @orelvo/table-builder@0.1.1
  - @orelvo/table-builder-ui@0.1.2

## 0.1.1

### Patch Changes

- Updated dependencies [78451a2]
  - @rfjs/form-builder@0.1.1
  - @rfjs/table-builder-ui@0.1.1

## 0.1.0

### Minor Changes

- 94d76d7: ConfigForm renders configurable button items and emits a unified `{ data, meta: ActionMeta }` envelope for submit/custom/api actions (breaking: `onSubmit` now receives the envelope instead of bare values). New props: `onAction`, `metaProvider`.
- d246663: Form rich inputs (F1 + F1-rich).

  `@rfjs/form-builder`: add `CheckboxGroup`, `TagList`, `FileUpload`, and `Signature` field components; add `description` (LocalizedLabel), `disabled`, `readOnly`, and `creatable` to `FieldConfig`, plus a `fileUpload` config sub-object. New exported types `FileRef`, `UploadHandler`, `SignatureTransport`, `SignatureCaptureHandle`. Multi-value components validate as arrays (`required` ⇒ at least one); single required Checkbox must be `true`.

  `@rfjs/form-builder-ui`: render the new components; honor `description`/`disabled`/`readOnly` across all controls (radix controls use `disabled` + `aria-readonly` for read-only); two new injected runtime seams `uploadHandler` and `signatureTransport` (the latter async + cancelable so a future ws/wss remote signature capture needs no schema change); submit is gated while a capture is pending.

  `@rfjs/web-ui`: add `TagInput` (options + creatable, built on command/popover) and `SignaturePad` (wraps `signature_pad`).

- a42f73d: Form preview enhancements.

  `@rfjs/form-builder`: add `FormConfig.responsive.stackBelow` — the container-width breakpoint (px) below which the form collapses to a single column.

  `@rfjs/form-builder-ui`: `ConfigForm` now reflows by **container** width (ResizeObserver-driven via the new `useContainerBreakpoint` hook; configurable `stackBelow`, default 640) — grid-mode and flow layouts collapse to a single column on narrow containers, so linear forms become container-responsive too. New live `onPayloadChange` seam emits `{ data, meta: SubmissionMeta }` (validated over the currently-visible fields, matching submit).

- f656b1a: ConfigForm renders `result` items: api-response display areas with card / json modes (table placeholder pending @rfjs/table-builder), source-button binding, dot-path extraction, and empty / loading / error states.
- 4cac893: Render result items with `mode:'table'` using `@rfjs/table-builder-ui`'s `ConfigTable`, deriving columns from the response when no `table` config is carried.

### Patch Changes

- 11a5caa: Add the missing `"use client"` directive to the React hook modules (`useFilterTree`, `useConfigBuilder`, `useContainerBreakpoint`, `useDataSource`, `useSignatureCapture`). Importing these through a package barrel from a React Server Component (e.g. workbench's dataset explorer page) failed the Turbopack production build.
- Updated dependencies [246901f]
- Updated dependencies [f3fc709]
- Updated dependencies [1dac428]
- Updated dependencies [d246663]
- Updated dependencies [a42f73d]
- Updated dependencies [2dff4e6]
- Updated dependencies [4cac893]
- Updated dependencies [1036caf]
- Updated dependencies [9bf3b3d]
- Updated dependencies [1aa5a4c]
- Updated dependencies [9855008]
- Updated dependencies [e8ff5da]
- Updated dependencies [696edef]
- Updated dependencies [48e6e74]
- Updated dependencies [39695f4]
- Updated dependencies [6ee5368]
- Updated dependencies [54b3b32]
  - @rfjs/data-schema@0.1.0
  - @rfjs/form-builder@0.1.0
  - @rfjs/web-ui@0.1.0
  - @rfjs/table-builder-ui@0.1.0
  - @rfjs/table-builder@0.1.0

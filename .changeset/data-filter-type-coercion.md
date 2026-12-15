---
"@orelvo/data-filter": minor
"@orelvo/form-builder": patch
"@orelvo/form-builder-ui": patch
---

data-filter: coerce values like the legacy SQL dialect (`#>>` text, then cast by `dataType`) so `eq` and `neq` are complements (#318).

- `string` compares the text form: `{ n: 1 }` `eq "1"` is true and `neq "1"` is now false (both used to be true).
- `numeric` throws `[data-filter] cannot cast … to numeric` on text PG's `::numeric` refuses (`""`, `"abc"`, `"0x10"`, `"true"`). `""` used to be read as `0`; `"abc"` used to match nothing silently. Only decimal text is accepted, so `"NaN"` and `"Infinity"` are rejected although PG accepts them. A `Date` object in a numeric field now throws too; it used to compare as epoch milliseconds.
- `boolean` accepts only what `::boolean` accepts (real booleans, `true/false/t/f/yes/no/y/n/on/off/1/0`, trimmed, any case) and throws on anything else. `"否"` used to read as `true`.
- `isnull`/`isnotnull` never cast, so they never throw. Missing/`null` field behavior is unchanged.

**Breaking for callers:** `matchQuery` and friends can now throw on rows whose values cannot be cast. Catch it where a row may hold dirty data.

form-builder-ui: a cleared number input (component `Number`, or `Input` with `dataType: 'numeric'`) now stores `null` instead of `""`, and the `clear` action sets it to `null`, so a numeric conditional evaluates it as an empty value (`lt 100` false, `isnull` true) instead of throwing. Non-empty values are still strings. `defaultValues` holding `""` for such a field (old saved data) is read as `null`. The live `onPayloadChange` data shows `amount: null` where it used to show `""`.

form-builder: `configToZod` treats `null` like `""`: an optional field is omitted (never coerced to `0`) and a required one fails with "Required".

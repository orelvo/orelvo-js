---
"@orelvo/filter-builder": minor
---

feat(filter-builder)!: `validateTree` refuses trees that an engine would throw on or misread. New codes: `unknownOperator`, `invalidValue` and `elementTypeMismatch`. An empty value or list is `missingValue`, a field with `include: false` is `unknownField`, and the inside of an `elemmatch` is checked, also against `operators`.

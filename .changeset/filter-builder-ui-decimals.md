---
"@orelvo/filter-builder-ui": patch
---

fix(filter-builder-ui): decimals and negative numbers can be typed into numeric value and range inputs; the typed text is kept until the field loses focus. Only finite numbers reach the tree. Text that is not a number gives no value (`""`) instead of a string, and is not added to a numeric list. Emptying the minimum of a range no longer turns the maximum into the minimum.

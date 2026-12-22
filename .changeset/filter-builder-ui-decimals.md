---
"@orelvo/filter-builder-ui": patch
---

fix(filter-builder-ui): decimals and negative numbers can be typed into numeric value and range inputs; the typed text is kept until the field loses focus. Only finite numbers reach the tree. Text that is not a number gives no value (`""`) instead of a string, and is not added to a numeric list. Emptying the minimum of a range no longer turns the maximum into the minimum. A number that JavaScript would round (an integer beyond 2^53, or too many digits) and a range with more than two parts give no value as well. Text left in a list input no longer moves to another field or operator, and Enter or comma during IME composition does not add a list item. `ValueEditor` drops rejected text when its `dataType` or `arity` changes.

---
"@orelvo/table-builder": patch
---

fix(table-builder): `sortRows` puts values that are not a number or a date, including an empty string, at the bottom of a `numeric` or `date` column; one such value used to leave the whole column unsorted. `formatCell` shows a date without a time as the same day in every time zone (it was the day before west of UTC), and shows a value that is not a number as it is instead of `NaN` or `0`.

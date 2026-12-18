---
"@orelvo/data-transform": minor
---

Add `toDateText` and `toDateTimeText`, which check a date or a moment in time and return the form it is stored in: `YYYY-MM-DD`, or 24 characters of UTC text with milliseconds. Unlike `new Date()`, they refuse a missing time zone, a date that does not exist, and a date where a moment is expected. Add `dayRange`, which turns a day (or a run of days) in an IANA time zone into two moments, start included and end excluded. The rule ships as 62 shared cases in `contract/date-values.json`.

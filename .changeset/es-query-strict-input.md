---
"@orelvo/es-query": minor
---

fix(es-query)!: invalid input throws an `EsQueryError` instead of building a query that means something else. This covers an unknown `logic` (it became `and`), an unrecognized node, a value that is an object, `null` or `NaN`, the wrong number of values, and an unknown `dataType` or `dialect`. An empty `or` group matches nothing instead of everything. New options: `allowedConditions` and `maxPatternLength` (default 1000).

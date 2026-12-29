---
"@orelvo/mongo-query": minor
---

fix(mongo-query)!: the query works with the MongoDB driver, and invalid input throws. A query no longer carries `$and`, `$or` or `$nor` keys set to `undefined`, which the driver sent as `null` and the server refused. An unknown `logic`, an unrecognized node, an unknown `dataType`, the wrong number of values, `null` in a comparison, the field `__proto__` and an invalid `regex` now throw the new `MongoQueryError`. An empty `or` group matches nothing instead of everything. New options: `allowedConditions` and `maxPatternLength` (default 1000).

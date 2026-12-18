---
"@orelvo/jsonb-query": minor
---

Add `validateJsonbFilter`, which checks a filter without building SQL and reports every problem with its place in the tree and one of four kinds (`invalid`, `unsupported`, `type_mismatch`, `too_large`). Optional limits cover depth, number of conditions and nodes, list length, string length, path segments, field form and unknown keys; all are off by default. With `dataTypeOptional` a condition may leave out `dataType`, which is then read from the value. The operator tables are exported.

A `bigint` value now works in the `jsonpath` dialect. It used to throw inside the database driver and leave the connection unusable. Both dialects compare it digit for digit.

`buildJsonbQuery` itself is unchanged.

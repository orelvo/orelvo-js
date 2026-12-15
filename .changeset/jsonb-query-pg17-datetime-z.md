---
"@orelvo/jsonb-query": patch
---

docs: note that PostgreSQL 17+ jsonpath `.datetime()` parses a trailing `Z`, so stored `"…Z"` dates match under the jsonpath dialect on PG 17

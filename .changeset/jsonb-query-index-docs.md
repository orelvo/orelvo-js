---
"@orelvo/jsonb-query": patch
---

README: correct the indexing table. The `jsonpath` dialect emits `jsonb_path_exists(...)` calls, which a GIN index cannot serve.

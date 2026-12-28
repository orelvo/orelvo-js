---
'@orelvo/sql-filter': minor
'@orelvo/pg-filter': minor
---

New column type `integer` for PostgreSQL `integer` columns. A value with a fraction or outside -2147483648 to 2147483647 throws `ColumnQueryError` (`INVALID_VALUE`) when the query is built; with `numeric` on such a column PostgreSQL raises the error instead. It takes the operators of `numeric` and renders the same SQL. The other types are unchanged.

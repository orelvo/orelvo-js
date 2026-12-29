---
"@orelvo/pg-toolkit": minor
---

fix(pg-toolkit)!: without a database name in the connection string, `checkAndCreateDB` created a database called `orm`, while `pg` connects to the one in `PGDATABASE` or named after the user. It now creates that one. It also no longer writes to the console when it creates a database. `tslib` is no longer a dependency.

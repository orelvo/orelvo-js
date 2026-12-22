---
"@orelvo/pg-toolkit": patch
---

fix(pg-toolkit): `checkAndCreateDB` keeps every parameter of the connection string (TLS settings, `options`, `application_name`, timeouts, …) on the admin connection and changes only the database. Before, only host, port, user and password were kept, so a string that requires TLS connected in plaintext. `statement_timeout`, `query_timeout` and `options` therefore also apply to `CREATE DATABASE`. In `checkAndCreateDB` and `checkAndCreateSchema`, `ssl=false` and `ssl=disable` turn TLS off and any other value such as `ssl=require` turns it on, instead of crashing the process once the server accepts TLS.

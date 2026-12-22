---
"@orelvo/pg-toolkit": patch
---

fix(pg-toolkit): `checkAndCreateDB` keeps every parameter of the connection string (TLS settings, `options`, `application_name`, timeouts, …) on the admin connection and changes only the database. Before, only host, port, user and password were kept, so a string that requires TLS connected in plaintext.

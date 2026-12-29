---
"@orelvo/pg-toolkit": minor
---

fix(pg-toolkit)!: `getConnectionStringInfo` quotes and escapes the schema it writes to `search_path`. Before, `?schema=App` connected to `app` while `checkAndCreateSchema` created `App`, and a schema name with a space could add another server setting. `search_path` in `options` is now read the way the server reads it: quoted names, `--search_path=`, lower case for names without quotes, and the last one when there are several. A list that the server would refuse throws, and `"$user"` is no longer returned as `finalSchema`.

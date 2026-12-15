---
"@orelvo/db": patch
---

fix(db): depend on @orelvo/pg-toolkit instead of vendored pre-0.0.9 helpers

Replace the vendored `checkAndCreateDB`, `checkAndCreateSchema` and `getConnectionStringInfo` copies with the `@orelvo/pg-toolkit` package. This picks up the 0.0.9 fixes: database and schema names are escaped with `quoteIdent` (no identifier injection), the admin connection no longer re-serialises the URL (credentials with URL-special characters and port-less strings work), and libpq keyword/value DSNs no longer throw in `new URL()`.

---
"@orelvo/retry": patch
---

fix(retry): a job that returns a promise is retried when the promise rejects, even if it is not an `async` function. Before, only `async` functions were retried. The package no longer imports `util/types`, so it also runs outside Node.

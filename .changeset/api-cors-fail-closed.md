---
"api": patch
---

Fail closed when `NODE_ENV` is unset: the environment now defaults to `production`, and allow-all CORS with credentials needs an explicit local/development/test `NODE_ENV` or `CORS_ALLOW_ALL=true`.

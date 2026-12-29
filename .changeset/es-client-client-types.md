---
"@orelvo/es-client": patch
---

fix(es-client): `fromElasticClient` and `fromOpenSearchClient` accept the official clients in TypeScript without a cast. Before, the type check failed for every version of both.

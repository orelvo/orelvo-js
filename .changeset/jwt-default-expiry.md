---
"@orelvo/jwt": minor
---

fix(jwt): a token for an object payload always expires. When the constructor options had no `expiresIn`, `createToken` threw or signed a token without `exp`; it now falls back to one hour. An `exp` claim in the payload is kept. The types of `jsonwebtoken` are now a dependency, so TypeScript users no longer get `any`, and the package declares that it needs Node.js 18 or later.

# @orelvo/jwt

JWT (JSON Web Token) sign, verify, and decode helper. Needs Node.js 18 or later; it does not run in a browser.

## Installation

```bash
npm install @orelvo/jwt
```

## Usage

### `Jwt.initial(secret, options)`

Create a JWT instance with a secret and default sign options.

```typescript
import { Jwt } from '@orelvo/jwt';

const jwt = Jwt.initial('my-secret-key', { expiresIn: 3600 });
```

### `createToken(payload, options)`

Sign and create a JWT token.

```typescript
const token = jwt.createToken({ userId: 1, role: 'admin' });
```

The options win over those given to `Jwt.initial`. An object payload always expires: after `expiresIn`, or after one hour when neither place sets it. To set the time yourself, put an `exp` claim in the payload and leave `expiresIn` out.

A `string` or `Buffer` payload cannot carry claims, so such a token never expires; `jsonwebtoken` throws when you combine one with `expiresIn`.

### `decodeToken(token)`

Decode a JWT token without verification. Do not trust the result: anyone can write such a token.

```typescript
const payload = jwt.decodeToken<{ userId: number }>(token);
```

### `verifyToken(token, options)`

Verify and decode a JWT token with signature validation.

```typescript
const result = jwt.verifyToken<{ userId: number }>(token);

if (result.success) {
  console.log(result.payload.userId);
} else {
  console.error(result.errMsg); // 'jwt expired', 'invalid signature', etc.
}
```

Returns `{ success: true, payload }` or `{ success: false, payload, err, errMsg }`. On failure `payload` is the unverified content, or `null` when the token cannot be decoded: use it for logs only.

### Error Messages

| Error | Message |
|-------|---------|
| Expired token | `jwt expired` |
| Invalid signature | `invalid signature` |
| Not yet valid | `jwt not active` |
| Invalid token format | `invalid token` |

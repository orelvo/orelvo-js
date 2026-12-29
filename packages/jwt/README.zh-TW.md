# @orelvo/jwt

JWT（JSON Web Token）簽署、驗證、解碼工具。需要 Node.js 18 以上，不能在瀏覽器執行。

## 安裝

```bash
npm install @orelvo/jwt
```

## 使用方式

### `Jwt.initial(secret, options)`

使用金鑰與預設簽署選項建立 JWT 實例。

```typescript
import { Jwt } from '@orelvo/jwt';

const jwt = Jwt.initial('my-secret-key', { expiresIn: 3600 });
```

### `createToken(payload, options)`

簽署並建立 JWT Token。

```typescript
const token = jwt.createToken({ userId: 1, role: 'admin' });
```

這裡的選項優先於 `Jwt.initial` 的選項。payload 是物件時一定會過期：照 `expiresIn`，兩邊都沒設定就是一小時。要自己決定時間，請在 payload 放 `exp`，並且不要設定 `expiresIn`。

payload 是 `string` 或 `Buffer` 時無法帶 claim，這種 token 永遠不會過期；同時設定 `expiresIn` 時 `jsonwebtoken` 會丟錯。

### `decodeToken(token)`

不驗證簽章，直接解碼 JWT Token。結果不可信任：任何人都能寫出這樣的 token。

```typescript
const payload = jwt.decodeToken<{ userId: number }>(token);
```

### `verifyToken(token, options)`

驗證並解碼 JWT Token，包含簽章驗證。

```typescript
const result = jwt.verifyToken<{ userId: number }>(token);

if (result.success) {
  console.log(result.payload.userId);
} else {
  console.error(result.errMsg); // 'jwt expired', 'invalid signature' 等
}
```

回傳 `{ success: true, payload }` 或 `{ success: false, payload, err, errMsg }`。失敗時的 `payload` 是未經驗證的內容，無法解碼時是 `null`，只能拿來記錄。

### 錯誤訊息

| 錯誤 | 訊息 |
|------|------|
| Token 過期 | `jwt expired` |
| 簽章無效 | `invalid signature` |
| 尚未生效 | `jwt not active` |
| Token 格式無效 | `invalid token` |

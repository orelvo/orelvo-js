---
"@orelvo/ai-assist": patch
---

fix(ai-assist): `stream` with a retry policy no longer starts over once a delta was delivered, so `onDelta` does not receive the same text twice. A timeout after the first delta is now thrown.

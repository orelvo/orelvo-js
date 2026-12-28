---
"@orelvo/ai-assist": minor
---

fix(ai-assist)!: `createAiProxyHandler` no longer forwards whatever it receives. It answers 405 to anything but `POST`, 400 to a body that is not JSON, has no `messages` array or has a field other than `messages`, `stream`, `response_format` and `model`, and 413 to a body over 256 KiB. The new options `allowedFields` and `maxBodyBytes` change the last two. When the upstream cannot be reached it answers 502 instead of rejecting, and it cancels the upstream request when the client disconnects. It still does not check who is calling; the README shows where to put that.

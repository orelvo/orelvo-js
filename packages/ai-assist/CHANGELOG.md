# @rfjs/ai-assist

## 0.2.0

### Minor Changes

- 658926c: fix(ai-assist)!: `createAiProxyHandler` no longer forwards whatever it receives. It answers 405 to anything but `POST`, 400 to a body that is not JSON, has no `messages` array or has a field other than `messages`, `stream`, `response_format` and `model`, and 413 to a body over 256 KiB. The new options `allowedFields` and `maxBodyBytes` change the last two. When the upstream cannot be reached it answers 502 instead of rejecting, and it cancels the upstream request when the client disconnects. It still does not check who is calling; the README shows where to put that.
- ce1ae1b: fix(ai-assist)!: `createBrowserStorage` no longer throws when the browser blocks storage or has no space left; the value is kept in memory until the page closes. `AI_SETTINGS_KEY` is now `orelvo.ai.settings`. Settings under the earlier key are still read, and that entry is removed on the next save or clear.

### Patch Changes

- 658926c: fix(ai-assist): `stream` with a retry policy no longer starts over once a delta was delivered, so `onDelta` does not receive the same text twice. A timeout after the first delta is now thrown.
- ce1ae1b: The package declares that it needs Node.js 18 or later, and depends on other `@orelvo` packages by range instead of one exact version.

## 0.1.0

### Minor Changes

- a25b436: Extract the BYOK edit-time AI capability layer into a publishable,
  framework-free package: `AiSettings`/`AiError`/`AiClient` types, an
  OpenAI-compatible client with `complete` + SSE `stream` + `listAiModels`, an
  `AuthStrategy` abstraction (`apiKeyAuth`/`noAuth`; OAuth shape reserved), an
  injectable `AiStorage` with a browser default, `settings`/`createAiLog`
  persistence, a framework-agnostic `createAiProxyHandler`, and an opt-in
  transport `RetryPolicy` (default off). BYOK behavior is unchanged.

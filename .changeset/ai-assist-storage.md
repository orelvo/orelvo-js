---
"@orelvo/ai-assist": minor
---

fix(ai-assist)!: `createBrowserStorage` no longer throws when the browser blocks storage or has no space left; the value is kept in memory until the page closes. `AI_SETTINGS_KEY` is now `orelvo.ai.settings`. Settings under the earlier key are still read, and that entry is removed on the next save or clear.

---
"@orelvo/form-builder": patch
---

The types no longer fail in a project without the DOM lib or `@types/node` 20: `UploadHandler` takes a `File` where that type exists and a `Blob` otherwise.

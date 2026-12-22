---
"@orelvo/table-builder-ui": patch
---

fix(table-builder-ui): with cursor pagination a page is requested only when its cursor is known. `canNext` is `false` until the current page has arrived, so clicking next twice advances one page instead of showing the first page as page 3. A failed page offers no next page until a retry succeeds.

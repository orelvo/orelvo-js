---
"@orelvo/table-builder-ui": patch
---

fix(table-builder-ui): with cursor pagination a page is requested only when its cursor is known. `canNext` is `false` until the current page has arrived, so clicking next twice advances one page instead of showing the first page as page 3. A failed page offers no next page until a retry succeeds. When the `request` or `cursorPath` of the source changes, the table starts at page 1 without the cursors of the old source. When a page returns a different cursor than before, the cursors after it are dropped. A remote source takes an optional `id`; change it whenever `fetch` returns different data for an equal `request`, and the table starts at page 1.

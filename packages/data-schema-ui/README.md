# @orelvo/data-schema-ui

Shared styled **protocol editor** (React) over
[`@orelvo/data-schema`](../data-schema): edit a `DataResourceMeta`'s
`request`/`response` protocol — endpoint, method, pagination strategy +
params, sort/filter encodings, response paths — with a built-in
"try endpoint" probe (`buildRequestParams` → `makeHttpFetcher` → `extractRows`).

Private workspace package, consumed via Next.js `transpilePackages`
(no build step). Labels are passed as props (`ProtocolPanelLabels`) so
apps keep i18n ownership.

## Usage

```tsx
import { ProtocolPanel, DEFAULT_REQUEST, DEFAULT_RESPONSE } from "@orelvo/data-schema-ui";
import type { ProtocolPanelLabels } from "@orelvo/data-schema-ui";

<ProtocolPanel
  request={request}   // RequestMeta | undefined
  response={response} // ResponseMeta | undefined
  onChange={({ request, response }) => ...}
  labels={labels}     // ProtocolPanelLabels — all strings supplied by the app
  showEnableToggle    // optional, default true — the "declare protocol" switch
/>
```

Sibling of `@orelvo/filter-builder` ↔ `@orelvo/filter-builder-ui`: the engine
(`@orelvo/data-schema`) stays framework-agnostic; this package is the thin
React editor over it.

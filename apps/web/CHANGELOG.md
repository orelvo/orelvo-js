# web

## 0.1.9

### Patch Changes

- Updated dependencies [658926c]
- Updated dependencies [ce1ae1b]
- Updated dependencies [658926c]
- Updated dependencies [2ca7030]
- Updated dependencies [ce1ae1b]
- Updated dependencies [d92b838]
- Updated dependencies [81dceb1]
- Updated dependencies [c4b5650]
- Updated dependencies [c4b5650]
- Updated dependencies [c4b5650]
- Updated dependencies [c4b5650]
- Updated dependencies [e403a35]
- Updated dependencies [e403a35]
- Updated dependencies [e403a35]
- Updated dependencies [d0366a5]
- Updated dependencies [e403a35]
- Updated dependencies [6e35c6b]
- Updated dependencies [a5e05f8]
- Updated dependencies [d0366a5]
- Updated dependencies [337158d]
- Updated dependencies [2d2130e]
- Updated dependencies [ce1ae1b]
  - @orelvo/ai-assist@0.2.0
  - @orelvo/decision-table@0.3.0
  - @orelvo/es-client@0.2.0
  - @orelvo/es-query@0.3.0
  - @orelvo/filter-builder@0.3.0
  - @orelvo/flow-core@0.4.0
  - @orelvo/form-builder@0.3.0
  - @orelvo/jwt@0.3.0
  - @orelvo/mongo-query@0.3.0
  - @orelvo/data-filter@0.7.1
  - @orelvo/pg-filter@0.3.0
  - @orelvo/table-builder@0.1.2
  - @orelvo/ai-assist-ui@0.0.2
  - @orelvo/filter-builder-ui@0.0.8
  - @orelvo/table-builder-ui@0.1.7
  - @orelvo/form-builder-ui@0.2.1

## 0.1.8

### Patch Changes

- Updated dependencies [65177fd]
- Updated dependencies [65177fd]
- Updated dependencies [65177fd]
- Updated dependencies [65177fd]
- Updated dependencies [65177fd]
- Updated dependencies [65177fd]
- Updated dependencies [65177fd]
  - @orelvo/decision-table@0.2.4
  - @orelvo/filter-builder-ui@0.0.7
  - @orelvo/form-builder@0.2.0
  - @orelvo/form-builder-ui@0.2.0
  - @orelvo/table-builder-ui@0.1.6

## 0.1.7

### Patch Changes

- Updated dependencies [bcc08cf]
- Updated dependencies [1abfd3f]
- Updated dependencies [95b1f5d]
  - @orelvo/data-filter@0.7.0
  - @orelvo/pg-filter@0.2.3
  - @orelvo/filter-builder@0.2.4
  - @orelvo/flow-core@0.3.3
  - @orelvo/form-builder@0.1.5
  - @orelvo/table-builder-ui@0.1.5
  - @orelvo/decision-table@0.2.3
  - @orelvo/filter-builder-ui@0.0.6
  - @orelvo/form-builder-ui@0.1.5

## 0.1.6

### Patch Changes

- Updated dependencies [d4df849]
- Updated dependencies [76600ef]
  - @orelvo/jsonb-query@0.5.0
  - @orelvo/data-filter@0.6.0
  - @orelvo/data-transform@0.3.0
  - @orelvo/filter-builder@0.2.3
  - @orelvo/pg-filter@0.2.2
  - @orelvo/flow-core@0.3.2
  - @orelvo/form-builder@0.1.4
  - @orelvo/es-query@0.2.1
  - @orelvo/mongo-query@0.2.1
  - @orelvo/decision-table@0.2.2
  - @orelvo/filter-builder-ui@0.0.5
  - @orelvo/table-builder-ui@0.1.4
  - @orelvo/form-builder-ui@0.1.4
  - @orelvo/es-client@0.1.3

## 0.1.5

### Patch Changes

- Updated dependencies [725eb0a]
  - @orelvo/jsonb-query@0.4.0
  - @orelvo/data-filter@0.5.0
  - @orelvo/filter-builder@0.2.2
  - @orelvo/pg-filter@0.2.1
  - @orelvo/flow-core@0.3.1
  - @orelvo/form-builder@0.1.3
  - @orelvo/decision-table@0.2.1
  - @orelvo/filter-builder-ui@0.0.4
  - @orelvo/table-builder-ui@0.1.3
  - @orelvo/form-builder-ui@0.1.3

## 0.1.4

### Patch Changes

- 562cc25: Move timeout off the edges into a node-level setting (#317). A node now carries `timeout?: { target, label? }`, and its out-edges are only normal paths, so `resolveHandle` and `decide` can no longer pick the timeout path (previously a condition-less `trigger: "timeout"` edge won `resolveHandle`, and `decide` accepted its handle even though `options` hid it).

  `trigger: "timeout"` edges are deprecated but still load: the new `normalizeFlow(doc)` moves each onto its source node and drops the edge. It runs in `flowDocSchema`/`parseFlow` and at the runtime entry points (`startFlow`, `advance`, `resolveHandle`, `projectFlow`, graph traversal) for unparsed docs. `doc.version` stays `1`. Graph traversal still follows timeout paths as a virtual `trigger: "timeout"` edge with id `${nodeId}:timeout`, so existing `follow` filters keep working; `outgoingEdges` no longer lists them. `projectFlow` retargets a timeout past removed nodes, and contracts a removed node's timeout path into a normal edge to the next kept node (as before).

  Type note: `flowDocSchema` is now a zod transform (pipe) rather than a plain `z.object`, so `.shape` / `.extend` / `.pick` are no longer available on it.

  web: the flow-builder round-trips `node.timeout`, migrates legacy timeout edges on load, and draws a node-level timeout in the BPMN export as a `timeout` sequence flow.

- Updated dependencies [e249d9a]
- Updated dependencies [2338762]
- Updated dependencies [e45b279]
- Updated dependencies [b3b17c3]
- Updated dependencies [bb1063d]
- Updated dependencies [527263f]
- Updated dependencies [f6e5a21]
- Updated dependencies [562cc25]
- Updated dependencies [1f15046]
- Updated dependencies [792d753]
- Updated dependencies [3edb523]
- Updated dependencies [e8a8948]
- Updated dependencies [b4769fd]
- Updated dependencies [1859d23]
- Updated dependencies [659c81a]
- Updated dependencies [31af73b]
- Updated dependencies [5a22938]
  - @orelvo/data-filter@0.4.0
  - @orelvo/form-builder@0.1.2
  - @orelvo/form-builder-ui@0.1.2
  - @orelvo/data-transform@0.2.0
  - @orelvo/object-utils@0.3.0
  - @orelvo/data-schema@0.2.0
  - @orelvo/mongo-query@0.2.0
  - @orelvo/es-query@0.2.0
  - @orelvo/decision-table@0.2.0
  - @orelvo/flow-core@0.3.0
  - @orelvo/pg-filter@0.2.0
  - @orelvo/jsonb-query@0.3.0
  - @orelvo/table-builder@0.1.1
  - @orelvo/filter-builder@0.2.1
  - @orelvo/data-schema-ui@0.1.1
  - @orelvo/table-builder-ui@0.1.2
  - @orelvo/es-client@0.1.2
  - @orelvo/filter-builder-ui@0.0.3

## 0.1.3

### Patch Changes

- 78451a2: Move the form-builder AI Assist panel above the Canvas/Preview/JSON tabs, matching
  table-builder / metadata-builder (AI panel above the tab strip) for a consistent
  tool layout.
- Updated dependencies [78451a2]
- Updated dependencies [78451a2]
- Updated dependencies [78451a2]
- Updated dependencies [78451a2]
- Updated dependencies [78451a2]
- Updated dependencies [78451a2]
- Updated dependencies [78451a2]
- Updated dependencies [78451a2]
- Updated dependencies [78451a2]
- Updated dependencies [78451a2]
  - @rfjs/es-query@0.1.1
  - @rfjs/data-filter@0.3.0
  - @rfjs/form-builder@0.1.1
  - @rfjs/filter-builder@0.2.0
  - @rfjs/flow-core@0.2.0
  - @rfjs/jwt@0.2.1
  - @rfjs/pg-filter@0.1.0
  - @rfjs/es-client@0.1.1
  - @rfjs/form-builder-ui@0.1.1
  - @rfjs/decision-table@0.1.1
  - @rfjs/filter-builder-ui@0.0.2
  - @rfjs/table-builder-ui@0.1.1

## 0.1.2

### Patch Changes

- 733d3c4: Consume ProtocolPanel from the new @rfjs/data-schema-ui package; the app-level shared component is removed (import-path-only change for metadata-builder and table-builder).
- 8d3709b: table-builder: resource-centric data source — one resource (± protocol) seeded by meta.json import / pasted rows / the sample; an offline-vs-live preview toggle replaces the memory/HTTP transport row, and the offline preview now queries the resource's own rows (fixes the imported-rows vs in-memory divergence). Adds a collapsible ToolIntro explainer to table-builder and metadata-builder.
- 10868db: Fix the restore-before-persist localStorage race in ToolIntro and metadata-builder: the persist effect's mount run fired with pre-restore defaults, transiently clobbering the stored value before the restore state landed. The persist effect now skips exactly its first run.
- 09d2a78: Studio visual sweep: table-builder, form-builder, flow-builder and bpmn-viewer
  now use the shared studio language (ToolEyebrow / ToolTabs / SectionCard /
  FragmentBar / ToolIntro), matching the metadata-builder reference. The two
  canvas tools (flow-builder, bpmn-viewer) gain studio chrome — a tab-strip /
  slab-framed card, controls in the card header, a gold status FragmentBar, and
  a ToolIntro — around the unchanged React Flow / bpmn-js surface.
- 394c162: Roll the collapsible ToolIntro explainer out to the remaining 15 web tools, and consolidate its control strings into shared central ToolUI keys (introQuestion/introExpand/introCollapse/introDismiss).
- 5f5ef7f: Unify the 15 showcase tools' shell visual language to the metadata-studio look: extract shared ToolEyebrow / SectionCard (solo + tab + collapsible) / ToolTabs, replace the hand-rolled section-card recipes (static and collapsible) and the duplicated tab bar, roll the eyebrow out to every tool, and flatten the ToolIntro wrap to a single column. Adds the D2 flourishes: tab-strip header + gold fragment bar on the compiled-query/eval outputs, and a dashed canvas around the filter-tree editors.
- Updated dependencies [a25b436]
- Updated dependencies [91936d5]
- Updated dependencies [0435d6b]
- Updated dependencies [246901f]
- Updated dependencies [f3fc709]
- Updated dependencies [add6efc]
- Updated dependencies [d5ec0f4]
- Updated dependencies [5e6f6ac]
- Updated dependencies [3b4cc8f]
- Updated dependencies [ddf2103]
- Updated dependencies [f2c1372]
- Updated dependencies [9fd56c7]
- Updated dependencies [1dac428]
- Updated dependencies [94d76d7]
- Updated dependencies [d246663]
- Updated dependencies [a42f73d]
- Updated dependencies [2dff4e6]
- Updated dependencies [f656b1a]
- Updated dependencies [4cac893]
- Updated dependencies [4cac893]
- Updated dependencies [1036caf]
- Updated dependencies [9bf3b3d]
- Updated dependencies [029af65]
- Updated dependencies [f2c1372]
- Updated dependencies [1aa5a4c]
- Updated dependencies [9855008]
- Updated dependencies [e8ff5da]
- Updated dependencies [696edef]
- Updated dependencies [48e6e74]
- Updated dependencies [39695f4]
- Updated dependencies [11a5caa]
- Updated dependencies [024eacb]
- Updated dependencies [8e37962]
- Updated dependencies [6ee5368]
- Updated dependencies [54b3b32]
  - @rfjs/ai-assist@0.1.0
  - @rfjs/ai-assist-ui@0.0.1
  - @rfjs/data-schema@0.1.0
  - @rfjs/data-schema-ui@0.1.0
  - @rfjs/decision-table@0.1.0
  - @rfjs/es-client@0.1.0
  - @rfjs/filter-builder@0.1.0
  - @rfjs/es-query@0.1.0
  - @rfjs/flow-core@0.1.0
  - @rfjs/form-builder@0.1.0
  - @rfjs/form-builder-ui@0.1.0
  - @rfjs/web-ui@0.1.0
  - @rfjs/table-builder-ui@0.1.0
  - @rfjs/jwt@0.2.0
  - @rfjs/pg-filter@0.0.1
  - @rfjs/table-builder@0.1.0
  - @rfjs/filter-builder-ui@0.0.1
  - @rfjs/web-core@0.0.1

## 0.1.1

### Patch Changes

- Updated dependencies [333b1b5]
- Updated dependencies [a72251f]
  - @rfjs/data-transform@0.1.1
  - @rfjs/object-utils@0.2.1

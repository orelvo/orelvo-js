# orelvo-js

The `@orelvo/*` TypeScript packages: one filter tree that runs in memory or compiles to PostgreSQL, MongoDB and Elasticsearch, plus form, table, flow and decision-table builders on top of it.

Showcase and interactive tools: [js.orelvo.com](https://js.orelvo.com) (source in `apps/web`).

> **Status:** nothing is on npm yet. Every package stays `"private": true` until its review group is cleared.

## Packages

### Libraries

| Package | Description |
|---------|-------------|
| [@orelvo/ai-assist](packages/ai-assist) | Bring-your-own-key AI assistance for editors — settings, streaming client, storage adapter, server proxy handler |
| [@orelvo/data-expr](packages/data-expr) | Safe JSON expression engine (JSONata wrapper) — compile-once eval, DoS guards, no `eval` |
| [@orelvo/data-filter](packages/data-filter) | In-memory filtering & mapping — scalar/object/array/elemmatch conditions, computed `=` expressions, logic operators |
| [@orelvo/data-label](packages/data-label) | Compose display label strings from data paths, value maps, and templates |
| [@orelvo/data-schema](packages/data-schema) | Data resource metadata contract — fields, pagination/sort protocol, response paths, with infer/build/extract helpers |
| [@orelvo/data-transform](packages/data-transform) | Data type transformation utilities — typeTransfer, jsonbTransfer, toBoolean, toDateString |
| [@orelvo/decision-table](packages/decision-table) | DMN-style decision table — filter-builder conditions, constant or `=` expression outputs, first/collect hit policies |
| [@orelvo/es-client](packages/es-client) | Elasticsearch / OpenSearch execution layer — client-agnostic search, pagination, highlight over `es-query` |
| [@orelvo/es-query](packages/es-query) | Compile a filter tree to Elasticsearch / OpenSearch Query DSL |
| [@orelvo/filter-builder](packages/filter-builder) | Framework-agnostic canonical filter-tree — edit model, schema inference, reverse parse, compile to the SQL/in-memory engines below |
| [@orelvo/flow-core](packages/flow-core) | Flow document contract and pure state-machine runtime for approval flows |
| [@orelvo/form-builder](packages/form-builder) | Framework-agnostic config-driven form model with zod schema derivation |
| [@orelvo/jsonb-query](packages/jsonb-query) | PostgreSQL JSONB SQL query builder (WHERE/ORDER BY; legacy + jsonpath dialects) |
| [@orelvo/jwt](packages/jwt) | JWT sign, verify, and decode helper |
| [@orelvo/mongo-query](packages/mongo-query) | MongoDB query builder from structured filter metadata |
| [@orelvo/object-utils](packages/object-utils) | Object utilities — flatten, keysToNested, toJSONString, toFlatString |
| [@orelvo/pg-filter](packages/pg-filter) | Unified PostgreSQL filter builder — nests column + JSONB conditions in one tree, with sort and pagination |
| [@orelvo/pg-toolkit](packages/pg-toolkit) | PostgreSQL utilities for Drizzle, Prisma, Kysely, and TypeORM |
| [@orelvo/retry](packages/retry) | Retry helper with configurable delay and max attempts |
| [@orelvo/sql-filter](packages/sql-filter) | Generic boolean filter-group → parameterized SQL with pluggable leaf renderers |
| [@orelvo/table-builder](packages/table-builder) | Config-driven read-only data table engine over `data-schema` |

The four filter packages layer together: `sql-filter` (generic engine) ← `pg-filter` / `jsonb-query` (Postgres specialists), with `filter-builder` as the high-level tree model that compiles to any of them (or to in-memory `data-filter`).

### Internal Packages (never published)

| Package | Description |
|---------|-------------|
| @orelvo/ai-assist-ui, bpmn-ui, data-schema-ui, filter-builder-ui, form-builder-ui, table-builder-ui | React components over the matching library, used by `apps/web` |
| @orelvo/web-core | Tool/package registry and zod schemas for `apps/web` |
| @orelvo/web-ui | Design tokens, Tailwind preset, and shadcn components |

## Development

```bash
pnpm install
pnpm build        # packages must be built before typecheck/test
pnpm test
pnpm dev -F web   # showcase on http://localhost:3000
```

## History

This repository continues [royfw/rfjs](https://github.com/royfw/rfjs), with its history. The `@rfjs/*` packages on npm come from there.

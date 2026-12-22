# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

**orelvo-js** is a Turborepo monorepo holding the `@orelvo/*` TypeScript packages and their showcase site. It continues `royfw/rfjs` (history kept); the templates, `api`, `workbench`, `libs/` and `tpl-toolkit` stayed there.

1. **Packages** (`packages/`) — the libraries. Every one is `"private": true` until its review group is cleared for npm.
2. **App** (`apps/web`) — the showcase at https://js.orelvo.com, deployed by Vercel.

## Environment

- **Node**: >=18 (see `.nvmrc` for current version)
- **Package manager**: pnpm >=10.24.0 (enforced by `packageManager` and the strict settings in `.npmrc`)
- **TypeScript**: 5.7+

## Common Commands

All root-level commands delegate to Turborepo. Run from repo root unless noted.

```bash
pnpm install              # install dependencies (use --frozen-lockfile in CI)
pnpm build                # build all apps and packages
pnpm build:packages       # build only @orelvo/* packages
pnpm dev                  # start the app dev servers (apps/*); see note below
pnpm dev -F web           # start only one app/package's dev server
pnpm test                 # run all tests
pnpm lint                 # lint all packages
pnpm typecheck            # type check all packages
pnpm format               # prettier write
pnpm commit               # commitizen (conventional commits)
```

`pnpm dev` runs `scripts/dev.mjs`: with no filter it scopes to the app dev servers (`--filter=./apps/*`) so the ~25 package watchers don't all start at once (that trips the inotify watch limit); pass `-F`/`--filter` and it steps aside so turbo scopes to exactly what you asked (`pnpm dev -F web` → only `web`). All run with `--concurrency=22`. `pnpm dev:all` still starts every package's watcher. `web` runs on port 3000.

### Per-package commands

Each package/app has its own `package.json` with tasks. Common patterns:
- `pnpm --filter <pkg-name> <command>` — run a command in a specific package
- `pnpm -F web dev` — start the showcase dev server
- `pnpm -F @orelvo/pg-toolkit test` — test a specific library

### Testing

Tests use **Vitest** across the monorepo. Most testable packages have a `vitest.config.mts` (unit); a handful (e.g. `pg-toolkit`, `jsonb-query`) also have a `vitest.config.e2e.mts` (E2E). `apps/web` runs `vitest run` directly.

```bash
pnpm test                 # run all tests via turbo
pnpm -F <pkg> vitest:run  # run unit tests for a package
pnpm -F <pkg> vitest:e2e:run  # run E2E tests for a package
pnpm -F <pkg> vitest      # interactive watch mode
```

## Repository Structure

```
apps/web/                 # Next.js showcase (port 3000)

packages/
  # --- libraries, to be published as @orelvo/* ---
  sql-filter/ jsonb-query/ pg-filter/        # PostgreSQL filter stack (review group 1)
  data-filter/ mongo-query/ es-query/ es-client/   # other execution targets
  filter-builder/                            # canonical filter tree, compiles to the engines above
  data-schema/ form-builder/ table-builder/ flow-core/ decision-table/   # config-driven builders
  data-expr/ data-label/ data-transform/ object-utils/ jwt/ retry/ pg-toolkit/ ai-assist/   # utilities
  # --- internal, never published ---
  *-ui/                                      # React layers (web-ui = design system)
  web-core/                                  # tool/package registry for apps/web
```

## Package Source Layout (`packages/*/src`)

Package `src/` structure is **size-driven, not uniform** — don't force every package into the same shape:

- **Flat** (modules directly under `src/`) for small, single-purpose packages (≤ ~7 source modules). Examples: `data-expr`, `data-label`, `object-utils`, `data-transform`, `mongo-query`, `jwt`, `retry`.
- **Subfolders by responsibility** once a package crosses ~8 source modules *or* has a clear sub-domain. Each subfolder gets a barrel `index.ts`. Examples: `data-filter` (`alias/`, `filter/`, `match/`, `path/`, `types/`), `pg-toolkit` (`pure/` vs side-effecting `admin/`), `jsonb-query` (`dialect/` groups the base contract + `legacy`/`jsonpath` dialects + jsonpath `escape`).

Conventions that hold regardless of shape:
- **Co-locate tests**: `*.spec.ts` next to the source it covers (the vitest glob is `src/**/*.spec.ts`).
- **One barrel per folder**: a subfolder's `index.ts` re-exports its public surface; the package root `src/index.ts` is the only entry in `package.json` `exports` (no deep subpaths) — so internal moves never change the published API.
- **File naming**: PascalCase for class modules (`TextMatch.ts`, `NumericMatch.ts`), camelCase for function/util modules (`matchQuery.ts`, `objectCompare.ts`).

When a package outgrows flat, group by **what changes together** (responsibility/sub-domain), not by technical layer.

## Filter / Query-Builder Package Stack

Several packages compose into one filter pipeline (they are **layered, not redundant**). The shared mental model is a **filter tree** — nested `and`/`or`/`nor`/`not` groups whose leaves are field conditions — that gets *built* in the UI and *compiled* to different execution targets.

Execution engines (low level, each independently usable):
- **`sql-filter`** — the generic core. Walks a `FilterGroup<L>` tree and emits parameterized SQL, delegating each leaf to a pluggable `renderLeaf`. Zero deps. Knows tree/logic, not what a leaf means.
- **`jsonb-query`** — JSONB specialist. Compiles filter metadata into PG `WHERE`/`ORDER BY` over a JSONB column (`legacy` `#>>`+cast dialect or `jsonpath` for PG12+). Zero deps, standalone.
- **`pg-filter`** — composes `sql-filter` + `jsonb-query`. A single tree mixes `target: 'column'` leaves (plain SQL columns) and `target: 'jsonb'` leaves (paths into a JSONB column); `buildPgFilter` emits unified `where`/`orderBy`/`limit`/`offset`/`values`.
- **`data-filter`** — the in-memory engine (not SQL): evaluates the same tree shape against JS objects.

Orchestration (high level):
- **`filter-builder`** — framework-agnostic **canonical tree** with stable node IDs (`BuilderGroup`/`BuilderCondition`) for editing. Provides tree-ops (add/remove/update), schema inference from data, **reverse parse** (compiled result → tree), live in-memory match, and a registry of **engines** (`getEngine('pg-filter'|'jsonb'|'data-filter')`) that compile the tree to each target. `treeToFilterGroup` strips IDs to the shared `FilterGroupLike`; `treeToPgFilterGroup` produces a `pg-filter` group.
- **`filter-builder-ui`** — thin React layer over `filter-builder`: `<FilterTreeEditor>` + `useFilterTree()` hook, styled with `@orelvo/web-ui`, labels-as-props. It edits/holds tree state only; compilation/execution stays in `filter-builder`. Consumed via Next.js `transpilePackages` (no build step).

Rule of thumb: **edit** with `filter-builder(-ui)`, **execute** with `pg-filter`/`jsonb-query`/`sql-filter`/`data-filter`. Don't reach into an engine directly from UI code; go through `filter-builder`'s engine registry.

## Web App Architecture (`apps/web`)

The site is **registry-driven**. `@orelvo/web-core` holds the single source of truth: `toolRegistry` (each tool has `id`/`category`/`surface`/`status`/`relatedPackages`) and `packageRegistry` (the `@orelvo/*` catalog), all Zod-validated. Nav and routing derive from them — there is no hardcoded menu. Set a package's `npm` field only after its first publish; the install command on its page depends on it.

Each tool lives in `src/tools/<tool>/` as a self-contained module: `index.ts` (a `ToolModule` descriptor), `ui.tsx` (`"use client"`), a pure logic file, `messages.ts` (i18n), and co-located `*.spec.ts`. The `*-ui` packages are pulled in via Next.js **`transpilePackages`** (no build step).

## CI and Releases

- `.github/workflows/ci.yml` runs build, typecheck and unit tests on every PR and on `main`. `ci-e2e-jsonb-query.yml` runs the jsonb-query suite against real PostgreSQL versions.
- **Never run `changeset version` or `changeset publish` locally.** Add a changeset with `pnpm changeset:add`; GitHub Actions does the rest.
- Hold a package back from npm with `"private": true`. The `ignore` list in `.changeset/config.json` does **not** stop `changeset publish`.
- `typecheck` and `test` read the built `dist` of upstream packages. After switching branches, run `pnpm install --frozen-lockfile` and `pnpm build` if results look wrong.

## Git Hooks

- **pre-commit**: runs `turbo run lint-staged test --affected`
- **commit-msg**: runs `commitlint --edit` (conventional commits)

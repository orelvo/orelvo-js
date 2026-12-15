# api

Fastify REST API (bundled with esbuild). It serves the `apps/workbench` dataset
endpoints, wiring `@orelvo/core` use cases over `@orelvo/db` (PostgreSQL).

## Architecture

Layered Fastify app:

- `src/delivery/` — HTTP layer (routes + handlers per module, e.g. `dataset/`)
- `src/infrastructures/` — app/plugin/server bootstrap; `datasource/` wires
  `createDb()` → `makeDatasetRepository(db)` → use cases
- `src/helpers/` — route helpers, pino transport config
- `src/utils/` — shared utilities

See the root [`CLAUDE.md`](../../CLAUDE.md) ("Workbench Stack") for the full
`workbench → api → @orelvo/core → @orelvo/db` data flow.

## Develop

Run from the repo root with a package filter (or omit `-F api` inside this dir):

```bash
pnpm -F api dev        # watch build (esbuild) + typecheck
pnpm -F api build      # production bundle to ./dist
pnpm -F api test       # unit tests (vitest)
pnpm -F api test:e2e   # e2e tests
pnpm -F api lint
```

`PORT` defaults to `3000`; set it when running alongside `web` (also 3000).
The dataset endpoints need a PostgreSQL connection — provide `DATABASE_URL`
(see `src/configs.ts`).

## Environment and CORS

`NODE_ENV` defaults to `production` when unset, so a deploy that forgets it fails closed.
The `dev` script sets `NODE_ENV=local`; set it yourself for any other local run
(e.g. `NODE_ENV=development node dist/main.js`). Vitest sets `NODE_ENV=test` on its own.

| Variable | Effect |
| --- | --- |
| `ALLOWED_ORIGINS` | Comma-separated origins that CORS (with credentials) accepts outside dev |
| `CORS_ALLOW_ALL` | `true` accepts every origin even outside dev. Opt-in; never set it in production |

Every origin is also accepted when `NODE_ENV` is explicitly `local`, `development` or `test`.

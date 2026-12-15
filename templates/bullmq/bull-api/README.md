# bull-api

This project is a `royfw/rfjs#main/templates/apps/fastify-esbuild` template for creating a new project using the [start-ts-by](https://www.npmjs.com/package/start-ts-by) CLI.

## Getting Started

```bash
# 1. Install dependencies
npm install
## or pnpm
pnpm install
# 2. Run the project
npm run dev
# 3. Build the project
npm run build
# 4. Run tests
npm run test
# 5. Run lint
npm run lint
```

## Environment and CORS

`NODE_ENV` defaults to `production` when unset, so a deploy that forgets it fails closed.
The `dev` script sets `NODE_ENV=local`; set it yourself for any other local run
(e.g. `NODE_ENV=development node dist/main.js`). Vitest sets `NODE_ENV=test` on its own.

| Variable | Effect |
| --- | --- |
| `ALLOWED_ORIGINS` | Comma-separated origins that CORS (with credentials) accepts outside dev |
| `CORS_ALLOW_ALL` | `true` accepts every origin even outside dev. Opt-in; never set it in production |

Every origin is also accepted when `NODE_ENV` is explicitly `local`, `development` or `test`.

## Release

```bash
# 1. Release the project
npx standard-version
## or
npm run release
# dry run
npm run release -- --dry-run

# 2. Release the project with version
npm run release -- --version 1.0.0
```

## Reference

- [Original README](./START_BY_README.md)

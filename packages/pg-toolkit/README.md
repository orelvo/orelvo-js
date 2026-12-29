# @orelvo/pg-toolkit

A utility toolkit for PostgreSQL, designed to share common functionality and management scripts across different ORMs (Drizzle, Prisma, Kysely, TypeORM).

## Features

### Admin
Provides database-level management functions, useful for CI/CD or environment initialization.
- `ensureSeedHistoryTable`: Creates and manages a seed execution history table (`__seed_history`).
- `checkSeedExecuted`: Checks if a specific seed has already been executed.
- `recordSeedExecution`: Records the execution status of a seed.
- `checkAndCreateDB`: Checks and automatically creates the database. The admin connection uses every parameter of the connection string and changes only the database, so TLS settings apply, and `statement_timeout`, `query_timeout` and `options` also apply to `CREATE DATABASE`. Without a database name in the connection string, it is the one `pg` would connect to: `PGDATABASE`, else the name of the user.
- `checkAndCreateSchema`: Checks and automatically creates Schemas.

### Pure
Utility functions that do not depend on database connections.
- `getConnectionStringInfo`: Parses Connection Strings, handling logic for `schema` parameters and merging `search_path` options.
- `getOptionsSchemas`: Reads the schema names of the `search_path` in an `options` value.
- `quoteIdent`: Quotes an identifier for use in SQL.

### Schema names

- `?schema=App` and the `targetSchema` argument are exact names. `getConnectionStringInfo` quotes and escapes them in `search_path` when needed, so the connection uses the schema that `checkAndCreateSchema` creates, also with upper case or spaces.
- `search_path` in `options` is read the way the server reads it: `-c search_path=App` means `app`, `-c search_path="App"` means `App`, the last one counts when there are several, and `--search_path=app` works too. `finalSchema` and `optionsSchemas` are plain names without quotes.
- A space inside a name needs a backslash: `-c search_path="My\ Schema"`. For a list that the server would refuse, `getConnectionStringInfo` and `getOptionsSchemas` throw.
- `"$user"` stands for the name of the current role, so it is listed in `optionsSchemas` but never becomes `finalSchema`.
- `finalConnectionString` is for `pg` and ORMs. `psql` and other libpq tools refuse the `schema` parameter.

## Installation

```bash
npm install @orelvo/pg-toolkit pg
# or
pnpm add @orelvo/pg-toolkit pg
```

`pg` is needed for `@orelvo/pg-toolkit/admin` only. TypeScript projects also need `@types/pg` for it.

## Usage Example

### Managing Seed History

```typescript
import { ensureSeedHistoryTable, checkSeedExecuted, recordSeedExecution } from '@orelvo/pg-toolkit/admin';
import { Client } from 'pg';

const client = new Client(process.env.DATABASE_URL);
await client.connect();

try {
  // Ensure history table exists
  await ensureSeedHistoryTable(client);

  // Check and execute
  if (!await checkSeedExecuted(client, 'init_data')) {
    // await runMySeed();
    await recordSeedExecution(client, 'init_data');
  }
} finally {
  await client.end(); // close the connection, or the script never exits
}
```
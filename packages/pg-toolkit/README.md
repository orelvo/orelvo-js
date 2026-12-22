# @orelvo/pg-toolkit

A utility toolkit for PostgreSQL, designed to share common functionality and management scripts across different ORMs (Drizzle, Prisma, Kysely, TypeORM).

## Features

### Admin
Provides database-level management functions, useful for CI/CD or environment initialization.
- `ensureSeedHistoryTable`: Creates and manages a seed execution history table (`__seed_history`).
- `checkSeedExecuted`: Checks if a specific seed has already been executed.
- `recordSeedExecution`: Records the execution status of a seed.
- `checkAndCreateDB`: Checks and automatically creates the database. The admin connection uses every parameter of the connection string and changes only the database, so TLS settings apply, and `statement_timeout`, `query_timeout` and `options` also apply to `CREATE DATABASE`.
- `checkAndCreateSchema`: Checks and automatically creates Schemas.

### Pure
Utility functions that do not depend on database connections.
- `getConnectionStringInfo`: Parses Connection Strings, handling logic for `schema` parameters and merging `search_path` options.

## Installation

```bash
npm install @orelvo/pg-toolkit
# or
pnpm add @orelvo/pg-toolkit
```

## Usage Example

### Managing Seed History

```typescript
import { ensureSeedHistoryTable, checkSeedExecuted, recordSeedExecution } from '@orelvo/pg-toolkit/admin';
import { Client } from 'pg';

const client = new Client(process.env.DATABASE_URL);
await client.connect();

// Ensure history table exists
await ensureSeedHistoryTable(client);

// Check and execute
if (!await checkSeedExecuted(client, 'init_data')) {
  // await runMySeed();
  await recordSeedExecution(client, 'init_data');
}
```
import { Client } from 'pg';
import { quoteIdent } from '../pure/identifier';
import { toPgConfig } from './client-config';

export async function checkAndCreateDB(connectionString: string): Promise<void> {
  // Connect to the `postgres` admin database with every other parameter unchanged.
  // Re-serialising a URL string here would corrupt credentials containing
  // URL-special characters (e.g. `@`, `:`).
  const config = toPgConfig(connectionString);
  // Without a name, let pg pick the one a connection would get: PGDATABASE, else the user name.
  const targetDb = config.database || new Client(config).database;
  if (!targetDb) throw new Error('No database name, and no user name to derive it from');
  const client = new Client({ ...config, database: 'postgres' });
  let isConnected = false;

  try {
    await client.connect();
    isConnected = true;
    const res = await client.query(`SELECT 1 FROM pg_database WHERE datname = $1`, [
      targetDb,
    ]);

    if (res.rowCount === 0) {
      await client.query(`CREATE DATABASE ${quoteIdent(targetDb)}`);
    }
  } catch (error) {
    // eslint-disable-next-line @typescript-eslint/restrict-template-expressions
    console.error(`Failed to ensure database exists: ${error}`);
    throw error;
  } finally {
    if (isConnected) {
      await client.end();
    }
  }
}

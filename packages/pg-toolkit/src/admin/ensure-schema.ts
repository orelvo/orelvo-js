import { Client } from 'pg';
import { quoteIdent } from '../pure/identifier';
import { toPgConfig } from './client-config';

export async function checkAndCreateSchema(
  connectionString: string,
  schemas: string[],
): Promise<void> {
  const client = new Client(toPgConfig(connectionString));
  let isConnected = false;

  try {
    await client.connect();
    isConnected = true;
    for (const schema of schemas) {
      await client.query(`CREATE SCHEMA IF NOT EXISTS ${quoteIdent(schema)}`);
    }
  } catch (error) {
    // eslint-disable-next-line @typescript-eslint/restrict-template-expressions
    console.error(`Failed to ensure schema exists: ${error}`);
    throw error;
  } finally {
    if (isConnected) {
      await client.end();
    }
  }
}

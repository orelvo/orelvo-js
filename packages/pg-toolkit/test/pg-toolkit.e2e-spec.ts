/**
 * E2E tests against real PostgreSQL. `pnpm -F @orelvo/pg-toolkit test:e2e` starts the
 * servers and sets the variables; a suite without its variable is skipped.
 *
 * PG_E2E_URLS: comma-separated connection strings of servers without TLS.
 * PG_E2E_TLS_URL: a server that refuses plaintext. PG_E2E_CERTS: its certificates.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client } from 'pg';
import {
  checkAndCreateDB,
  checkAndCreateSchema,
  checkSeedExecuted,
  ensureSeedHistoryTable,
  recordSeedExecution,
} from '../src/admin';
import { getConnectionStringInfo, getOptionsSchemas, quoteIdent } from '../src';

const URLS = (process.env.PG_E2E_URLS ?? '').split(',').filter(Boolean);
const TLS_URL = process.env.PG_E2E_TLS_URL ?? '';
const CERTS = process.env.PG_E2E_CERTS ?? '';

function withParams(base: string, params: Record<string, string>, database?: string) {
  const url = new URL(base);
  if (database) url.pathname = `/${encodeURIComponent(database)}`;
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  return url.toString();
}

async function query<T>(connectionString: string, sql: string, values?: unknown[]) {
  const client = new Client(connectionString);
  await client.connect();
  try {
    return (await client.query(sql, values)).rows as T[];
  } finally {
    await client.end();
  }
}

const databaseExists = async (url: string, name: string) =>
  (await query(url, 'SELECT 1 FROM pg_database WHERE datname = $1', [name])).length === 1;

if (URLS.length === 0) {
  describe.skip('PostgreSQL (PG_E2E_URLS is not set)', () => it('skipped', () => {}));
}

describe.each(URLS.map((url) => [new URL(url).port, url]))(
  'PostgreSQL on port %s',
  (_, url) => {
    const DB = `Toolkit "e2e" ${process.pid}`;
    const dbUrl = withParams(url, {}, DB);

    it('creates the database a connection without a database name goes to', async () => {
      const role = `toolkit_e2e_${process.pid}`;
      const own = new URL(url);
      own.username = role;
      own.password = 'e2e';
      own.pathname = '';
      await query(url, `CREATE ROLE ${role} LOGIN CREATEDB PASSWORD 'e2e'`);
      try {
        await checkAndCreateDB(own.toString());
        expect(await query(own.toString(), 'SELECT current_database() AS name')).toEqual([
          { name: role },
        ]);
      } finally {
        await query(url, `DROP DATABASE IF EXISTS ${role}`);
        await query(url, `DROP ROLE ${role}`);
      }
    });

    beforeAll(async () => {
      await checkAndCreateDB(dbUrl);
    });

    afterAll(async () => {
      await query(url, `DROP DATABASE IF EXISTS ${quoteIdent(DB)}`);
    });

    it('creates the database once', async () => {
      expect(await databaseExists(url, DB)).toBe(true);
      await checkAndCreateDB(dbUrl);
    });

    it.each([
      'app',
      'App',
      'My Schema',
      'a"b',
      'a\\b',
      'a,b',
      '1a',
      'ÄB',
      'select',
      'x -c role=none',
    ])(
      'the schema that is created is the one the connection uses: %s',
      async (schema) => {
        const given = withParams(dbUrl, { schema });
        const { finalSchema, finalConnectionString } = getConnectionStringInfo(given);
        await checkAndCreateSchema(finalConnectionString, [finalSchema]);
        await checkAndCreateSchema(finalConnectionString, [finalSchema]);

        const client = new Client(finalConnectionString);
        await client.connect();
        try {
          await ensureSeedHistoryTable(client);
          await ensureSeedHistoryTable(client);
          expect(await checkSeedExecuted(client, 'init')).toBe(false);
          await recordSeedExecution(client, 'init');
          expect(await checkSeedExecuted(client, 'init')).toBe(true);
          await expect(recordSeedExecution(client, 'init')).rejects.toThrow(/unique/);
        } finally {
          await client.end();
        }

        const tables = await query(
          dbUrl,
          "SELECT 1 FROM pg_tables WHERE tablename = '__seed_history' AND schemaname = $1",
          [schema],
        );
        expect(tables).toHaveLength(1);
      },
    );

    describe('getOptionsSchemas reads options the way the server does', () => {
      const NAMES = [
        'a',
        'b',
        'myschema',
        'MySchema',
        'My Schema',
        'a,b',
        'a"b',
        'a\\b',
        'Äb',
        'ÄB',
      ];

      beforeAll(async () => {
        await checkAndCreateSchema(dbUrl, NAMES);
      });

      it.each([
        '-c search_path=a,b',
        '-csearch_path=a',
        '--search_path=a',
        '--search-path=a',
        '-c search-path=a',
        '-c SEARCH_PATH=a',
        '-c search_path=MySchema',
        '-c search_path="MySchema"',
        '-c search_path="My\\ Schema",a',
        '-c search_path=a,\\ b',
        '-c search_path="a,b"',
        '-c search_path="a""b"',
        '-c search_path="a\\\\b"',
        '-c search_path=ÄB',
        '-c search_path=""',
        '-c search_path=',
        '-c search_path=a -c search_path=b',
        '-c application_name=x\\ search_path=a -c search_path=b',
      ])('%s', async (options) => {
        const [{ schemas }] = await query<{ schemas: string[] }>(
          withParams(dbUrl, { options }),
          'SELECT current_schemas(false)::text[] AS schemas',
        );
        expect(getOptionsSchemas(options)).toEqual(schemas);
      });

      it.each([
        '-c search_path="My Schema",public',
        '-c search_path=a, b',
        '-c search_path=a,,b',
        '-c search_path=a\\ b',
      ])('refused by both: %s', async (options) => {
        expect(() => getOptionsSchemas(options)).toThrow();
        await expect(query(withParams(dbUrl, { options }), 'SELECT 1')).rejects.toThrow(
          /search_path|command-line argument/,
        );
      });
    });

    it('does not fall back to plaintext when TLS is asked for', async () => {
      for (const params of ['sslmode=require', 'ssl=require', 'ssl=no-verify']) {
        await expect(checkAndCreateDB(`${dbUrl}?${params}`)).rejects.toThrow(
          /does not support SSL/,
        );
      }
    });
  },
);

describe.skipIf(!TLS_URL)('PostgreSQL that refuses plaintext', () => {
  const NO_VERIFY = withParams(TLS_URL || 'postgres://unused', { sslmode: 'no-verify' });
  const ca = { sslrootcert: `${CERTS}/ca.crt` };
  const clientCert = { sslcert: `${CERTS}/client.crt`, sslkey: `${CERTS}/client.key` };

  async function createBoth(params: Record<string, string>, base = TLS_URL) {
    const name = `tls_${process.pid}`;
    const url = withParams(base, params, name);
    try {
      await checkAndCreateDB(url);
      await checkAndCreateSchema(url, ['App']);
      return await databaseExists(NO_VERIFY, name);
    } finally {
      await query(NO_VERIFY, `DROP DATABASE IF EXISTS ${name}`);
    }
  }

  it.each<[string, Record<string, string>]>([
    ['sslmode=no-verify', { sslmode: 'no-verify' }],
    ['ssl=no-verify', { ssl: 'no-verify' }],
    ['libpq sslmode=require', { uselibpqcompat: 'true', sslmode: 'require' }],
    ['sslmode=verify-full with the CA', { sslmode: 'verify-full', ...ca }],
    ['only the CA', ca],
  ])('connects: %s', async (_, params) => {
    expect(await createBoth(params)).toBe(true);
  });

  it('logs in with a client certificate', async () => {
    const base = new URL(TLS_URL);
    base.username = 'cert_user';
    base.password = '';
    const params = { sslmode: 'verify-full', ...ca };
    expect(await createBoth({ ...params, ...clientCert }, base.toString())).toBe(true);
    await expect(createBoth(params, base.toString())).rejects.toThrow(/certificate/);
  });

  it.each<[string, Record<string, string>, RegExp]>([
    ['no TLS setting', {}, /no encryption|SSL off/],
    ['sslmode=disable', { sslmode: 'disable' }, /no encryption|SSL off/],
    ['ssl=false', { ssl: 'false' }, /no encryption|SSL off/],
    // Given to pg as they are, these strings crash the process.
    ['ssl=require without the CA', { ssl: 'require' }, /certificate/],
    ['ssl=verify-full without the CA', { ssl: 'verify-full' }, /certificate/],
    ['sslmode=require without the CA', { sslmode: 'require' }, /certificate/],
    [
      'sslmode=verify-full with another CA',
      { sslmode: 'verify-full', sslrootcert: `${CERTS}/other-ca.crt` },
      /certificate/,
    ],
  ])('refuses: %s', async (_, params, error) => {
    await expect(createBoth(params)).rejects.toThrow(error);
  });
});

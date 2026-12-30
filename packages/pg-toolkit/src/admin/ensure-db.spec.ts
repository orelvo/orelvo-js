import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { checkAndCreateDB } from './ensure-db';
import { checkAndCreateSchema } from './ensure-schema';
import { fileURLToPath } from 'node:url';
import { Client, type ClientConfig } from 'pg';

vi.mock('pg', () => {
  const mClient = {
    connect: vi.fn(),
    query: vi.fn(),
    end: vi.fn(),
  };
  return {
    Client: vi.fn(() => mClient),
  };
});

describe('checkAndCreateDB', () => {
  const mockConnect = vi.fn();
  const mockQuery = vi.fn();
  const mockEnd = vi.fn();

  beforeEach(() => {
    vi.mocked(Client).mockImplementation(
      () =>
        ({
          connect: mockConnect,
          query: mockQuery,
          end: mockEnd,
        }) as unknown as Client,
    );
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('should create database if it does not exist', async () => {
    mockConnect.mockResolvedValue(undefined);
    // First query checks existence (returns 0 rows)
    // Second query creates database
    mockQuery
      .mockResolvedValueOnce({ rowCount: 0 })
      .mockResolvedValueOnce({ rowCount: 1 });

    await checkAndCreateDB('postgres://user:pass@localhost:5432/target_db');

    expect(Client).toHaveBeenCalled();
    expect(mockConnect).toHaveBeenCalled();
    // Check existence query
    expect(mockQuery).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining('SELECT 1 FROM pg_database'),
      ['target_db'],
    );
    // Create query
    expect(mockQuery).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining('CREATE DATABASE "target_db"'),
    );
    expect(mockEnd).toHaveBeenCalled();
  });

  it('should not create database if it already exists', async () => {
    mockConnect.mockResolvedValue(undefined);
    mockQuery.mockResolvedValueOnce({ rowCount: 1 }); // Exists

    await checkAndCreateDB('postgres://user:pass@localhost:5432/target_db');

    expect(mockQuery).toHaveBeenCalledTimes(1); // Only check test
    expect(mockQuery).not.toHaveBeenCalledWith(
      expect.stringContaining('CREATE DATABASE'),
    );
    expect(mockEnd).toHaveBeenCalled();
  });

  it('writes nothing to the console when it creates a database', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    mockQuery.mockResolvedValueOnce({ rowCount: 0 });

    await checkAndCreateDB('postgres://user:pass@localhost:5432/target_db');

    expect(log).not.toHaveBeenCalled();
    log.mockRestore();
  });

  describe('without a database name', () => {
    beforeEach(async () => {
      // pg decides which database a connection gets; a real Client does not connect here.
      const pg = await vi.importActual<typeof import('pg')>('pg');
      vi.mocked(Client).mockImplementation(((config: ClientConfig) =>
        Object.assign(new pg.Client(config), {
          connect: mockConnect,
          query: mockQuery,
          end: mockEnd,
        })) as never);
      mockQuery.mockResolvedValueOnce({ rowCount: 0 });
    });

    afterEach(() => {
      vi.unstubAllEnvs();
    });

    it.each(['postgres://alice:pass@localhost:5432', 'postgres://alice:pass@localhost/'])(
      'creates the one pg connects to, named after the user: %s',
      async (url) => {
        vi.stubEnv('PGDATABASE', undefined);
        await checkAndCreateDB(url);
        expect(mockQuery).toHaveBeenNthCalledWith(1, expect.any(String), ['alice']);
        expect(mockQuery).toHaveBeenNthCalledWith(2, 'CREATE DATABASE "alice"');
      },
    );

    it('creates the one in PGDATABASE', async () => {
      vi.stubEnv('PGDATABASE', 'from_env');
      await checkAndCreateDB('postgres://alice:pass@localhost:5432');
      expect(mockQuery).toHaveBeenNthCalledWith(2, 'CREATE DATABASE "from_env"');
    });
  });

  it('should handle admin connection string derivation', async () => {
    mockConnect.mockResolvedValue(undefined);
    mockQuery.mockResolvedValueOnce({ rowCount: 1 });

    await checkAndCreateDB('postgres://user:pass@localhost:5432/target_db');

    // Admin connection targets the `postgres` database, derived from the parsed
    // fields rather than a hand-rebuilt connection string.
    expect(Client).toHaveBeenCalledWith(
      expect.objectContaining({
        host: 'localhost',
        port: 5432,
        user: 'user',
        password: 'pass',
        database: 'postgres',
      }),
    );
  });

  it('preserves a password containing URL-special characters', async () => {
    mockConnect.mockResolvedValue(undefined);
    mockQuery.mockResolvedValueOnce({ rowCount: 1 });

    // password decodes to `p@ss:word` — rebuilding a URL string would corrupt it
    await checkAndCreateDB('postgres://user:p%40ss%3Aword@localhost:5432/target_db');

    expect(Client).toHaveBeenCalledWith(
      expect.objectContaining({ password: 'p@ss:word', database: 'postgres' }),
    );
  });

  it('omits the port when the connection string has none', async () => {
    mockConnect.mockResolvedValue(undefined);
    mockQuery.mockResolvedValueOnce({ rowCount: 1 });

    await checkAndCreateDB('postgres://user:pass@localhost/target_db');

    const cfg = vi.mocked(Client).mock.calls[0][0] as { port?: number };
    expect(cfg.port).toBeUndefined();
  });

  it('escapes a malicious target database name in CREATE DATABASE', async () => {
    mockConnect.mockResolvedValue(undefined);
    mockQuery
      .mockResolvedValueOnce({ rowCount: 0 })
      .mockResolvedValueOnce({ rowCount: 1 });

    await checkAndCreateDB('postgres://user:pass@localhost:5432/ev%22il');

    expect(mockQuery).toHaveBeenNthCalledWith(2, 'CREATE DATABASE "ev""il"');
  });

  // Compare what pg itself makes of the original string and of the admin config:
  // constructing a real Client does not connect.
  const caFile = fileURLToPath(new URL('../../package.json', import.meta.url));
  it.each([
    ['sslmode=require'],
    ['sslmode=no-verify'],
    ['ssl=true'],
    ['ssl=no-verify'],
    ['uselibpqcompat=true&sslmode=require'],
    [`sslmode=verify-full&sslrootcert=${caFile}&sslcert=${caFile}&sslkey=${caFile}`],
    ['sslmode=disable'],
    ['options=-c%20role%3Dadmin&application_name=migrator&client_encoding=latin1'],
    ['statement_timeout=5000&lock_timeout=100&query_timeout=7000'],
    ['host=/var/run/postgresql&port=6432'],
  ])('changes only the database and keeps the parameters: %s', async (params) => {
    mockQuery.mockResolvedValueOnce({ rowCount: 1 });
    const url = `postgres://user:pass@localhost:5432/target_db?${params}`;

    await checkAndCreateDB(url);

    const pg = await vi.importActual<typeof import('pg')>('pg');
    const paramsOf = (config: string | ClientConfig) => {
      const { connectionParameters: p } = new pg.Client(config) as unknown as {
        connectionParameters: { password: string; ssl: unknown };
      };
      const ssl = p.ssl && typeof p.ssl === 'object' ? (p.ssl as { key?: string }) : {};
      // `password` and `ssl.key` are non-enumerable on pg's side.
      return { ...p, password: p.password, sslKey: ssl.key };
    };
    const adminConfig = vi.mocked(Client).mock.calls[0][0] as ClientConfig;
    expect(paramsOf(adminConfig)).toEqual({ ...paramsOf(url), database: 'postgres' });
  });

  it('passes the connection timeout on', async () => {
    mockQuery.mockResolvedValueOnce({ rowCount: 1 });
    await checkAndCreateDB('postgres://localhost/target_db?connectionTimeoutMillis=3000');
    expect(Client).toHaveBeenCalledWith(
      expect.objectContaining({ connectionTimeoutMillis: '3000' }),
    );
  });

  // Both spellings, and what pg may be given: with any other string it throws inside a
  // socket handler as soon as the server accepts TLS.
  it.each<[string, unknown]>([
    ['ssl=false', false],
    ['ssl=0', false],
    ['ssl=disable', false],
    ['sslmode=disable', false],
    ['ssl=true', true],
    ['ssl=1', true],
    ['ssl=require', true],
    ['ssl=verify-ca', true],
    ['ssl=verify-full', true],
    ['ssl=something-else', true],
    ['sslmode=require', {}],
    ['sslmode=verify-ca', {}],
    ['sslmode=verify-full', {}],
    ['sslmode=something-else', {}],
    ['ssl=disable&sslmode=require', {}],
    ['ssl=no-verify', { rejectUnauthorized: false }],
    ['sslmode=no-verify', { rejectUnauthorized: false }],
  ])('TLS setting of the admin and schema connections: %s', async (params, expected) => {
    mockQuery.mockResolvedValue({ rowCount: 1 });
    const url = `postgres://user:pass@localhost:5432/target_db?${params}`;
    await checkAndCreateDB(url);
    await checkAndCreateSchema(url, []);

    const pg = await vi.importActual<typeof import('pg')>('pg');
    const seen = vi.mocked(Client).mock.calls.map(([config]) => {
      const { ssl, database } = new pg.Client(config) as unknown as {
        ssl: unknown;
        database: string;
      };
      return { ssl, database };
    });
    expect(seen).toEqual([
      { ssl: expected, database: 'postgres' },
      { ssl: expected, database: 'target_db' },
    ]);
  });
});

/**
 * E2E tests against real PostgreSQL. Self-skips when PG_E2E_URLS (comma-separated
 * connection strings) is not set. `pnpm -F @orelvo/pg-filter test:e2e` starts the
 * servers and sets it. The operators themselves are covered by the suites of sql-filter
 * and jsonb-query; this one covers what pg-filter adds: both kinds of leaf in one query.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import { buildPgFilter } from '../src';
import type { PgFilterConfig, PgFilterGroup, PgFilterInput, PgLeaf, PgSort } from '../src';

const URLS = (process.env.PG_E2E_URLS ?? '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

const INJECTION = "x'; drop table e2e_mixed; --";

const ROWS: Array<[number, string | null, string | null, unknown]> = [
  [1, 'cust-a', '2026-01-01T00:00:00Z', { score: 90, city: 'Taipei', tags: ['a', 'b'], items: [{ sku: 'x', qty: 2 }], joined: '2026-01-05' }],
  [2, 'cust-b', '2026-02-01T00:00:00Z', { score: 70, city: 'Tokyo', tags: ['b'], items: [{ sku: 'x', qty: 9 }] }],
  [3, 'other', '2026-03-01T00:00:00Z', { score: 100, city: INJECTION, tags: [] }],
  [4, null, null, { score: 'n/a', city: null, vip: true }], // score is not a number
  [5, 'cust-c', '2026-05-01T00:00:00Z', null], // no document at all
];
const ALL = [1, 2, 3, 4, 5];

const isCust: PgLeaf = { target: 'column', column: 'name', operator: 'startswith', value: 'cust' };
const highScore: PgLeaf = { target: 'jsonb', field: 'score', dataType: 'numeric', operator: 'gt', value: 80 };
const inTokyo: PgLeaf = { target: 'jsonb', field: 'city', dataType: 'string', operator: 'ieq', value: 'TOKYO' };
const sinceMarch: PgLeaf = { target: 'column', column: 'at', operator: 'gte', value: new Date('2026-03-01T00:00:00Z') };

const FILTERS: Array<[string, PgFilterGroup | undefined, number[]]> = [
  ['no filter', undefined, ALL],
  ['column and jsonb', { logic: 'and', filters: [isCust, highScore] }, [1]],
  ['jsonb and column', { logic: 'and', filters: [highScore, isCust] }, [1]],
  ['column or jsonb', { logic: 'or', filters: [isCust, highScore] }, [1, 2, 3, 5]],
  ['not keeps NULL columns and missing values', { logic: 'not', filters: [isCust, highScore] }, [2, 3, 4, 5]],
  ['nor keeps NULL columns and missing values', { logic: 'nor', filters: [isCust, highScore] }, [4]],
  [
    'integer column next to a jsonb leaf',
    { logic: 'and', filters: [{ target: 'column', column: 'id', operator: 'range', value: [2, 5] }, highScore] },
    [3],
  ],
  [
    'nested groups keep precedence and parameter order',
    { logic: 'and', filters: [{ logic: 'or', filters: [inTokyo, sinceMarch] }, { logic: 'not', filters: [highScore, sinceMarch] }, isCust] },
    [2, 5],
  ],
  [
    'jsonb neq next to a column leaf',
    { logic: 'and', filters: [{ target: 'jsonb', field: 'city', dataType: 'string', operator: 'neq', value: 'Tokyo' }, isCust] },
    [1, 5],
  ],
  [
    'jsonb isnull next to a column leaf',
    { logic: 'and', filters: [{ target: 'jsonb', field: 'city', dataType: 'string', operator: 'isnull' }, isCust] },
    [5],
  ],
  [
    'terms on both sides',
    {
      logic: 'and',
      filters: [
        { target: 'column', column: 'name', operator: 'terms', value: ['cust-a', 'other'] },
        { target: 'jsonb', field: 'city', dataType: 'string', operator: 'terms', value: ['Tokyo', INJECTION] },
      ],
    },
    [3],
  ],
  [
    'array and date leaves',
    {
      logic: 'and',
      filters: [
        { target: 'jsonb', field: 'tags', dataType: 'array', elementType: 'string', operator: 'containsall', value: ['a', 'b'] },
        isCust,
        { target: 'jsonb', field: 'joined', dataType: 'date', operator: 'range', value: ['2026-01-01', '2026-01-31'] },
      ],
    },
    [1],
  ],
  [
    'elemmatch between column leaves',
    {
      logic: 'and',
      filters: [
        isCust,
        {
          target: 'jsonb',
          field: 'items',
          dataType: 'array',
          elementType: 'object',
          operator: 'elemmatch',
          filters: {
            logic: 'and',
            filters: [
              { field: 'sku', dataType: 'string', operator: 'eq', value: 'x' },
              { field: 'qty', dataType: 'numeric', operator: 'gt', value: 5 },
            ],
          },
        },
        { target: 'column', column: 'at', operator: 'isnotnull' },
      ],
    },
    [2],
  ],
];

const byScore: PgSort = { target: 'jsonb', field: 'score', dataType: 'numeric', direction: 'desc', nulls: 'last' };
const byId: PgSort = { target: 'column', column: 'id' };

const SORTS: Array<[string, PgSort[], number[]]> = [
  ['jsonb, then column', [byScore, byId], [3, 1, 2, 4, 5]], // a score that is no number sorts as NULL
  ['column, then jsonb', [{ target: 'column', column: 'name', direction: 'desc', nulls: 'first' }, byScore], [4, 3, 5, 2, 1]],
  ['two jsonb fields', [{ target: 'jsonb', field: 'vip', dataType: 'boolean', nulls: 'last' }, byScore, byId], [4, 3, 1, 2, 5]],
];

describe.skipIf(URLS.length === 0)('pg-filter e2e', () => {
  describe.each(URLS.map((url) => [url.replace(/\/\/.*@/, '//***@'), url]))('%s', (_label, url) => {
    let client: Client;
    let configs: PgFilterConfig[] = [];

    /** Runs the input the way the README shows, in every dialect the server supports. */
    async function expectRows(input: PgFilterInput, want: { ids: number[]; total: number }): Promise<void> {
      for (const config of configs) {
        const { where, orderBy, limit, offset, values, countValues } = buildPgFilter(config, input);
        const page = limit === undefined ? '' : ` limit ${limit} offset ${offset}`;
        const rows = await client.query<{ id: number }>(
          `select id from e2e_mixed where ${where} order by ${orderBy || 'id'}${page}`,
          values,
        );
        const count = await client.query<{ n: number }>(`select count(*)::int as n from e2e_mixed where ${where}`, countValues);
        expect({ ids: rows.rows.map((r) => r.id), total: count.rows[0]?.n }, config.jsonb.dialect).toEqual(want);
      }
    }

    beforeAll(async () => {
      client = new Client({ connectionString: url });
      await client.connect();
      const version = Number(
        (await client.query<{ server_version_num: string }>('show server_version_num')).rows[0]?.server_version_num,
      );
      configs = (version >= 120000 ? (['legacy', 'jsonpath'] as const) : (['legacy'] as const)).map((dialect) => ({
        columns: {
          id: { column: 'id', type: 'integer' },
          name: { column: 'name', type: 'text' },
          at: { column: 'created_at', type: 'timestamp' },
        },
        jsonb: { column: 'data', dialect },
      }));
      // A temp table lives and dies with this connection.
      await client.query('create temp table e2e_mixed (id int primary key, name text collate "C", created_at timestamptz, data jsonb)');
      for (const [id, name, at, data] of ROWS) {
        await client.query('insert into e2e_mixed values ($1, $2, $3, $4::jsonb)', [id, name, at, data === null ? null : JSON.stringify(data)]);
      }
    });
    afterAll(async () => {
      await client?.end();
    });

    it.each(FILTERS)('filter: %s', async (_name, filter, want) => {
      await expectRows({ filter }, { ids: want, total: want.length });
    });

    it.each(SORTS)('sort: %s', async (_name, sort, want) => {
      await expectRows({ sort }, { ids: want, total: want.length });
    });

    it('pages a filtered, jsonb-sorted query and counts all of it', async () => {
      const filter: PgFilterGroup = { logic: 'or', filters: [isCust, highScore] };
      const sort = [byScore, byId];
      await expectRows({ filter, sort, page: 1, pageSize: 3 }, { ids: [3, 1, 2], total: 4 });
      await expectRows({ filter, sort, page: 2, pageSize: 3 }, { ids: [5], total: 4 });
      await expectRows({ filter, sort, page: 3, pageSize: 3 }, { ids: [], total: 4 });
    });

    it('composes after a fragment that owns the first parameters', async () => {
      for (const config of configs) {
        const { where, orderBy, values, countValues } = buildPgFilter(config, {
          filter: { logic: 'or', filters: [highScore, isCust] },
          sort: [byScore, byId],
          paramOffset: 1,
        });
        const rows = await client.query<{ id: number }>(
          `select id from e2e_mixed where id > $1 and (${where}) order by ${orderBy}`,
          [1, ...values],
        );
        expect(rows.rows.map((r) => r.id), config.jsonb.dialect).toEqual([3, 2, 5]);
        const count = await client.query<{ n: number }>(
          `select count(*)::int as n from e2e_mixed where id > $1 and (${where})`,
          [1, ...countValues],
        );
        expect(count.rows[0]?.n, config.jsonb.dialect).toBe(3);
      }
    });
  });
});

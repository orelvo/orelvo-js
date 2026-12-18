/**
 * E2E tests against real PostgreSQL instances. Self-skips when PG_E2E_URLS is
 * not set, so it is safe to run anywhere (never wired into CI).
 *
 * Start the instances:
 *   docker run -d --name jsonb-e2e-pg11 -e POSTGRES_PASSWORD=e2e -p 54311:5432 postgres:11.16
 *   docker run -d --name jsonb-e2e-pg16 -e POSTGRES_PASSWORD=e2e -p 54316:5432 postgres:16-alpine
 *
 * Run:
 *   PG_E2E_URLS="postgres://postgres:e2e@localhost:54311/postgres,postgres://postgres:e2e@localhost:54316/postgres" \
 *     pnpm -F @orelvo/jsonb-query vitest:e2e:run
 *
 * Version gates: legacy dialect runs on every version; jsonpath needs PG 12+
 * (PostgreSQL 11.16 — the production target — runs the legacy suite only).
 * Date conditions are the same guarded-cast SQL in both dialects.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import { buildJsonbQuery, buildJsonbOrderBy } from '../src';
import type { BuildJsonbOptions, JsonbDialect, JsonbFilterGroup } from '../src';

const URLS = (process.env.PG_E2E_URLS ?? '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

const INJECTION = "x'; drop table e2e_t; --";

const SEED: Array<[number, unknown]> = [
  [
    1,
    {
      name: 'bob',
      age: 30,
      vip: true,
      joined: '2020-01-15T08:30:00Z',
      profile: { vip: true, level: 3 },
      tags: ['a', 'b'],
      roles: [], // empty array — exercises isempty (no other test touches `roles`)
      nums: [1, 5, 9],
      items: [
        { sku: 'x', qty: 2, ship: '2020-02-01T00:00:00+00:00', meta: { vip: true } },
        { sku: 'y', qty: 10, ship: '2021-02-01T00:00:00+00:00' },
      ],
      orders: [{ status: 'open', lines: [{ sku: 'x' }] }],
    },
  ],
  [
    2,
    {
      name: 'alice',
      age: 18,
      vip: false,
      joined: '2021-03-20T00:00:00Z',
      profile: { vip: false },
      tags: ['b', 'c'],
      roles: ['admin'], // non-empty array — exercises isnotempty
      nums: [10, 20],
      items: [{ sku: 'y', qty: 1 }],
    },
  ],
  // JSON null age; profile present with a null-valued key (for haskey vs isnotnull).
  [3, { name: 'carol', age: null, profile: { vip: null } }],
  // Malformed shapes: tags is a scalar, items is an object (not an array).
  [4, { name: 'dave', tags: 'a', items: { sku: 'x', qty: 99 } }],
  // Regex metacharacters + hostile value stored as data.
  [5, { name: 'a.b', memo: INJECTION }],
  [6, { name: 'axb' }],
  // Date-only format (vs the full ISO timestamps above).
  [7, { joined: '2021-03-20' }],
  // The same instant as id 1, written with an offset instead of 'Z'.
  [8, { joined: '2020-01-15T08:30:00+00:00' }],
];

describe.skipIf(URLS.length === 0)('jsonb-query e2e', () => {
  describe.each(URLS.map((url) => [url.replace(/\/\/.*@/, '//***@'), url]))(
    '%s',
    (_label, url) => {
      let client: Client;
      let version = 0; // server_version_num, e.g. 110016 / 160014

      const dialects = (): JsonbDialect[] =>
        version >= 120000 ? ['legacy', 'jsonpath'] : ['legacy'];

      async function ids(
        filter: JsonbFilterGroup,
        options?: BuildJsonbOptions,
      ): Promise<number[]> {
        const { where, values } = buildJsonbQuery('data', filter, options);
        const res = await client.query(
          `select id from e2e_t where ${where} order by id`,
          values,
        );
        return res.rows.map((r: { id: number }) => Number(r.id));
      }

      /** Assert the same row set for every dialect available on this server. */
      async function expectIds(
        filter: JsonbFilterGroup,
        expected: number[],
      ): Promise<void> {
        for (const dialect of dialects()) {
          expect(await ids(filter, { dialect }), dialect).toEqual(expected);
        }
      }

      beforeAll(async () => {
        // Retry the initial connection: CI service containers may accept TCP
        // before PG is actually ready to serve queries.
        let lastError: unknown;
        for (let attempt = 0; attempt < 30; attempt += 1) {
          client = new Client({ connectionString: url });
          try {
            await client.connect();
            lastError = undefined;
            break;
          } catch (error) {
            lastError = error;
            await client.end().catch(() => undefined);
            await new Promise((resolve) => setTimeout(resolve, 1000));
          }
        }
        if (lastError) {
          throw lastError;
        }
        await client.query("set timezone to 'UTC'");
        version = Number(
          (await client.query('show server_version_num')).rows[0].server_version_num,
        );
        await client.query('drop table if exists e2e_t');
        await client.query('create table e2e_t (id int primary key, data jsonb)');
        for (const [id, data] of SEED) {
          await client.query('insert into e2e_t values ($1, $2::jsonb)', [
            id,
            JSON.stringify(data),
          ]);
        }
      });

      afterAll(async () => {
        await client?.end();
      });

      it('an empty filter group renders true (matches all rows)', async () => {
        await expectIds({ logic: 'and', filters: [] }, [1, 2, 3, 4, 5, 6, 7, 8]);
      });

      describe('scalar conditions', () => {
        const one = (f: JsonbFilterGroup['filters'][number]): JsonbFilterGroup => ({
          logic: 'and',
          filters: [f],
        });

        it('eq / neq string', async () => {
          await expectIds(one({ field: 'name', dataType: 'string', operator: 'eq', value: 'bob' }), [1]);
          // neq is "not eq", so rows without the field match too.
          await expectIds(one({ field: 'name', dataType: 'string', operator: 'neq', value: 'bob' }), [2, 3, 4, 5, 6, 7, 8]);
        });

        it('numeric gt / range / terms', async () => {
          await expectIds(one({ field: 'age', dataType: 'numeric', operator: 'gt', value: 20 }), [1]);
          await expectIds(one({ field: 'age', dataType: 'numeric', operator: 'range', value: [10, 40] }), [1, 2]);
          await expectIds(one({ field: 'name', dataType: 'string', operator: 'terms', value: ['bob', 'alice'] }), [1, 2]);
        });

        it('boolean eq', async () => {
          await expectIds(one({ field: 'vip', dataType: 'boolean', operator: 'eq', value: true }), [1]);
        });

        it('isnull treats JSON null and missing keys alike', async () => {
          await expectIds(one({ field: 'age', dataType: 'numeric', operator: 'isnull' }), [3, 4, 5, 6, 7, 8]);
          await expectIds(one({ field: 'age', dataType: 'numeric', operator: 'isnotnull' }), [1, 2]);
        });

        it('date eq — a stored "Z" suffix matches in both dialects, on every version', async () => {
          // ids 1 and 8 store the same instant: id 1 as '...Z' (JS
          // toISOString style), id 8 as '...+00:00'.
          await expectIds(
            one({ field: 'joined', dataType: 'date', operator: 'eq', value: '2020-01-15T08:30:00Z' }),
            [1, 8],
          );
          await expectIds(
            one({ field: 'joined', dataType: 'date', operator: 'neq', value: '2020-01-15T08:30:00Z' }),
            [2, 3, 4, 5, 6, 7],
          );
        });

        it('date gt — mixed stored formats (timestamp vs date-only)', async () => {
          // id 2 stores '...Z'; id 7 stores a date-only string. Both are cast.
          await expectIds(
            one({ field: 'joined', dataType: 'date', operator: 'gt', value: '2020-06-01T00:00:00Z' }),
            [2, 7],
          );
        });

        it('contains escapes regex metacharacters (a.b must not match axb)', async () => {
          await expectIds(one({ field: 'name', dataType: 'string', operator: 'contains', value: 'a.b' }), [5]);
          await expectIds(one({ field: 'name', dataType: 'string', operator: 'startswith', value: 'bo' }), [1]);
          await expectIds(one({ field: 'name', dataType: 'string', operator: 'endswith', value: 'ce' }), [2]);
        });
      });

      describe('object conditions', () => {
        it('eq is structural (key order insensitive)', async () => {
          await expectIds(
            {
              logic: 'and',
              filters: [{ field: 'profile', dataType: 'object', operator: 'eq', value: { level: 3, vip: true } }],
            },
            [1],
          );
        });

        it('contains / isnull', async () => {
          await expectIds(
            { logic: 'and', filters: [{ field: 'profile', dataType: 'object', operator: 'contains', value: { vip: false } }] },
            [2],
          );
          await expectIds(
            // id 3 now seeds profile: { vip: null }, so it is no longer null.
            { logic: 'and', filters: [{ field: 'profile', dataType: 'object', operator: 'isnull' }] },
            [4, 5, 6, 7, 8],
          );
        });
      });

      describe('scalar-array conditions', () => {
        const one = (f: JsonbFilterGroup['filters'][number]): JsonbFilterGroup => ({
          logic: 'and',
          filters: [f],
        });

        it('element eq (∃ semantics)', async () => {
          await expectIds(
            one({ field: 'tags', dataType: 'array', elementType: 'string', operator: 'eq', value: 'b' }),
            [1, 2],
          );
        });

        it('malformed shape: a scalar stored where an array is expected does not match', async () => {
          // id 4 stores tags: "a" (scalar). Neither dialect reads it as an array.
          await expectIds(
            one({ field: 'tags', dataType: 'array', elementType: 'string', operator: 'eq', value: 'a' }),
            [1],
          );
        });

        it('element gt / range / terms', async () => {
          await expectIds(
            one({ field: 'nums', dataType: 'array', elementType: 'numeric', operator: 'gt', value: 15 }),
            [2],
          );
          await expectIds(
            one({ field: 'nums', dataType: 'array', elementType: 'numeric', operator: 'range', value: [4, 6] }),
            [1],
          );
          await expectIds(
            one({ field: 'tags', dataType: 'array', elementType: 'string', operator: 'terms', value: ['c', 'z'] }),
            [2],
          );
        });

        it('containsall', async () => {
          await expectIds(
            one({ field: 'tags', dataType: 'array', elementType: 'string', operator: 'containsall', value: ['a', 'b'] }),
            [1],
          );
        });

        it('isnull on the array field itself', async () => {
          await expectIds(
            one({ field: 'tags', dataType: 'array', elementType: 'string', operator: 'isnull' }),
            [3, 5, 6, 7, 8],
          );
        });

        it('element neq = value not present (∀); missing/non-array match', async () => {
          // tags present on 1 (a,b) and 2 (b,c); 'a' present only on 1.
          // not-present-'a' => everyone except id 1 (incl. missing tags and the
          // malformed scalar "a" on id 4, which is not an array in either dialect).
          await expectIds(
            { logic: 'and', filters: [{ field: 'tags', dataType: 'array', elementType: 'string', operator: 'neq', value: 'a' }] },
            [2, 3, 4, 5, 6, 7, 8],
          );
        });
      });

      describe('elemmatch', () => {
        it('object condition inside elemmatch (jsonpath uses SQL fallback)', async () => {
          await expectIds(
            {
              logic: 'and',
              filters: [
                {
                  field: 'items', dataType: 'array', elementType: 'object', operator: 'elemmatch',
                  filters: {
                    logic: 'and',
                    filters: [
                      { field: 'sku', dataType: 'string', operator: 'eq', value: 'x' },
                      { field: 'meta', dataType: 'object', operator: 'contains', value: { vip: true } },
                    ],
                  },
                },
              ],
            },
            [1],
          );
        });

        it('scalar-array condition inside elemmatch', async () => {
          // orders[0] has lines (array of objects); use a scalar-array seed.
          // id 1 items all have sku; assert "some element whose sku is in a set".
          await expectIds(
            {
              logic: 'and',
              filters: [
                {
                  field: 'items', dataType: 'array', elementType: 'object', operator: 'elemmatch',
                  filters: {
                    logic: 'and',
                    filters: [
                      { field: 'sku', dataType: 'string', operator: 'eq', value: 'y' },
                      { field: 'qty', dataType: 'numeric', operator: 'gte', value: 10 },
                    ],
                  },
                },
              ],
            },
            [1],
          );
        });

        it('binds all sub-conditions to the same element', async () => {
          // id 1: {y,10} satisfies both; id 2: {y,1} fails qty.
          await expectIds(
            {
              logic: 'and',
              filters: [
                {
                  field: 'items', dataType: 'array', elementType: 'object', operator: 'elemmatch',
                  filters: {
                    logic: 'and',
                    filters: [
                      { field: 'sku', dataType: 'string', operator: 'eq', value: 'y' },
                      { field: 'qty', dataType: 'numeric', operator: 'gt', value: 5 },
                    ],
                  },
                },
              ],
            },
            [1],
          );
        });

        it('malformed shape: an object stored where an array is expected does not match', async () => {
          // id 4 stores items as a single object. Neither dialect reads it as a one-element array.
          await expectIds(
            {
              logic: 'and',
              filters: [
                {
                  field: 'items', dataType: 'array', elementType: 'object', operator: 'elemmatch',
                  filters: {
                    logic: 'and',
                    filters: [
                      { field: 'sku', dataType: 'string', operator: 'eq', value: 'x' },
                      { field: 'qty', dataType: 'numeric', operator: 'gt', value: 5 },
                    ],
                  },
                },
              ],
            },
            [],
          );
        });

        it('nested or-groups inside elemmatch', async () => {
          await expectIds(
            {
              logic: 'and',
              filters: [
                {
                  field: 'items', dataType: 'array', elementType: 'object', operator: 'elemmatch',
                  filters: {
                    logic: 'and',
                    filters: [
                      { field: 'sku', dataType: 'string', operator: 'eq', value: 'y' },
                      {
                        logic: 'or',
                        filters: [
                          { field: 'qty', dataType: 'numeric', operator: 'gt', value: 5 },
                          { field: 'qty', dataType: 'numeric', operator: 'lt', value: 2 },
                        ],
                      },
                    ],
                  },
                },
              ],
            },
            [1, 2],
          );
        });

        it('nested elemmatch', async () => {
          await expectIds(
            {
              logic: 'and',
              filters: [
                {
                  field: 'orders', dataType: 'array', elementType: 'object', operator: 'elemmatch',
                  filters: {
                    logic: 'and',
                    filters: [
                      { field: 'status', dataType: 'string', operator: 'eq', value: 'open' },
                      {
                        field: 'lines', dataType: 'array', elementType: 'object', operator: 'elemmatch',
                        filters: {
                          logic: 'and',
                          filters: [{ field: 'sku', dataType: 'string', operator: 'eq', value: 'x' }],
                        },
                      },
                    ],
                  },
                },
              ],
            },
            [1],
          );
        });

        it('isnull inside elemmatch covers missing members in both dialects', async () => {
          await expectIds(
            {
              logic: 'and',
              filters: [
                {
                  field: 'items', dataType: 'array', elementType: 'object', operator: 'elemmatch',
                  filters: {
                    logic: 'and',
                    filters: [
                      { field: 'sku', dataType: 'string', operator: 'eq', value: 'y' },
                      { field: 'note', dataType: 'string', operator: 'isnull' },
                    ],
                  },
                },
              ],
            },
            [1, 2],
          );
        });

        it('date comparison inside elemmatch (jsonpath needs PG 13+)', async () => {
          const filter: JsonbFilterGroup = {
            logic: 'and',
            filters: [
              {
                field: 'items', dataType: 'array', elementType: 'object', operator: 'elemmatch',
                filters: {
                  logic: 'and',
                  filters: [
                    { field: 'sku', dataType: 'string', operator: 'eq', value: 'y' },
                    { field: 'ship', dataType: 'date', operator: 'gt', value: '2020-12-31T00:00:00Z' },
                  ],
                },
              },
            ],
          };
          for (const dialect of dialects()) {
            expect(await ids(filter, { dialect }), dialect).toEqual([1]);
          }
        });
      });

      describe('nor / not groups', () => {
        it('not over an array condition = "does not contain" consistently', async () => {
          // Missing tags (3,5,6,7) and the malformed scalar "a" (4, which is
          // not "b" even after lax wrapping) all count as "does not contain".
          await expectIds(
            {
              logic: 'not',
              filters: [
                { field: 'tags', dataType: 'array', elementType: 'string', operator: 'eq', value: 'b' },
              ],
            },
            [3, 4, 5, 6, 7, 8],
          );
        });

        it('not over a scalar condition includes rows without the field', async () => {
          // ids 7 and 8 have no name: the condition does not hold, so its negation does.
          await expectIds(
            {
              logic: 'not',
              filters: [{ field: 'name', dataType: 'string', operator: 'eq', value: 'bob' }],
            },
            [2, 3, 4, 5, 6, 7, 8],
          );
        });

        it('nor (NOT any) includes rows where the field is missing or null', async () => {
          // Matching rows must fail BOTH conditions; a missing or null age fails both.
          await expectIds(
            {
              logic: 'nor',
              filters: [
                { field: 'name', dataType: 'string', operator: 'eq', value: 'bob' },
                { field: 'age', dataType: 'numeric', operator: 'gt', value: 25 },
              ],
            },
            [2, 3, 4, 5, 6, 7, 8],
          );
        });
      });

      describe('operator expansion', () => {
        const one = (f: JsonbFilterGroup['filters'][number]): JsonbFilterGroup => ({ logic: 'and', filters: [f] });

        it('haskey detects a null-valued key that isnotnull misses', async () => {
          // id 3 has profile.vip = null: the KEY exists (haskey) but the VALUE is null (isnotnull false).
          await expectIds(one({ field: 'profile', dataType: 'object', operator: 'haskey', value: 'vip' }), [1, 2, 3]);
          await expectIds(one({ field: 'profile.vip', dataType: 'boolean', operator: 'isnotnull' }), [1, 2]);
        });

        it('hasanykey / hasallkeys', async () => {
          await expectIds(one({ field: 'profile', dataType: 'object', operator: 'hasallkeys', value: ['vip', 'level'] }), [1]);
          await expectIds(one({ field: 'profile', dataType: 'object', operator: 'hasanykey', value: ['level', 'nope'] }), [1]);
        });

        it('case-insensitive contains matches regardless of case', async () => {
          await expectIds(one({ field: 'name', dataType: 'string', operator: 'icontains', value: 'BO' }), [1]);
          await expectIds(one({ field: 'name', dataType: 'string', operator: 'ieq', value: 'ALICE' }), [2]);
        });

        it('isempty / isnotempty distinguish empty, non-empty, and missing arrays', async () => {
          // id 1 roles:[] (empty), id 2 roles:['admin'] (non-empty); no other row has `roles`.
          await expectIds(one({ field: 'roles', dataType: 'array', elementType: 'string', operator: 'isempty' }), [1]);
          await expectIds(one({ field: 'roles', dataType: 'array', elementType: 'string', operator: 'isnotempty' }), [2]);
          // tags present and non-empty on 1 and 2; missing/scalar elsewhere → not non-empty.
          await expectIds(one({ field: 'tags', dataType: 'array', elementType: 'string', operator: 'isnotempty' }), [1, 2]);
        });
      });

      describe('integers beyond 2^53', () => {
        it('compares a bigint digit for digit in every dialect', async () => {
          await client.query('create temp table if not exists big_t (id int primary key, data jsonb)');
          await client.query('truncate big_t');
          await client.query(
            `insert into big_t values (1, '{"n":12345678901234567890}'), (2, '{"n":12345678901234567891}'), (3, '{"ns":[1, 12345678901234567891]}'), (4, '{"o":{"k":12345678901234567891,"x":1}}'), (5, '{"o":{"k":12345678901234567890}}')`,
          );
          const run = async (filter: JsonbFilterGroup, dialect: JsonbDialect): Promise<number[]> => {
            const { where, values } = buildJsonbQuery('data', filter, { dialect });
            const res = await client.query(`select id from big_t where ${where} order by id`, values);
            return res.rows.map((r: { id: number }) => r.id);
          };
          for (const dialect of dialects()) {
            const eq = (value: bigint): JsonbFilterGroup => ({
              logic: 'and',
              filters: [{ field: 'n', dataType: 'numeric', operator: 'eq', value }],
            });
            expect(await run(eq(12345678901234567890n), dialect), dialect).toEqual([1]);
            expect(await run(eq(12345678901234567891n), dialect), dialect).toEqual([2]);
            expect(
              await run({ logic: 'and', filters: [{ field: 'n', dataType: 'numeric', operator: 'terms', value: [1n, 12345678901234567890n] }] }, dialect),
              dialect,
            ).toEqual([1]);
            expect(
              await run({ logic: 'and', filters: [{ field: 'ns', dataType: 'array', elementType: 'numeric', operator: 'eq', value: 12345678901234567891n }] }, dialect),
              dialect,
            ).toEqual([3]);
            // values bound as jsonb text keep every digit too
            const big = 12345678901234567891n;
            const cond = (c: JsonbFilterGroup['filters'][number]): JsonbFilterGroup => ({ logic: 'and', filters: [c] });
            expect(
              await run(cond({ field: 'ns', dataType: 'array', elementType: 'numeric', operator: 'containsall', value: [big] }), dialect),
              dialect,
            ).toEqual([3]);
            expect(
              await run(cond({ field: 'ns', dataType: 'array', elementType: 'numeric', operator: 'containsall', value: [big - 1n] }), dialect),
              dialect,
            ).toEqual([]);
            expect(await run(cond({ field: 'o', dataType: 'object', operator: 'contains', value: { k: big } }), dialect), dialect).toEqual([4]);
            expect(await run(cond({ field: 'o', dataType: 'object', operator: 'eq', value: { k: big - 1n } }), dialect), dialect).toEqual([5]);
            expect(await run(cond({ field: 'o', dataType: 'object', operator: 'neq', value: { k: big - 1n } }), dialect), dialect).toEqual([1, 2, 3, 4]);
          }
        });
      });

      describe('safety', () => {
        it('round-trips a hostile value through parameters', async () => {
          await expectIds(
            { logic: 'and', filters: [{ field: 'memo', dataType: 'string', operator: 'eq', value: INJECTION }] },
            [5],
          );
          await expectIds(
            { logic: 'and', filters: [{ field: 'name', dataType: 'string', operator: 'eq', value: INJECTION }] },
            [],
          );
          // The table survived.
          expect((await client.query('select count(*) from e2e_t')).rows[0].count).toBe('8');
        });

        it('treats hostile field names as data, not SQL/jsonpath', async () => {
          await expectIds(
            {
              logic: 'and',
              filters: [
                { field: 'nope"; drop table e2e_t; --', dataType: 'string', operator: 'eq', value: 'x' },
              ],
            },
            [],
          );
          expect((await client.query('select count(*) from e2e_t')).rows[0].count).toBe('8');
        });
      });

      it('honours paramOffset when embedded after existing parameters', async () => {
        for (const dialect of dialects()) {
          const { where, values } = buildJsonbQuery(
            'data',
            { logic: 'and', filters: [{ field: 'name', dataType: 'string', operator: 'eq', value: 'bob' }] },
            { dialect, paramOffset: 1 },
          );
          const res = await client.query(
            `select id from e2e_t where id > $1 and ${where} order by id`,
            [0, ...values],
          );
          expect(res.rows.map((r: { id: number }) => Number(r.id)), dialect).toEqual([1]);
        }
      });

      it('orders by a numeric jsonb path (desc, nulls last)', async () => {
        // Seed ages: id1=30, id2=18, id3=null, ids4-8 have no age. desc nulls last
        // → 30,18 first, then the null/missing-age rows; secondary `, id` makes the
        // null group deterministic.
        const ob = buildJsonbOrderBy('data', [
          { field: 'age', dataType: 'numeric', direction: 'desc', nulls: 'last' },
        ]);
        const res = await client.query(
          `select id from e2e_t order by ${ob.orderBy}, id`,
          ob.values,
        );
        expect(res.rows.map((r: { id: number }) => Number(r.id))).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
      });

      describe('legacy date on values that are not dates', () => {
        const DIRTY: Array<[number, unknown]> = [
          [1, { d: '2026-01-15T08:00:00.000Z' }],
          [2, { d: '2026-01-15' }],
          [3, { d: '2026-01-15T17:00:00+08:00' }],
          [4, { d: 'not a date' }],
          [5, { d: 20260115 }],
          [6, { d: true }],
          [7, { d: '' }],
          [8, { d: { y: 2026 } }],
          [9, { d: ['2026-01-15'] }],
          [10, { d: null }],
          [11, {}],
          [12, { ds: ['not a date', 5, '', '2026-01-15T08:00:00.000Z'] }],
        ];
        beforeAll(async () => {
          await client.query('create temp table if not exists dirty_date_t (id int primary key, data jsonb)');
          await client.query('truncate dirty_date_t');
          for (const [id, data] of DIRTY) {
            await client.query('insert into dirty_date_t values ($1, $2::jsonb)', [id, JSON.stringify(data)]);
          }
        });
        const one = (f: JsonbFilterGroup['filters'][number]): JsonbFilterGroup => ({ logic: 'and', filters: [f] });
        const run = async (filter: JsonbFilterGroup): Promise<number[]> => {
          const { where, values } = buildJsonbQuery('data', filter);
          const res = await client.query(`select id from dirty_date_t where ${where} order by id`, values);
          return res.rows.map((r: { id: number }) => r.id);
        };

        it('compares the stored "…Z" form and skips the rest without failing', async () => {
          expect(await run(one({ field: 'd', dataType: 'date', operator: 'eq', value: '2026-01-15T08:00:00Z' }))).toEqual([1]);
          expect(await run(one({ field: 'd', dataType: 'date', operator: 'gte', value: new Date('2026-01-15T08:00:00Z') }))).toEqual([1, 3]);
          expect(await run(one({ field: 'd', dataType: 'date', operator: 'lt', value: '2027-01-01' }))).toEqual([1, 2, 3]);
          expect(await run(one({ field: 'd', dataType: 'date', operator: 'neq', value: '2026-01-15' }))).toEqual([1, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
          expect(
            await run(one({ field: 'ds', dataType: 'array', elementType: 'date', operator: 'eq', value: '2026-01-15T08:00:00Z' })),
          ).toEqual([12]);
        });

        it('sorts a value that is not a date as NULL', async () => {
          const ob = buildJsonbOrderBy('data', [{ field: 'd', dataType: 'date', direction: 'asc', nulls: 'last' }]);
          const res = await client.query(`select id from dirty_date_t order by ${ob.orderBy}, id`, ob.values);
          expect(res.rows.map((r: { id: number }) => r.id)).toEqual([2, 1, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
          const desc = buildJsonbOrderBy('data', [{ field: 'd', dataType: 'date', direction: 'desc', nulls: 'first' }]);
          const res2 = await client.query(`select id from dirty_date_t order by ${desc.orderBy}, id`, desc.values);
          expect(res2.rows.map((r: { id: number }) => r.id)).toEqual([4, 5, 6, 7, 8, 9, 10, 11, 12, 3, 1, 2]);
        });

        it('reads what to_jsonb writes for timestamptz and date, not the other spellings PostgreSQL prints', async () => {
          await client.query('create temp table if not exists pg_date_t (id int primary key, data jsonb)');
          await client.query('truncate pg_date_t');
          // 1-2 are read; 3-5 were read by the bare cast before and are not any more.
          await client.query(`insert into pg_date_t values
            (1, jsonb_build_object('d', to_jsonb('2026-01-15 08:00:00.5+00'::timestamptz))),
            (2, jsonb_build_object('d', to_jsonb('2026-01-15'::date))),
            (3, jsonb_build_object('d', to_jsonb('2026-01-15 08:00:00'::timestamp))),
            (4, jsonb_build_object('d', '2026-01-15 08:00:00+00'::timestamptz::text)),
            (5, jsonb_build_object('d', '2026-01-15T08:00:00+0800'))`);
          const { where, values } = buildJsonbQuery('data', one({ field: 'd', dataType: 'date', operator: 'gte', value: '2026-01-01' }));
          const res = await client.query(`select id from pg_date_t where ${where} order by id`, values);
          expect(res.rows.map((r: { id: number }) => r.id)).toEqual([1, 2]);
        });

        it('a date that has the shape but does not exist is not a date: no error, no match', async () => {
          await client.query(`insert into dirty_date_t values (99, '{"d":"2026-02-30T00:00:00Z"}')`);
          try {
            expect(await run(one({ field: 'd', dataType: 'date', operator: 'gt', value: '2026-01-01' }))).not.toContain(99);
          } finally {
            await client.query('delete from dirty_date_t where id = 99');
          }
        });
      });

      it('orders text by code point, and a value that is not a string as NULL', async () => {
        await client.query('create temp table if not exists sort_text_t (id int primary key, data jsonb)');
        await client.query('truncate sort_text_t');
        // id → s. U+FF5A (fullwidth z) is below the emoji U+1F600, which is past U+FFFF.
        const rows: Array<[number, unknown]> = [
          [1, { s: 'a' }],
          [2, { s: 'B' }],
          [3, { s: '9' }],
          [4, { s: '10' }],
          [5, { s: '\u{1F600}' }],
          [6, { s: '\uFF5A' }],
          [7, { s: 'é' }],
          [8, { s: 'Z' }],
          [9, { s: 5 }],
          [10, { s: ['a'] }],
          [11, { s: null }],
          [12, {}],
          [13, { s: '' }],
        ];
        for (const [id, data] of rows) {
          await client.query('insert into sort_text_t values ($1, $2::jsonb)', [id, JSON.stringify(data)]);
        }
        const sorted = async (direction: 'asc' | 'desc', nulls: 'first' | 'last'): Promise<number[]> => {
          const ob = buildJsonbOrderBy('data', [{ field: 's', dataType: 'string', direction, nulls }]);
          const res = await client.query(`select id from sort_text_t order by ${ob.orderBy}, id`, ob.values);
          return res.rows.map((r: { id: number }) => r.id);
        };
        // '' < '10' < '9' < 'B' < 'Z' < 'a' < 'é' < 'ｚ' < '😀', then the number, the array, null and missing.
        expect(await sorted('asc', 'last')).toEqual([13, 4, 3, 2, 8, 1, 7, 6, 5, 9, 10, 11, 12]);
        expect(await sorted('desc', 'first')).toEqual([9, 10, 11, 12, 5, 6, 7, 1, 8, 2, 3, 4, 13]);
      });

      it('a plain date is midnight UTC to a filter and to a sort, whatever the session TimeZone', async () => {
        await client.query('create temp table if not exists tz_date_t (id int primary key, data jsonb)');
        await client.query('truncate tz_date_t');
        // In UTC order: 3 (14th 23:00Z), 1 (15th 00:00Z), 4 (15th 01:00Z = 09:00+08), 2 (15th 07:00Z), 5 (16th).
        const stored = ['2026-01-15', '2026-01-15T07:00:00Z', '2026-01-14T23:00:00Z', '2026-01-15T09:00:00+08:00', '2026-01-16'];
        for (const [i, d] of stored.entries()) {
          await client.query('insert into tz_date_t values ($1, $2::jsonb)', [i + 1, JSON.stringify({ d })]);
        }
        const sort = buildJsonbOrderBy('data', [{ field: 'd', dataType: 'date' }]);
        try {
          for (const zone of ['UTC', 'Asia/Taipei', 'America/Los_Angeles', 'Pacific/Kiritimati']) {
            await client.query(`set timezone to '${zone}'`);
            const sorted = await client.query(`select id from tz_date_t order by ${sort.orderBy}`, sort.values);
            expect(sorted.rows.map((r: { id: number }) => r.id), `sort, TimeZone ${zone}`).toEqual([3, 1, 4, 2, 5]);
            for (const dialect of dialects()) {
              const ids = async (operator: string, value: unknown) => {
                const { where, values } = buildJsonbQuery(
                  'data',
                  { logic: 'and', filters: [{ field: 'd', dataType: 'date', operator, value } as never] },
                  { dialect },
                );
                const res = await client.query(`select id from tz_date_t where ${where} order by id`, values);
                return res.rows.map((r: { id: number }) => r.id);
              };
              const label = `${dialect}, TimeZone ${zone}`;
              // The stored date against a datetime value, and a date value against stored datetimes.
              expect(await ids('eq', '2026-01-15T00:00:00Z'), label).toEqual([1]);
              expect(await ids('gte', '2026-01-15'), label).toEqual([1, 2, 4, 5]);
              expect(await ids('lt', '2026-01-15'), label).toEqual([3]);
              expect(await ids('range', ['2026-01-15', '2026-01-16']), label).toEqual([1, 2, 4, 5]);
              expect(await ids('terms', ['2026-01-16', '2026-01-15T00:00:00+00:00']), label).toEqual([1, 5]);
              expect(await ids('eq', new Date('2026-01-15T00:00:00Z')), label).toEqual([1]);
            }
          }
        } finally {
          await client.query('reset timezone');
        }
      });

      it('a date filter and a date sort read the same values as dates, in both dialects (README: Sorting)', async () => {
        await client.query('create temp table if not exists jp_sort_t (id int primary key, data jsonb)');
        await client.query('truncate jp_sort_t');
        const stored = ['2026-01-15 08:00:00+00:00', '2026-01-15T08:00:00', ['2026-01-15'], '2026-01-15'];
        for (const [i, d] of stored.entries()) {
          await client.query('insert into jp_sort_t values ($1, $2::jsonb)', [i + 1, JSON.stringify({ d })]);
        }
        for (const dialect of dialects()) {
          const { where, values } = buildJsonbQuery(
            'data',
            { logic: 'and', filters: [{ field: 'd', dataType: 'date', operator: 'gte', value: '2026-01-01' }] },
            { dialect },
          );
          const ob = buildJsonbOrderBy('data', [{ field: 'd', dataType: 'date', nulls: 'first' }], { paramOffset: values.length });
          const res = await client.query(`select id from jp_sort_t where ${where} order by ${ob.orderBy}, id`, [...values, ...ob.values]);
          // A space for T, a time without an offset and an array are not dates to the filter or to the sort.
          expect(res.rows.map((r: { id: number }) => r.id), dialect).toEqual([4]);
        }
        const alone = buildJsonbOrderBy('data', [{ field: 'd', dataType: 'date' }]);
        const key = alone.orderBy.replace(/ asc$/, '');
        const nulls = await client.query(`select id from jp_sort_t where (${key}) is null order by id`, alone.values);
        expect(nulls.rows.map((r: { id: number }) => r.id)).toEqual([1, 2, 3]);
      });
    },
  );
});

/**
 * E2E tests against real PostgreSQL. Self-skips when PG_E2E_URLS (comma-separated
 * connection strings) is not set. `pnpm -F @orelvo/sql-filter test:e2e` starts the
 * servers and sets it.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import { buildColumnOrderBy, buildColumnQuery, ColumnQueryError } from '../src';
import type { ColumnCondition, ColumnConfig, ColumnSortSpec, FilterGroup } from '../src';

const URLS = (process.env.PG_E2E_URLS ?? '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

const INJECTION = "x'; drop table e2e_columns; --";
const U1 = '11111111-1111-4111-8111-111111111111';
const U2 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

const CONFIG: ColumnConfig = {
  id: { column: 'id', type: 'numeric' },
  name: { column: 'name', type: 'text' },
  code: { column: 'code', type: 'text' }, // varchar in the table
  amount: { column: 'amount', type: 'numeric' },
  big: { column: 'big', type: 'numeric' }, // bigint in the table
  at: { column: 'created_at', type: 'timestamp' },
  active: { column: 'active', type: 'boolean' },
  uid: { column: 'uid', type: 'uuid' },
  weird: { column: 'We"ird; Col', type: 'text' },
  qty: { column: 'qty', type: 'integer' },
  qtyAsNumeric: { column: 'qty', type: 'numeric' },
};

// id, name, code, amount, big, created_at, active, uid, We"ird; Col, qty
const ROWS: unknown[][] = [
  [1, 'Bob', 'a', '10.5', '1', '2026-01-01T00:00:00Z', true, U1, 'w1', 1],
  [2, 'alice', 'b', '20', '9007199254740993', '2026-02-01T00:00:00Z', false, U2, 'w2', 2],
  [3, '50%_a\\b', 'c', '-3', '3', '2026-03-01T00:00:00Z', true, null, null, -2147483648],
  [4, '50xyaab', 'd', '0', '4', '2026-04-01T00:00:00Z', null, null, null, 2147483647], // decoy: matches id 3's name if % and _ are wildcards
  [5, null, null, null, null, null, null, null, null, null],
  [6, INJECTION, '', '100', '6', '2026-06-01T00:00:00Z', false, null, null, 0],
];
const ALL = [1, 2, 3, 4, 5, 6];

const CONDITIONS: Array<[ColumnCondition, number[]]> = [
  [{ column: 'name', operator: 'eq', value: 'Bob' }, [1]],
  [{ column: 'name', operator: 'eq', value: INJECTION }, [6]],
  [{ column: 'name', operator: 'neq', value: 'Bob' }, [2, 3, 4, 5, 6]], // NULL is "not equal"
  [{ column: 'name', operator: 'isnull' }, [5]],
  [{ column: 'name', operator: 'isnotnull' }, [1, 2, 3, 4, 6]],
  [{ column: 'name', operator: 'contains', value: '0%_' }, [3]],
  [{ column: 'name', operator: 'contains', value: 'a\\b' }, [3]],
  [{ column: 'name', operator: 'contains', value: 'BOB' }, []],
  [{ column: 'name', operator: 'contains', value: '' }, [1, 2, 3, 4, 6]],
  [{ column: 'name', operator: 'startswith', value: '50%' }, [3]],
  [{ column: 'name', operator: 'endswith', value: '\\b' }, [3]],
  [{ column: 'name', operator: 'icontains', value: 'OB' }, [1]],
  [{ column: 'name', operator: 'istartswith', value: 'AL' }, [2]],
  [{ column: 'name', operator: 'iendswith', value: '_A\\B' }, [3]],
  [{ column: 'name', operator: 'ieq', value: 'ALICE' }, [2]],
  [{ column: 'name', operator: 'ineq', value: 'ALICE' }, [1, 3, 4, 5, 6]],
  [{ column: 'name', operator: 'terms', value: ['Bob', INJECTION, 'a,b"{}'] }, [1, 6]],
  [{ column: 'code', operator: 'eq', value: 'a' }, [1]],
  [{ column: 'code', operator: 'eq', value: '' }, [6]],
  [{ column: 'code', operator: 'icontains', value: 'B' }, [2]],
  [{ column: 'code', operator: 'terms', value: ['a', 'c'] }, [1, 3]],
  [{ column: 'code', operator: 'gt', value: 'b' }, [3, 4]],
  [{ column: 'code', operator: 'gte', value: 'b' }, [2, 3, 4]],
  [{ column: 'code', operator: 'lt', value: 'b' }, [1, 6]],
  [{ column: 'code', operator: 'lte', value: 'b' }, [1, 2, 6]],
  [{ column: 'amount', operator: 'eq', value: 10.5 }, [1]],
  [{ column: 'amount', operator: 'neq', value: 10.5 }, [2, 3, 4, 5, 6]],
  [{ column: 'amount', operator: 'gt', value: 10.5 }, [2, 6]],
  [{ column: 'amount', operator: 'gte', value: '10.5' }, [1, 2, 6]],
  [{ column: 'amount', operator: 'lt', value: 0 }, [3]],
  [{ column: 'amount', operator: 'lte', value: 0 }, [3, 4]],
  [{ column: 'amount', operator: 'terms', value: [20, -3] }, [2, 3]],
  [{ column: 'amount', operator: 'range', value: [0, 20] }, [1, 2, 4]],
  [{ column: 'amount', operator: 'isnull' }, [5]],
  [{ column: 'big', operator: 'eq', value: 9007199254740993n }, [2]],
  [{ column: 'big', operator: 'terms', value: [1, 9007199254740993n] }, [1, 2]],
  [{ column: 'at', operator: 'eq', value: '2026-01-01T08:00:00+08:00' }, [1]], // the same instant, another offset
  [{ column: 'at', operator: 'eq', value: new Date('2026-01-01T00:00:00Z') }, [1]],
  [{ column: 'at', operator: 'neq', value: new Date('2026-01-01T00:00:00Z') }, [2, 3, 4, 5, 6]],
  [{ column: 'at', operator: 'gt', value: new Date('2026-03-01T00:00:00Z') }, [4, 6]],
  [{ column: 'at', operator: 'lte', value: '2026-02-01T00:00:00Z' }, [1, 2]],
  [{ column: 'at', operator: 'terms', value: [new Date('2026-02-01T00:00:00Z'), '2026-03-01T00:00:00Z'] }, [2, 3]],
  [{ column: 'at', operator: 'range', value: [new Date('2026-02-01T00:00:00Z'), '2026-04-01T00:00:00Z'] }, [2, 3, 4]],
  [{ column: 'active', operator: 'eq', value: true }, [1, 3]],
  [{ column: 'active', operator: 'neq', value: true }, [2, 4, 5, 6]],
  [{ column: 'active', operator: 'isnotnull' }, [1, 2, 3, 6]],
  [{ column: 'uid', operator: 'eq', value: U2.toUpperCase() }, [2]],
  [{ column: 'uid', operator: 'neq', value: U1 }, [2, 3, 4, 5, 6]],
  [{ column: 'uid', operator: 'terms', value: [U1, U2] }, [1, 2]],
  [{ column: 'weird', operator: 'eq', value: 'w2' }, [2]],
  [{ column: 'qty', operator: 'eq', value: 1 }, [1]],
  [{ column: 'qty', operator: 'eq', value: '+2' }, [2]],
  [{ column: 'qty', operator: 'eq', value: 2147483647n }, [4]],
  [{ column: 'qty', operator: 'neq', value: '-2147483648' }, [1, 2, 4, 5, 6]],
  [{ column: 'qty', operator: 'gt', value: 1 }, [2, 4]],
  [{ column: 'qty', operator: 'gte', value: '001' }, [1, 2, 4]],
  [{ column: 'qty', operator: 'lt', value: -0 }, [3]],
  [{ column: 'qty', operator: 'lte', value: 0 }, [3, 6]],
  [{ column: 'qty', operator: 'terms', value: [1, '+2', -2147483648n] }, [1, 2, 3]],
  [{ column: 'qty', operator: 'range', value: [-2147483648, 2147483647] }, [1, 2, 3, 4, 6]],
  [{ column: 'qty', operator: 'isnull' }, [5]],
  [{ column: 'qty', operator: 'isnotnull' }, [1, 2, 3, 4, 6]],
];

// Values an integer column cannot take: PostgreSQL raises an error, type 'integer' refuses them first.
const NOT_INTEGERS: Array<Pick<ColumnCondition, 'operator' | 'value'>> = [
  { operator: 'eq', value: 1.5 },
  { operator: 'neq', value: '1.0' },
  { operator: 'gt', value: 1.5 },
  { operator: 'gte', value: 2147483648 },
  { operator: 'lt', value: -2147483649n },
  { operator: 'lte', value: '' },
  { operator: 'terms', value: [1, 1.5] },
  { operator: 'terms', value: [1, 2147483648] },
  { operator: 'range', value: [0, 1.5] },
  { operator: 'range', value: [-2147483649, 0] },
];

const isBob: ColumnCondition = { column: 'name', operator: 'eq', value: 'Bob' };
const isAlice: ColumnCondition = { column: 'name', operator: 'eq', value: 'alice' };
const isActive: ColumnCondition = { column: 'active', operator: 'eq', value: true };

const GROUPS: Array<[string, FilterGroup<ColumnCondition>, number[]]> = [
  ['and', { logic: 'and', filters: [isBob, isActive] }, [1]],
  ['or', { logic: 'or', filters: [isBob, isAlice] }, [1, 2]],
  ['not keeps rows with NULL columns', { logic: 'not', filters: [isBob, isActive] }, [2, 3, 4, 5, 6]],
  ['nor keeps rows with NULL columns', { logic: 'nor', filters: [isBob, isActive] }, [2, 4, 5, 6]],
  ['or inside and keeps its own precedence', { logic: 'and', filters: [isActive, { logic: 'or', filters: [isBob, isAlice] }] }, [1]],
  ['not inside not', { logic: 'not', filters: [{ logic: 'not', filters: [isBob] }] }, [1]],
  ['empty and', { logic: 'and', filters: [] }, ALL],
  ['empty or', { logic: 'or', filters: [] }, []],
  ['empty not', { logic: 'not', filters: [] }, []],
  ['empty nor', { logic: 'nor', filters: [] }, ALL],
];

const SORTS: Array<[ColumnSortSpec[], number[]]> = [
  [[{ column: 'amount' }], [3, 4, 1, 2, 6, 5]],
  [[{ column: 'amount', direction: 'desc', nulls: 'last' }], [6, 2, 1, 4, 3, 5]],
  [[{ column: 'active', nulls: 'first' }, { column: 'id', direction: 'desc' }], [5, 4, 6, 2, 3, 1]],
  [[{ column: 'weird', nulls: 'last' }, { column: 'id' }], [1, 2, 3, 4, 5, 6]],
  [[{ column: 'qty', nulls: 'last' }], [3, 6, 1, 2, 4, 5]],
];

describe.skipIf(URLS.length === 0)('sql-filter e2e', () => {
  describe.each(URLS.map((url) => [url.replace(/\/\/.*@/, '//***@'), url]))('%s', (_label, url) => {
    let client: Client;

    const ids = async (sql: string, values: unknown[] = []): Promise<number[]> =>
      (await client.query<{ id: number }>(sql, values)).rows.map((r) => r.id);

    beforeAll(async () => {
      client = new Client({ connectionString: url });
      await client.connect();
      // A temp table lives and dies with this connection.
      await client.query(`create temp table e2e_columns (
        id int primary key, name text, code varchar(10) collate "C", amount numeric, big bigint,
        created_at timestamptz, active boolean, uid uuid, "We""ird; Col" text, qty int)`);
      for (const row of ROWS) {
        await client.query('insert into e2e_columns values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)', row);
      }
    });
    afterAll(async () => {
      await client?.end();
    });

    it.each(CONDITIONS.map(([c, want]) => [`${c.column} ${c.operator} ${String(c.value)}`, c, want] as const))(
      '%s',
      async (_name, condition, want) => {
        const { where, values } = buildColumnQuery(CONFIG, { logic: 'and', filters: [condition] });
        expect(await ids(`select id from e2e_columns where ${where} order by id`, values)).toEqual(want);
      },
    );

    it.each(NOT_INTEGERS.map((c) => [`${c.operator} ${String(c.value)}`, c] as const))(
      'integer refuses what PostgreSQL would: %s',
      async (_name, condition) => {
        const build = (column: string) => buildColumnQuery(CONFIG, { logic: 'and', filters: [{ column, ...condition }] });
        const { where, values } = build('qtyAsNumeric');
        await expect(ids(`select id from e2e_columns where ${where}`, values)).rejects.toThrow(/integer/);
        expect(() => build('qty')).toThrow(ColumnQueryError);
      },
    );

    it.each(GROUPS)('group: %s', async (_name, group, want) => {
      const { where, values } = buildColumnQuery(CONFIG, group);
      expect(await ids(`select id from e2e_columns where ${where} order by id`, values)).toEqual(want);
    });

    it.each(SORTS.map(([s, want]) => [JSON.stringify(s), s, want] as const))('order by %s', async (_name, sorts, want) => {
      const { orderBy, values } = buildColumnOrderBy(CONFIG, sorts);
      expect(await ids(`select id from e2e_columns order by ${orderBy}`, values)).toEqual(want);
    });

    it('composes after a fragment that owns the first parameters', async () => {
      const { where, values } = buildColumnQuery(CONFIG, { logic: 'or', filters: [isBob, isAlice] }, { paramOffset: 1 });
      expect(await ids(`select id from e2e_columns where id > $1 and (${where})`, [1, ...values])).toEqual([2]);
    });
  });
});

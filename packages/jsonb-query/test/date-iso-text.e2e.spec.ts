/**
 * E2E for `dateMode: 'isoText'` (legacy dialect). Self-skips without
 * PG_E2E_URLS — see the header of jsonb-query.e2e.spec.ts. The ICU-database
 * pass needs PG 15+ and is skipped on older servers (CI runs PG 11); verified
 * on 11 (default db only), 16 and 17:
 *   docker run -d --name jsonb-e2e-pg16 -e POSTGRES_PASSWORD=e2e -p 54316:5432 postgres:16-alpine
 *   docker run -d --name jsonb-e2e-pg17 -e POSTGRES_PASSWORD=e2e -p 54317:5432 postgres:17-alpine
 *
 * For every server it runs twice: in the URL's database and in a database
 * whose default collation is ICU en-US (not C), which is why the builder must
 * emit an explicit COLLATE "C".
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import { buildJsonbQuery, buildJsonbOrderBy } from '../src';
import type { BuildJsonbOptions, JsonbCondition, JsonbDateMode } from '../src';

const URLS = (process.env.PG_E2E_URLS ?? '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

const ICU_DB = 'jsonb_isotext_icu';
const ROWS = 3000;

/** Deterministic PRNG so failures are reproducible. */
function lcg(seed: number) {
  return () => {
    seed = (seed * 1103515245 + 12345) % 2 ** 31;
    return seed / 2 ** 31;
  };
}

// Edge cases: cross-day, cross-year, millisecond-only differences.
const EDGES = [
  '2023-12-31T23:59:59.999Z',
  '2024-01-01T00:00:00.000Z',
  '2024-01-01T00:00:00.001Z',
  '2024-02-28T23:59:59.999Z',
  '2024-02-29T00:00:00.000Z',
  '1999-12-31T23:59:59.999Z',
  '2000-01-01T00:00:00.000Z',
];

function seedRows(): Array<[number, Record<string, unknown>]> {
  const rand = lcg(42);
  const start = Date.UTC(1999, 0, 1);
  const span = Date.UTC(2026, 0, 1) - start;
  const rows: Array<[number, Record<string, unknown>]> = EDGES.map((d, i) => [
    i + 1,
    { d, day: d.slice(0, 10), ds: [d, EDGES[(i + 1) % EDGES.length]] },
  ]);
  for (let id = rows.length + 1; id <= ROWS; id++) {
    if (id % 50 === 0) {
      rows.push([id, {}]); // missing date → SQL null
      continue;
    }
    const d = new Date(start + Math.floor(rand() * span)).toISOString();
    rows.push([id, { d, day: d.slice(0, 10), ds: [d] }]);
  }
  return rows;
}

const scalar = (field: string, operator: string, value: unknown): JsonbCondition =>
  ({ field, dataType: 'date', operator, value }) as JsonbCondition;

const CASES: Array<[string, JsonbCondition]> = [
  ['gt cross-year', scalar('d', 'gt', '2023-12-31T23:59:59.999Z')],
  ['gte ms', scalar('d', 'gte', '2024-01-01T00:00:00.001Z')],
  ['lt cross-day', scalar('d', 'lt', '2024-02-29T00:00:00.000Z')],
  ['lte', scalar('d', 'lte', '2000-01-01T00:00:00.000Z')],
  ['eq', scalar('d', 'eq', '2024-01-01T00:00:00.000Z')],
  ['neq', scalar('d', 'neq', '2024-01-01T00:00:00.000Z')],
  ['range', scalar('d', 'range', ['2023-12-31T23:59:59.999Z', '2024-02-29T00:00:00.000Z'])],
  ['terms', scalar('d', 'terms', ['2024-01-01T00:00:00.001Z', '1999-12-31T23:59:59.999Z'])],
  ['date-only gt', scalar('day', 'gt', '2024-01-01')],
  ['date-only range', scalar('day', 'range', ['2010-03-01', '2012-02-29'])],
  [
    'array element gte',
    { field: 'ds', dataType: 'array', elementType: 'date', operator: 'gte', value: '2024-02-29T00:00:00.000Z' },
  ],
];

// ICU as a database default collation needs PG 15+ (`locale_provider`).
async function supportsIcuDb(url: string): Promise<boolean> {
  const c = new Client({ connectionString: url });
  await c.connect();
  try {
    const r = await c.query<{ v: number }>(`select current_setting('server_version_num')::int as v`);
    return r.rows[0].v >= 150000;
  } finally {
    await c.end();
  }
}
const ICU_URLS = new Set(
  (await Promise.all(URLS.map(async (u) => ((await supportsIcuDb(u)) ? u : null)))).filter((u): u is string => u !== null),
);

function targets(url: string): Array<[string, string]> {
  if (!ICU_URLS.has(url)) return [['default db', url]];
  const icu = new URL(url);
  icu.pathname = `/${ICU_DB}`;
  return [
    ['default db', url],
    ['ICU en-US db', icu.toString()],
  ];
}

describe.skipIf(URLS.length === 0)('dateMode isoText e2e', () => {
  beforeAll(async () => {
    for (const url of ICU_URLS) {
      const admin = new Client({ connectionString: url });
      await admin.connect();
      const exists = await admin.query('select 1 from pg_database where datname = $1', [ICU_DB]);
      if (exists.rowCount === 0) {
        await admin.query(
          `create database ${ICU_DB} template template0 locale_provider icu icu_locale 'en-US' locale 'C.UTF-8'`,
        );
      }
      await admin.end();
    }
  });

  describe.each(URLS.flatMap((url) => targets(url).map(([db, u]) => [`${u.replace(/\/\/.*@/, '//***@')} (${db})`, u, db])))(
    '%s',
    (_label, url, db) => {
      let client: Client;

      const ids = async (cond: JsonbCondition, dateMode: JsonbDateMode) => {
        const opts: BuildJsonbOptions = { dateMode };
        const { where, values } = buildJsonbQuery('data', { logic: 'and', filters: [cond] }, opts);
        const res = await client.query(`select id from iso_t where ${where} order by id`, values);
        return res.rows.map((r) => r.id as number);
      };

      beforeAll(async () => {
        client = new Client({ connectionString: url });
        await client.connect();
        await client.query('drop table if exists iso_t');
        await client.query('create table iso_t (id int primary key, data jsonb not null)');
        const rows = seedRows();
        await client.query(
          'insert into iso_t (id, data) select * from unnest($1::int[], $2::jsonb[])',
          [rows.map(([id]) => id), rows.map(([, d]) => JSON.stringify(d))],
        );
        await client.query(`create index iso_t_d_c on iso_t (((data #>> '{d}') COLLATE "C"))`);
        await client.query('analyze iso_t');
      });

      afterAll(async () => {
        await client?.query('drop table if exists iso_t');
        await client?.end();
      });

      it('database collation is as intended (ICU db must not behave like C)', async () => {
        const { rows } = await client.query(`select 'a' < 'B' as lt`);
        // 'a' < 'B' is false under C (bytewise) and true under en-US.
        if (db === 'ICU en-US db') {
          expect(rows[0].lt).toBe(true);
        }
      });

      it.each(CASES)('filter %s: isoText ids equal cast ids', async (_name, cond) => {
        const cast = await ids(cond, 'cast');
        expect(cast.length).toBeGreaterThan(0);
        expect(await ids(cond, 'isoText')).toEqual(cast);
      });

      it.each([
        ['asc', 'last'],
        ['desc', 'first'],
        ['desc', 'last'],
      ] as const)('sort %s nulls %s: isoText order equals cast order', async (direction, nulls) => {
        const order = async (dateMode: JsonbDateMode) => {
          const { orderBy, values } = buildJsonbOrderBy(
            'data',
            [{ field: 'd', dataType: 'date', direction, nulls }],
            { dateMode },
          );
          const res = await client.query(`select id from iso_t order by ${orderBy}, id`, values);
          return res.rows.map((r) => r.id as number);
        };
        const cast = await order('cast');
        expect(cast).toHaveLength(ROWS);
        expect(await order('isoText')).toEqual(cast);
      });

      it('EXPLAIN of the isoText filter uses the COLLATE "C" expression index', async () => {
        const { where, values } = buildJsonbQuery(
          'data',
          { logic: 'and', filters: [scalar('d', 'range', ['2024-01-01T00:00:00.000Z', '2024-01-31T23:59:59.999Z'])] },
          { dateMode: 'isoText' },
        );
        await client.query('set enable_seqscan = off');
        try {
          const res = await client.query(`explain (format json) select id from iso_t where ${where}`, values);
          expect(JSON.stringify(res.rows[0]['QUERY PLAN'])).toContain('"Index Name":"iso_t_d_c"');
        } finally {
          await client.query('reset enable_seqscan');
        }
      });

      it('isoText sort: a value in neither fixed form sorts as NULL, never by its text', async () => {
        await client.query('create temp table if not exists iso_dirty_t (id int primary key, data jsonb)');
        await client.query('truncate iso_dirty_t');
        const stored = ['2026-01-16', '2026-01-15T08:00:00.000Z', '2026-01-15', 'not a date', 20260115, '2026-01-15T08:00:00+00:00', ['2026-01-01'], '2026/01/01', null];
        for (const [i, d] of stored.entries()) {
          await client.query('insert into iso_dirty_t values ($1, $2::jsonb)', [i + 1, JSON.stringify({ d })]);
        }
        const { orderBy, values } = buildJsonbOrderBy('data', [{ field: 'd', dataType: 'date', nulls: 'last' }], { dateMode: 'isoText' });
        const res = await client.query(`select id from iso_dirty_t order by ${orderBy}, id`, values);
        // Text order among the canonical strings (a date sorts before the datetimes of its day), then everything else.
        expect(res.rows.map((r) => r.id as number)).toEqual([3, 2, 1, 4, 5, 6, 7, 8, 9]);
      });
    },
  );
});

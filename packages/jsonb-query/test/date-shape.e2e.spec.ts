/**
 * The date guard against the real `::timestamptz` cast, on every server in
 * PG_E2E_URLS (self-skips without it — see jsonb-query.e2e.spec.ts).
 *
 * The builder casts a stored string only where `dateTextGuard` holds, so the
 * guard must never let through a string the cast raises on: one such row would
 * fail the whole query. And it must accept exactly what DATE_SHAPE accepts,
 * the pattern JS checks condition values with and data-filter reads stored
 * values with: SQL uses a cheaper layout pattern plus comparisons, because
 * matching DATE_SHAPE itself on every row is slow.
 *
 * This walks the calendar and the clock and proves, for every string:
 *   the guard accepts ⇒ the cast does not raise
 *   the guard accepts ⇔ DATE_SHAPE matches (evaluated by PostgreSQL and by JS)
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import { DATE_SHAPE, dateTextGuard } from '../src/dialect';

const URLS = (process.env.PG_E2E_URLS ?? '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

const two = (expr: string) => `lpad(${expr}::text, 2, '0')`;
const GUARD = dateTextGuard('v');

/** SQL yielding one text column `v` of candidate strings. Each range runs past what the layout pattern allows. */
const GRIDS: Array<[string, string]> = [
  [
    'every year 0000–9999 around the end of February and the 30/31-day months',
    `select lpad(y::text, 4, '0') || '-' || md as v
       from generate_series(0, 9999) y, unnest(array['02-28','02-29','02-30','02-31','04-30','04-31','12-31','01-01']) md`,
  ],
  [
    'every month 00–19 and day 00–39 of leap, non-leap and century years, as a date and as a datetime',
    `select y || '-' || ${two('m')} || '-' || ${two('d')} || tail as v
       from unnest(array['0000','0001','0004','0100','0400','1900','2000','2023','2024','2100','9999']) y,
            generate_series(0, 19) m, generate_series(0, 39) d, unnest(array['', 'T12:00:00Z', 'T12:00:00.5+08:00']) tail`,
  ],
  [
    'every hour 00–29, minute 00–60 and second 00–60',
    `select '2024-02-29T' || ${two('h')} || ':' || ${two('mi')} || ':' || ${two('s')} || 'Z' as v
       from generate_series(0, 29) h, generate_series(0, 60) mi, generate_series(0, 60) s`,
  ],
  [
    'every offset from -19:60 to +19:60, at both ends of the year range, with and without a fraction',
    `select d || sign || ${two('h')} || ':' || ${two('mi')} as v
       from unnest(array['0001-01-01T00:00:00', '2024-02-29T12:00:00', '2024-02-29T12:00:00.5', '9999-12-31T23:59:59.999999999']) d,
            unnest(array['+', '-']) sign, generate_series(0, 19) h, generate_series(0, 60) mi`,
  ],
  [
    'fractions of 0 to 12 digits before Z and before an offset, and 24:00:00 / :60 with and without one',
    `select '2026-01-15T' || t || case when n = 0 then '' else '.' || repeat(digit, n) end || zone as v
       from unnest(array['08:00:00', '23:59:59', '24:00:00', '23:59:60']) t,
            unnest(array['0', '9']) digit, generate_series(0, 12) n, unnest(array['Z', '+00:00', '-15:59', '+15:59']) zone`,
  ],
];

/** Valid texts with one character replaced, removed or doubled: what a layout check must refuse. */
function mangled(): string[] {
  const out = new Set<string>();
  const chars = ['0', '1', '6', '9', '-', ':', '.', 'T', 'Z', '+', ' ', 't', 'z', 'x', '\n', '%', '_'];
  for (const base of ['2024-02-29', '2026-01-15T08:00:00Z', '2026-12-31T23:59:59.123456789Z', '2026-01-15T08:00:00+08:00', '2026-01-15T08:00:00.5-15:59']) {
    for (let i = 0; i <= base.length; i++) {
      out.add(base.slice(0, i) + base.slice(i + 1));
      out.add(base.slice(0, i) + base.slice(i, i + 1) + base.slice(i));
      for (const ch of chars) {
        out.add(base.slice(0, i) + ch + base.slice(i + 1));
        out.add(base.slice(0, i) + ch + base.slice(i));
      }
    }
  }
  return [...out];
}

describe.skipIf(URLS.length === 0)('the date guard never lets through a string the cast raises on', () => {
  describe.each(URLS.map((url) => [url.replace(/\/\/.*@/, '//***@'), url]))('%s', (_label, url) => {
    let client: Client;

    beforeAll(async () => {
      client = new Client({ connectionString: url });
      await client.connect();
      // Test tooling only: the one way to ask "does this cast raise?" on every version.
      await client.query(`
        create or replace function pg_temp.casts(t text) returns boolean language plpgsql as $f$
        begin
          perform t::timestamptz;
          return true;
        exception when others then
          return false;
        end $f$`);
    });
    afterAll(async () => {
      await client?.end();
    });

    it.each(GRIDS)('%s', async (_name, grid) => {
      const { rows } = await client.query(
        `select count(*)::int as total,
                count(*) filter (where ${GUARD})::int as accepted,
                coalesce(array_agg(v) filter (where ${GUARD} and not pg_temp.casts(v)), '{}') as raises,
                coalesce(array_agg(v) filter (where ${GUARD} is distinct from (v ~ $1)), '{}') as "notTheShape"
           from (${grid}) g`,
        [DATE_SHAPE],
      );
      expect(rows[0].total).toBeGreaterThan(400);
      expect(rows[0].accepted).toBeGreaterThan(0);
      expect(rows[0].raises).toEqual([]);
      expect(rows[0].notTheShape).toEqual([]);
    });

    it('agrees with DATE_SHAPE, as PostgreSQL and as JS read it, on texts with one character wrong', async () => {
      const texts = mangled();
      expect(texts.length).toBeGreaterThan(3000);
      const { rows } = await client.query(
        `select v, ${GUARD} as guarded, v ~ $2 as shaped, pg_temp.casts(v) as casts from unnest($1::text[]) v`,
        [texts, DATE_SHAPE],
      );
      const js = new RegExp(DATE_SHAPE);
      const wrong = rows.filter(
        (r: { v: string; guarded: boolean; shaped: boolean; casts: boolean }) =>
          r.guarded !== r.shaped || r.guarded !== js.test(r.v) || (r.guarded && !r.casts),
      );
      expect(wrong).toEqual([]);
      expect(rows.filter((r: { guarded: boolean }) => r.guarded).length).toBeGreaterThan(100);
    });

    it('takes every date of the calendar the cast takes (0001–9999), and no other', async () => {
      const { rows } = await client.query(
        `select coalesce(array_agg(v) filter (where ${GUARD} is distinct from pg_temp.casts(v)), '{}') as differs
           from (${GRIDS[0][1]}) g`,
      );
      expect(rows[0].differs).toEqual([]);
    });

    it('refuses 24:00:00 and a 60th second, which the cast would take as the next day / minute', async () => {
      const { rows } = await client.query(
        `select v, ${GUARD} as guarded, pg_temp.casts(v) as casts
           from unnest(array['2026-01-15T24:00:00Z', '2026-01-15T23:59:60Z']) v`,
      );
      expect(rows).toEqual([
        { v: '2026-01-15T24:00:00Z', guarded: false, casts: true },
        { v: '2026-01-15T23:59:60Z', guarded: false, casts: true },
      ]);
    });

    it('is the guard every date condition and date sort is built with', async () => {
      const { buildJsonbQuery, buildJsonbOrderBy } = await import('../src');
      const where = buildJsonbQuery('data', { logic: 'and', filters: [{ field: 'd', dataType: 'date', operator: 'gte', value: '2026-01-01' }] }).where;
      const sort = buildJsonbOrderBy('data', [{ field: 'd', dataType: 'date' }]).orderBy;
      expect(where).toContain(dateTextGuard('("data" #>> $1)'));
      expect(sort).toContain(dateTextGuard('("data" #>> $1)'));
    });
  });
});

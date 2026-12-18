/**
 * DATE_SHAPE against the real `::timestamptz` cast, on every server in
 * PG_E2E_URLS (self-skips without it — see jsonb-query.e2e.spec.ts).
 *
 * The builder casts a stored string only where it matches DATE_SHAPE, so the
 * shape must never let through a string the cast raises on: one such row would
 * fail the whole query. This walks the calendar and the clock and proves
 * "the shape accepts ⇒ the cast does not raise".
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import { DATE_SHAPE } from '../src/dialect';

const URLS = (process.env.PG_E2E_URLS ?? '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

const two = (expr: string) => `lpad(${expr}::text, 2, '0')`;

/** SQL yielding one text column `v` of candidate strings. */
const GRIDS: Array<[string, string]> = [
  [
    'every year 0000–9999 around the end of February and the 30/31-day months',
    `select lpad(y::text, 4, '0') || '-' || md as v
       from generate_series(0, 9999) y, unnest(array['02-28','02-29','02-30','02-31','04-30','04-31','12-31','01-01']) md`,
  ],
  [
    'every month 00–13 and day 00–32 of leap, non-leap and century years',
    `select y || '-' || ${two('m')} || '-' || ${two('d')} as v
       from unnest(array['0000','0001','0004','0100','0400','1900','2000','2023','2024','2100','9999']) y,
            generate_series(0, 13) m, generate_series(0, 32) d`,
  ],
  [
    'every hour 00–24, minute 00–60 and second 00–60',
    `select '2024-02-29T' || ${two('h')} || ':' || ${two('mi')} || ':' || ${two('s')} || 'Z' as v
       from generate_series(0, 24) h, generate_series(0, 60) mi, generate_series(0, 60) s`,
  ],
  [
    'every offset from -16:60 to +16:60, at both ends of the year range',
    `select d || sign || ${two('h')} || ':' || ${two('mi')} as v
       from unnest(array['0001-01-01T00:00:00', '2024-02-29T12:00:00', '9999-12-31T23:59:59.999999999']) d,
            unnest(array['+', '-']) sign, generate_series(0, 16) h, generate_series(0, 60) mi`,
  ],
  [
    'fractions of 0 to 12 digits, and 24:00:00 / :60 with and without one',
    `select '2026-01-15T' || t || case when n = 0 then '' else '.' || repeat(digit, n) end || 'Z' as v
       from unnest(array['08:00:00', '23:59:59', '24:00:00', '23:59:60']) t,
            unnest(array['0', '9']) digit, generate_series(0, 12) n`,
  ],
];

describe.skipIf(URLS.length === 0)('DATE_SHAPE never lets through a string the cast raises on', () => {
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
                count(*) filter (where v ~ $1)::int as accepted,
                coalesce(array_agg(v) filter (where v ~ $1 and not pg_temp.casts(v)), '{}') as raises
           from (${grid}) g`,
        [DATE_SHAPE],
      );
      expect(rows[0].total).toBeGreaterThan(50);
      expect(rows[0].accepted).toBeGreaterThan(0);
      expect(rows[0].raises).toEqual([]);
    });

    it('takes every date of the calendar the cast takes (0001–9999), and no other', async () => {
      const { rows } = await client.query(
        `select coalesce(array_agg(v) filter (where (v ~ $1) is distinct from pg_temp.casts(v)), '{}') as differs
           from (${GRIDS[0][1]} union all ${GRIDS[1][1]}) g`,
        [DATE_SHAPE],
      );
      expect(rows[0].differs).toEqual([]);
    });

    it('refuses 24:00:00 and a 60th second, which the cast would take as the next day / minute', async () => {
      const { rows } = await client.query(
        `select v, v ~ $1 as shaped, pg_temp.casts(v) as casts
           from unnest(array['2026-01-15T24:00:00Z', '2026-01-15T23:59:60Z']) v`,
        [DATE_SHAPE],
      );
      expect(rows).toEqual([
        { v: '2026-01-15T24:00:00Z', shaped: false, casts: true },
        { v: '2026-01-15T23:59:60Z', shaped: false, casts: true },
      ]);
    });
  });
});

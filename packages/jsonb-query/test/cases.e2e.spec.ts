/**
 * Runs the shared case files in ../contract against real PostgreSQL, in every
 * dialect the server supports. data-filter runs the same files in memory.
 * Self-skips when PG_E2E_URLS is not set (see jsonb-query.e2e.spec.ts).
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import { buildJsonbQuery } from '../src';
import type { BuildJsonbOptions, JsonbDialect, JsonbFilterGroup } from '../src';

interface CaseFile {
  /**
   * Engine name → what it needs, e.g. `{ "jsonb-query.jsonpath": { "postgres": ">=13" } }`,
   * or `{ "unsupported": "why" }` when the engine cannot run the file at all.
   */
  requires?: Record<string, { postgres?: string; unsupported?: string }>;
  /** Build options every case of the file is run with, e.g. `{ "dateMode": "isoText" }`. */
  options?: Pick<BuildJsonbOptions, 'dateMode'>;
  docs: Array<{ id: number; data: unknown }>;
  cases: Array<{
    name: string;
    query: JsonbFilterGroup;
    expect: { ids: number[]; by?: Record<string, { ids: number[]; reason: string }> };
  }>;
}

const DIR = join(__dirname, '..', 'contract');
const FILES = readdirSync(DIR).filter((f) => f.endsWith('.json'));
const URLS = (process.env.PG_E2E_URLS ?? '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

/**
 * The dialects a case file runs in on a server (`server_version_num`, e.g.
 * 120004). The legacy dialect always runs. The jsonpath dialect runs from the
 * major version the file itself asks for under `requires`, written `>=N`, and
 * not at all when the file says it is `unsupported`.
 */
function dialectsFor(requires: CaseFile['requires'], version: number): JsonbDialect[] {
  if (requires?.['jsonb-query.jsonpath']?.unsupported) return ['legacy'];
  const wanted = requires?.['jsonb-query.jsonpath']?.postgres;
  const min = /^>=(\d+)$/.exec(wanted ?? '');
  if (!min) {
    throw new Error(`a case file must state requires["jsonb-query.jsonpath"].postgres as ">=N", got ${JSON.stringify(wanted)}`);
  }
  return version >= Number(min[1]) * 10000 ? ['legacy', 'jsonpath'] : ['legacy'];
}

/**
 * Every case runs under each of these session time zones and must give the
 * same ids: an answer may not depend on the connection's TimeZone setting.
 */
const ZONES = ['UTC', 'Asia/Taipei', 'America/Los_Angeles'];

const load = (file: string): CaseFile => JSON.parse(readFileSync(join(DIR, file), 'utf8')) as CaseFile;

// Needs no server: the runner must read each file's own requirement.
describe('shared cases: requires', () => {
  it.each(FILES)('%s states the PostgreSQL version jsonpath needs, or why jsonpath cannot run it', (file) => {
    const needs = load(file).requires?.['jsonb-query.jsonpath'];
    expect(needs?.unsupported ?? needs?.postgres).toMatch(needs?.unsupported ? /\S/ : /^>=\d+$/);
  });
  it('runs a file in the dateMode it states, in the legacy dialect only (jsonpath refuses isoText)', () => {
    const file = load('date-text-dirty-values.json');
    expect(file.options).toEqual({ dateMode: 'isoText' });
    expect(dialectsFor(file.requires, 170002)).toEqual(['legacy']);
  });
  it('runs jsonpath from the version the file asks for, not a fixed one', () => {
    const at = (min: string) => ({ 'jsonb-query.jsonpath': { postgres: min } });
    expect(dialectsFor(at('>=12'), 110016)).toEqual(['legacy']);
    expect(dialectsFor(at('>=12'), 120000)).toEqual(['legacy', 'jsonpath']);
    expect(dialectsFor(at('>=13'), 120022)).toEqual(['legacy']);
    expect(dialectsFor(at('>=13'), 130000)).toEqual(['legacy', 'jsonpath']);
    expect(dialectsFor(at('>=13'), 170002)).toEqual(['legacy', 'jsonpath']);
    expect(dialectsFor(load('date-dirty-values.json').requires, 120022)).toEqual(['legacy', 'jsonpath']);
    expect(dialectsFor(load('missing-values.json').requires, 120022)).toEqual(['legacy', 'jsonpath']);
  });
  it('refuses a file whose requirement it cannot read, rather than guess', () => {
    expect(() => dialectsFor(undefined, 170000)).toThrow(/requires/);
    expect(() => dialectsFor({ 'jsonb-query.jsonpath': { postgres: '13+' } }, 170000)).toThrow(/requires/);
  });
});

describe.skipIf(URLS.length === 0)('shared cases', () => {
  describe.each(URLS.map((url) => [url.replace(/\/\/.*@/, '//***@'), url]))('%s', (_label, url) => {
    let client: Client;
    let version = 0;

    beforeAll(async () => {
      client = new Client({ connectionString: url });
      await client.connect();
      version = Number((await client.query('show server_version_num')).rows[0].server_version_num);
    });
    afterAll(async () => {
      await client?.end();
    });

    describe.each(FILES)('%s', (file) => {
      const { docs, cases, requires, options } = load(file);
      const table = `cases_${file.replace(/\W/g, '_')}`;

      beforeAll(async () => {
        await client.query(`drop table if exists ${table}`);
        await client.query(`create table ${table} (id int primary key, data jsonb)`);
        for (const doc of docs) {
          await client.query(`insert into ${table} values ($1, $2::jsonb)`, [doc.id, JSON.stringify(doc.data)]);
        }
      });

      it.each(cases)('$name', async ({ query, expect: expected }) => {
        try {
          for (const zone of ZONES) {
            await client.query(`set timezone to '${zone}'`);
            for (const dialect of dialectsFor(requires, version)) {
              const { where, values } = buildJsonbQuery('data', query, { ...options, dialect });
              const res = await client.query(`select id from ${table} where ${where} order by id`, values);
              const want = expected.by?.[`jsonb-query.${dialect}`]?.ids ?? expected.ids;
              expect(res.rows.map((r: { id: number }) => r.id), `${dialect}, TimeZone ${zone}`).toEqual(want);
            }
          }
        } finally {
          await client.query('reset timezone');
        }
      });
    });
  });
});

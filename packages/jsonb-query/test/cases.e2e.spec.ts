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
import type { JsonbDialect, JsonbFilterGroup } from '../src';

interface CaseFile {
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

describe.skipIf(URLS.length === 0)('shared cases', () => {
  describe.each(URLS.map((url) => [url.replace(/\/\/.*@/, '//***@'), url]))('%s', (_label, url) => {
    let client: Client;
    let dialects: JsonbDialect[] = [];

    beforeAll(async () => {
      client = new Client({ connectionString: url });
      await client.connect();
      const version = Number((await client.query('show server_version_num')).rows[0].server_version_num);
      dialects = version >= 120000 ? ['legacy', 'jsonpath'] : ['legacy'];
    });
    afterAll(async () => {
      await client?.end();
    });

    describe.each(FILES)('%s', (file) => {
      const { docs, cases } = JSON.parse(readFileSync(join(DIR, file), 'utf8')) as CaseFile;
      const table = `cases_${file.replace(/\W/g, '_')}`;

      beforeAll(async () => {
        await client.query(`drop table if exists ${table}`);
        await client.query(`create table ${table} (id int primary key, data jsonb)`);
        for (const doc of docs) {
          await client.query(`insert into ${table} values ($1, $2::jsonb)`, [doc.id, JSON.stringify(doc.data)]);
        }
      });

      it.each(cases)('$name', async ({ query, expect: expected }) => {
        for (const dialect of dialects) {
          const { where, values } = buildJsonbQuery('data', query, { dialect });
          const res = await client.query(`select id from ${table} where ${where} order by id`, values);
          const want = expected.by?.[`jsonb-query.${dialect}`]?.ids ?? expected.ids;
          expect(res.rows.map((r: { id: number }) => r.id), dialect).toEqual(want);
        }
      });
    });
  });
});

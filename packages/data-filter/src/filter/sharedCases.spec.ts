import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
import { matchQuery } from './matchQuery';
import type { FilterMatchQuery, ObjectData } from '../types';

// The same files run against real PostgreSQL in jsonb-query (test/cases.e2e.spec.ts).
const DIR = join(__dirname, '../../../jsonb-query/contract');

interface CaseFile {
  docs: Array<{ id: number; data: ObjectData }>;
  cases: Array<{
    name: string;
    query: FilterMatchQuery;
    expect: { ids: number[]; by?: Record<string, { ids: number[]; reason: string }> };
    /** Engine name → why this engine does not run the case yet. */
    skip?: Record<string, string>;
  }>;
}

describe.each(readdirSync(DIR).filter((f) => f.endsWith('.json')))('shared cases: %s', (file) => {
  const { docs, cases } = JSON.parse(readFileSync(join(DIR, file), 'utf8')) as CaseFile;
  it.skip.each(cases.filter((c) => c.skip?.['data-filter']))('$name', () => {});
  it.each(cases.filter((c) => !c.skip?.['data-filter']))('$name', ({ query, expect: expected }) => {
    const ids = docs.filter((doc) => matchQuery(doc.data, query)).map((doc) => doc.id);
    expect(ids).toEqual(expected.by?.['data-filter']?.ids ?? expected.ids);
  });
});

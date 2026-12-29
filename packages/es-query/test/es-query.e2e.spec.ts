import { beforeAll, describe, expect, it } from 'vitest';
import { buildSearchBody, type EsDialect, type EsFieldCondition, type EsFilterMetadata } from '../src';

const urls = (process.env.ES_E2E_URLS ?? '').split(',').filter(Boolean);
const INDEX = 'es_query_e2e';

const PROPERTIES = {
  id: { type: 'integer' },
  name: { type: 'keyword' },
  age: { type: 'integer' },
  vip: { type: 'boolean' },
  joined: { type: 'date' },
  title: { type: 'text' },
  body: { type: 'text' },
};
const DOCS = [
  { id: 1, name: 'Ada', age: 36, vip: true, joined: '2024-01-01', title: 'red fox', body: 'the quick red fox' },
  { id: 2, name: 'Bob', age: 18, vip: false, joined: '2024-06-01', title: 'dog', body: 'a red and quick dog' },
  { id: 3, name: 'A*a', joined: '2025-01-01', title: 'cat', body: 'sleeping' },
];

const leaf = (
  field: string,
  condition: EsFieldCondition['condition'],
  value?: EsFieldCondition['value'],
  rest: Partial<EsFieldCondition> = {},
): EsFieldCondition => ({ field, condition, value, ...rest });
const all = (...filters: EsFilterMetadata['filters']): EsFilterMetadata => ({ logic: 'and', filters });

const CASES: Array<[name: string, tree: EsFilterMetadata, ids: number[]]> = [
  ['eq', all(leaf('name', 'eq', 'Ada')), [1]],
  ['eq on text', all(leaf('body', 'eq', 'red', { fieldType: 'text' })), [1, 2]],
  ['eq on a boolean', all(leaf('vip', 'eq', 'true', { dataType: 'boolean' })), [1]],
  ['neq', all(leaf('age', 'neq', 36)), [2, 3]],
  ['in', all(leaf('name', 'in', ['Ada', 'Bob'])), [1, 2]],
  ['in with no values', all(leaf('name', 'in', [])), []],
  ['notIn', all(leaf('name', 'notIn', ['Ada'])), [2, 3]],
  ['gt', all(leaf('age', 'gt', 18)), [1]],
  ['gte', all(leaf('age', 'gte', 18)), [1, 2]],
  ['lt', all(leaf('age', 'lt', 36)), [2]],
  ['lte', all(leaf('age', 'lte', 36)), [1, 2]],
  ['between on dates', all(leaf('joined', 'between', ['2024-05-01', '2025-01-01'], { dataType: 'date' })), [2, 3]],
  ['contains', all(leaf('name', 'contains', 'd')), [1]],
  ['contains escapes a wildcard', all(leaf('name', 'contains', '*')), [3]],
  ['startsWith', all(leaf('name', 'startsWith', 'A')), [1, 3]],
  ['endsWith', all(leaf('name', 'endsWith', 'a')), [1, 3]],
  ['exists', all(leaf('age', 'exists')), [1, 2]],
  ['isNull', all(leaf('age', 'isNull')), [3]],
  ['match', all(leaf('body', 'match', 'fox sleeping')), [1, 3]],
  ['matchPhrase', all(leaf('body', 'matchPhrase', 'quick red')), [1]],
  ['multiMatch', all(leaf('q', 'multiMatch', 'cat sleeping dog', { fields: ['title', 'body'] })), [2, 3]],
  ['fuzzy', all(leaf('name', 'fuzzy', 'Adb')), [1]],
  ['regex', all(leaf('name', 'regex', 'A.a')), [1, 3]],
  ['or', { logic: 'or', filters: [leaf('age', 'eq', 18), leaf('name', 'eq', 'Ada')] }, [1, 2]],
  ['nor', { logic: 'nor', filters: [leaf('age', 'eq', 18), leaf('name', 'eq', 'Ada')] }, [3]],
  ['not', { logic: 'not', filters: [leaf('age', 'gte', 18), leaf('name', 'eq', 'Ada')] }, [2, 3]],
  ['empty and', all(), [1, 2, 3]],
  ['empty nor', { logic: 'nor', filters: [] }, [1, 2, 3]],
  ['empty or', { logic: 'or', filters: [] }, []],
  ['empty not', { logic: 'not', filters: [] }, []],
  ['empty or inside or', { logic: 'or', filters: [{ logic: 'or', filters: [] }, leaf('age', 'eq', 18)] }, [2]],
];

describe.skipIf(urls.length === 0).each(urls)('es-query on %s', (url) => {
  let dialect: EsDialect;

  const request = async (method: string, path: string, body?: string) => {
    const res = await fetch(`${url}/${path}`, { method, body, headers: { 'content-type': 'application/json' } });
    const json = (await res.json()) as Record<string, never>;
    if (!res.ok) throw new Error(JSON.stringify(json));
    return json;
  };
  const search = async (tree: EsFilterMetadata): Promise<number[]> => {
    const body = buildSearchBody(tree, { dialect, sort: [{ field: 'id', order: 'asc' }], size: 10 });
    const found = (await request('POST', `${INDEX}/_search`, JSON.stringify(body))) as unknown as {
      hits: { hits: Array<{ _source: { id: number } }> };
    };
    return found.hits.hits.map((hit) => hit._source.id);
  };

  beforeAll(async () => {
    const info = (await request('GET', '')) as unknown as { version: { distribution?: string } };
    dialect = info.version.distribution === 'opensearch' ? 'opensearch' : 'elasticsearch';
    await request('DELETE', `${INDEX}?ignore_unavailable=true`);
    await request('PUT', INDEX, JSON.stringify({ mappings: { properties: PROPERTIES } }));
    const lines = DOCS.flatMap((doc) => [{ index: {} }, doc]).map((line) => JSON.stringify(line));
    await request('POST', `${INDEX}/_bulk?refresh=true`, `${lines.join('\n')}\n`);
  });

  it.each(CASES)('%s', async (_name, tree, ids) => {
    expect(await search(tree)).toEqual(ids);
  });

  it('combinedFields runs on Elasticsearch and is refused for OpenSearch', async () => {
    const tree = all(leaf('q', 'combinedFields', 'dog', { fields: ['title', 'body'] }));
    if (dialect === 'opensearch') expect(() => buildSearchBody(tree, { dialect })).toThrow(/not supported/);
    else expect(await search(tree)).toEqual([2]);
  });
});

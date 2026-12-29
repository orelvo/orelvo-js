import { MongoClient, type Collection } from 'mongodb';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { genFilterQuery, type MgoFieldCondition, type MgoFilterMetadata } from '../src';

const urls = (process.env.MONGO_E2E_URLS ?? '').split(',').filter(Boolean);

const DOCS = [
  { _id: 1, name: 'Ada', age: 36, joined: new Date('2024-01-01'), tags: ['x', 'y'] },
  { _id: 2, name: 'Bob', age: 18, joined: new Date('2024-06-01'), tags: ['y'] },
  { _id: 3, name: 'Ada.', age: null, joined: new Date('2025-01-01'), tags: [] },
];

const num = (condition: MgoFieldCondition['condition'], value: MgoFieldCondition['value']): MgoFieldCondition => ({
  field: 'age', dataType: 'number', condition, value,
});
const str = (condition: MgoFieldCondition['condition'], value: MgoFieldCondition['value']): MgoFieldCondition => ({
  field: 'name', dataType: 'string', condition, value,
});
const all = (...filters: MgoFilterMetadata['filters']): MgoFilterMetadata => ({ logic: 'and', filters });

const CASES: Array<[name: string, tree: MgoFilterMetadata, ids: number[]]> = [
  ['eq', all(num('eq', 36)), [1]],
  ['eq null', all(num('eq', null)), [3]],
  ['neq', all(num('neq', 36)), [2, 3]],
  ['neq null', all(num('neq', null)), [1, 2]],
  ['gt', all(num('gt', 18)), [1]],
  ['gte', all(num('gte', 18)), [1, 2]],
  ['lt', all(num('lt', 36)), [2]],
  ['lte', all(num('lte', 36)), [1, 2]],
  ['range', all(num('range', [10, 20])), [2]],
  ['range on dates', all({ field: 'joined', dataType: 'date', condition: 'range', value: ['2024-05-01', '2025-01-01'] }), [2, 3]],
  ['term', all(num('term', 18)), [2]],
  ['terms with null', all(num('terms', [18, null])), [2, 3]],
  ['terms on an array field', all({ field: 'tags', dataType: 'string', condition: 'terms', value: ['x'] }), [1]],
  ['terms with no values', all(num('terms', [])), []],
  ['nin', all(num('nin', [18])), [1, 3]],
  ['regex', all(str('regex', '^Ada$')), [1]],
  ['or', { logic: 'or', filters: [num('eq', 18), str('eq', 'Ada')] }, [1, 2]],
  ['nor', { logic: 'nor', filters: [num('eq', 18), str('eq', 'Ada')] }, [3]],
  ['nested groups', all(str('regex', 'Ada'), { logic: 'nor', filters: [num('eq', null)] }), [1]],
  ['empty and', all(), [1, 2, 3]],
  ['empty nor', { logic: 'nor', filters: [] }, [1, 2, 3]],
  ['empty or', { logic: 'or', filters: [] }, []],
  ['empty or inside or', { logic: 'or', filters: [{ logic: 'or', filters: [] }, num('eq', 18)] }, [2]],
];

describe.skipIf(urls.length === 0).each(urls)('mongo-query on %s', (url) => {
  const client = new MongoClient(url);
  let people: Collection<{ _id: number }>;

  beforeAll(async () => {
    people = client.db('mongo_query_e2e').collection('people');
    await people.deleteMany({});
    await people.insertMany(DOCS);
  });
  afterAll(() => client.close());

  // The query object goes to the driver as it is, not through JSON.
  it.each(CASES)('%s', async (_name, tree, ids) => {
    const found = await people.find(genFilterQuery(tree)).sort({ _id: 1 }).toArray();
    expect(found.map((doc) => doc._id)).toEqual(ids);
  });
});

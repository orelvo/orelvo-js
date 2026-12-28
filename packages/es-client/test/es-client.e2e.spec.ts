import { createRequire } from 'node:module';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  buildHighlight,
  count,
  fromElasticClient,
  fromOpenSearchClient,
  msearch,
  paginateAll,
  parseHighlight,
  search,
  type ElasticClientLike,
  type OpenSearchClientLike,
  type SearchTransport,
} from '../src';

const targets = (process.env.ES_E2E_TARGETS ?? '').split(',').filter(Boolean);
const INDEX = 'es_client_e2e';
const OTHER = 'es_client_e2e_other';
const DOCS = 25;
const everything = { query: { match_all: {} } };

describe.skipIf(targets.length === 0).each(targets)('es-client with %s', (target) => {
  const [lib, url] = target.split('@') as [string, string];
  const isElastic = lib.startsWith('es');
  let transport: SearchTransport;

  const request = async (method: string, path: string, body?: string) => {
    const res = await fetch(`${url}/${path}`, { method, body, headers: { 'content-type': 'application/json' } });
    if (!res.ok) throw new Error(await res.text());
    return (await res.json()) as unknown;
  };
  const walk = async (body: Record<string, unknown>, index = INDEX) => {
    const hits: string[] = [];
    for await (const batch of paginateAll<{ n: number }>(transport, { index, body, pageSize: 4 })) {
      hits.push(...batch.map((hit) => `${hit._index}/${hit._id}`));
    }
    return { count: hits.length, unique: new Set(hits).size };
  };
  const openPits = async () => {
    const stats = (await request('GET', `${INDEX}/_stats/search`)) as {
      _all: { total: { search: Record<string, number> } };
    };
    const { open_contexts, point_in_time_current } = stats._all.total.search;
    return point_in_time_current ?? open_contexts;
  };

  beforeAll(async () => {
    const { Client } = createRequire(`${process.env.ES_E2E_CLIENTS}/package.json`)(lib) as {
      Client: new (opts: { node: string }) => unknown;
    };
    const client = new Client({ node: url });
    transport = isElastic
      ? fromElasticClient(client as ElasticClientLike)
      : fromOpenSearchClient(client as OpenSearchClientLike);
    for (const index of [INDEX, OTHER]) {
      await request('DELETE', `${index}?ignore_unavailable=true`);
      await request(
        'PUT',
        index,
        JSON.stringify({
          settings: { number_of_shards: 3, number_of_replicas: 0 },
          mappings: {
            properties: {
              n: { type: 'integer' },
              same: { type: 'integer' },
              text: { type: 'text' },
              big: { type: 'long' },
              nanos: { type: 'date_nanos' },
              sparse: { type: 'keyword' },
            },
          },
        }),
      );
      const bulk = Array.from({ length: DOCS }, (_, n) => {
        const doc = JSON.stringify({
          n,
          same: 1,
          text: `red fox ${n}`,
          nanos: `2024-01-01T00:00:00.${123456780 + n}Z`,
          ...(n % 5 === 0 && { sparse: `s${n}` }),
        });
        // Not through JSON.stringify: these integers are above 2^53.
        return `{"index":{"_id":"${n}"}}\n{"big":${9007199254740993n + BigInt(n)},${doc.slice(1)}\n`;
      });
      await request('POST', `${index}/_bulk?refresh=true`, bulk.join(''));
    }
  });

  afterAll(async () => {
    for (const index of [INDEX, OTHER]) await request('DELETE', `${index}?ignore_unavailable=true`);
  });

  it('searches, counts and highlights', async () => {
    const body = { query: { match: { text: '7' } }, ...buildHighlight({ fields: ['text'] }) };
    const { total, sources, hits } = await search<{ n: number }>(transport, { index: INDEX, body });
    expect([total, sources.map((s) => s.n)]).toEqual([1, [7]]);
    expect(parseHighlight(hits[0])).toEqual({ text: ['red fox <em>7</em>'] });
    expect(await count(transport, { index: INDEX, body: { query: { range: { n: { gte: 20 } } } } })).toBe(5);
  });

  it('leaves the total out when the server does not count', async () => {
    const result = await search(transport, { index: INDEX, body: { ...everything, track_total_hits: false } });
    expect(result.total).toBeUndefined();
    expect(result.hits).toHaveLength(10);
  });

  it('msearch keeps the good results next to a failed one', async () => {
    const [good, failed, last] = await msearch(transport, [
      { index: INDEX, body: everything },
      { index: 'es_client_e2e_missing', body: everything },
      { index: INDEX, body: { ...everything, size: 1 } },
    ]);
    expect(good).toMatchObject({ total: DOCS });
    expect(failed).toMatchObject({ error: { type: 'index_not_found_exception' }, status: 404 });
    expect(last).toMatchObject({ total: DOCS, hits: [{ _index: INDEX }] });
    expect(await msearch(transport, [])).toEqual([]);
  });

  it.each([
    ['a unique field', [{ n: 'desc' }]],
    ['a field with the same value everywhere', [{ same: 'asc' }]],
    ['a field name', 'same'],
    ['a field that most documents lack', [{ sparse: 'asc' }]],
    ['nothing', undefined],
  ])('paginates every document once, sorted by %s', async (_name, sort) => {
    expect(await walk({ ...everything, ...(sort && { sort }) })).toEqual({ count: DOCS, unique: DOCS });
  });

  it('paginates two indices that hold the same ids', async () => {
    const result = await walk({ ...everything, sort: [{ same: 'asc' }] }, `${INDEX},${OTHER}`);
    expect(result).toEqual({ count: 2 * DOCS, unique: 2 * DOCS });
  });

  it('accepts a sort that already ends in the tiebreaker', async () => {
    const sort = [{ same: 'asc' }, { [isElastic ? '_shard_doc' : '_id']: 'desc' }];
    expect(await walk({ ...everything, sort })).toEqual({ count: DOCS, unique: DOCS });
  });

  it.each(['big', 'nanos'])('throws when JavaScript cannot hold the sort value exactly (%s)', async (field) => {
    await expect(walk({ ...everything, sort: [{ [field]: 'asc' }] })).rejects.toThrow(/exact/);
  });

  it.runIf(isElastic)('paginates a date_nanos sort with a format', async () => {
    const sort = [{ nanos: { order: 'asc', format: 'strict_date_optional_time_nanos' } }];
    expect(await walk({ ...everything, sort })).toEqual({ count: DOCS, unique: DOCS });
  });

  it.runIf(!isElastic)('throws when OpenSearch skips tied documents and there is no tiebreaker', async () => {
    const bare = { ...transport, tiebreaker: undefined };
    const pages = paginateAll(bare, { index: INDEX, body: { ...everything, sort: [{ same: 'asc' }] }, pageSize: 4 });
    await expect(async () => {
      for await (const _ of pages) void _;
    }).rejects.toThrow(`4 of ${DOCS}`);
  });

  it('throws when a shard fails, and closes the PIT', async () => {
    const source = "if (doc['n'].value == 7) { throw new Exception('x') } return true";
    await expect(walk({ query: { script: { script: { source } } }, sort: [{ n: 'asc' }] })).rejects.toThrow(/partial/);
    expect(await openPits()).toBe(0);
  });

  it('closes the PIT when the caller stops early', async () => {
    for await (const _ of paginateAll(transport, { index: INDEX, body: everything, pageSize: 4 })) {
      expect(await openPits()).toBeGreaterThan(0);
      break;
    }
    expect(await openPits()).toBe(0);
  });
});

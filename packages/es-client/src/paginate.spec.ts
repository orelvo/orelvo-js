import { describe, it, expect, vi } from 'vitest';
import { paginateAll } from './paginate';
import type { SearchTransport, EsHit, EsSearchResponse } from './types';

function page(ids: number[]): EsSearchResponse<{ n: number }> {
  return {
    took: 1,
    timed_out: false,
    hits: {
      total: { value: 0, relation: 'gte' },
      max_score: null,
      hits: ids.map((n) => ({ _index: 'i', _id: String(n), _score: null, _source: { n }, sort: [n] })),
    },
  };
}

describe('paginateAll', () => {
  it('walks pages via search_after until a short page, then closes the PIT', async () => {
    const openPit = vi.fn().mockResolvedValue('pit-1');
    const closePit = vi.fn().mockResolvedValue(undefined);
    const searchFn = vi
      .fn()
      .mockResolvedValueOnce(page([1, 2]))
      .mockResolvedValueOnce(page([3]));
    const transport = { openPit, closePit, search: searchFn } as unknown as SearchTransport;

    const batches: EsHit<{ n: number }>[][] = [];
    for await (const b of paginateAll<{ n: number }>(transport, { index: 'i', body: { query: { match_all: {} } }, pageSize: 2 })) {
      batches.push(b);
    }

    expect(batches.map((b) => b.map((h) => h._source.n))).toEqual([[1, 2], [3]]);
    expect(openPit).toHaveBeenCalledWith({ index: 'i', keepAlive: '1m' });
    expect(searchFn.mock.calls[1][0].body.search_after).toEqual([2]);
    expect(closePit).toHaveBeenCalledWith('pit-1');
  });

  it('closes the PIT even when search throws', async () => {
    const closePit = vi.fn().mockResolvedValue(undefined);
    const transport = {
      openPit: vi.fn().mockResolvedValue('pit-err'),
      closePit,
      search: vi.fn().mockRejectedValue(new Error('boom')),
    } as unknown as SearchTransport;

    await expect(async () => {
      for await (const _ of paginateAll(transport, { index: 'i', body: {} })) void _;
    }).rejects.toThrow('boom');
    expect(closePit).toHaveBeenCalledWith('pit-err');
  });

  const run = async (search: unknown, over: Partial<SearchTransport> = {}, body: Record<string, unknown> = {}) => {
    const closePit = vi.fn().mockResolvedValue(undefined);
    const transport = { openPit: vi.fn().mockResolvedValue('pit-1'), closePit, search, ...over } as unknown as SearchTransport;
    const ids: string[] = [];
    for await (const batch of paginateAll(transport, { index: 'i', body, pageSize: 2 })) ids.push(...batch.map((h) => h._id));
    return { ids, closePit };
  };

  it('throws instead of stopping when a full page has no sort values', async () => {
    const res = page([1, 2]);
    for (const hit of res.hits.hits) delete hit.sort;
    await expect(run(vi.fn().mockResolvedValue(res))).rejects.toThrow(/sort/);
  });

  it.each([
    ['a failed shard', { _shards: { total: 3, successful: 2, failed: 1 } }],
    ['a timeout', { timed_out: true }],
  ])('throws on a partial page: %s', async (_name, partial) => {
    await expect(run(vi.fn().mockResolvedValue({ ...page([1]), ...partial }))).rejects.toThrow(/partial/);
  });

  it.each([
    [undefined, [{ _index: 'asc' }, { _id: 'asc' }]],
    ['n', ['n', { _index: 'asc' }, { _id: 'asc' }]],
    [{ n: 'desc' }, [{ n: 'desc' }, { _index: 'asc' }, { _id: 'asc' }]],
    [[{ n: 'asc' }, { _id: 'desc' }], [{ n: 'asc' }, { _id: 'desc' }, { _index: 'asc' }]],
  ])('adds the tiebreaker of the transport to sort %j', async (sort, sent) => {
    const search = vi.fn().mockResolvedValue(page([1]));
    await run(search, { tiebreaker: ['_index', '_id'] }, { sort });
    expect(search.mock.calls[0][0].body.sort).toEqual(sent);
  });

  it('leaves the sort alone when the transport has no tiebreaker', async () => {
    const search = vi.fn().mockResolvedValue(page([1]));
    await run(search, {}, { sort: ['n'] });
    expect(search.mock.calls[0][0].body.sort).toEqual(['n']);
  });

  it.each([
    ['an object', { value: 3, relation: 'eq' }],
    ['a number', 3],
  ])('throws at the end when documents are missing from the exact total (%s)', async (_name, total) => {
    const res = page([1]);
    const search = vi.fn().mockResolvedValue({ ...res, hits: { ...res.hits, total } });
    await expect(run(search)).rejects.toThrow(/1 of 3/);
    // These two make the total count more than the pages hold.
    expect((await run(search, {}, { search_after: [0] })).ids).toEqual(['1']);
    expect((await run(search, {}, { collapse: { field: 'n' } })).ids).toEqual(['1']);
  });

  it.each([9007199254741016, -9007199254741016, 1704067200123456800])(
    'throws when the sort value %d went through a rounding',
    async (value) => {
      const res = page([1, 2]);
      res.hits.hits[1].sort = [value, 7];
      await expect(run(vi.fn().mockResolvedValueOnce(res).mockResolvedValue(page([])))).rejects.toThrow(/exact/);
    },
  );

  it.each([[Number.MAX_SAFE_INTEGER], [2 ** 63], [-(2 ** 63)], [1.5e300], [0.1], [9007199254741016n], ['x'], [null]])(
    'continues after the sort value %s',
    async (value) => {
      const res = page([1, 2]);
      res.hits.hits[1].sort = [value, 7];
      const search = vi.fn().mockResolvedValueOnce(res).mockResolvedValue(page([3]));
      expect((await run(search)).ids).toEqual(['1', '2', '3']);
      expect(search.mock.calls[1][0].body.search_after).toEqual([value, 7]);
    },
  );

  it('continues with and closes the PIT id of the last response', async () => {
    const search = vi
      .fn()
      .mockResolvedValueOnce({ ...page([1, 2]), pit_id: 'pit-2' })
      .mockResolvedValueOnce({ ...page([3]), pit_id: 'pit-3' });
    const { closePit } = await run(search);
    expect(search.mock.calls[1][0].body.pit.id).toBe('pit-2');
    expect(closePit.mock.calls).toEqual([['pit-3']]);
  });

  it('keeps the search error when closing the PIT fails too', async () => {
    const closePit = vi.fn().mockRejectedValue(new Error('close failed'));
    await expect(run(vi.fn().mockRejectedValue(new Error('search failed')), { closePit })).rejects.toThrow('search failed');
    expect(closePit).toHaveBeenCalledTimes(1);
  });

  it('reports a failed close when the search went well', async () => {
    const closePit = vi.fn().mockRejectedValue(new Error('close failed'));
    await expect(run(vi.fn().mockResolvedValue(page([1])), { closePit })).rejects.toThrow('close failed');
  });

  it('closes the PIT when the caller stops early', async () => {
    const closePit = vi.fn().mockResolvedValue(undefined);
    const transport = {
      openPit: vi.fn().mockResolvedValue('pit-1'),
      closePit,
      search: vi.fn().mockResolvedValue(page([1, 2])),
    } as unknown as SearchTransport;
    for await (const _ of paginateAll(transport, { index: 'i', body: {}, pageSize: 2 })) break;
    expect(closePit).toHaveBeenCalledWith('pit-1');
  });
});

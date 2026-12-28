import { describe, it, expect, vi } from 'vitest';
import { search, count, msearch } from './search';
import type { SearchTransport, EsSearchResponse } from './types';

function resp<T>(sources: T[]): EsSearchResponse<T> {
  return {
    took: 1,
    timed_out: false,
    hits: {
      total: { value: sources.length, relation: 'eq' },
      max_score: 1,
      hits: sources.map((s, i) => ({ _index: 'i', _id: String(i), _score: 1, _source: s })),
    },
  };
}

describe('search wrappers', () => {
  it('search → total/hits/sources', async () => {
    const transport = { search: vi.fn().mockResolvedValue(resp([{ a: 1 }, { a: 2 }])) } as unknown as SearchTransport;
    const r = await search<{ a: number }>(transport, { index: 'i', body: { query: { bool: {} } } as never });
    expect(r.total).toBe(2);
    expect(r.sources).toEqual([{ a: 1 }, { a: 2 }]);
    expect(r.hits).toHaveLength(2);
  });

  it('count → number', async () => {
    const transport = { count: vi.fn().mockResolvedValue(7) } as unknown as SearchTransport;
    expect(await count(transport, { index: 'i' })).toBe(7);
  });

  it('msearch builds header+body pairs and maps responses', async () => {
    const msearchFn = vi.fn().mockResolvedValue([resp([{ a: 1 }]), resp([{ a: 2 }])]);
    const transport = { msearch: msearchFn } as unknown as SearchTransport;
    const r = await msearch<{ a: number }>(transport, [
      { index: 'i1', body: { query: {} } as never },
      { index: 'i2', body: { query: {} } as never },
    ]);
    expect(msearchFn).toHaveBeenCalledWith({
      body: [{ index: 'i1' }, { query: {} }, { index: 'i2' }, { query: {} }],
    });
    expect(r).toMatchObject([{ sources: [{ a: 1 }] }, { sources: [{ a: 2 }] }]);
  });

  it('msearch returns a failed request in its place and keeps the others', async () => {
    const failed = { error: { type: 'index_not_found_exception', reason: 'no such index [nope]' }, status: 404 };
    const transport = { msearch: vi.fn().mockResolvedValue([resp([{ a: 1 }]), failed, resp([{ a: 2 }])]) } as unknown as SearchTransport;
    const r = await msearch(transport, [{ body: {} }, { index: 'nope', body: {} }, { body: {} }]);
    expect(r[1]).toEqual(failed);
    expect([r[0], r[2]]).toMatchObject([{ total: 1, sources: [{ a: 1 }] }, { total: 1, sources: [{ a: 2 }] }]);
  });

  it('msearch without requests sends nothing', async () => {
    const msearchFn = vi.fn().mockRejectedValue(new Error('parse_exception'));
    expect(await msearch({ msearch: msearchFn } as unknown as SearchTransport, [])).toEqual([]);
    expect(msearchFn).not.toHaveBeenCalled();
  });

  it.each([
    ['an object', { value: 5, relation: 'eq' }, 5],
    ['a number (rest_total_hits_as_int)', 5, 5],
    ['zero', 0, 0],
    ['missing (track_total_hits: false)', undefined, undefined],
  ])('reads a total that is %s', async (_name, total, expected) => {
    const res = resp([{ a: 1 }]);
    const transport = {
      search: vi.fn().mockResolvedValue({ ...res, hits: { ...res.hits, total } }),
    } as unknown as SearchTransport;
    const r = await search(transport, { index: 'i', body: {} });
    expect(r.total).toBe(expected);
    expect(r.sources).toEqual([{ a: 1 }]);
  });
});

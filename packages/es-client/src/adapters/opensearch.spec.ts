import { describe, it, expect, vi } from 'vitest';
import { fromOpenSearchClient } from './opensearch';

// Interfaces, as in the real client: unlike a type literal, one does not fit Record<string, unknown>.
interface MsearchRequest {
  body: object[];
}
interface CreatePitRequest {
  index: string;
  keep_alive: string;
}

describe('fromOpenSearchClient', () => {
  it('search passes { index, body } and unwraps body', async () => {
    const search = vi.fn().mockResolvedValue({ body: { took: 1, hits: { total: { value: 0, relation: 'eq' }, hits: [] } } });
    const t = fromOpenSearchClient({ search } as never);
    const res = await t.search({ index: 'i', body: { query: { match_all: {} } } });
    expect(search).toHaveBeenCalledWith({ index: 'i', body: { query: { match_all: {} } } });
    expect(res.took).toBe(1);
  });

  it('count unwraps body.count', async () => {
    const count = vi.fn().mockResolvedValue({ body: { count: 4 } });
    const t = fromOpenSearchClient({ count } as never);
    expect(await t.count({ index: 'i' })).toBe(4);
  });

  it('openPit/closePit map to createPit/deletePit', async () => {
    const createPit = vi.fn().mockResolvedValue({ body: { pit_id: 'pid-1' } });
    const deletePit = vi.fn().mockResolvedValue({ body: {} });
    const t = fromOpenSearchClient({ createPit, deletePit } as never);
    expect(await t.openPit({ index: 'i', keepAlive: '2m' })).toBe('pid-1');
    expect(createPit).toHaveBeenCalledWith({ index: 'i', keep_alive: '2m' });
    await t.closePit('pid-1');
    expect(deletePit).toHaveBeenCalledWith({ body: { pit_id: ['pid-1'] } });
  });

  it('msearch passes the lines as body and unwraps body.responses', async () => {
    const responses = [{ hits: { hits: [] } }, { error: { type: 'x' }, status: 404 }];
    const msearch = vi.fn().mockResolvedValue({ body: { responses } });
    const t = fromOpenSearchClient({ msearch } as never);
    const lines = [{ index: 'i' }, { query: {} }];
    expect(await t.msearch({ body: lines })).toEqual(responses);
    expect(msearch).toHaveBeenCalledWith({ body: lines });
  });

  it('accepts, without a cast, a client whose methods require parameters as the real ones do', async () => {
    const client = {
      search: (params?: { index?: string }) => Promise.resolve({ body: params }),
      count: (params?: { index?: string }) => Promise.resolve({ body: { count: params ? 1 : 0 } }),
      msearch: (params: MsearchRequest) => Promise.resolve({ body: { responses: params.body } }),
      createPit: (params: CreatePitRequest) => Promise.resolve({ body: { pit_id: params.index } }),
      deletePit: (params: { body: { pit_id: string[] } }) => Promise.resolve(params),
    };
    expect(await fromOpenSearchClient(client).openPit({ index: 'i', keepAlive: '1m' })).toBe('i');
  });
});

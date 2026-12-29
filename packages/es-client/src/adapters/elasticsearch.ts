import type {
  EsCountRequest,
  EsErrorResponse,
  EsSearchRequest,
  EsSearchResponse,
  SearchTransport,
} from '../types';

// `any`: the methods of the real clients require parameters, so a narrower type would refuse them.
/* eslint-disable @typescript-eslint/no-explicit-any */
export interface ElasticClientLike {
  search(params: any): Promise<unknown>;
  count(params: any): Promise<{ count: number }>;
  msearch(params: any): Promise<{ responses: unknown[] }>;
  openPointInTime(params: any): Promise<{ id: string }>;
  closePointInTime(params: any): Promise<unknown>;
}
/* eslint-enable @typescript-eslint/no-explicit-any */

export function fromElasticClient(client: ElasticClientLike): SearchTransport {
  return {
    tiebreaker: ['_shard_doc'],
    async search<T>(req: EsSearchRequest): Promise<EsSearchResponse<T>> {
      const { index, body } = req;
      const res = await client.search({ ...(index ? { index } : {}), ...body });
      return res as EsSearchResponse<T>;
    },
    async count(req: EsCountRequest): Promise<number> {
      const { index, body } = req;
      const res = await client.count({ ...(index ? { index } : {}), ...(body ?? {}) });
      return res.count;
    },
    async msearch<T>(req: { body: unknown[] }): Promise<(EsSearchResponse<T> | EsErrorResponse)[]> {
      const res = await client.msearch({ searches: req.body });
      return res.responses as (EsSearchResponse<T> | EsErrorResponse)[];
    },
    async openPit(req: { index: string; keepAlive: string }): Promise<string> {
      const res = await client.openPointInTime({ index: req.index, keep_alive: req.keepAlive });
      return res.id;
    },
    async closePit(id: string): Promise<void> {
      await client.closePointInTime({ id });
    },
  };
}

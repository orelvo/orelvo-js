import type {
  EsCountRequest,
  EsSearchRequest,
  EsSearchResponse,
  MsearchResult,
  SearchResult,
  SearchTransport,
} from './types';

function toResult<T>(res: EsSearchResponse<T>): SearchResult<T> {
  const { total } = res.hits;
  return {
    total: typeof total === 'object' ? total.value : total,
    hits: res.hits.hits,
    sources: res.hits.hits.map((h) => h._source),
  };
}

export async function search<T = unknown>(
  transport: SearchTransport,
  req: EsSearchRequest,
): Promise<SearchResult<T>> {
  return toResult(await transport.search<T>(req));
}

export async function count(
  transport: SearchTransport,
  req: EsCountRequest,
): Promise<number> {
  return transport.count(req);
}

export async function msearch<T = unknown>(
  transport: SearchTransport,
  reqs: EsSearchRequest[],
): Promise<MsearchResult<T>[]> {
  if (reqs.length === 0) return []; // the server rejects an empty body
  const body: unknown[] = [];
  for (const r of reqs) {
    body.push(r.index ? { index: r.index } : {});
    body.push(r.body);
  }
  const responses = await transport.msearch<T>({ body });
  return responses.map((res) => ('error' in res ? res : toResult(res)));
}

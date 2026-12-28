import type { EsSearchBody } from '@orelvo/es-query';

export interface EsHit<T = unknown> {
  _index: string;
  _id: string;
  _score: number | null;
  _source: T;
  sort?: unknown[];
  highlight?: Record<string, string[]>;
}

export interface EsTotal {
  value: number;
  relation: string;
}

export interface EsSearchResponse<T = unknown> {
  took: number;
  timed_out: boolean;
  _shards?: { total: number; successful: number; failed: number };
  hits: {
    /** Missing with `track_total_hits: false`, a number with `rest_total_hits_as_int`. */
    total?: EsTotal | number;
    max_score: number | null;
    hits: EsHit<T>[];
  };
  pit_id?: string;
}

/** What the server sends in place of a response for a request of an `msearch` that failed. */
export interface EsErrorResponse {
  error: { type: string; reason?: string; [key: string]: unknown };
  status: number;
}

export interface EsSearchRequest {
  index?: string;
  body: EsSearchBody | Record<string, unknown>;
}

export interface EsCountRequest {
  index?: string;
  body?: Record<string, unknown>;
}

export interface SearchTransport {
  search<T = unknown>(req: EsSearchRequest): Promise<EsSearchResponse<T>>;
  count(req: EsCountRequest): Promise<number>;
  msearch<T = unknown>(req: { body: unknown[] }): Promise<(EsSearchResponse<T> | EsErrorResponse)[]>;
  openPit(req: { index: string; keepAlive: string }): Promise<string>;
  closePit(id: string): Promise<void>;
  /**
   * Fields that together give every document in a PIT a different sort value. `paginateAll` adds
   * them to the sort: a server that does not break ties itself (OpenSearch) skips every document
   * that ties with the last one of a page.
   */
  tiebreaker?: string[];
}

export interface SearchResult<T = unknown> {
  /** Missing when the server did not count (`track_total_hits: false`). */
  total?: number;
  hits: EsHit<T>[];
  sources: T[];
}

/** One entry of an `msearch`; `'error' in result` tells the two apart. */
export type MsearchResult<T = unknown> = SearchResult<T> | EsErrorResponse;

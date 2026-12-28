import type { EsHit, EsTotal, SearchTransport } from './types';

export interface PaginateOptions {
  index: string;
  body: Record<string, unknown>;
  pageSize?: number;
  keepAlive?: string;
}

function withTiebreaker(sort: unknown, tiebreaker: string[] = []): unknown {
  if (tiebreaker.length === 0) return sort;
  const entries = [sort ?? []].flat() as (string | Record<string, unknown>)[];
  const fields = entries.flatMap((entry) => (typeof entry === 'string' ? entry : Object.keys(entry)));
  return [...entries, ...tiebreaker.filter((field) => !fields.includes(field)).map((field) => ({ [field]: 'asc' }))];
}

// The server sends 64-bit integers for a `long` or `date_nanos` field and JSON.parse rounds them, so
// the next page would start too early or too late: repeated documents (even forever) or missing ones.
// ±2^63 stands for "no value" and is accepted back. A larger number can only come from a `double`.
function isRounded(value: unknown): boolean {
  if (typeof value !== 'number' || Number.isSafeInteger(value) || !Number.isInteger(value)) return false;
  return Math.abs(value) < 2 ** 64 && Math.abs(value) !== 2 ** 63;
}

function exactTotal(total?: EsTotal | number): number | undefined {
  return typeof total === 'object' ? (total.relation === 'eq' ? total.value : undefined) : total;
}

/**
 * Yields every matching document in batches, or throws: a page that is partial (a failed shard, a
 * timeout) or that cannot be continued is an error, never a silently shorter result.
 */
export async function* paginateAll<T = unknown>(
  transport: SearchTransport,
  opts: PaginateOptions,
): AsyncGenerator<EsHit<T>[]> {
  const pageSize = opts.pageSize ?? 1000;
  const keepAlive = opts.keepAlive ?? '1m';
  const sort = withTiebreaker(opts.body.sort, transport.tiebreaker);
  let pit = await transport.openPit({ index: opts.index, keepAlive });
  let failed = false;
  try {
    let searchAfter: unknown[] | undefined;
    let seen = 0;
    for (;;) {
      const body: Record<string, unknown> = {
        ...opts.body,
        size: pageSize,
        pit: { id: pit, keep_alive: keepAlive },
      };
      if (sort !== undefined) body.sort = sort;
      if (searchAfter) body.search_after = searchAfter;

      const res = await transport.search<T>({ body });
      pit = res.pit_id ?? pit; // the server may replace the id
      if (res.timed_out || res._shards?.failed) {
        throw new Error(
          `paginateAll: the server returned a partial page (timed out: ${res.timed_out}, failed shards: ${res._shards?.failed ?? 0})`,
        );
      }
      const hits = res.hits.hits;
      if (hits.length > 0) yield hits;
      seen += hits.length;
      if (hits.length < pageSize) {
        const total = exactTotal(res.hits.total);
        if (total !== undefined && seen < total && !opts.body.search_after && !opts.body.collapse) {
          throw new Error(`paginateAll: the pages held ${seen} of ${total} documents; sort by a field that is unique`);
        }
        break;
      }
      searchAfter = hits.at(-1)?.sort;
      if (!searchAfter) {
        throw new Error('paginateAll: the hits have no sort values, so there is no next page; add a `sort` to the body');
      }
      const rounded = searchAfter.find(isRounded);
      if (rounded !== undefined) {
        throw new Error(
          `paginateAll: the sort value ${rounded as number} is too large for an exact number; sort by another field`,
        );
      }
    }
  } catch (error) {
    failed = true;
    throw error;
  } finally {
    await transport.closePit(pit).catch((error: unknown) => {
      if (!failed) throw error; // must not replace the error that ended the loop
    });
  }
}

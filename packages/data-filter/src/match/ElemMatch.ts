import { resolvePath } from '../path/resolve';
import type { FilterMatchQuery } from '../types';

/** Evaluator injected by `createMatchQuery` (the `matchQuery` function) to avoid an import cycle. */
export type ElemMatchEvaluator = (data: object, filters: FilterMatchQuery) => boolean;

export class ElemMatch {
  isMatch = false;
  constructor(
    field: string,
    filters: FilterMatchQuery,
    data: object,
    evaluate: ElemMatchEvaluator,
  ) {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
    const raw = resolvePath(data, field);
    const elements = Array.isArray(raw) ? (raw as unknown[]) : [];
    // Every element is tested as it is, as the SQL engines do: an element that
    // is not an object has no keys, so `neq` / `isnull` / `not` hold for it.
    this.isMatch = elements.some((element) => evaluate(element as object, filters));
  }
}

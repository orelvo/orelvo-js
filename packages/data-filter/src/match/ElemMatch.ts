import { resolvePath } from '../path/resolve';
import { isPlainObject } from './objectCompare';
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
    // Only an element that is an object is tested, as in the SQL engines: null,
    // a scalar or a nested array never satisfies an elemmatch, whatever the
    // inner conditions are. A Date is a string once stored, so it is not an
    // object here either; any other object is read by its own keys.
    this.isMatch = elements.some((element) => isPlainObject(element) && evaluate(element, filters));
  }
}

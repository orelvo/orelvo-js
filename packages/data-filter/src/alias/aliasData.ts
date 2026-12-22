import { cloneDeep } from '../cloneDeep';
import { isExpression } from '@orelvo/data-expr';
import { aliasValue, buildAliasLookup } from './aliasValue';

export type ObjectData = { [key: string]: any };

export function aliasData<T>(
  aliasDataParam: ObjectData,
  source: ObjectData,
): T {
  // Work on a copy so the caller's input object is never mutated.
  const result = cloneDeep(aliasDataParam);
  // `source` is constant across the walk, so build its lookup table once.
  substitute(result, source, buildAliasLookup(source));
  return result as T;
}

/**
 * `aliasData` for a filter tree, whose "="-strings are run as expressions.
 * An expression is left as written (its `$` belongs to JSONata), and a resolved
 * value is data: one starting with "=" is quoted, or a row could supply code.
 */
export function aliasFilter<T>(filter: ObjectData, source: ObjectData): T {
  const result = cloneDeep(filter);
  substitute(result, source, buildAliasLookup(source), true);
  return result as T;
}

/** Replace alias strings in place, walking objects and arrays (filter trees keep conditions in `filters[]`). */
function substitute(node: ObjectData, source: ObjectData, lookup: ObjectData, isFilter = false): void {
  for (const [key, value] of Object.entries(node)) {
    if (typeof value === 'string') {
      if (isFilter && isExpression(value)) continue;
      const resolved: unknown = aliasValue(value, source, lookup);
      if (resolved === undefined) continue;
      node[key] = isFilter && typeof resolved === 'string' && isExpression(resolved) ? `=${JSON.stringify(resolved)}` : resolved;
    } else if (value !== null && typeof value === 'object') {
      substitute(value as ObjectData, source, lookup, isFilter);
    }
  }
}

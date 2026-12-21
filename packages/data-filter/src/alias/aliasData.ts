import { cloneDeep } from '../cloneDeep';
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

/** Replace alias strings in place, walking objects and arrays (filter trees keep conditions in `filters[]`). */
function substitute(node: ObjectData, source: ObjectData, lookup: ObjectData): void {
  for (const [key, value] of Object.entries(node)) {
    if (typeof value === 'string') {
      const resolved = aliasValue(value, source, lookup);
      if (resolved !== undefined) node[key] = resolved;
    } else if (value !== null && typeof value === 'object') {
      substitute(value as ObjectData, source, lookup);
    }
  }
}

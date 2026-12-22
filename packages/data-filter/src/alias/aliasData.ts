import { isExpression } from '@orelvo/data-expr';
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
  substitute(result, source, buildAliasLookup(source), new WeakSet());
  return result as T;
}

/**
 * Replace alias strings in place, walking objects and arrays. Each node is
 * visited once: a second visit would resolve placeholders found in a resolved
 * value, or write into the caller's source.
 */
function substitute(node: ObjectData, source: ObjectData, lookup: ObjectData, seen: WeakSet<object>): void {
  if (seen.has(node)) return;
  seen.add(node);
  for (const [key, value] of Object.entries(node)) {
    if (typeof value === 'string') {
      const resolved = aliasValue(value, source, lookup);
      if (resolved !== undefined) node[key] = resolved;
    } else if (value !== null && typeof value === 'object') {
      substitute(value as ObjectData, source, lookup, seen);
    }
  }
}

/** Conditions whose `value` is data even when it starts with "=": it was resolved or computed, not written. */
const literalValues = new WeakSet<object>();

export function markLiteralValue<T extends object>(condition: T): T {
  literalValues.add(condition);
  return condition;
}

/** True when the condition's `value` is an "="-expression somebody wrote. */
export function hasExpressionValue(condition: { value?: unknown }): boolean {
  return typeof condition.value === 'string' && isExpression(condition.value) && !literalValues.has(condition);
}

/**
 * `aliasData` for a filter tree, whose "="-strings can run as expressions. What
 * a placeholder resolves to comes from rows, so it may only ever be a value: it
 * never runs, and cannot bring in a condition or an expression field.
 */
export function aliasFilter<T>(filter: ObjectData, source: ObjectData): T {
  const result = cloneDeep(filter);
  substituteFilter(result, source, buildAliasLookup(source), new WeakSet());
  return result as T;
}

function substituteFilter(node: ObjectData, source: ObjectData, lookup: ObjectData, seen: WeakSet<object>): void {
  if (seen.has(node)) return;
  seen.add(node);
  for (const [key, value] of Object.entries(node)) {
    const isValue = key === 'value' && !Array.isArray(node);
    if (typeof value === 'string') {
      // A written expression is left alone: its `$` belongs to JSONata.
      if (isExpression(value)) continue;
      const resolved: unknown = aliasValue(value, source, lookup);
      if (resolved === undefined) continue;
      if (isValue) {
        markLiteralValue(node);
      } else if (typeof resolved === 'object' || (typeof resolved === 'string' && isExpression(resolved))) {
        throw new Error(`[data-filter] placeholder '${value}' in '${key}' must resolve to plain text; only a condition's 'value' takes other data`);
      }
      node[key] = resolved;
    } else if (value !== null && typeof value === 'object') {
      (isValue ? substitute : substituteFilter)(value as ObjectData, source, lookup, seen);
    }
  }
}

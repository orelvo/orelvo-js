import { matchQuery } from '@orelvo/data-filter';
import type { FilterMatchQuery, ObjectData } from '@orelvo/data-filter';
import { toNumber } from '@orelvo/data-transform';

/** A filter-match rule that controls field visibility (alias of data-filter's group type). */
export type ConditionalRule = FilterMatchQuery;

/**
 * Evaluates a conditional visibility rule against the current form values.
 *
 * Returns `true` (field shown) when:
 * - `rule` is `undefined` (no condition — always visible), or
 * - the rule's filter group matches `values`.
 *
 * Uses the SYNC `matchQuery` — safe for React render (no await).
 *
 * An input hands back text, and data-filter compares a numeric condition only
 * with a stored number. So the live value of every field a numeric condition
 * names is read as a number first: `"30"` becomes `30`, a cleared input (`""`)
 * counts as missing, and text that is not a number is left alone and matches
 * nothing.
 *
 * Form values are a flat record keyed by field key, and a field key may hold
 * dots (`order.amount`), while data-filter reads a dot as a step into a nested
 * object. So a rule field that is a key of `values` is always that key: when it
 * holds a dot, its value is handed to data-filter under a dot-free alias. A
 * field that is not a key of `values` is still read as a path, so a nested
 * value (`{ a: { b } }`) keeps working.
 */
export function evaluateConditional(
  rule: ConditionalRule | undefined,
  values: Record<string, unknown>,
): boolean {
  if (!rule) return true;
  const { data, filter } = flatView(rule, values);
  return matchQuery(data as ObjectData, filter);
}

// shortcut: only top-level keys are converted; a numeric condition on a nested path
// or inside elemmatch still sees the raw input. Upgrade when a form needs one.
function flatView(
  rule: ConditionalRule,
  values: Record<string, unknown>,
): { data: Record<string, unknown>; filter: ConditionalRule } {
  const data = { ...values };
  // Dot-free and not a key of `values`, so an alias can only ever name what we put there.
  let prefix = '__field';
  while (Object.keys(values).some((key) => key.startsWith(prefix))) prefix += '_';
  let aliases = 0;
  const visit = (node: unknown): unknown => {
    if (typeof node !== 'object' || node === null) return node;
    const { filters, field, dataType } = node as { filters?: unknown; field?: unknown; dataType?: unknown };
    // A group. (The `filters` of an elemmatch is one group object, relative to the element: left alone.)
    if (Array.isArray(filters)) return { ...node, filters: filters.map(visit) };
    if (typeof field !== 'string') return node;
    const own = Object.hasOwn(values, field);
    let value = own ? values[field] : undefined;
    if (own && dataType === 'numeric' && typeof value === 'string') {
      if (value.trim() === '') value = undefined;
      else {
        try {
          value = toNumber(value);
        } catch {
          // not a number: leave the text, the condition will not match
        }
      }
    }
    if (!field.includes('.')) {
      if (own) data[field] = value;
      return node;
    }
    // A dotted field that is no key of `values`: a path into a nested value —
    // unless a segment is empty, which is no path; then the field is just missing.
    if (!own && !field.split('.').includes('')) return node;
    const alias = `${prefix}${aliases}`;
    aliases += 1;
    if (value !== undefined) data[alias] = value;
    return { ...node, field: alias };
  };
  return { data, filter: visit(rule) as ConditionalRule };
}

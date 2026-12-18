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
 */
export function evaluateConditional(
  rule: ConditionalRule | undefined,
  values: Record<string, unknown>,
): boolean {
  if (!rule) return true;
  return matchQuery(readNumericInputs(rule, values) as ObjectData, rule);
}

// shortcut: only top-level keys are converted; a numeric condition on a nested path
// or inside elemmatch still sees the raw input. Upgrade when a form needs one.
function readNumericInputs(rule: ConditionalRule, values: Record<string, unknown>): Record<string, unknown> {
  let out = values;
  const visit = (node: unknown): void => {
    if (typeof node !== 'object' || node === null) return;
    const { filters, field, dataType } = node as { filters?: unknown; field?: unknown; dataType?: unknown };
    if (Array.isArray(filters)) return filters.forEach(visit);
    if (dataType !== 'numeric' || typeof field !== 'string') return;
    const raw = values[field];
    if (typeof raw !== 'string') return;
    let value: unknown = raw;
    if (raw.trim() === '') value = undefined;
    else {
      try {
        value = toNumber(raw);
      } catch {
        // not a number: leave the text, the condition will not match
      }
    }
    if (out === values) out = { ...values };
    out[field] = value;
  };
  visit(rule);
  return out;
}

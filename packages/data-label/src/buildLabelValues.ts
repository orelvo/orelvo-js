import { getByPath } from '@orelvo/object-utils';
import { normalizeKey } from './normalizeKey';
import type { LabelSpec } from './types';

/**
 * Resolve each field's path against `source`, translate via `valueMap`, and store the result
 * under four keys: `_${index}` (positional), the raw path, the normalized path, and `aliasKey`
 * (when set). A missing path resolves to `null`. Unmatched values pass through; falsy mapped
 * values are honored (lookup uses `Map.has`). When two keys collide, the more specific one wins:
 * positional, then `aliasKey`, then raw path, then normalized path.
 */
export function buildLabelValues(
  spec: LabelSpec,
  source: object,
): Record<string, unknown> {
  const translation = new Map<unknown, unknown>(
    (spec.valueMap ?? []).map((entry) => [entry.key, entry.value]),
  );
  const resolved = spec.fields.map((field) => {
    const raw = getByPath(source, field.path) ?? null;
    return translation.has(raw) ? translation.get(raw) : raw;
  });
  // No prototype, so an unknown token such as `constructor` finds nothing.
  const values = Object.create(null) as Record<string, unknown>;
  // Later writes win: the looser a key, the earlier it is written.
  spec.fields.forEach((field, i) => (values[normalizeKey(field.path)] = resolved[i]));
  spec.fields.forEach((field, i) => (values[field.path] = resolved[i]));
  spec.fields.forEach((field, i) => {
    if (field.aliasKey) values[field.aliasKey] = resolved[i];
  });
  resolved.forEach((value, i) => (values[`_${i}`] = value));
  return values;
}

import { buildLabelValues } from './buildLabelValues';
import { normalizeKey } from './normalizeKey';
import type { ComposeOptions, LabelSpec } from './types';

const TOKEN = /\$\{([^{}]+)\}/g;

/** `String(value)`, except that an object which cannot be converted becomes ''. */
function stringify(value: unknown): string {
  try {
    return String(value as string);
  } catch {
    return '';
  }
}

/**
 * Compose a display label from `spec` + `source`. With a `template`, each `${token}` is
 * replaced by the value table entry for `token`, or else `normalizeKey(token)` (unknown/nullish → ''); a custom
 * `options.render` overrides this. Without a template, the field values are space-joined,
 * dropping `null`/`undefined`/`''` (but keeping `0`/`false`). No resolved value makes it throw.
 */
export function composeLabel(
  spec: LabelSpec,
  source: object,
  options: ComposeOptions = {},
): string {
  const values = buildLabelValues(spec, source);

  if (spec.template !== undefined) {
    if (options.render) {
      return options.render(spec.template, values);
    }
    return spec.template.replace(TOKEN, (_match, token: string) => {
      const key = token.trim();
      const value = key in values ? values[key] : values[normalizeKey(key)];
      return value === null || value === undefined ? '' : stringify(value);
    });
  }

  return spec.fields
    .map((_field, index) => values[`_${index}`])
    .filter((value) => value !== null && value !== undefined && value !== '')
    .map((value) => stringify(value))
    .join(' ');
}

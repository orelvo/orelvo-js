import { z } from 'zod';

import type { FieldConfig, FormConfig } from './types';
import { collectFieldItems } from './normalize';

/** Converts empty inputs ('' or a cleared Number's null) to undefined so they are omitted, never coerced to 0. */
const emptyToUndefined = (v: unknown) => (v === '' || v === null ? undefined : v);

/** Components that produce an array of values rather than a single value. */
const MULTI_VALUE = new Set(['CheckboxGroup', 'TagList']);

function baseForField(field: FieldConfig): z.ZodTypeAny {
  // FileUpload: multiple → array of unknown, single → unknown object
  if (field.component === 'FileUpload') {
    return field.fileUpload?.multiple ? z.array(z.unknown()) : z.unknown();
  }
  // Signature: always a string (base64/data URL)
  if (field.component === 'Signature') {
    return z.string();
  }

  // Multi-value components must be checked before the options short-circuit,
  // because they produce arrays even when options are provided.
  if (MULTI_VALUE.has(field.component)) {
    if (field.component === 'TagList' && field.creatable) return z.array(z.string());
    const values = (field.options ?? []).map((o) => String(o.value));
    return values.length ? z.array(z.enum(values as [string, ...string[]])) : z.array(z.string());
  }

  // These controls have no options; a leftover `options` must not turn the boolean into an enum.
  if (field.component === 'Switch' || field.component === 'Checkbox') return z.boolean();

  if (field.options && field.options.length > 0) {
    const values = field.options.map((o) => String(o.value));
    return z.enum(values as [string, ...string[]]);
  }
  // Component-level override: these determine the base type regardless of dataType,
  // so callers who set only the component (without dataType) still get the correct schema.
  if (field.component === 'Number') return z.coerce.number();
  if (field.component === 'Email') return z.string();
  switch (field.dataType) {
    case 'numeric':
      return z.coerce.number();
    case 'boolean':
      return z.boolean();
    case 'object':
    case 'array':
      return z.unknown();
    // 'string', 'date' and unset.
    // date: P1 keeps it as a string from the native <input type="date">;
    // ISO-format validation (e.g. z.iso.date()) is deliberately deferred to a future iteration.
    default:
      return z.string();
  }
}

/**
 * Apply FieldValidation constraints to the base schema before required/optional wrap. What applies depends
 * on the schema the component produced, never on `dataType`: the two may disagree in a hand-written config.
 */
function applyValidation(base: z.ZodTypeAny, field: FieldConfig, regexEngine?: RegExpConstructor): z.ZodTypeAny {
  const v = field.validation ?? {};

  if (base instanceof z.ZodNumber) {
    if (v.min !== undefined) base = base.min(v.min, v.message);
    if (v.max !== undefined) base = (base as z.ZodNumber).max(v.max, v.message);
    return base;
  }

  if (base instanceof z.ZodString) {
    let str: z.ZodString = base;
    if (v.minLength !== undefined) str = str.min(v.minLength, v.message);
    if (v.maxLength !== undefined) str = str.max(v.maxLength, v.message);
    if (v.pattern !== undefined) {
      try {
        str = str.regex(new (regexEngine ?? RegExp)(v.pattern), v.message);
      } catch (e) {
        // Without an engine: not a regex at all (half-typed in an editor), so there is no rule to apply.
        // With one: a rule the engine cannot run (e.g. a lookahead) must not disappear.
        if (regexEngine) {
          throw new Error(`Field "${field.key}": regexEngine rejected validation.pattern: ${e instanceof Error ? e.message : String(e)}`);
        }
      }
    }
    return field.component === 'Email' ? str.email(v.message) : str;
  }

  return base;
}

function fieldSchema(field: FieldConfig, regexEngine?: RegExpConstructor): z.ZodTypeAny {
  const base = applyValidation(baseForField(field), field, regexEngine);

  // optional: '' / null -> undefined so the key is OMITTED, never 0 / ''
  if (!field.required) return z.preprocess(emptyToUndefined, base.optional());

  // Single Checkbox: must be checked (true)
  if (field.component === 'Checkbox') return z.literal(true);
  // Reject an empty string and an empty list
  if (base instanceof z.ZodString || base instanceof z.ZodArray) return base.min(1, field.validation?.message);
  // '' / null -> undefined -> number rejects (required empty fails)
  if (base instanceof z.ZodNumber) return z.preprocess(emptyToUndefined, base);
  // Single file / object / array: any value but an empty one
  if (base instanceof z.ZodUnknown) {
    return base.refine((v) => emptyToUndefined(v) !== undefined, { message: field.validation?.message ?? 'Required' });
  }
  // boolean; an enum already rejects invalid values including ''
  return base;
}

export interface ConfigToZodOptions {
  /**
   * RegExp replacement for every `validation.pattern`, e.g. a linear-time engine such as RE2.
   * Pass one when people you do not trust write the config: a pattern such as `^(a+)+$`
   * can block the process for seconds on a short input.
   */
  regexEngine?: RegExpConstructor;
}

/**
 * Derive the zod schema of a form. A field whose key cannot be validated (a duplicate, or `__proto__`)
 * always fails instead of throwing, so an editor can still render the form while a key is being typed.
 */
export function configToZod(
  config: FormConfig,
  { regexEngine }: ConfigToZodOptions = {},
): z.ZodObject<Record<string, z.ZodTypeAny>> {
  const shape = new Map<string, z.ZodTypeAny>();
  for (const field of collectFieldItems(config)) {
    const { key } = field;
    if (shape.has(key)) shape.set(key, z.never({ error: `Duplicate field key "${key}"` }));
    else shape.set(key, fieldSchema(field, regexEngine));
  }
  const schema = z.object(Object.fromEntries(shape));
  // zod skips a __proto__ key on purpose, so a rule on it would never run: fail the whole object.
  return shape.has('__proto__')
    ? schema.refine(() => false, { path: ['__proto__'], message: 'Field key "__proto__" is not allowed' })
    : schema;
}

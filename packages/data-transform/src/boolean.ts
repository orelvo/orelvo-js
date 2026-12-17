const BOOLEAN_TEXT: Readonly<Record<string, boolean>> = {
  true: true, t: true, yes: true, y: true, on: true, '1': true,
  false: false, f: false, no: false, n: false, off: false, '0': false,
};

/** Accepts booleans, 0 / 1 and the text PostgreSQL accepts for a boolean; throws on anything else. */
export const toBoolean = (value: boolean | string | number): boolean => {
  if (typeof value === 'boolean') return value;
  const text = String(value).trim().toLowerCase();
  if (!Object.hasOwn(BOOLEAN_TEXT, text)) {
    throw new Error(`toBoolean: invalid boolean value: ${JSON.stringify(value)}`);
  }
  return BOOLEAN_TEXT[text];
};

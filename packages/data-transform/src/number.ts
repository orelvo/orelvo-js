const NUMERIC_TEXT = /^[+-]?(\d+(\.\d*)?|\.\d+)(e[+-]?\d+)?$/i;

/** Accepts finite numbers and decimal text; throws on anything else ('', 'abc', '0x10', true, NaN). */
export const toNumber = (value: unknown): number => {
  const isText = typeof value === 'string' && NUMERIC_TEXT.test(value.trim());
  const result = typeof value === 'number' || isText ? Number(value) : NaN;
  if (!Number.isFinite(result)) {
    throw new Error(`toNumber: invalid numeric value: ${String(value)}`);
  }
  return result;
};

export const toInteger = (value: unknown): number => {
  const result = toNumber(value);
  if (!Number.isInteger(result)) {
    throw new Error(`toInteger: not an integer: ${String(value)}`);
  }
  return result;
};

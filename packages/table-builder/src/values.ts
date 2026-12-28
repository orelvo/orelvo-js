// NaN stands for "not a number": unlike `Number()`, a blank string is not 0.
export function toNumber(value: unknown): number {
  return typeof value === 'string' && value.trim() === '' ? NaN : Number(value);
}

export function toDate(value: unknown): Date {
  if (value instanceof Date) return value;
  if (typeof value === 'number') return new Date(value);
  return new Date(String(value));
}

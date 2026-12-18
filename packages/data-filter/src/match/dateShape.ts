/**
 * What a date looks like: `YYYY-MM-DD`, or `YYYY-MM-DDTHH:MM:SS`, an optional
 * fraction, then `Z` or `±HH:MM`. This is a copy of `DATE_SHAPE` in
 * @orelvo/jsonb-query (packages/jsonb-query/src/dialect/base.ts), so the
 * in-memory engine and the SQL engines take the same strings as dates. The
 * shared case file contract/date-dirty-values.json states the pattern as
 * `dateShape`, and a test in each package checks its copy against it.
 */
export const DATE_SHAPE =
  '^[0-9]{4}-[0-9]{2}-[0-9]{2}(T[0-9]{2}:[0-9]{2}:[0-9]{2}([.][0-9]+|)(Z|[+-][0-9]{2}:[0-9]{2})|)$';

const DATE_RE = /* @__PURE__ */ new RegExp(DATE_SHAPE);

/**
 * The moment a stored value stands for, in milliseconds, or NaN when it is not
 * a date. Only a string in the shape above is one: a number, a boolean, or
 * any other text `new Date()` would happen to parse is not. A plain date is
 * midnight UTC. A `Date` object is taken too; JSON cannot hold one, so this
 * cannot disagree with the SQL engines.
 */
export function storedDate(value: unknown): number {
  if (value instanceof Date) return value.getTime(); // in memory only: JSON cannot hold one
  return typeof value === 'string' && DATE_RE.test(value) ? Date.parse(value) : NaN;
}

/** The moment a condition value stands for. A value that is not a valid `Date` or a string in the shape above is refused. */
export function dateValue(value: unknown, operator: string, field: string): number {
  const time = storedDate(value);
  if (Number.isNaN(time)) {
    throw new Error(
      `[data-filter] operator '${operator}' on '${field}' needs a date as YYYY-MM-DD or YYYY-MM-DDTHH:MM:SS with Z or ±HH:MM, or a Date`,
    );
  }
  return time;
}

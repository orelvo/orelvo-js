const LEAP_YY = '(0[48]|[2468][048]|[13579][26])';
/** 0001–9999: the cast refuses year 0000. */
const YEAR = '([0-9]{3}[1-9]|[0-9]{2}[1-9][0-9]|[0-9][1-9][0-9]{2}|[1-9][0-9]{3})';
/** Divisible by 4, and by 400 if by 100 (PostgreSQL and JS both count back with today's rule). */
const LEAP_YEAR = `([0-9]{2}${LEAP_YY}|${LEAP_YY}00)`;
const MONTH_DAY =
  '((0[13578]|1[02])-(0[1-9]|[12][0-9]|3[01])|(0[469]|11)-(0[1-9]|[12][0-9]|30)|02-(0[1-9]|1[0-9]|2[0-8]))';
const DAY = `(${YEAR}-${MONTH_DAY}|${LEAP_YEAR}-02-29)`;
const TIME = 'T([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9]([.][0-9]{1,9}|)(Z|[+-](0[0-9]|1[0-5]):[0-5][0-9])';

/**
 * What a date looks like: `YYYY-MM-DD`, or `YYYY-MM-DDTHH:MM:SS`, an optional
 * fraction, then `Z` or `±HH:MM`, and only a date and time that exist (year
 * 0001–9999, hour 00–23, minute and second 00–59, 1 to 9 fraction digits, an
 * offset up to ±15:59). This is a copy of `DATE_SHAPE` in
 * @orelvo/jsonb-query (packages/jsonb-query/src/dialect/base.ts), so the
 * in-memory engine and the SQL engines take the same strings as dates. The
 * shared case file contract/date-dirty-values.json states the pattern as
 * `dateShape`, and a test in each package checks its copy against it.
 */
export const DATE_SHAPE = `^${DAY}(${TIME}|)$`;

const DATE_RE = /* @__PURE__ */ new RegExp(DATE_SHAPE);

/**
 * The moment a text in the shape above stands for, in microseconds since
 * 1970, read as PostgreSQL reads it: a plain date is midnight UTC, and the
 * fraction is rounded to the microsecond the way `::timestamptz` rounds it
 * (the nearest one, a tie going to the even microsecond, computed on the same
 * double), with the carry going into the next second, day or year. A BigInt:
 * microseconds pass 2^53 after the year 2255.
 */
function micros(text: string): bigint {
  // Whole seconds through Date.parse; `Z` or the offset follows the fraction.
  const fraction = text.length > 19 && text[19] === '.' ? /^[.][0-9]+/.exec(text.slice(19))![0] : '';
  const seconds = Date.parse(text.slice(0, 19) + text.slice(19 + fraction.length));
  let rounded = 0;
  if (fraction) {
    const scaled = Number(fraction) * 1000000;
    rounded = Math.round(scaled);
    if (rounded - scaled === 0.5 && rounded % 2 === 1) rounded -= 1; // rint(): a tie goes to even
  }
  return BigInt(seconds) * 1000n + BigInt(rounded);
}

/**
 * The moment a stored value stands for, in microseconds, or `undefined` when
 * it is not a date. Only a string in the shape above is one: a number, a
 * boolean, or any other text `new Date()` would happen to parse is not. A
 * `Date` object is taken too; JSON cannot hold one, so this cannot disagree
 * with the SQL engines.
 */
export function storedDate(value: unknown): bigint | undefined {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? undefined : BigInt(value.getTime()) * 1000n; // in memory only
  }
  return typeof value === 'string' && DATE_RE.test(value) ? micros(value) : undefined;
}

/**
 * The moment a condition value stands for: a string in the shape above, a
 * valid `Date`, or a finite number of milliseconds since 1970 (what
 * `Date.now()` and `getTime()` give; this is an in-memory engine, and a number
 * is how JS code holds a moment). Anything else is refused — other text
 * included, however `new Date()` would read it. Only a condition value may be
 * a number: a stored number is not a date.
 */
export function dateValue(value: unknown, operator: string, field: string): bigint {
  if (typeof value === 'number' && Number.isFinite(value)) {
    const ms = Math.floor(value);
    return BigInt(ms) * 1000n + BigInt(Math.round((value - ms) * 1000));
  }
  const time = storedDate(value);
  if (time === undefined) {
    throw new Error(
      `[data-filter] operator '${operator}' on '${field}' needs a date as YYYY-MM-DD or YYYY-MM-DDTHH:MM:SS with Z or ±HH:MM, a Date, or a number of milliseconds since 1970`,
    );
  }
  return time;
}

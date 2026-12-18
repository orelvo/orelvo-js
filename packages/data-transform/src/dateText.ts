// The stored form of a date and of a moment in time, as plain text.
// The rule is pinned by contract/date-values.json, which other languages run too.

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DATETIME = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?(Z|[+-]\d{2}:\d{2})$/;

const isLeap = (year: number): boolean => (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
const daysIn = (year: number, month: number): number =>
  [31, isLeap(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
const isDay = (year: number, month: number, day: number): boolean =>
  year >= 1 && month >= 1 && month <= 12 && day >= 1 && day <= daysIn(year, month);

// Date.UTC maps years 0–99 to 1900–1999, so set the year separately.
const utc = (year: number, month: number, day: number, hour = 0, minute = 0, second = 0, ms = 0): Date => {
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  date.setUTCHours(hour, minute, second, ms);
  return date;
};

const stored = (date: Date, input: unknown): string => {
  const year = date.getUTCFullYear();
  if (Number.isNaN(year) || year < 1 || year > 9999) {
    throw new Error(`toDateTimeText: not a moment between years 0001 and 9999: ${String(input)}`);
  }
  return date.toISOString();
};

/**
 * Checks a calendar date written as `YYYY-MM-DD` and returns it unchanged.
 * Throws on any other spelling and on a date that does not exist (`2026-02-30`).
 * A date has no time zone: keep it as text, never pass it through `Date`.
 */
export const toDateText = (text: string): string => {
  const m = typeof text === 'string' ? DATE.exec(text) : null;
  if (!m || !isDay(+m[1], +m[2], +m[3])) {
    throw new Error(`toDateText: expected an existing date as YYYY-MM-DD: ${String(text)}`);
  }
  return text;
};

/**
 * Returns a moment in time as 24 characters of UTC text, `YYYY-MM-DDTHH:mm:ss.sssZ`,
 * so that text order equals time order.
 *
 * Text must be `YYYY-MM-DDTHH:MM:SS`, optional `.` and digits, then `Z` or `±HH:MM`.
 * Anything finer than a millisecond is cut, not rounded. Throws on a missing
 * time zone, a date without a time, and a date that does not exist — `new Date()`
 * accepts all three.
 */
export const toDateTimeText = (value: string | Date): string => {
  if (value instanceof Date) return stored(value, value);
  const m = typeof value === 'string' ? DATETIME.exec(value) : null;
  const fail = (): never => {
    throw new Error(`toDateTimeText: expected YYYY-MM-DDTHH:MM:SS with Z or ±HH:MM: ${String(value)}`);
  };
  if (!m) return fail();
  const [year, month, day, hour, minute, second] = m.slice(1, 7).map(Number);
  if (!isDay(year, month, day) || hour > 23 || minute > 59 || second > 59) return fail();
  let offset = 0;
  if (m[8] !== 'Z') {
    const offsetHour = +m[8].slice(1, 3);
    const offsetMinute = +m[8].slice(4, 6);
    if (offsetHour > 23 || offsetMinute > 59) return fail();
    offset = (m[8][0] === '-' ? -1 : 1) * (offsetHour * 60 + offsetMinute);
  }
  const ms = +`${m[7] ?? ''}000`.slice(0, 3);
  return stored(utc(year, month, day, hour, minute - offset, second, ms), value);
};

const zoneParts = (timeZone: string): Intl.DateTimeFormat =>
  new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    era: 'short',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
  });

// The wall-clock reading of `instant` in the zone, as if that reading were UTC.
const wallClock = (format: Intl.DateTimeFormat, instant: number): number => {
  const part: Record<string, string> = {};
  for (const { type, value } of format.formatToParts(instant)) part[type] = value;
  const year = part.era === 'BC' ? 1 - +part.year : +part.year;
  return utc(year, +part.month, +part.day, +part.hour, +part.minute, +part.second).getTime();
};

// First instant of the calendar day in the zone. Midnight can be missing or
// happen twice where the clocks change at midnight, so try both offsets around
// it and keep the earliest instant that falls on that day.
const startOfDay = (format: Intl.DateTimeFormat, date: string): number => {
  const [year, month, day] = date.split('-').map(Number);
  const midnight = utc(year, month, day).getTime();
  const dayEnd = midnight + 86_400_000;
  const candidates = [midnight - 86_400_000, midnight + 86_400_000]
    .map((near) => midnight - (wallClock(format, near) - near))
    .filter((instant) => {
      const wall = wallClock(format, instant);
      return wall >= midnight && wall < dayEnd;
    });
  if (candidates.length === 0) throw new Error(`dayRange: cannot place ${date} in this time zone`);
  return Math.min(...candidates);
};

const nextDay = (date: string): string => {
  const [year, month, day] = date.split('-').map(Number);
  return utc(year, month, day + 1).toISOString().slice(0, 10);
};

/**
 * Turns a day (or a run of days, `from` to `to` inclusive) in an IANA time zone
 * into two moments: `start` is included, `end` is not. Query a datetime field
 * with `gte start` and `lt end`.
 *
 * `dayRange('2026-12-18', 'Asia/Taipei')` →
 * `{ start: '2026-12-17T16:00:00.000Z', end: '2026-12-18T16:00:00.000Z' }`
 *
 * Only for fields that store a moment. A field that stores a plain date is
 * compared with the date text itself. Time-zone rules come from the runtime, so
 * a zone whose rules changed recently can differ between runtimes.
 */
export const dayRange = (from: string, timeZone: string, to: string = from): { start: string; end: string } => {
  toDateText(from);
  toDateText(to);
  if (to < from) throw new Error(`dayRange: "to" (${to}) is before "from" (${from})`);
  let format: Intl.DateTimeFormat;
  try {
    format = zoneParts(timeZone);
  } catch {
    throw new Error(`dayRange: unknown time zone: ${String(timeZone)}`);
  }
  return {
    start: stored(new Date(startOfDay(format, from)), from),
    end: stored(new Date(startOfDay(format, nextDay(to))), to),
  };
};

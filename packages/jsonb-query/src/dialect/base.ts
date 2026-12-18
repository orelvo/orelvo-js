import type {
  JsonbScalarType,
  JsonbScalarOperator,
  JsonbValue,
  JsonbCondition,
  JsonbFilterGroup,
  JsonbObjectOperator,
  JsonbObjectValue,
  JsonbArrayCondition,
  JsonbElemMatchCondition,
} from '../types';
import type { ParamBuilder } from '../param-builder';
import { JsonbQueryError, type JsonbQueryErrorCode } from '../errors';

/** Scalar `#>>`-text cast suffixes shared by the legacy dialect and ORDER BY. */
export const SCALAR_CASTS: Record<JsonbScalarType, string> = {
  string: '',
  numeric: '::numeric',
  date: '::timestamptz',
  boolean: '::boolean',
};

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
 * The text a date cast may see, as a POSIX regex: `YYYY-MM-DD`, or
 * `YYYY-MM-DDTHH:MM:SS`, an optional fraction, then `Z` or `±HH:MM` — the two
 * shapes `toDateText` / `toDateTimeText` of @orelvo/data-transform write.
 *
 * It takes real dates and times only, so that nothing it lets through makes
 * `::timestamptz` raise (one such row would fail the whole query): year
 * 0001–9999, a day that exists in that month and year (leap years included),
 * hour 00–23, minute and second 00–59, 1 to 9 fraction digits, an offset up to
 * ±15:59. test/date-shape.e2e.spec.ts walks the calendar and the clock against
 * the real cast. `24:00:00` and a 60th second are refused although the cast
 * would take them: JS does not read them the same way.
 *
 * JS matches this pattern as it is (condition values, data-filter). SQL does
 * not: see `dateTextGuard`, which accepts the same set at a fraction of the cost.
 *
 * Written without `\`, `?` or `$n` so no string setting or placeholder rewrite
 * can change it. @orelvo/data-filter keeps a copy (src/match/dateShape.ts);
 * contract/date-dirty-values.json states the pattern as `dateShape` and each
 * package tests its copy against that file.
 */
export const DATE_SHAPE = `^${DAY}(${TIME}|)$`;

const ISO_DATE = '[0-9]{4}-[0-9]{2}-[0-9]{2}';
const ISO_TIME = 'T[0-9]{2}:[0-9]{2}:[0-9]{2}[.][0-9]{3}Z';

/**
 * The two fixed-width forms `dateMode: 'isoText'` compares, as POSIX regexes
 * keyed by their length: a date `YYYY-MM-DD` (10) and a UTC datetime
 * `YYYY-MM-DDTHH:MM:SS.sssZ` (24). Text order is date order only between two
 * strings of the same form, so a value is compared with stored strings of its
 * own form and nothing else.
 */
export const ISO_TEXT_SHAPES: Readonly<Record<number, string>> = {
  10: `^${ISO_DATE}$`,
  24: `^${ISO_DATE}${ISO_TIME}$`,
};

/** Either form of ISO_TEXT_SHAPES; what an isoText sort takes as a date. */
export const ISO_TEXT_SHAPE = `^${ISO_DATE}(${ISO_TIME}|)$`;

/**
 * `text::timestamptz` for a text `dateGuard` has let through. A plain date (10
 * characters) is midnight UTC: left alone, the cast would read it as midnight
 * in the session TimeZone, so the same row would match in one connection and
 * not in another. A datetime states its own offset.
 */
export function dateCast(text: string): string {
  return `(case when char_length(${text}) = 10 then ${text} || 'T00:00:00Z' else ${text} end)::timestamptz`;
}

/** The same for a condition value: a plain date is sent as midnight UTC. A `Date` is a moment already. */
export function dateParam<T>(value: T): T | string {
  return typeof value === 'string' && value.length === 10 ? `${value}T00:00:00Z` : value;
}

/**
 * DATE_SHAPE without what makes it slow to match on every row. PostgreSQL
 * builds its matcher anew for each row, at a cost that grows with the pattern
 * and jumps once the pattern is large (on PostgreSQL 17, DATE_SHAPE costs
 * about seven times this one, and a bounded `{1,9}` alone five times). So this
 * keeps the layout and the ranges of month, day, hour, minute and second, and
 * leaves to `dateTextGuard`: year 0000, the days a month does not have, the
 * length of the fraction, and an offset hour of 16–19.
 */
const DATE_LAYOUT =
  '^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])(T([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9]([.][0-9]+|)(Z|[+-][01][0-9]:[0-5][0-9])|)$';

/**
 * True where the text `t` matches DATE_SHAPE, at close to the cost of the
 * plain layout check. Reading `t` is what costs (it is a jsonb extraction each
 * time it is written), so after DATE_LAYOUT there are only three more looks at
 * it, for what the layout leaves open:
 *
 * - year 0000;
 * - the month and day together: February 29 needs a leap year, and six other
 *   pairs do not exist;
 * - the length, which caps the fraction at nine digits (19 characters, a
 *   point, nine digits, then `Z` or a six-character offset), and the offset
 *   hour: the last five characters of an offset are `HH:MM`, and must sort
 *   before `16`. A plain date ends in `MM-DD`, which always does.
 *
 * They sit in the THEN of a CASE, so they only ever see a text of the right
 * layout — which is what makes casting the four year digits to int safe.
 * test/date-shape.e2e.spec.ts proves on every server that this accepts exactly
 * what DATE_SHAPE accepts.
 */
export function dateTextGuard(t: string): string {
  const year = `substr(${t}, 1, 4)::int`;
  const leap = `(${year} % 4 = 0 and (${year} % 100 <> 0 or ${year} % 400 = 0))`;
  const noSuchDay = ['02-30', '02-31', '04-31', '06-31', '09-31', '11-31'].map((monthDay) => ` when '${monthDay}' then false`).join('');
  const dayExists = `(case substr(${t}, 6, 5) when '02-29' then ${leap}${noSuchDay} else true end)`;
  const tailFits = `(case when ${t} like '%Z' then char_length(${t}) <= 30 else char_length(${t}) <= 35 and right(${t}, 5) COLLATE "C" < '16' end)`;
  return `(case when ${t} ~ '${DATE_LAYOUT}' then ${t} not like '0000%' and ${dayExists} and ${tailFits} else false end)`;
}

/** True where the stored value is a string holding a real date; use it as a CASE condition before `::timestamptz`. */
export function dateGuard(jsonb: string, text: string): string {
  return `jsonb_typeof(${jsonb}) = 'string' and ${dateTextGuard(text)}`;
}

export interface RenderContext {
  params: ParamBuilder;
  /** Allocate a unique table alias (e1, e2, …) for EXISTS subqueries. */
  nextAlias(): string;
  /** Render a nested filter group against an element expression (elemmatch scope). */
  renderGroup(group: JsonbFilterGroup, column: string): string;
}

export interface JsonbQueryDialect {
  /**
   * Render one scalar condition into a SQL boolean expression, pushing any
   * parameter values onto `params`.
   * @param column already-quoted column SQL, e.g. `"data"`
   * @param field  raw dot path, e.g. "address.city"
   */
  render(
    column: string,
    field: string,
    dataType: JsonbScalarType,
    operator: JsonbScalarOperator,
    value: JsonbValue | JsonbValue[] | undefined,
    params: ParamBuilder,
  ): string;
  /** Render a scalar-element array condition (∃ semantics / containsall / null checks). */
  renderArray(column: string, condition: JsonbArrayCondition, ctx: RenderContext): string;
  /** Render an array-of-objects condition (all sub-conditions on the same element). */
  renderElemMatch(column: string, condition: JsonbElemMatchCondition, ctx: RenderContext): string;
}

export function fieldSegments(field: string): string[] {
  return field.split('.');
}

/** A segment `#>` / `#>>` would read as an array index when it stands on an array (strtol: spaces, a sign, digits). */
const INDEX_LIKE = /^\s*[+-]?[0-9]+$/;

/**
 * The value at a dot path of `column`, as jsonb and as text. A path is object
 * keys only. `#>` / `#>>` read a numeric segment as an array index when it
 * stands on an array, so a path holding such a segment is written as a chain
 * of `->` with text keys, which answers NULL on an array. Every other path
 * keeps `#>` / `#>>` with one text[] parameter: the form an expression index
 * on `(data #>> '{a,b}')` is built for.
 */
export function fieldAccess(column: string, field: string, params: ParamBuilder): { jsonb: string; text: string } {
  const segments = fieldSegments(field);
  if (!segments.some((segment) => INDEX_LIKE.test(segment))) {
    const path = params.add(segments);
    return { jsonb: `${column} #> ${path}`, text: `(${column} #>> ${path})` };
  }
  const keys = segments.map((segment) => `${params.add(segment)}::text`);
  const last = keys.pop() as string;
  const parent = [column, ...keys].join(' -> ');
  return { jsonb: `${parent} -> ${last}`, text: `(${parent} ->> ${last})` };
}

export function isFilterGroup(
  node: JsonbCondition | JsonbFilterGroup,
): node is JsonbFilterGroup {
  if (typeof node !== 'object' || node === null) {
    throw new JsonbQueryError('A filter must be an object', 'INVALID_GROUP');
  }
  return 'logic' in node && 'filters' in node;
}

/** Group logics. */
export const LOGICS: ReadonlySet<unknown> = new Set<JsonbFilterGroup['logic']>(['and', 'or', 'not', 'nor']);

/** Filters usually arrive as JSON from a request, where the types guarantee nothing. */
export function assertGroup(group: JsonbFilterGroup): void {
  if (typeof group !== 'object' || group === null || !LOGICS.has(group.logic) || !Array.isArray(group.filters)) {
    throw new JsonbQueryError(
      'A filter group needs a "filters" array and a "logic" of and, or, not or nor',
      'INVALID_GROUP',
    );
  }
}

const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;

/** PostgreSQL text cannot hold U+0000 or half of a surrogate pair; it fails the query at run time. */
export function isStorableText(text: string): boolean {
  return !text.includes('\u0000') && !LONE_SURROGATE.test(text);
}

const UNSTORABLE = 'contains U+0000 or a lone surrogate, which PostgreSQL text cannot hold';

/**
 * The JSON text to bind for a `::jsonb` parameter. It is written once and
 * checked while it is written, so what is checked is what is sent: a `toJSON`
 * cannot bring in text after the check. A value JSON cannot write (a cycle, a
 * throwing `toJSON`) is refused with `code` rather than a raw TypeError.
 *
 * A bigint is written digit for digit, which `JSON.stringify` alone refuses to
 * do. It goes through as a marked string and the marks are taken off after:
 * the mark starts with U+0000, and a value holding that character anywhere
 * else has been refused by then, so only our own marks can be found.
 */
export function jsonbText(value: unknown, code: JsonbQueryErrorCode): string {
  let unstorable = false;
  let text: string | undefined;
  try {
    // The replacer sees every key and every value as it will be written (after toJSON).
    text = JSON.stringify(value, (key, item: unknown) => {
      // JSON.stringify unboxes a String object after the replacer has run, so unbox it here to check it.
      const seen: unknown = item instanceof String ? item.valueOf() : item;
      if (!isStorableText(key) || (typeof seen === 'string' && !isStorableText(seen))) unstorable = true;
      return typeof seen === 'bigint' ? `\u0000n${seen}` : seen;
    });
  } catch {
    text = undefined;
  }
  if (unstorable) throw new JsonbQueryError(`The value ${UNSTORABLE}`, code);
  if (text === undefined) {
    throw new JsonbQueryError('The value cannot be written as JSON (it refers to itself, or holds something JSON has no form for)', code);
  }
  return text.replace(/"\\u0000n(-?\d+)"/g, '$1');
}

export function assertField(field: string): string {
  if (typeof field !== 'string') {
    // Not JSON.stringify: it throws on a bigint or a cycle, and a filter off the wire may hold anything.
    throw new JsonbQueryError(`Invalid field: expected a string, got ${field === null ? 'null' : typeof field}`, 'INVALID_FIELD');
  }
  if (!isStorableText(field)) {
    throw new JsonbQueryError(`Invalid field: ${JSON.stringify(field)} ${UNSTORABLE}`, 'INVALID_FIELD');
  }
  // A path is object keys separated by dots; `#>` would read an empty key as "".
  if (fieldSegments(field).includes('')) {
    throw new JsonbQueryError(`Invalid field: ${JSON.stringify(field)} is empty or has an empty path segment`, 'INVALID_FIELD');
  }
  return field;
}

const DATE_VALUE = /* @__PURE__ */ new RegExp(DATE_SHAPE);
const ISO_TEXT_VALUE = /* @__PURE__ */ new RegExp(ISO_TEXT_SHAPE);

/** With isoText a date and a datetime are never compared, so the two bounds of a range must have one form. */
export function isoRangeMismatch(value: unknown): boolean {
  return Array.isArray(value) && typeof value[0] === 'string' && typeof value[1] === 'string' && value[0].length !== value[1].length;
}

/**
 * What a condition value must be to be compared as `type`; `undefined` when it
 * fits. A date string must have the shape a stored date must have (DATE_SHAPE):
 * anything else would raise in PostgreSQL (legacy) or match nothing (jsonpath).
 * With `isoText` a date is compared as text with stored strings of its own
 * form, so it must be a string in one of the two forms of ISO_TEXT_SHAPES.
 */
export function valueMismatch(value: unknown, type: JsonbScalarType, isoText = false): string | undefined {
  if (type === 'string') return typeof value === 'string' ? undefined : 'a string';
  if (type === 'boolean') return typeof value === 'boolean' ? undefined : 'a boolean';
  if (type === 'date') {
    if (isoText) {
      return typeof value === 'string' && ISO_TEXT_VALUE.test(value)
        ? undefined
        : 'a string as YYYY-MM-DD or YYYY-MM-DDTHH:MM:SS.sssZ (dateMode "isoText" compares fixed-width text)';
    }
    if (value instanceof Date) return Number.isNaN(value.getTime()) ? 'a valid date' : undefined;
    return typeof value === 'string' && DATE_VALUE.test(value)
      ? undefined
      : 'a date as YYYY-MM-DD or YYYY-MM-DDTHH:MM:SS with Z or ±HH:MM, or a Date';
  }
  if (typeof value === 'bigint') return undefined;
  if (typeof value !== 'number' || !Number.isFinite(value)) return 'a finite number';
  // Past 2^53 a JS number has already lost digits; comparing it would be silently wrong.
  return Number.isInteger(value) && !Number.isSafeInteger(value) ? 'a BigInt (the integer is beyond 2^53)' : undefined;
}

const NO_VALUE: ReadonlySet<string> = new Set(['isnull', 'isnotnull', 'exists', 'isempty', 'isnotempty']);

/**
 * The value of a scalar or array-element condition must have the declared type.
 * A mistyped value would fail the cast in one dialect and match a value of the
 * other type in the other.
 */
function assertTypedValue(
  operator: string,
  value: JsonbValue | JsonbValue[] | undefined,
  type: JsonbScalarType,
  isoText: boolean,
): void {
  if (NO_VALUE.has(operator)) return;
  const list = operator === 'range' || operator === 'terms' || operator === 'containsall';
  const items = list
    ? assertArrayValue(operator, value, operator === 'range' ? 2 : undefined)
    : [assertScalarValue(operator, value)];
  for (const item of items) {
    const wanted = valueMismatch(item, type, isoText);
    const problem = wanted ? `requires ${wanted}` : typeof item === 'string' && !isStorableText(item) ? UNSTORABLE : undefined;
    if (problem) {
      throw new JsonbQueryError(
        `Operator "${operator}" on type "${type}": the value ${problem}`,
        list ? 'INVALID_ARRAY_VALUE' : 'INVALID_SCALAR_VALUE',
      );
    }
  }
  if (isoText && type === 'date' && operator === 'range' && isoRangeMismatch(items)) {
    throw new JsonbQueryError(
      'Operator "range" on type "date" with dateMode "isoText": both bounds must be dates, or both datetimes',
      'INVALID_ARRAY_VALUE',
    );
  }
}

function isScalar(value: unknown): value is JsonbValue {
  if (value instanceof Date) return !Number.isNaN(value.getTime());
  if (typeof value === 'number') return Number.isFinite(value);
  return typeof value === 'string' || typeof value === 'boolean' || typeof value === 'bigint';
}

/** `field IS [NOT] NULL` via `#>>`: SQL null for both missing keys and JSON null. */
export function renderNullCheck(
  column: string,
  field: string,
  operator: 'isnull' | 'isnotnull',
  params: ParamBuilder,
): string {
  const F = fieldAccess(column, field, params).text;
  return operator === 'isnull' ? `(${F} is null)` : `(${F} is not null)`;
}

/** The key is present, whatever its value (a JSON null counts). */
export function renderExists(column: string, field: string, params: ParamBuilder): string {
  return `((${fieldAccess(column, field, params).jsonb}) is not null)`;
}

/** `not`, with SQL NULL ("unknown") read as false: a condition on a missing value does not match. */
export function sqlNot(sql: string): string {
  return `(not coalesce(${sql}, false))`;
}

/** Array emptiness via jsonb_array_length, dialect-independent. Missing / non-array → both false. */
export function renderArrayEmptiness(
  column: string,
  field: string,
  operator: 'isempty' | 'isnotempty',
  params: ParamBuilder,
): string {
  const arr = fieldAccess(column, field, params).jsonb;
  const cmp = operator === 'isempty' ? '= 0' : '> 0';
  // CASE (not AND): Postgres does not guarantee AND short-circuits, so
  // jsonb_array_length must never reach a non-array value (it errors on scalars).
  return `(case when jsonb_typeof(${arr}) = 'array' then jsonb_array_length(${arr}) ${cmp} else false end)`;
}

/**
 * JSONB containment (`@>`). The value is bound as JSON text: node-postgres encodes
 * raw JS arrays as Postgres array literals ('{a,b}'), which are not valid jsonb.
 * `code` is the error a value that cannot be sent is refused with.
 */
export function renderJsonbContains(
  column: string,
  field: string,
  value: unknown,
  params: ParamBuilder,
  code: JsonbQueryErrorCode = 'INVALID_OBJECT_VALUE',
): string {
  const { jsonb } = fieldAccess(column, field, params);
  return `((${jsonb}) @> ${params.add(jsonbText(value, code))}::jsonb)`;
}

export function assertScalarValue(
  operator: string,
  value: JsonbValue | JsonbValue[] | undefined,
): JsonbValue {
  if (!isScalar(value)) {
    throw new JsonbQueryError(`Operator "${operator}" requires a single scalar value`, 'INVALID_SCALAR_VALUE');
  }
  return value;
}

export function assertArrayValue(
  operator: string,
  value: JsonbValue | JsonbValue[] | undefined,
  exactLength?: number,
): JsonbValue[] {
  if (!Array.isArray(value)) {
    const need = exactLength !== undefined ? `${exactLength} values` : 'a non-empty array';
    throw new JsonbQueryError(`Operator "${operator}" requires ${need}`, 'INVALID_ARRAY_VALUE');
  }
  if (exactLength !== undefined && value.length !== exactLength) {
    throw new JsonbQueryError(`Operator "${operator}" requires ${exactLength} values`, 'INVALID_ARRAY_VALUE');
  }
  if (exactLength === undefined && value.length === 0) {
    throw new JsonbQueryError(`Operator "${operator}" requires a non-empty array`, 'INVALID_ARRAY_VALUE');
  }
  if (!value.every(isScalar)) {
    throw new JsonbQueryError(`Operator "${operator}" requires scalar values`, 'INVALID_ARRAY_VALUE');
  }
  return value;
}

/** Operators a scalar condition of each type accepts. */
export const OPERATORS_BY_TYPE: Record<JsonbScalarType, ReadonlySet<JsonbScalarOperator>> = {
  string: new Set(['eq', 'neq', 'isnull', 'isnotnull', 'exists', 'gt', 'gte', 'lt', 'lte', 'range', 'contains', 'startswith', 'endswith', 'terms', 'icontains', 'istartswith', 'iendswith', 'ieq', 'ineq']),
  numeric: new Set(['eq', 'neq', 'isnull', 'isnotnull', 'exists', 'gt', 'gte', 'lt', 'lte', 'range', 'terms']),
  date: new Set(['eq', 'neq', 'isnull', 'isnotnull', 'exists', 'gt', 'gte', 'lt', 'lte', 'range', 'terms']),
  boolean: new Set(['eq', 'neq', 'isnull', 'isnotnull', 'exists', 'terms']),
};

export function assertOperatorForType(
  dataType: JsonbScalarType,
  operator: JsonbScalarOperator,
): void {
  if (!Object.hasOwn(OPERATORS_BY_TYPE, dataType) || !OPERATORS_BY_TYPE[dataType].has(operator)) {
    throw new JsonbQueryError(`Unsupported operator "${operator}" for type "${dataType}"`, 'UNSUPPORTED_OPERATOR');
  }
}

export function assertObjectValue(operator: string, value: unknown): JsonbObjectValue {
  if (
    typeof value !== 'object' ||
    value === null ||
    Array.isArray(value) ||
    value instanceof Date
  ) {
    throw new JsonbQueryError(`Operator "${operator}" requires a plain object value`, 'INVALID_OBJECT_VALUE');
  }
  return value as JsonbObjectValue;
}

export function assertKeyValue(operator: string, value: unknown): string {
  if (typeof value !== 'string') {
    throw new JsonbQueryError(`Operator "${operator}" requires a single string key`, 'INVALID_SCALAR_VALUE');
  }
  return value;
}

export function assertKeyArray(operator: string, value: unknown): string[] {
  if (!Array.isArray(value) || value.length === 0 || !value.every((k) => typeof k === 'string')) {
    throw new JsonbQueryError(
      `Operator "${operator}" requires a non-empty array of string keys`,
      'INVALID_ARRAY_VALUE',
    );
  }
  return value;
}

/** Operators an object condition accepts. */
export const OBJECT_OPERATORS: ReadonlySet<JsonbObjectOperator> = new Set([
  'eq', 'neq', 'contains', 'isnull', 'isnotnull', 'exists', 'haskey', 'hasanykey', 'hasallkeys',
]);

/** Operators an array-of-scalars condition accepts, by element type. */
export const ARRAY_OPERATORS_BY_ELEMENT: Record<JsonbScalarType, ReadonlySet<string>> = {
  string: new Set(['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'range', 'contains', 'startswith', 'endswith', 'terms', 'containsall', 'isnull', 'isnotnull', 'exists', 'isempty', 'isnotempty']),
  numeric: new Set(['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'range', 'terms', 'containsall', 'isnull', 'isnotnull', 'exists', 'isempty', 'isnotempty']),
  date: new Set(['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'range', 'terms', 'isnull', 'isnotnull', 'exists', 'isempty', 'isnotempty']),
  boolean: new Set(['eq', 'neq', 'terms', 'isnull', 'isnotnull', 'exists', 'isempty', 'isnotempty']),
};

/** `isoText`: dates are compared as text (dateMode 'isoText'), which changes what a date value may be. */
export function assertCondition(node: JsonbCondition, isoText = false): void {
  assertField(node.field);
  if (node.dataType === 'object') {
    if (!OBJECT_OPERATORS.has(node.operator)) {
      throw new JsonbQueryError(
        `Unsupported operator "${node.operator as string}" for type "object"`,
        'UNSUPPORTED_OPERATOR',
      );
    }
    // Key names only. An eq / neq / contains value is checked where it is written (jsonbText).
    const keys =
      node.operator === 'haskey' ? [node.value] : node.operator === 'hasanykey' || node.operator === 'hasallkeys' ? node.value : [];
    if (Array.isArray(keys) && keys.some((key) => typeof key === 'string' && !isStorableText(key))) {
      throw new JsonbQueryError(
        `Operator "${node.operator}": the value ${UNSTORABLE}`,
        node.operator === 'haskey' ? 'INVALID_SCALAR_VALUE' : 'INVALID_ARRAY_VALUE',
      );
    }
    return;
  }
  if (node.dataType === 'array') {
    if (node.elementType === 'object') {
      if ((node.operator as string) !== 'elemmatch') {
        throw new JsonbQueryError(
          `Unsupported operator "${node.operator as string}" for array of objects (use "elemmatch")`,
          'UNSUPPORTED_OPERATOR',
        );
      }
      if (!node.filters || !Array.isArray(node.filters.filters) || node.filters.filters.length === 0) {
        throw new JsonbQueryError(
          'Operator "elemmatch" requires a filter group with at least one condition',
          'EMPTY_FILTER_GROUP',
        );
      }
      return;
    }
    if (!Object.hasOwn(ARRAY_OPERATORS_BY_ELEMENT, node.elementType)) {
      throw new JsonbQueryError(
        `Unsupported elementType ${JSON.stringify(node.elementType)} for array condition`,
        'INVALID_ELEMENT_TYPE',
      );
    }
    if (!ARRAY_OPERATORS_BY_ELEMENT[node.elementType].has(node.operator)) {
      throw new JsonbQueryError(
        `Unsupported operator "${node.operator as string}" for array elements of type "${node.elementType}"`,
        'UNSUPPORTED_OPERATOR',
      );
    }
    assertTypedValue(node.operator, node.value, node.elementType, isoText);
    return;
  }
  assertOperatorForType(node.dataType, node.operator);
  assertTypedValue(node.operator, node.value, node.dataType, isoText);
}

/**
 * True when any node in this elemmatch predicate subtree cannot be expressed as
 * a SQL/JSON path predicate (it needs `@>` / `#>>` instead): an object
 * condition, a date condition (a guarded `::timestamptz` cast), or a
 * scalar-array `containsall`. Recurses through nested groups and
 * nested elemmatch — an outer path predicate can only embed a nested elemmatch
 * when the nested predicate is itself path-expressible.
 */
export function groupNeedsSqlFallback(group: JsonbFilterGroup): boolean {
  assertGroup(group);
  return group.filters.some((node) =>
    isFilterGroup(node) ? groupNeedsSqlFallback(node) : conditionNeedsSqlFallback(node),
  );
}

function conditionNeedsSqlFallback(node: JsonbCondition): boolean {
  if (node.dataType === 'object') {
    return true;
  }
  if (node.dataType === 'array') {
    if (node.elementType === 'object') {
      return groupNeedsSqlFallback(node.filters);
    }
    return node.elementType === 'date' || node.operator === 'containsall' || node.operator === 'isempty' || node.operator === 'isnotempty';
  }
  return node.dataType === 'date';
}

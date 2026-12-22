import { BooleanMatch } from '../match/BooleanMatch';
import { NumericMatch } from '../match/NumericMatch';
import { TextMatch } from '../match/TextMatch';
import { DateMatch } from '../match/DateMatch';
import { ObjectMatch } from '../match/ObjectMatch';
import { ArrayMatch } from '../match/ArrayMatch';
import { ElemMatch } from '../match/ElemMatch';
import { assertSupportedPath, resolvePath } from '../path/resolve';
import { assertOperator } from '../match/operators';
import type {
  DataType,
  ObjectData,
  FilterMatchQuery,
  MatchQueryMetadata,
  LogicalOperator,
} from '../types';
import { isExpression } from '@orelvo/data-expr';
import { assertMatchQueryDataType, supportedOperators } from './vocabulary';

const NO_VALUE_OPERATORS: ReadonlySet<string> = new Set(['isnull', 'isnotnull', 'elemmatch']);

export function matchQueryArray(
  data: ObjectData[],
  filters: FilterMatchQuery[],
): ObjectData[] {
  if (filters.length == 0) {
    return data;
  }
  const set = filters.reduce((pre, cur) => {
    for (const val of data) {
      if (matchQuery(val, cur)) {
        pre.add(val);
      }
    }
    return pre;
  }, new Set<ObjectData>());
  return Array.from(set.values());
}

export function matchQuery(
  data: ObjectData,
  filterQuery: FilterMatchQuery,
): boolean {
  const { logic, filters } = filterQuery;
  if (!Array.isArray(filters)) throw new Error(`[data-filter] a filter group needs a 'filters' array`);
  const matchs = filters.reduce(
    (pre, cur) => {
      if (isFilterMatchQuery(cur)) {
        const nestedMatch = matchQuery(
          data,
          cur as FilterMatchQuery,
        );
        pre.push(nestedMatch);
        return pre;
      }
      const query = createMatchQuery(
        data,
        cur as MatchQueryMetadata,
      );
      const isMatch = query.isMatch;
      pre.push(isMatch);
      return pre;
    },
    <boolean[]>[],
  );
  const logicMatch = logicMatchQuery(logic, matchs);
  return logicMatch;
}

export function logicMatchQuery(logic: LogicalOperator, data: boolean[]) {
  let result = false;
  if (!Array.isArray(data)) throw new Error(`[data-filter] a filter group needs a 'filters' array`);
  switch (logic) {
    case 'and':
      result = data.every((v) => v);
      break;
    case 'not':
      result = !data.every((v) => v);
      break;
    case 'nor':
      result = !data.includes(true);
      break;
    case 'or':
      result = data.includes(true);
      break;
    default:
      throw new Error(`[data-filter] unsupported logic '${String(logic)}'`);
  }
  return result;
}

function isFilterMatchQuery(filter: FilterMatchQuery | MatchQueryMetadata) {
  return filter != null && Object.hasOwn(filter, 'logic');
}

export function createMatchQuery(
  data: ObjectData,
  metadata: MatchQueryMetadata,
  /** The slots hold computed results: a string starting with "=" is then a value, not an expression. */
  computed = false,
): { isMatch: boolean } {
  // Before anything reads it as a string: a field off the wire may be anything.
  assertSupportedPath(metadata.field);
  if (
    !computed &&
    (isExpression(metadata.field) ||
      ('value' in metadata && typeof metadata.value === 'string' && isExpression(metadata.value)))
  ) {
    throw new Error(
      `[data-filter] '=' expression slots require the async api — use compileMatchQuery or matchQueryAsync`,
    );
  }
  // Gate on the exported vocabulary rather than only on the switch's `default`
  // arm, so `MATCH_QUERY_DATA_TYPES` is the list the engine actually dispatches
  // through: a dataType present in the switch but missing from it stops
  // evaluating, and every test for that dataType goes red.
  assertMatchQueryDataType(metadata.dataType);
  const { operator } = metadata;
  if (operator === 'exists') {
    assertOperator(metadata.dataType, operator, supportedOperators(metadata.dataType, (metadata as { elementType?: string }).elementType) ?? []);
    // The key is present, whatever its value (null counts).
    return { isMatch: resolvePath(data, metadata.field) !== undefined };
  }
  if (!NO_VALUE_OPERATORS.has(operator) && metadata.dataType !== 'object') {
    const value: unknown = (metadata as { value?: unknown }).value;
    const values = Array.isArray(value) ? (value as unknown[]) : [value];
    // An empty list used to match every row, and null used to compare as 0 or false.
    if (values.length === 0 || values.some((v) => v === null || v === undefined)) {
      throw new Error(
        `[data-filter] operator '${operator}' on '${metadata.field}' needs a value; use 'isnull' or 'exists' to test for one`,
      );
    }
  }
  switch (metadata.dataType) {
    case 'string':
      return new TextMatch(metadata.field, metadata.operator, metadata.value, data);
    case 'numeric':
      return new NumericMatch(metadata.field, metadata.operator, metadata.value, data);
    case 'boolean':
      return new BooleanMatch(metadata.field, metadata.operator, metadata.value, data);
    case 'date':
      return new DateMatch(metadata.field, metadata.operator, metadata.value, data);
    case 'object':
      return new ObjectMatch(metadata.field, metadata.operator, metadata.value, data);
    case 'array':
      if (metadata.elementType === 'object') {
        return new ElemMatch(
          metadata.field,
          metadata.filters,
          data,
          (element, filters) => matchQuery(element as ObjectData, filters),
        );
      }
      return new ArrayMatch(
        metadata.field,
        metadata.elementType,
        metadata.operator,
        metadata.value,
        data,
      );
    default: {
      const _exhaustive: never = metadata;
      throw new Error(
        `[data-filter] unsupported dataType '${String((_exhaustive as { dataType: unknown }).dataType)}'`,
      );
    }
  }
}

// Coercion mirrors the legacy SQL dialect: `#>>` extracts the field as text,
// then `::numeric` / `::boolean` casts it. A value PG would refuse to cast
// throws instead of silently matching or missing (#318).
// `\d+\.?\d*` would backtrack quadratically on a long digit string.
const NUMERIC_TEXT = /^[+-]?(\d+(\.\d*)?|\.\d+)(e[+-]?\d+)?$/i;
const BOOLEAN_TEXT: Record<string, boolean> = {
  true: true, t: true, yes: true, y: true, on: true, '1': true,
  false: false, f: false, no: false, n: false, off: false, '0': false,
};

// Text form of a non-null JSON value, as `#>>` returns it.
const asText = (value: unknown): string =>
  typeof value === 'string' ? value : JSON.stringify(value);

/** The rule of @orelvo/jsonb-query for a numeric condition value: finite, and an integer past 2^53 only as a BigInt. */
const checkedNumber = (n: number, value: unknown): number => {
  if (!Number.isFinite(n)) throw new Error(`[data-filter] cannot cast ${String(value)} to numeric: a finite number is needed`);
  if (Number.isInteger(n) && !Number.isSafeInteger(n)) {
    throw new Error(`[data-filter] cannot cast ${String(value)} to numeric: an integer beyond 2^53 has lost digits as a number; pass a BigInt`);
  }
  return n;
};

const toNumber = (value: unknown): number => {
  // shortcut: null/undefined keep the old Number() result (0/NaN); NULL semantics are a separate question.
  if (value == null) return Number(value);
  if (typeof value === 'number') return checkedNumber(value, value);
  // A bigint stays one: JS compares it with a number exactly, and JSON.stringify below refuses it.
  if (typeof value === 'bigint') return value as unknown as number;
  const text = asText(value).trim();
  if (!NUMERIC_TEXT.test(text)) {
    throw new Error(`[data-filter] cannot cast ${JSON.stringify(value)} to numeric`);
  }
  return checkedNumber(Number(text), value);
};

const toBoolean = (value: unknown): boolean => {
  if (typeof value === 'boolean') return value;
  // shortcut: null/undefined keep the old result (false); NULL semantics are a separate question.
  if (value == null) return false;
  const text = asText(value).trim().toLowerCase();
  if (!Object.prototype.hasOwnProperty.call(BOOLEAN_TEXT, text)) {
    throw new Error(`[data-filter] cannot cast ${JSON.stringify(value)} to boolean`);
  }
  return BOOLEAN_TEXT[text];
};

export const typeTransfer = (
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  value: any,
  type: DataType,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
): any => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const transfer: Record<string, () => any> = {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-return
    any: () => value,
    date: () => new Date(value as string | number),
    // Text form, like `#>>`: 1 and "1" compare equal. null/undefined pass through.
    // eslint-disable-next-line @typescript-eslint/no-unsafe-return
    string: () => (value == null ? value : String(value)),
    number: () => toNumber(value),
    integer: () => toNumber(value),
    boolean: () => toBoolean(value),
    regex: () => new RegExp(value as string),
  };
  if (!Object.hasOwn(transfer, type)) type = 'any';
  return transfer[type]();
};

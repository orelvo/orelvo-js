import { typeTransfer, type MgoDataType, type ValueType } from '@orelvo/data-transform';
import { MongoQueryError } from './errors';
import {
  TermsQuery,
  RegexQuery,
  RangeQuery,
  GTQuery,
  LTQuery,
  GTEQuery,
  LTEQuery,
  EqQuery,
  NeQuery,
  NinQuery,
} from './query';

export type MgoConditionType = 'eq' | 'neq' | 'nin' | 'terms' | 'term' | 'gt' | 'gte' | 'lt' | 'lte' | 'range' | 'regex';

export interface MongoQueryOptions {
  /** Conditions to compile; any other throws. Default: all. Leave out `regex` on a public endpoint. */
  allowedConditions?: readonly MgoConditionType[];
  /** Longest `regex` pattern, in characters. Default 1000. It does not limit how slow a pattern is. */
  maxPatternLength?: number;
}

const DATA_TYPES: readonly string[] = ['string', 'number', 'boolean', 'any', 'integer', 'date'] satisfies MgoDataType[];

function convert(value: ValueType, type: MgoDataType): ValueType {
  if (value === undefined) throw new MongoQueryError('A condition needs a value; use null to match null');
  try {
    return typeTransfer(value, type);
  } catch (err) {
    throw new MongoQueryError((err as Error).message);
  }
}

function toPattern(value: ValueType, maxLength: number): RegExp {
  if (typeof value !== 'string' && !(value instanceof RegExp)) {
    throw new MongoQueryError('Condition "regex" needs a string or a RegExp');
  }
  if ((typeof value === 'string' ? value : value.source).length > maxLength) {
    throw new MongoQueryError(`The regex pattern is longer than ${maxLength} characters`);
  }
  try {
    return new RegExp(value);
  } catch (err) {
    throw new MongoQueryError((err as Error).message);
  }
}

/** Compile one field condition. Throws {@link MongoQueryError} when the condition is not valid. */
export function toQuery(
  field: string,
  type: MgoDataType,
  condition: MgoConditionType,
  value: ValueType | ValueType[],
  opts: MongoQueryOptions = {},
): Record<string, unknown> {
  if (opts.allowedConditions && !opts.allowedConditions.includes(condition)) {
    throw new MongoQueryError(`Condition "${String(condition)}" is not allowed`);
  }
  if (!DATA_TYPES.includes(type)) {
    throw new MongoQueryError(`Unknown dataType: "${String(type)}"`);
  }
  const values = (Array.isArray(value) ? value : [value]).map((i) => convert(i, type));

  const exactly = (count: number): ValueType[] => {
    if (values.length !== count) {
      throw new MongoQueryError(`Condition "${condition}" needs ${count} value(s), got ${values.length}`);
    }
    return values;
  };
  const bounds = (count: number): Array<number | Date> => {
    if (exactly(count).includes(null)) {
      throw new MongoQueryError(`Condition "${condition}" cannot compare with null`);
    }
    return values as Array<number | Date>;
  };

  switch (condition) {
    case 'eq':
      return new EqQuery(field, exactly(1)[0]);
    case 'neq':
      return new NeQuery(field, exactly(1)[0]);
    case 'term':
    case 'terms':
      return new TermsQuery(field, values);
    case 'nin':
      return new NinQuery(field, values);
    case 'gt':
      return new GTQuery(field, bounds(1)[0]);
    case 'gte':
      return new GTEQuery(field, bounds(1)[0]);
    case 'lt':
      return new LTQuery(field, bounds(1)[0]);
    case 'lte':
      return new LTEQuery(field, bounds(1)[0]);
    case 'range': {
      const [start, end] = bounds(2);
      return new RangeQuery(field, start, end);
    }
    case 'regex':
      return new RegexQuery(field, toPattern(exactly(1)[0], opts.maxPatternLength ?? 1000));
    default:
      throw new MongoQueryError(`Unknown condition: "${String(condition)}"`);
  }
}

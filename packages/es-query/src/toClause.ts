import { typeTransfer, type DataType, type ValueType } from '@orelvo/data-transform';
import * as c from './clauses';
import { EsQueryError, UnsupportedClauseError } from './errors';
import type { EsClause, EsConditionType, EsDialect, EsFieldCondition } from './types';

export interface EsQueryLimits {
  /** Conditions to compile; any other throws. Default: all. Leave out the slow ones on a public endpoint. */
  allowedConditions?: readonly EsConditionType[];
  /** Longest term for contains, startsWith, endsWith, fuzzy and regex, in characters. Default 1000. */
  maxPatternLength?: number;
}

const DATA_TYPES: readonly string[] = ['string', 'number', 'boolean', 'any', 'integer', 'date'] satisfies DataType[];

/** Escape ES wildcard metacharacters (`*` `?` `\`) so a literal term isn't treated as a pattern. */
function escapeWildcard(v: string): string {
  return v.replace(/[\\*?]/g, (ch) => `\\${ch}`);
}

/** Clauses unavailable on a given dialect. */
const DIALECT_UNSUPPORTED: Record<EsDialect, Set<string>> = {
  elasticsearch: new Set<string>(),
  opensearch: new Set<string>(['combined_fields']),
};

function guardField(field: string): void {
  if (typeof field !== 'string' || !field || /[\n\r]/.test(field)) {
    throw new EsQueryError(`Invalid field name: ${JSON.stringify(field)}`);
  }
}

function gate(clause: string, dialect: EsDialect): void {
  if (DIALECT_UNSUPPORTED[dialect].has(clause)) {
    throw new UnsupportedClauseError(clause, dialect);
  }
}

/** Convert one value; an object would become the clause body, and NaN or a missing value would be sent as null. */
function convert(value: ValueType, dataType: DataType): ValueType {
  const usable =
    typeof value === 'string' ||
    typeof value === 'boolean' ||
    (typeof value === 'number' && Number.isFinite(value)) ||
    (value instanceof Date && !Number.isNaN(value.getTime()));
  if (!usable) {
    throw new EsQueryError('A value must be a string, a finite number, a boolean or a valid Date; use isNull to match null');
  }
  try {
    return typeTransfer(value, dataType);
  } catch (err) {
    throw new EsQueryError((err as Error).message);
  }
}

/** Compile one field condition. Throws {@link EsQueryError} when the condition is not valid. */
export function toClause(cond: EsFieldCondition, dialect: EsDialect, limits: EsQueryLimits = {}): EsClause {
  guardField(cond.field);
  const { field, condition, fieldType, dataType = 'any', fields = [field] } = cond;
  if (!Object.hasOwn(DIALECT_UNSUPPORTED, dialect)) {
    throw new EsQueryError(`Unknown dialect: ${String(dialect)}`);
  }
  if (limits.allowedConditions && !limits.allowedConditions.includes(condition)) {
    throw new EsQueryError(`Condition "${String(condition)}" is not allowed`);
  }
  if (!DATA_TYPES.includes(dataType)) {
    throw new EsQueryError(`Unknown dataType: ${String(dataType)}`);
  }
  if (!Array.isArray(fields) || fields.length === 0) {
    throw new EsQueryError('"fields" must be an array with at least one field name');
  }
  fields.forEach(guardField);

  const list = (): ValueType[] =>
    (Array.isArray(cond.value) ? cond.value : [cond.value]).map((v) => convert(v, dataType));
  const exactly = (count: number): ValueType[] => {
    const values = list();
    if (values.length !== count) {
      throw new EsQueryError(`Condition "${condition}" needs ${count} value(s), got ${values.length}`);
    }
    return values;
  };
  const one = (): ValueType => exactly(1)[0];
  const text = (): string => {
    const value = one();
    if (typeof value !== 'string' && typeof value !== 'number') {
      throw new EsQueryError(`Condition "${condition}" needs text`);
    }
    const max = limits.maxPatternLength ?? 1000;
    if (String(value).length > max) {
      throw new EsQueryError(`The value of "${condition}" is longer than ${max} characters`);
    }
    return String(value);
  };
  const equals = (): EsClause => (fieldType === 'text' ? c.match(field, one()) : c.term(field, one()));

  switch (condition) {
    case 'eq':
      return equals();
    case 'neq':
      return c.negate(equals());
    case 'in':
      return c.terms(field, list());
    case 'notIn':
      return c.negate(c.terms(field, list()));
    case 'lt':
      return c.range(field, { lt: one() });
    case 'lte':
      return c.range(field, { lte: one() });
    case 'gt':
      return c.range(field, { gt: one() });
    case 'gte':
      return c.range(field, { gte: one() });
    case 'between': {
      const [gte, lte] = exactly(2);
      return c.range(field, { gte, lte });
    }
    case 'contains':
      return c.wildcard(field, `*${escapeWildcard(text())}*`);
    case 'startsWith':
      return c.prefix(field, text());
    case 'endsWith':
      return c.wildcard(field, `*${escapeWildcard(text())}`);
    case 'exists':
      return c.exists(field);
    case 'isNull':
      return c.negate(c.exists(field));
    case 'match':
      return c.match(field, one());
    case 'matchPhrase':
      return c.matchPhrase(field, one());
    case 'multiMatch':
      return c.multiMatch(fields, one());
    case 'combinedFields':
      gate('combined_fields', dialect);
      return c.combinedFields(fields, one());
    case 'fuzzy':
      return c.fuzzy(field, text());
    case 'regex':
      return c.regexp(field, text());
    default: {
      const exhaustive: never = condition;
      throw new EsQueryError(`Unknown condition: ${String(exhaustive)}`);
    }
  }
}

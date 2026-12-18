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
import { JsonbQueryError } from '../errors';

/** Scalar `#>>`-text cast suffixes shared by the legacy dialect and ORDER BY. */
export const SCALAR_CASTS: Record<JsonbScalarType, string> = {
  string: '',
  numeric: '::numeric',
  date: '::timestamptz',
  boolean: '::boolean',
};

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

export function assertField(field: string): string {
  if (typeof field !== 'string') {
    throw new JsonbQueryError(`Invalid field: ${JSON.stringify(field)}`, 'INVALID_FIELD');
  }
  return field;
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
  const F = `(${column} #>> ${params.add(fieldSegments(field))})`;
  return operator === 'isnull' ? `(${F} is null)` : `(${F} is not null)`;
}

/** The key is present, whatever its value (a JSON null counts). */
export function renderExists(column: string, field: string, params: ParamBuilder): string {
  return `((${column} #> ${params.add(fieldSegments(field))}) is not null)`;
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
  const arr = `${column} #> ${params.add(fieldSegments(field))}`;
  const cmp = operator === 'isempty' ? '= 0' : '> 0';
  // CASE (not AND): Postgres does not guarantee AND short-circuits, so
  // jsonb_array_length must never reach a non-array value (it errors on scalars).
  return `(case when jsonb_typeof(${arr}) = 'array' then jsonb_array_length(${arr}) ${cmp} else false end)`;
}

/**
 * JSONB containment (`@>`). `JSON.stringify` is required: node-postgres encodes
 * raw JS arrays as Postgres array literals ('{a,b}'), which are not valid jsonb.
 */
export function renderJsonbContains(
  column: string,
  field: string,
  value: unknown,
  params: ParamBuilder,
): string {
  const fParam = params.add(fieldSegments(field));
  return `((${column} #> ${fParam}) @> ${params.add(JSON.stringify(value))}::jsonb)`;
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

export function assertCondition(node: JsonbCondition): void {
  assertField(node.field);
  if (node.dataType === 'object') {
    if (!OBJECT_OPERATORS.has(node.operator)) {
      throw new JsonbQueryError(
        `Unsupported operator "${node.operator as string}" for type "object"`,
        'UNSUPPORTED_OPERATOR',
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
    return;
  }
  assertOperatorForType(node.dataType, node.operator);
}

/**
 * True when any node in this elemmatch predicate subtree cannot be expressed as
 * a SQL/JSON path predicate (it needs `@>` / `#>>` instead): an object
 * condition, or a scalar-array `containsall`. Recurses through nested groups and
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
    return node.operator === 'containsall' || node.operator === 'isempty' || node.operator === 'isnotempty';
  }
  return false;
}

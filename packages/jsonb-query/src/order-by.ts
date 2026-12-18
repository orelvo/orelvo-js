import type { JsonbDateMode, JsonbScalarType } from './types';
import { ParamBuilder } from './param-builder';
import { quoteJsonbColumn } from './column';
import { assertField, dateGuard, fieldAccess, ISO_TEXT_SHAPE, SCALAR_CASTS } from './dialect';
import { JsonbQueryError } from './errors';
import { positionalToNamed } from './named-params';

export type JsonbSortDirection = 'asc' | 'desc';
export type JsonbNullsOrder = 'first' | 'last';

export interface JsonbSortSpec {
  field: string;
  /** Only scalar types are orderable. */
  dataType: JsonbScalarType;
  /** Default 'asc'. */
  direction?: JsonbSortDirection;
  /** Omit to use PostgreSQL's default (NULLS LAST for asc, NULLS FIRST for desc). */
  nulls?: JsonbNullsOrder;
}

export interface JsonbOrderByResult {
  orderBy: string;
  values: unknown[];
}

export interface BuildJsonbOrderByOptions {
  paramOffset?: number;
  /** Default 'cast'. 'isoText' sorts date fields as text under COLLATE "C" (see BuildJsonbOptions). */
  dateMode?: JsonbDateMode;
}

const SORT_JSON_TYPES: Partial<Record<JsonbScalarType, string>> = { numeric: 'number', boolean: 'boolean' };

function renderSort(quoted: string, spec: JsonbSortSpec, params: ParamBuilder, isoText: boolean): string {
  if (!Object.hasOwn(SCALAR_CASTS, spec.dataType)) {
    throw new JsonbQueryError(`Invalid sort dataType: ${JSON.stringify(spec.dataType)}`, 'INVALID_SORT');
  }
  const direction = spec.direction ?? 'asc';
  if (direction !== 'asc' && direction !== 'desc') {
    throw new JsonbQueryError(`Invalid sort direction: ${JSON.stringify(direction)}`, 'INVALID_SORT');
  }
  const { jsonb, text: raw } = fieldAccess(quoted, assertField(spec.field), params);
  const text = `${raw}${SCALAR_CASTS[spec.dataType]}`;
  const jsonType = SORT_JSON_TYPES[spec.dataType];
  // A value the cast would refuse sorts as NULL instead of failing the query.
  // For a date that is anything but a date-shaped string (see DATE_SHAPE; a
  // date that does not exist, such as 2026-02-30, still raises).
  let key = text;
  if (spec.dataType === 'date') {
    // isoText: only a string in one of the two fixed forms is a date; anything else sorts as NULL.
    key = isoText
      ? `(case when jsonb_typeof(${jsonb}) = 'string' and ${raw} ~ '${ISO_TEXT_SHAPE}' then ${raw} COLLATE "C" end)`
      : `(case when ${dateGuard(jsonb, raw)} then ${text} end)`;
  } else if (spec.dataType === 'string') {
    // Code-point order, the same in every database locale and in JS and Go.
    key = `(case when jsonb_typeof(${jsonb}) = 'string' then ${raw} COLLATE "C" end)`;
  } else if (jsonType) {
    key = `(case when jsonb_typeof(${jsonb}) = '${jsonType}' then ${text} end)`;
  }
  let sql = `${key} ${direction}`;
  if (spec.nulls !== undefined) {
    if (spec.nulls !== 'first' && spec.nulls !== 'last') {
      throw new JsonbQueryError(`Invalid sort nulls: ${JSON.stringify(spec.nulls)}`, 'INVALID_SORT');
    }
    sql += ` nulls ${spec.nulls}`;
  }
  return sql;
}

/**
 * Build a parameterized ORDER BY fragment from sort metadata. Dialect-
 * independent (ordering always extracts a scalar via `#>>` + cast). Empty
 * `sorts` yields an empty fragment. Use `paramOffset` to compose after a WHERE.
 */
export function buildJsonbOrderBy(
  column: string,
  sorts: JsonbSortSpec[],
  options: BuildJsonbOrderByOptions = {},
): JsonbOrderByResult {
  const quoted = quoteJsonbColumn(column);
  const params = new ParamBuilder(options.paramOffset ?? 0);
  const isoText = options.dateMode === 'isoText';
  const orderBy = sorts.map((spec) => renderSort(quoted, spec, params, isoText)).join(', ');
  return { orderBy, values: params.values };
}

export interface BuildNamedJsonbOrderByOptions extends BuildJsonbOrderByOptions {
  /** Named-parameter prefix (default "p"): `:p1`, `:p2`, … */
  prefix?: string;
}

export interface NamedOrderByResult {
  orderBy: string;
  params: Record<string, unknown>;
}

/**
 * Named-parameter variant for query layers with named bindings (TypeORM
 * QueryBuilder, Knex). `paramOffset` shifts the parameter *names* (`:p5`, …).
 */
export function buildNamedJsonbOrderBy(
  column: string,
  sorts: JsonbSortSpec[],
  options: BuildNamedJsonbOrderByOptions = {},
): NamedOrderByResult {
  const { prefix, ...buildOptions } = options;
  const { orderBy, values } = buildJsonbOrderBy(column, sorts, buildOptions);
  const { sql, params } = positionalToNamed(orderBy, values, prefix ?? 'p');
  return { orderBy: sql, params };
}

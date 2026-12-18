import type { JsonbScalarType, JsonbScalarOperator, JsonbValue } from '../types';
import {
  type JsonbQueryDialect,
  fieldSegments,
  assertScalarValue,
  assertArrayValue,
  renderNullCheck,
  renderJsonbContains,
  renderArrayEmptiness,
  SCALAR_CASTS,
} from './base';
import type { ParamBuilder } from '../param-builder';
import { JsonbQueryError } from '../errors';

const ARRAY_CASTS: Record<JsonbScalarType, string> = {
  string: '::text[]',
  numeric: '::numeric[]',
  date: '::timestamptz[]',
  boolean: '::boolean[]',
};

/** isoText date values are compared bytewise, so only strings are accepted (never normalized). */
function isoTextValue(operator: string, value: JsonbValue | JsonbValue[] | undefined): JsonbValue | JsonbValue[] {
  if (operator === 'range' || operator === 'terms') {
    const values = assertArrayValue(operator, value, operator === 'range' ? 2 : undefined);
    if (!values.every((v) => typeof v === 'string')) {
      throw new JsonbQueryError(`Operator "${operator}" with dateMode "isoText" requires string values`, 'INVALID_ARRAY_VALUE');
    }
    return values;
  }
  if (typeof assertScalarValue(operator, value) !== 'string') {
    throw new JsonbQueryError(`Operator "${operator}" with dateMode "isoText" requires a string value`, 'INVALID_SCALAR_VALUE');
  }
  return value as string;
}

/** Render a scalar operator against `F`, a text-valued SQL expression. */
function renderScalarOp(
  F: string,
  dataType: JsonbScalarType,
  operator: JsonbScalarOperator,
  value: JsonbValue | JsonbValue[] | undefined,
  params: ParamBuilder,
  isoText: boolean,
): string {
  const isoDate = isoText && dataType === 'date';
  if (isoDate) {
    value = isoTextValue(operator, value);
  }
  const Fc = isoDate ? `${F} COLLATE "C"` : `${F}${SCALAR_CASTS[dataType]}`;
  const arrayCast = isoDate ? '::text[]' : ARRAY_CASTS[dataType];
  switch (operator) {
    case 'eq':
      return `(${Fc} = ${params.add(assertScalarValue(operator, value))})`;
    case 'neq':
      return `(${Fc} <> ${params.add(assertScalarValue(operator, value))})`;
    case 'gt':
      return `(${Fc} > ${params.add(assertScalarValue(operator, value))})`;
    case 'gte':
      return `(${Fc} >= ${params.add(assertScalarValue(operator, value))})`;
    case 'lt':
      return `(${Fc} < ${params.add(assertScalarValue(operator, value))})`;
    case 'lte':
      return `(${Fc} <= ${params.add(assertScalarValue(operator, value))})`;
    case 'range': {
      const [lo, hi] = assertArrayValue(operator, value, 2);
      return `(${Fc} between ${params.add(lo)} and ${params.add(hi)})`;
    }
    case 'terms':
      return `(${Fc} = ANY(${params.add(assertArrayValue(operator, value))}${arrayCast}))`;
    case 'contains':
      return `(position(${params.add(assertScalarValue(operator, value))} in ${F}) > 0)`;
    case 'startswith': {
      const v = params.add(assertScalarValue(operator, value));
      return `(left(${F}, char_length(${v})) = ${v})`;
    }
    case 'endswith': {
      const v = params.add(assertScalarValue(operator, value));
      return `(right(${F}, char_length(${v})) = ${v})`;
    }
    case 'ieq':
      return `(lower(${F}) = lower(${params.add(assertScalarValue(operator, value))}))`;
    case 'ineq':
      return `(lower(${F}) <> lower(${params.add(assertScalarValue(operator, value))}))`;
    case 'icontains':
      return `(position(lower(${params.add(assertScalarValue(operator, value))}) in lower(${F})) > 0)`;
    case 'istartswith': {
      const v = params.add(assertScalarValue(operator, value));
      return `(left(lower(${F}), char_length(lower(${v}))) = lower(${v}))`;
    }
    case 'iendswith': {
      const v = params.add(assertScalarValue(operator, value));
      return `(right(lower(${F}), char_length(lower(${v}))) = lower(${v}))`;
    }
    default:
      throw new JsonbQueryError(`Unsupported operator "${operator as string}"`, 'UNSUPPORTED_OPERATOR');
  }
}

function makeLegacyDialect(isoText: boolean): JsonbQueryDialect {
  return {
    render(column, field, dataType, operator, value, params) {
      if (operator === 'isnull' || operator === 'isnotnull') {
        return renderNullCheck(column, field, operator, params);
      }
      const F = `(${column} #>> ${params.add(fieldSegments(field))})`;
      return renderScalarOp(F, dataType, operator, value, params, isoText);
    },
    renderArray(column, condition, ctx) {
      const { params } = ctx;
      const { field, elementType, operator, value } = condition;
      if (operator === 'isnull' || operator === 'isnotnull') {
        return renderNullCheck(column, field, operator, params);
      }
      if (operator === 'isempty' || operator === 'isnotempty') {
        return renderArrayEmptiness(column, field, operator, params);
      }
      if (operator === 'containsall') {
        return renderJsonbContains(column, field, assertArrayValue(operator, value), params);
      }
      const fParam = params.add(fieldSegments(field));
      const guarded = `case when jsonb_typeof(${column} #> ${fParam}) = 'array' then ${column} #> ${fParam} else '[]'::jsonb end`;
      const alias = ctx.nextAlias();
      // neq = "value not present" = NOT(exists element == value).
      const isNeq = operator === 'neq';
      const predicate = renderScalarOp(`${alias}.v`, elementType, isNeq ? 'eq' : operator, value, params, isoText);
      const exists = `(exists (select 1 from jsonb_array_elements_text(${guarded}) as ${alias}(v) where ${predicate}))`;
      return isNeq ? `(not ${exists})` : exists;
    },
    renderElemMatch(column, condition, ctx) {
      const fParam = ctx.params.add(fieldSegments(condition.field));
      const guarded = `case when jsonb_typeof(${column} #> ${fParam}) = 'array' then ${column} #> ${fParam} else '[]'::jsonb end`;
      const alias = ctx.nextAlias();
      const sub = ctx.renderGroup(condition.filters, `${alias}.value`);
      if (sub.length === 0) {
        throw new JsonbQueryError('Operator "elemmatch" requires a filter group with at least one condition', 'EMPTY_FILTER_GROUP');
      }
      return `(exists (select 1 from jsonb_array_elements(${guarded}) as ${alias} where ${sub}))`;
    },
  };
}

export const legacyDialect = /* @__PURE__ */ makeLegacyDialect(false);
/** Legacy dialect with `dateMode: 'isoText'`: dates compare as text under COLLATE "C". */
export const legacyIsoTextDialect = /* @__PURE__ */ makeLegacyDialect(true);

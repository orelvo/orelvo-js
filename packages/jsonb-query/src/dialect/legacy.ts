import type { JsonbScalarType, JsonbScalarOperator, JsonbValue } from '../types';
import {
  type JsonbQueryDialect,
  fieldSegments,
  assertScalarValue,
  assertArrayValue,
  renderNullCheck,
  renderExists,
  renderJsonbContains,
  sqlNot,
  renderArrayEmptiness,
  SCALAR_CASTS,
  dateGuard,
} from './base';
import type { ParamBuilder } from '../param-builder';
import { JsonbQueryError } from '../errors';

const ARRAY_CASTS: Record<JsonbScalarType, string> = {
  string: '::text[]',
  numeric: '::numeric[]',
  date: '::timestamptz[]',
  boolean: '::boolean[]',
};

/** jsonb_typeof() of the stored value a cast accepts. */
const JSON_TYPES: Partial<Record<JsonbScalarType, string>> = { numeric: 'number', boolean: 'boolean' };

/**
 * `test` only where the stored value has the declared JSON type. Text needs no
 * cast, so a plain AND keeps an index on the `#>>` expression usable; a cast
 * needs CASE, because AND does not promise to skip it. A date is a string that
 * also has the shape of one (see DATE_SHAPE); with isoText there is no cast to
 * protect and the text is compared as it is.
 */
function typed(dataType: JsonbScalarType, jsonb: string, text: string, test: string, isoText: boolean): string {
  if (dataType === 'string') return `(${test} and jsonb_typeof(${jsonb}) = 'string')`;
  if (dataType === 'date') {
    return isoText ? test : `(case when ${dateGuard(jsonb, text)} then ${test} else false end)`;
  }
  return `(case when jsonb_typeof(${jsonb}) = '${JSON_TYPES[dataType]}' then ${test} else false end)`;
}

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
  // Text orders by code point, the same in every database locale and in JS and Go.
  const Fo = dataType === 'string' ? `${F} COLLATE "C"` : Fc;
  switch (operator) {
    case 'eq':
      return `(${Fc} = ${params.add(assertScalarValue(operator, value))})`;
    case 'neq':
      return sqlNot(`(${Fc} = ${params.add(assertScalarValue(operator, value))})`);
    case 'gt':
      return `(${Fo} > ${params.add(assertScalarValue(operator, value))})`;
    case 'gte':
      return `(${Fo} >= ${params.add(assertScalarValue(operator, value))})`;
    case 'lt':
      return `(${Fo} < ${params.add(assertScalarValue(operator, value))})`;
    case 'lte':
      return `(${Fo} <= ${params.add(assertScalarValue(operator, value))})`;
    case 'range': {
      const [lo, hi] = assertArrayValue(operator, value, 2);
      return `(${Fo} between ${params.add(lo)} and ${params.add(hi)})`;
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
      return sqlNot(`(lower(${F}) = lower(${params.add(assertScalarValue(operator, value))}))`);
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
      if (operator === 'exists') {
        return renderExists(column, field, params);
      }
      const fParam = params.add(fieldSegments(field));
      const F = `(${column} #>> ${fParam})`;
      // A string such as "30" is not a number, and a number is not a string: the
      // stored type is checked, and a value of another type does not match.
      const negated = operator === 'neq' || operator === 'ineq';
      const positive = operator === 'neq' ? 'eq' : operator === 'ineq' ? 'ieq' : operator;
      const test = typed(dataType, `${column} #> ${fParam}`, F, renderScalarOp(F, dataType, positive, value, params, isoText), isoText);
      return negated ? sqlNot(test) : test;
    },
    renderArray(column, condition, ctx) {
      const { params } = ctx;
      const { field, elementType, operator, value } = condition;
      if (operator === 'isnull' || operator === 'isnotnull') {
        return renderNullCheck(column, field, operator, params);
      }
      if (operator === 'exists') {
        return renderExists(column, field, params);
      }
      if (operator === 'isempty' || operator === 'isnotempty') {
        return renderArrayEmptiness(column, field, operator, params);
      }
      if (operator === 'containsall') {
        return renderJsonbContains(column, field, assertArrayValue(operator, value), params, 'INVALID_ARRAY_VALUE');
      }
      const fParam = params.add(fieldSegments(field));
      const guarded = `case when jsonb_typeof(${column} #> ${fParam}) = 'array' then ${column} #> ${fParam} else '[]'::jsonb end`;
      const alias = ctx.nextAlias();
      // neq = "value not present" = NOT(exists element == value).
      const isNeq = operator === 'neq';
      const positive = isNeq ? 'eq' : operator;
      // Same stored-type check as a scalar field: an element of another type is
      // skipped, not cast.
      const text = `(${alias}.v #>> '{}')`;
      const exists =
        elementType === 'date' && isoText
          ? `(exists (select 1 from jsonb_array_elements_text(${guarded}) as ${alias}(v) where ${renderScalarOp(`${alias}.v`, elementType, positive, value, params, isoText)}))`
          : `(exists (select 1 from jsonb_array_elements(${guarded}) as ${alias}(v) where ${typed(elementType, `${alias}.v`, text, renderScalarOp(text, elementType, positive, value, params, isoText), isoText)}))`;
      return isNeq ? sqlNot(exists) : exists;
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

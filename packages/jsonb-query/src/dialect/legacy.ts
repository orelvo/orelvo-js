import type { JsonbScalarType, JsonbScalarOperator, JsonbValue } from '../types';
import {
  type JsonbQueryDialect,
  fieldAccess,
  assertScalarValue,
  assertArrayValue,
  renderNullCheck,
  renderExists,
  renderJsonbContains,
  sqlNot,
  renderArrayEmptiness,
  SCALAR_CASTS,
  ISO_TEXT_SHAPES,
  dateCast,
  dateGuard,
  dateParam,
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
 * also has the shape of one (see DATE_SHAPE). With isoText (`isoShape` given)
 * there is no cast to protect: the stored value must be a string, and for an
 * ordering test a string of the value's own form, since text order is date
 * order only between two strings of one form.
 */
function typed(dataType: JsonbScalarType, jsonb: string, text: string, test: string, isoShape?: string): string {
  if (dataType === 'string') return `(${test} and jsonb_typeof(${jsonb}) = 'string')`;
  if (dataType === 'date') {
    if (isoShape === undefined) return `(case when ${dateGuard(jsonb, text)} then ${test} else false end)`;
    return `(${test} and jsonb_typeof(${jsonb}) = 'string'${isoShape && ` and ${text} ~ '${isoShape}'`})`;
  }
  return `(case when jsonb_typeof(${jsonb}) = '${JSON_TYPES[dataType]}' then ${test} else false end)`;
}

const ORDERED: ReadonlySet<string> = new Set(['gt', 'gte', 'lt', 'lte', 'range']);

/**
 * What `typed` needs for a date: `undefined` without isoText; with it, the
 * regex a stored string must match to be ordered against `value`, or `''` for
 * eq / terms, where text equal to a value in a fixed form already has that form.
 */
function isoShapeFor(
  isoText: boolean,
  dataType: JsonbScalarType,
  operator: string,
  value: JsonbValue | JsonbValue[] | undefined,
): string | undefined {
  if (!isoText || dataType !== 'date') return undefined;
  if (!ORDERED.has(operator)) return '';
  const first = Array.isArray(value) ? value[0] : value;
  const shape = typeof first === 'string' ? ISO_TEXT_SHAPES[first.length] : undefined;
  if (shape === undefined) {
    // assertCondition refuses such a value first; never order text without the guard.
    throw new JsonbQueryError(`Operator "${operator}" with dateMode "isoText" requires a value as YYYY-MM-DD or YYYY-MM-DDTHH:MM:SS.sssZ`, 'INVALID_SCALAR_VALUE');
  }
  return shape;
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
  if (dataType === 'date' && !isoText && value !== undefined) {
    value = Array.isArray(value) ? value.map(dateParam) : dateParam(value);
  }
  const Fc = isoDate ? `${F} COLLATE "C"` : dataType === 'date' ? dateCast(F) : `${F}${SCALAR_CASTS[dataType]}`;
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
      const { jsonb, text: F } = fieldAccess(column, field, params);
      // A string such as "30" is not a number, and a number is not a string: the
      // stored type is checked, and a value of another type does not match.
      const negated = operator === 'neq' || operator === 'ineq';
      const positive = operator === 'neq' ? 'eq' : operator === 'ineq' ? 'ieq' : operator;
      const test = typed(dataType, jsonb, F, renderScalarOp(F, dataType, positive, value, params, isoText), isoShapeFor(isoText, dataType, positive, value));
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
      const { jsonb } = fieldAccess(column, field, params);
      const guarded = `case when jsonb_typeof(${jsonb}) = 'array' then ${jsonb} else '[]'::jsonb end`;
      const alias = ctx.nextAlias();
      // neq = "value not present" = NOT(exists element == value).
      const isNeq = operator === 'neq';
      const positive = isNeq ? 'eq' : operator;
      // Same stored-type check as a scalar field: an element of another type is
      // skipped, not cast.
      const text = `(${alias}.v #>> '{}')`;
      const exists = `(exists (select 1 from jsonb_array_elements(${guarded}) as ${alias}(v) where ${typed(elementType, `${alias}.v`, text, renderScalarOp(text, elementType, positive, value, params, isoText), isoShapeFor(isoText, elementType, positive, value))}))`;
      return isNeq ? sqlNot(exists) : exists;
    },
    renderElemMatch(column, condition, ctx) {
      const { jsonb } = fieldAccess(column, condition.field, ctx.params);
      const guarded = `case when jsonb_typeof(${jsonb}) = 'array' then ${jsonb} else '[]'::jsonb end`;
      const alias = ctx.nextAlias();
      const sub = ctx.renderGroup(condition.filters, `${alias}.value`);
      if (sub.length === 0) {
        throw new JsonbQueryError('Operator "elemmatch" requires a filter group with at least one condition', 'EMPTY_FILTER_GROUP');
      }
      // Only an element that is an object is tested. CASE, not AND: AND does not
      // promise to skip `sub` for an element of another type.
      return `(exists (select 1 from jsonb_array_elements(${guarded}) as ${alias} where case when jsonb_typeof(${alias}.value) = 'object' then ${sub} else false end))`;
    },
  };
}

export const legacyDialect = /* @__PURE__ */ makeLegacyDialect(false);
/** Legacy dialect with `dateMode: 'isoText'`: dates compare as fixed-width text under COLLATE "C", form against form. */
export const legacyIsoTextDialect = /* @__PURE__ */ makeLegacyDialect(true);

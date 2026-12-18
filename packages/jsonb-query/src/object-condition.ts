import type { JsonbObjectCondition } from './types';
import type { ParamBuilder } from './param-builder';
import {
  fieldSegments,
  assertObjectValue,
  assertKeyValue,
  assertKeyArray,
  renderNullCheck,
  renderExists,
  renderJsonbContains,
  jsonbText,
  sqlNot,
} from './dialect';
import { JsonbQueryError } from './errors';

/**
 * A key test holds for objects only. On their own, `?`, `?|` and `?&` also match
 * an array element or a bare string equal to the key.
 */
function keyTest(F: string, test: string): string {
  return `(jsonb_typeof(${F}) = 'object' and ${F} ${test})`;
}

/**
 * Object conditions render the same SQL in both dialects: SQL/JSON path
 * predicates cannot compare or contain non-scalar values, so the jsonpath
 * dialect falls back to `#>` / `@>` (both GIN-indexable). jsonb `=` is
 * structural equality (key order and whitespace insensitive).
 */
export function renderObjectCondition(
  column: string,
  condition: JsonbObjectCondition,
  params: ParamBuilder,
): string {
  const { field, operator, value } = condition;
  switch (operator) {
    case 'isnull':
    case 'isnotnull':
      return renderNullCheck(column, field, operator, params);
    case 'exists':
      return renderExists(column, field, params);
    case 'contains':
      return renderJsonbContains(column, field, assertObjectValue(operator, value), params);
    case 'eq':
    case 'neq': {
      const obj = assertObjectValue(operator, value);
      const F = `(${column} #> ${params.add(fieldSegments(field))})`;
      const eq = `(${F} = ${params.add(jsonbText(obj, 'INVALID_OBJECT_VALUE'))}::jsonb)`;
      return operator === 'eq' ? eq : sqlNot(eq);
    }
    case 'haskey': {
      const key = assertKeyValue(operator, value);
      const F = `(${column} #> ${params.add(fieldSegments(field))})`;
      return keyTest(F, `? ${params.add(key)}`);
    }
    case 'hasanykey':
    case 'hasallkeys': {
      const keys = assertKeyArray(operator, value);
      const op = operator === 'hasanykey' ? '?|' : '?&';
      const F = `(${column} #> ${params.add(fieldSegments(field))})`;
      return keyTest(F, `${op} ${params.add(keys)}::text[]`);
    }
    default:
      throw new JsonbQueryError(`Unsupported operator "${operator as string}" for type "object"`, 'UNSUPPORTED_OPERATOR');
  }
}

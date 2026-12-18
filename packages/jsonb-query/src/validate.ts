import type { JsonbDateMode, JsonbScalarType } from './types';
import {
  ARRAY_OPERATORS_BY_ELEMENT,
  LOGICS,
  OBJECT_OPERATORS,
  OPERATORS_BY_TYPE,
  isStorableText,
  isoRangeMismatch,
  jsonbText,
  valueMismatch,
} from './dialect/base';

/** Why a filter was refused. The four classes are shared with other implementations of the contract. */
export type JsonbFilterIssueKind = 'invalid' | 'unsupported' | 'type_mismatch' | 'too_large';

export interface JsonbFilterIssue {
  kind: JsonbFilterIssueKind;
  /** Where in the filter, e.g. `filters[0].filters[2].value`; `''` is the root. */
  path: string;
  message: string;
}

export type JsonbFilterValidation = { ok: true } | { ok: false; issues: JsonbFilterIssue[] };

/** All limits are off unless set. A server that takes filters from clients should set every one. */
export interface JsonbFilterLimits {
  /** Nesting of groups, counting the root as 1 and each elemmatch body as one more. */
  maxDepth?: number;
  maxConditions?: number;
  /** Groups plus conditions. */
  maxNodes?: number;
  /** Items in one `terms` / `containsall` / key list. */
  maxValues?: number;
  /** Characters in one string value or field. */
  maxStringLength?: number;
  /** Dot-separated segments in one field. */
  maxPathSegments?: number;
  /** A field must match this. Use it as an allowlist of what a field may look like. */
  fieldPattern?: RegExp;
  /** Refuse keys that are not part of the format. Off by default, so callers may annotate nodes. */
  rejectUnknownKeys?: boolean;
  /**
   * Allow a condition without `dataType` (and an array condition without
   * `elementType`): the type is then read from the value. For clients that do
   * not know the field types and leave them to a server. `buildJsonbQuery`
   * itself always needs the types.
   */
  dataTypeOptional?: boolean;
  /**
   * Not a limit: the `dateMode` the filter will be built with (default 'cast').
   * It decides what a date value may be — see `validateJsonbFilter`.
   */
  dateMode?: JsonbDateMode;
}

const OBJECT_ONLY: ReadonlySet<unknown> = new Set(['haskey', 'hasanykey', 'hasallkeys']);
const ARRAY_ONLY: ReadonlySet<unknown> = new Set(['isempty', 'isnotempty', 'containsall']);

/** The type a value would be compared as, or `undefined` when it has no scalar type. */
function inferScalarType(value: unknown): JsonbScalarType | undefined {
  if (typeof value === 'string') return 'string';
  if (typeof value === 'number' || typeof value === 'bigint') return 'numeric';
  if (typeof value === 'boolean') return 'boolean';
  return value instanceof Date ? 'date' : undefined;
}

const GROUP_KEYS: ReadonlySet<string> = new Set(['logic', 'filters']);
const CONDITION_KEYS: ReadonlySet<string> = new Set(['field', 'dataType', 'operator', 'value', 'elementType', 'filters']);
const NO_VALUE: ReadonlySet<string> = new Set(['isnull', 'isnotnull', 'exists', 'isempty', 'isnotempty']);
const LIST_VALUE: ReadonlySet<string> = new Set(['terms', 'containsall']);
const TEXT_MATCH: ReadonlySet<string> = new Set([
  'contains', 'startswith', 'endswith', 'icontains', 'istartswith', 'iendswith',
]);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value) && !(value instanceof Date);

/**
 * Check a filter without building SQL. Collects every problem, each with its
 * place in the tree. Never throws, whatever it is given.
 *
 * It accepts what `buildJsonbQuery` accepts for the same `dateMode`. With the
 * default 'cast' a date value is a valid `Date` or a string shaped as
 * `YYYY-MM-DD` / `YYYY-MM-DDTHH:MM:SS[.fff]` + `Z` or `±HH:MM`; pass
 * `dateMode: 'isoText'` if you build with it (a string as `YYYY-MM-DD` or
 * `YYYY-MM-DDTHH:MM:SS.sssZ`, no `Date`).
 */
export function validateJsonbFilter(filter: unknown, limits: JsonbFilterLimits = {}): JsonbFilterValidation {
  const issues: JsonbFilterIssue[] = [];
  let conditions = 0;
  let nodes = 0;
  const add = (kind: JsonbFilterIssueKind, path: string, message: string): void => {
    issues.push({ kind, path, message });
  };
  const over = (limit: number | undefined, n: number): limit is number => limit !== undefined && n > limit;
  const at = (path: string, key: string): string => (path ? `${path}.${key}` : key);

  const checkKeys = (node: Record<string, unknown>, allowed: ReadonlySet<string>, path: string): void => {
    if (!limits.rejectUnknownKeys) return;
    for (const key of Object.keys(node)) {
      if (!allowed.has(key)) add('invalid', at(path, key), `unknown key "${key}"`);
    }
  };

  const checkString = (value: string, path: string, what: string): void => {
    if (value.includes('\u0000')) add('invalid', path, `${what} contains a NUL character`);
    else if (!isStorableText(value)) add('invalid', path, `${what} contains a lone surrogate`);
    if (over(limits.maxStringLength, value.length)) {
      add('too_large', path, `${what} is longer than ${limits.maxStringLength} characters`);
    }
  };

  const checkScalar = (value: unknown, type: JsonbScalarType, path: string): void => {
    const wanted = valueMismatch(value, type, limits.dateMode === 'isoText');
    if (wanted) {
      const empty = value === null || value === undefined;
      add(empty ? 'invalid' : 'type_mismatch', path, empty ? 'a value is required' : `expected ${wanted}`);
    } else if (typeof value === 'string') {
      checkString(value, path, 'the value');
    }
  };

  const checkList = (value: unknown, path: string, each: (item: unknown, itemPath: string) => void): void => {
    if (!Array.isArray(value) || value.length === 0) {
      add('invalid', path, 'a non-empty array is required');
      return;
    }
    if (over(limits.maxValues, value.length)) add('too_large', path, `more than ${limits.maxValues} values`);
    value.forEach((item, i) => each(item, `${path}[${i}]`));
  };

  /** Value shape for a scalar comparison, shared by scalar fields and array elements. */
  const checkScalarValue = (operator: string, value: unknown, type: JsonbScalarType, path: string): void => {
    if (NO_VALUE.has(operator)) return;
    if (LIST_VALUE.has(operator)) {
      checkList(value, path, (item, itemPath) => checkScalar(item, type, itemPath));
    } else if (operator === 'range') {
      if (!Array.isArray(value) || value.length !== 2) add('invalid', path, 'exactly two values are required');
      else {
        value.forEach((item, i) => checkScalar(item, type, `${path}[${i}]`));
        if (type === 'date' && limits.dateMode === 'isoText' && isoRangeMismatch(value)) {
          add('invalid', path, 'both bounds must be dates, or both datetimes');
        }
      }
    } else {
      checkScalar(value, type, path);
      if (TEXT_MATCH.has(operator) && value === '') add('invalid', path, 'an empty string matches everything');
    }
  };

  /** Returns how many conditions the group holds, nested ones included. */
  const checkGroup = (group: unknown, path: string, depth: number): number => {
    nodes += 1;
    if (!isRecord(group)) {
      add('invalid', path, 'a filter group must be an object');
      return 0;
    }
    if (over(limits.maxDepth, depth)) {
      add('too_large', path, `nested deeper than ${limits.maxDepth} levels`);
      return 0; // do not walk further into a tree that is already refused
    }
    checkKeys(group, GROUP_KEYS, path);
    if (!LOGICS.has(group.logic)) add('invalid', at(path, 'logic'), 'logic must be and, or, not or nor');
    if (!Array.isArray(group.filters)) {
      add('invalid', at(path, 'filters'), 'filters must be an array');
      return 0;
    }
    let held = 0;
    group.filters.forEach((node: unknown, i) => {
      const nodePath = `${at(path, 'filters')}[${i}]`;
      if (isRecord(node) && 'logic' in node) held += checkGroup(node, nodePath, depth + 1);
      else held += checkCondition(node, nodePath, depth);
    });
    return held;
  };

  const checkCondition = (node: unknown, path: string, depth: number): number => {
    nodes += 1;
    conditions += 1;
    if (!isRecord(node)) {
      add('invalid', path, 'a condition must be an object');
      return 1;
    }
    checkKeys(node, CONDITION_KEYS, path);
    const { field, operator, value } = node;
    let { dataType, elementType } = node;
    const valuePath = at(path, 'value');
    if (limits.dataTypeOptional) {
      // Every scalar type accepts the operators that take no value, so 'string' stands in for "any".
      const sample: unknown = Array.isArray(value) ? value[0] : value;
      let inferred = sample === undefined || sample === null ? 'string' : inferScalarType(sample);
      // JSON has no date type: a string under an operator only dates have is a date.
      if (inferred === 'string' && typeof operator === 'string' && !OPERATORS_BY_TYPE.string.has(operator as never) && OPERATORS_BY_TYPE.date.has(operator as never)) {
        inferred = 'date';
      }
      if (dataType === undefined) {
        if (operator === 'elemmatch' || ARRAY_ONLY.has(operator)) dataType = 'array';
        else if (OBJECT_ONLY.has(operator) || isRecord(value)) dataType = 'object';
        else dataType = inferred;
      }
      if (dataType === 'array' && elementType === undefined) {
        elementType = operator === 'elemmatch' ? 'object' : inferred;
      }
      if (dataType === undefined || (dataType === 'array' && elementType === undefined)) {
        add('type_mismatch', valuePath, 'cannot tell the type from this value; state dataType');
        return 1;
      }
    }

    if (typeof field !== 'string' || field === '') {
      add('invalid', at(path, 'field'), 'field must be a non-empty string');
    } else {
      checkString(field, at(path, 'field'), 'the field');
      if (field.split('.').includes('')) add('invalid', at(path, 'field'), 'the field has an empty path segment');
      if (over(limits.maxPathSegments, field.split('.').length)) {
        add('invalid', at(path, 'field'), `more than ${limits.maxPathSegments} path segments`);
      }
      if (limits.fieldPattern && !limits.fieldPattern.test(field)) {
        add('invalid', at(path, 'field'), 'the field is not in the allowed form');
      }
    }
    const unsupported = (): void =>
      add('unsupported', at(path, 'operator'), `operator ${JSON.stringify(operator)} is not available here`);

    if (dataType === 'object') {
      if (typeof operator !== 'string' || !OBJECT_OPERATORS.has(operator as never)) unsupported();
      else if (operator === 'haskey') {
        if (typeof value !== 'string') add('invalid', valuePath, 'a key name is required');
        else checkString(value, valuePath, 'the key');
      } else if (operator === 'hasanykey' || operator === 'hasallkeys') {
        checkList(value, valuePath, (item, itemPath) => {
          if (typeof item !== 'string') add('invalid', itemPath, 'a key name is required');
          else checkString(item, itemPath, 'the key');
        });
      } else if (!NO_VALUE.has(operator)) {
        if (!isRecord(value)) add('invalid', valuePath, 'an object is required');
        else {
          // The same writer the builder binds the value with, so the two cannot disagree.
          try {
            jsonbText(value, 'INVALID_OBJECT_VALUE');
          } catch (error) {
            add('invalid', valuePath, error instanceof Error ? error.message : 'the value cannot be written as JSON');
          }
        }
      }
    } else if (dataType === 'array' && elementType === 'object') {
      if (operator !== 'elemmatch') unsupported();
      else if (checkGroup(node.filters, at(path, 'filters'), depth + 1) === 0) {
        add('invalid', at(path, 'filters'), 'elemmatch needs at least one condition');
      }
    } else if (dataType === 'array') {
      if (typeof elementType !== 'string' || !Object.hasOwn(ARRAY_OPERATORS_BY_ELEMENT, elementType)) {
        add('unsupported', at(path, 'elementType'), 'elementType must be string, numeric, date, boolean or object');
      } else if (typeof operator !== 'string' || !ARRAY_OPERATORS_BY_ELEMENT[elementType as JsonbScalarType].has(operator)) {
        unsupported();
      } else {
        checkScalarValue(operator, value, elementType as JsonbScalarType, valuePath);
      }
    } else if (typeof dataType !== 'string' || !Object.hasOwn(OPERATORS_BY_TYPE, dataType)) {
      add('unsupported', at(path, 'dataType'), 'dataType must be string, numeric, date, boolean, object or array');
    } else if (typeof operator !== 'string' || !OPERATORS_BY_TYPE[dataType as JsonbScalarType].has(operator as never)) {
      unsupported();
    } else {
      checkScalarValue(operator, value, dataType as JsonbScalarType, valuePath);
    }
    return 1;
  };

  checkGroup(filter, '', 1);
  if (over(limits.maxConditions, conditions)) add('too_large', '', `more than ${limits.maxConditions} conditions`);
  if (over(limits.maxNodes, nodes)) add('too_large', '', `more than ${limits.maxNodes} nodes`);
  return issues.length === 0 ? { ok: true } : { ok: false, issues };
}

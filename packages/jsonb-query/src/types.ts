export type JsonbDialect = 'legacy' | 'jsonpath';

export type JsonbScalarType = 'string' | 'numeric' | 'date' | 'boolean';

export type JsonbDataType = JsonbScalarType | 'object' | 'array';

/** A `bigint` is for integers beyond 2^53, which a JS number cannot hold exactly. */
export type JsonbValue = string | number | boolean | Date | bigint;

/** Value for object-typed conditions: a plain JSON-serializable object. */
export type JsonbObjectValue = Record<string, unknown>;

/**
 * Group logic, aligned with `@orelvo/data-filter`'s `LogicalOperator`:
 * `and` = all children match; `or` = any child matches;
 * A condition on a missing, null or wrongly typed value does not match, so `neq`
 * / `ineq` and the two negating groups below do match it.
 * `not` = NOT(all children match); `nor` = NOT(any child matches).
 */
export type JsonbLogicalOperator = 'and' | 'or' | 'nor' | 'not';

export type JsonbScalarOperator =
  | 'eq'
  | 'neq'
  | 'isnull'
  | 'isnotnull'
  | 'exists'
  | 'contains'
  | 'startswith'
  | 'endswith'
  | 'gt'
  | 'gte'
  | 'lt'
  | 'lte'
  | 'range'
  | 'terms'
  | 'icontains'
  | 'istartswith'
  | 'iendswith'
  | 'ieq'
  | 'ineq';

export type JsonbObjectOperator =
  | 'eq'
  | 'neq'
  | 'contains'
  | 'isnull'
  | 'isnotnull'
  | 'exists'
  | 'haskey'
  | 'hasanykey'
  | 'hasallkeys';

/**
 * Operators on arrays of scalars. Scalar operators use "some element matches"
 * (∃) semantics; `isnull`/`isnotnull` test the array field itself;
 * `containsall` requires every listed value to be present. `neq` means "value
 * not present" (∀ element ≠ value) — the negation of `eq`'s ∃-present.
 */
export type JsonbArrayOperator = JsonbScalarOperator | 'containsall' | 'isempty' | 'isnotempty';

export interface JsonbScalarCondition {
  field: string;
  dataType: JsonbScalarType;
  operator: JsonbScalarOperator;
  value?: JsonbValue | JsonbValue[];
  elementType?: never;
  filters?: never;
}

export interface JsonbObjectCondition {
  field: string;
  dataType: 'object';
  operator: JsonbObjectOperator;
  /** Object value for eq/neq/contains; a string key for haskey; a string[] for hasanykey/hasallkeys. */
  value?: JsonbObjectValue | string | string[];
  elementType?: never;
  filters?: never;
}

export interface JsonbArrayCondition {
  field: string;
  dataType: 'array';
  elementType: JsonbScalarType;
  operator: JsonbArrayOperator;
  value?: JsonbValue | JsonbValue[];
  filters?: never;
}

export interface JsonbElemMatchCondition {
  field: string;
  dataType: 'array';
  elementType: 'object';
  operator: 'elemmatch';
  /** Conditions applied per element; each `field` is relative to the element. */
  filters: JsonbFilterGroup;
  value?: never;
}

export type JsonbCondition =
  | JsonbScalarCondition
  | JsonbObjectCondition
  | JsonbArrayCondition
  | JsonbElemMatchCondition;

export interface JsonbFilterGroup {
  logic: JsonbLogicalOperator;
  filters: Array<JsonbCondition | JsonbFilterGroup>;
}

export interface JsonbQueryResult {
  where: string;
  values: unknown[];
  /** Always `[]`. Array queries render as EXISTS subqueries inside `where`; reserved. */
  from: string[];
}

/**
 * How `date` values are compared. `cast` (default) casts the extracted text to
 * `timestamptz`. `isoText` compares the raw text under `COLLATE "C"`, so the
 * expression is IMMUTABLE and indexable. It knows two fixed-width forms, a date
 * `YYYY-MM-DD` and a UTC datetime `YYYY-MM-DDTHH:MM:SS.sssZ`: a value is
 * compared only with stored strings of its own form, and any other stored
 * value does not match. Legacy dialect only.
 */
export type JsonbDateMode = 'cast' | 'isoText';

export interface BuildJsonbOptions {
  dialect?: JsonbDialect;
  paramOffset?: number;
  /** Default 'cast'. 'isoText' throws INVALID_DIALECT with the jsonpath dialect. */
  dateMode?: JsonbDateMode;
}

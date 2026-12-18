export type FilterMatchQuery = {
  logic: LogicalOperator;
  filters: (MatchQueryMetadata | FilterMatchQuery)[];
};

export type MatchQueryDataType = 'string' | 'numeric' | 'boolean' | 'date';

export interface StringCondition {
  field: string;
  dataType: 'string';
  operator: TextFilterOperator;
  value: ValueType;
}

export interface NumericCondition {
  field: string;
  dataType: 'numeric';
  operator: NumericFilterOperator;
  value: ValueType;
}

export interface DateCondition {
  field: string;
  dataType: 'date';
  operator: DateFilterOperator;
  value: ValueType;
}

export interface BooleanCondition {
  field: string;
  dataType: 'boolean';
  operator: BooleanFilterOperator;
  value: ValueType;
}

export type ObjectFilterOperator = 'eq' | 'neq' | 'contains' | 'isnull' | 'isnotnull' | 'exists';

export interface ObjectCondition {
  field: string;
  dataType: 'object';
  operator: ObjectFilterOperator;
  value?: Record<string, unknown>;
}

export type StringArrayOperator =
  | 'eq' | 'contains' | 'icontains' | 'startswith' | 'istartswith'
  | 'endswith' | 'iendswith' | 'terms'
  | 'containsall' | 'isnull' | 'isnotnull' | 'exists';
export type NumericArrayOperator =
  | 'eq' | 'gt' | 'gte' | 'lt' | 'lte' | 'range' | 'terms'
  | 'containsall' | 'isnull' | 'isnotnull' | 'exists';
/** No `containsall`: SQL has no containment test for dates, so the engine refuses it. */
export type DateArrayOperator = Exclude<NumericArrayOperator, 'containsall'>;
export type BooleanArrayOperator = 'eq' | 'isnull' | 'isnotnull' | 'exists';

export interface StringArrayCondition {
  field: string; dataType: 'array'; elementType: 'string';
  operator: StringArrayOperator; value?: ValueType;
}
export interface NumericArrayCondition {
  field: string; dataType: 'array'; elementType: 'numeric';
  operator: NumericArrayOperator; value?: ValueType;
}
export interface DateArrayCondition {
  field: string; dataType: 'array'; elementType: 'date';
  operator: DateArrayOperator; value?: ValueType;
}
export interface BooleanArrayCondition {
  field: string; dataType: 'array'; elementType: 'boolean';
  operator: BooleanArrayOperator; value?: ValueType;
}
export interface ElemMatchCondition {
  field: string; dataType: 'array'; elementType: 'object';
  operator: 'elemmatch';
  filters: FilterMatchQuery;
}

/**
 * A single field condition, discriminated by `dataType` so each data type only
 * accepts its own operators. Future object/array/elemmatch variants are added
 * to this union (mirroring `@orelvo/jsonb-query`) without breaking existing ones.
 */
export type MatchQueryMetadata =
  | StringCondition
  | NumericCondition
  | DateCondition
  | BooleanCondition
  | ObjectCondition
  | StringArrayCondition
  | NumericArrayCondition
  | DateArrayCondition
  | BooleanArrayCondition
  | ElemMatchCondition;

export type LogicalOperator = 'and' | 'or' | 'nor' | 'not';

export type DefaultFilterOperator = 'eq' | 'neq' | 'isnull' | 'isnotnull' | 'exists';

export type TextFilterOperator =
  | 'contains'
  | 'icontains'
  | 'startswith'
  | 'istartswith'
  | 'endswith'
  | 'iendswith'
  | 'ieq'
  | 'ineq'
  | 'terms'
  | 'gt'
  | 'gte'
  | 'lt'
  | 'lte'
  | 'range'
  | DefaultFilterOperator;

export type NumericFilterOperator =
  | 'gt'
  | 'gte'
  | 'lt'
  | 'lte'
  | 'range'
  | 'terms'
  | DefaultFilterOperator;

export type DateFilterOperator =
  | 'gt'
  | 'gte'
  | 'lt'
  | 'lte'
  | 'range'
  | 'terms'
  | DefaultFilterOperator;

export type BooleanFilterOperator = DefaultFilterOperator | 'terms';

export type ValueType =
  | string
  | string[]
  | number
  | number[]
  | Date
  | Date[]
  | boolean
  | boolean[];

export type DataType =
  | 'string'
  | 'number'
  | 'boolean'
  | 'any'
  | 'integer'
  | 'date';

/**
 * An input record to filter. Values may be scalars, nested records, arrays of
 * scalars, or arrays of records — path resolution reaches arbitrary depth at
 * runtime, so the data type is intentionally permissive.
 */
export type ObjectData = {
  [key: string]: ValueType | ObjectData | ObjectData[] | null;
};

export interface PathResolveOptions {
  /** When false, a missing path resolves to null instead of undefined. */
  fallbackOnEmpty?: boolean;
}

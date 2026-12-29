import { type MgoDataType, type ValueType } from '@orelvo/data-transform';
import { MongoQueryError } from './errors';
import { EnumMgoLogicalOperator, LogicalQuery } from './query';
import { toQuery, type MgoConditionType, type MongoQueryOptions } from './toQuery';

export type MgoLogicalOperator = 'and' | 'or' | 'nor';

export interface MgoFieldCondition {
  field: string;
  condition: MgoConditionType;
  dataType: MgoDataType;
  value: ValueType | ValueType[];
}

export interface MgoFilterMetadata {
  logic: MgoLogicalOperator;
  filters: Array<MgoFieldCondition | MgoFilterMetadata>;
}

export function isMgoFilterMetadataType(obj: MgoFieldCondition | MgoFilterMetadata): obj is MgoFilterMetadata {
  return 'logic' in obj && 'filters' in obj;
}

export function isMgoFieldConditionType(obj: MgoFieldCondition | MgoFilterMetadata): obj is MgoFieldCondition {
  return 'field' in obj && 'condition' in obj;
}

const LOGIC = {
  and: EnumMgoLogicalOperator.AND,
  or: EnumMgoLogicalOperator.OR,
  nor: EnumMgoLogicalOperator.NOR,
} as const;

/**
 * Dynamic generate mongo nested query from filterMetadata
 *
 * @example
 * {
 *   logic: 'and',
 *   filters: [
 *     {
 *       field: 'name',
 *       condition: 'eq',
 *       dataType: 'string',
 *       value: 'test'
 *     },
 *     {
 *       logic: 'or',
 *       filters: [
 *         {
 *           field: 'age',
 *           condition: 'gt',
 *           dataType: 'number',
 *           value: 18
 *         },
 *         {
 *           field: 'address',
 *           condition: 'eq',
 *           dataType: 'string',
 *           value: null
 *         }
 *       ]
 *     }
 *   ]
 * }
 *
 * An empty group compiles to its boolean identity: `and` / `nor` match every
 * document, `or` matches none. Throws MongoQueryError on a node that is not valid.
 *
 * @param filterMetadata MgoFilterMetadata
 * @param opts limits for the conditions, see MongoQueryOptions
 * @returns
 * {"$and":[{"name":{"$eq":"test"}},{"$or":[{"age":{"$gt":18}},{"address":{"$eq":null}}]}]}
 */
export function genFilterQuery(
  filterMetadata: MgoFilterMetadata,
  opts: MongoQueryOptions = {},
): LogicalQuery {
  const { logic, filters } = filterMetadata ?? {};
  if (!Object.hasOwn(LOGIC, logic) || !Array.isArray(filters)) {
    throw new MongoQueryError('A filter group needs a "filters" array and a "logic" of and, or or nor');
  }
  const query = new LogicalQuery();
  if (filters.length === 0) {
    if (logic === 'or') query.$nor = [{}];
    return query;
  }
  query[LOGIC[logic]] = filters.map((node: MgoFieldCondition | MgoFilterMetadata) => {
    const isObject = typeof node === 'object' && node !== null;
    const isGroup = isObject && isMgoFilterMetadataType(node);
    const isCondition = isObject && isMgoFieldConditionType(node);
    if (isGroup === isCondition) {
      throw new MongoQueryError('A filter must be either a group (logic, filters) or a condition (field, condition)');
    }
    if (isGroup) return genFilterQuery(node, opts);
    const { field, condition, dataType, value } = node;
    return toQuery(field, dataType, condition, value, opts);
  });
  return query;
}

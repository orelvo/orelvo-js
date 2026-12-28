import { EsQueryError } from './errors';
import { toClause, type EsQueryLimits } from './toClause';
import {
  isEsFieldCondition,
  isEsFilterMetadata,
  type EsBoolQuery,
  type EsDialect,
  type EsFieldCondition,
  type EsFilterMetadata,
  type EsLogicalOperator,
  type EsQueryClause,
} from './types';

export interface BuildEsQueryOptions extends EsQueryLimits {
  dialect?: EsDialect;
}

const LOGICS: readonly string[] = ['and', 'or', 'not', 'nor'] satisfies EsLogicalOperator[];

/**
 * Compile a filter tree to a `bool` query. An empty group compiles to its boolean
 * identity: `and` / `nor` match every document, `or` / `not` match none.
 * Throws {@link EsQueryError} on a node that is not valid.
 */
export function buildEsQuery(
  metadata: EsFilterMetadata,
  opts: BuildEsQueryOptions = {},
): EsBoolQuery {
  const dialect = opts.dialect ?? 'elasticsearch';

  const { logic, filters } = metadata ?? {};
  if (!LOGICS.includes(logic) || !Array.isArray(filters)) {
    throw new EsQueryError('A filter group needs a "filters" array and a "logic" of and, or, not or nor');
  }

  const clauses = filters.map((node: EsFieldCondition | EsFilterMetadata): EsQueryClause => {
    const isObject = typeof node === 'object' && node !== null;
    const isGroup = isObject && isEsFilterMetadata(node);
    const isCondition = isObject && isEsFieldCondition(node);
    if (isGroup === isCondition) {
      throw new EsQueryError('A filter must be either a group (logic, filters) or a condition (field, condition)');
    }
    return isGroup ? buildEsQuery(node, opts) : toClause(node, dialect, opts);
  });

  switch (logic) {
    case 'or':
      // any match; a bool query without clauses matches everything, so "none" is spelled out
      if (clauses.length === 0) return { bool: { must_not: [{ match_all: {} }] } };
      return { bool: { should: clauses, minimum_should_match: 1 } };
    case 'nor':
      // none match: NOT(a OR b) — each clause directly excluded
      return { bool: { must_not: clauses } };
    case 'not': {
      // not all: NOT(a AND b) — exclude the conjunction, not each clause
      const negated: EsQueryClause =
        clauses.length === 1 ? clauses[0] : { bool: { must: clauses } };
      return { bool: { must_not: [negated] } };
    }
    case 'and':
      return { bool: { must: clauses } };
  }
}

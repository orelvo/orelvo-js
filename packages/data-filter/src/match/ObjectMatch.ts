import { resolvePath } from '../path/resolve';
import { assertOperator, OBJECT_OPERATORS } from './operators';
import { contains, deepEqual, isPlainObject } from './objectCompare';

export class ObjectMatch {
  isMatch = false;
  constructor(
    field: string,
    operator: string,
    value: Record<string, unknown> | undefined,
    data: object,
  ) {
    assertOperator('object', operator, OBJECT_OPERATORS);
    // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
    const target = resolvePath(data, field);
    const needsValue = operator === 'eq' || operator === 'neq' || operator === 'contains';
    // A missing value used to compare as {}; jsonb-query refuses it when it builds the query.
    if (needsValue && !isPlainObject(value)) {
      throw new Error(`[data-filter] operator '${operator}' on '${field}' needs a plain object value`);
    }
    const expected = value ?? {};
    switch (operator) {
      case 'isnull':
        this.isMatch = target === null || target === undefined;
        break;
      case 'isnotnull':
        this.isMatch = target !== null && target !== undefined;
        break;
      case 'eq':
        this.isMatch = deepEqual(target, expected);
        break;
      case 'neq':
        this.isMatch = !deepEqual(target, expected);
        break;
      case 'contains':
        this.isMatch = contains(target, expected);
        break;
    }
  }
}

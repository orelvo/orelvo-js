import { MongoQueryError } from './errors';

export type ValueType =
  | string
  | number
  | boolean
  | Date
  | RegExp
  | null
  | undefined;

export enum EnumMgoLogicalOperator {
  AND = '$and',
  OR = '$or',
  NOR = '$nor',
}

/** A node in a logical query: a field-condition object or a nested group. */
export type MgoQueryNode = Record<string, unknown> | LogicalQuery;

// `declare` keeps the unused keys off the instance: the MongoDB driver sends an undefined key as null.
export class LogicalQuery {
  declare $and?: MgoQueryNode[];
  declare $or?: MgoQueryNode[];
  declare $nor?: MgoQueryNode[];
}

class FieldQuery {
  [field: string]: unknown;
  constructor(field: string, clause: unknown) {
    // A key that starts with `$` is an operator to MongoDB, and assigning to
    // `__proto__` sets no key at all: both would change what the query matches.
    if (typeof field !== 'string' || !field || field.startsWith('$') || field === '__proto__') {
      throw new MongoQueryError(
        `Invalid field name: ${JSON.stringify(field)} must be a non-empty string, not "__proto__", and must not start with "$"`,
      );
    }
    this[field] = clause;
  }
}

export class EqQuery extends FieldQuery {
  [field: string]: {
    $eq: ValueType;
  };
  constructor(field: string, value: ValueType) {
    super(field, { $eq: value });
  }
}

export class NinQuery extends FieldQuery {
  [field: string]: {
    $nin: Array<ValueType>;
  };
  constructor(field: string, values: Array<ValueType>) {
    super(field, { $nin: values });
  }
}

export class NeQuery extends FieldQuery {
  [field: string]: {
    $ne: ValueType;
  };
  constructor(field: string, value: ValueType) {
    super(field, { $ne: value });
  }
}

export class TermsQuery extends FieldQuery {
  [field: string]: {
    $in: Array<ValueType>;
  };
  constructor(field: string, values: Array<ValueType>) {
    super(field, { $in: values });
  }
}

export class RegexQuery extends FieldQuery {
  [field: string]: RegExp;
  constructor(field: string, pattern: RegExp) {
    super(field, pattern);
  }
}

export class RangeQuery extends FieldQuery {
  [field: string]: {
    $gte: number | Date;
    $lte: number | Date;
  };
  constructor(field: string, start: number | Date, end: number | Date) {
    super(field, { $gte: start, $lte: end });
  }
}

export class LTQuery extends FieldQuery {
  [field: string]: {
    $lt: number | Date;
  };
  constructor(field: string, value: number | Date) {
    super(field, { $lt: value });
  }
}

export class LTEQuery extends FieldQuery {
  [field: string]: {
    $lte: number | Date;
  };
  constructor(field: string, value: number | Date) {
    super(field, { $lte: value });
  }
}

export class GTQuery extends FieldQuery {
  [field: string]: {
    $gt: number | Date;
  };
  constructor(field: string, value: number | Date) {
    super(field, { $gt: value });
  }
}

export class GTEQuery extends FieldQuery {
  [field: string]: {
    $gte: number | Date;
  };
  constructor(field: string, value: number | Date) {
    super(field, { $gte: value });
  }
}

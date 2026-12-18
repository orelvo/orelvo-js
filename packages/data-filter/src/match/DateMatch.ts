import type { DateFilterOperator, ValueType, ObjectData } from '../types';
import { resolvePath } from '../path/resolve';
import { DATE_OPERATORS, assertOperator } from './operators';
import { dateValue, storedDate } from './dateShape';

export class DateMatch {
  isMatch = false;
  validPath = true;
  /** Moments are microseconds since 1970, as BigInt (see dateShape.ts). */
  matchs: bigint[] = [];
  private missing: boolean;
  targets: bigint[];
  values: bigint[];

  constructor(
    private field: string,
    private operator: DateFilterOperator,
    value: ValueType,
    private data: ObjectData,
  ) {
    const target = resolvePath(this.data, this.field);
    if (target === undefined) {
      this.validPath = false;
    }

    assertOperator('date', this.operator, DATE_OPERATORS);
    const nullCheck = operator === 'isnull' || operator === 'isnotnull';
    // As the SQL engines do: one value for a comparison, a list only for range and terms.
    if (Array.isArray(value) && !nullCheck && operator !== 'range' && operator !== 'terms') {
      throw new Error(`[data-filter] operator '${operator}' on '${field}' takes one date, not a list; use 'terms' for a list`);
    }
    this.values = nullCheck ? [] : (Array.isArray(value) ? value : [value]).map((i) => dateValue(i, operator, field));

    // Only a stored string shaped like a date is one: not a number, not an
    // array. Anything else leaves no target, so nothing compares with it.
    this.missing = target === null || target === undefined;
    const stored = this.missing ? undefined : storedDate(target);
    this.targets = stored === undefined ? [] : [stored];
    this.isMatch = this[this.operator as Exclude<typeof this.operator, 'exists'>]();
  }

  private eq() {
    this.matchs = this.values.filter(
      (value) => this.targets.includes(value),
    );
    return this.matchs.length === this.values.length;
  }

  private neq() {
    // value-absent + NaN-safe: an unparseable (NaN) filter value never matches.
    this.matchs = this.values.filter(
      (value) => !this.targets.includes(value),
    );
    return this.matchs.length === this.values.length;
  }

  // A stored [] is a value: only a missing key and null are null, as in SQL.
  private isnull() {
    return this.missing;
  }

  private isnotnull() {
    return !this.isnull();
  }

  private gt() {
    this.matchs = this.values.filter((cur) => this.targets.some((t) => t > cur));
    return this.matchs.length > 0;
  }

  private gte() {
    this.matchs = this.values.filter((cur) => this.targets.some((t) => t >= cur));
    return this.matchs.length > 0;
  }

  private lt() {
    this.matchs = this.values.filter((cur) => this.targets.some((t) => t < cur));
    return this.matchs.length > 0;
  }

  private lte() {
    this.matchs = this.values.filter((cur) => this.targets.some((t) => t <= cur));
    return this.matchs.length > 0;
  }

  private range() {
    if (this.values.length !== 2) {
      throw new Error(
        `[data-filter] range operator requires exactly 2 values, received ${this.values.length}`,
      );
    }
    // The bounds are taken as given, like BETWEEN: a reversed pair matches nothing.
    const [lo, hi] = this.values;
    this.matchs = this.targets.filter((target) => target >= lo && target <= hi);
    return this.matchs.length > 0;
  }

  private terms() {
    this.matchs = this.values.filter(
      (value) => this.targets.includes(value),
    );
    return this.matchs.length > 0;
  }
}

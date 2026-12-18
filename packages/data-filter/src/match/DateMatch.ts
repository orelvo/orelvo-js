import { typeTransfer } from '../filter/matchQuery';
import type { DateFilterOperator, ValueType, ObjectData } from '../types';
import { resolvePath } from '../path/resolve';
import { DATE_OPERATORS, assertOperator } from './operators';

export class DateMatch {
  isMatch = false;
  validPath = true;
  matchs: number[] = [];
  private missing: boolean;
  targets: number[];
  values: number[];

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

    this.values = (Array.isArray(value) ? value : [value]).map((i) =>
      this.toTimestamp(i),
    );

    // A stored array is not a date: it is never spread into its elements (and
    // `new Date(['2026-01-15'])` would read it as one).
    const targets = Array.isArray(target) ? [] : [this.toTimestamp(target as string | number | boolean | Date)];
    this.targets = targets;

    this.missing = target === null || target === undefined;
    if (this.missing) {
      this.targets = [];
    }

    assertOperator('date', this.operator, DATE_OPERATORS);
    this.isMatch = this[this.operator as Exclude<typeof this.operator, 'exists'>]();
  }

  private toTimestamp(val: string | number | boolean | Date): number {
    const transferred = typeTransfer(val, 'date');
    return transferred instanceof Date ? transferred.getTime() : Number(transferred);
  }

  private eq() {
    this.matchs = this.values.filter(
      (value) => !Number.isNaN(value) && this.targets.includes(value),
    );
    return this.matchs.length === this.values.length;
  }

  private neq() {
    // value-absent + NaN-safe: an unparseable (NaN) filter value never matches.
    this.matchs = this.values.filter(
      (value) => !Number.isNaN(value) && !this.targets.includes(value),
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
      (value) => !Number.isNaN(value) && this.targets.includes(value),
    );
    return this.matchs.length > 0;
  }
}

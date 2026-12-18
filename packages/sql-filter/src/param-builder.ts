import { ColumnQueryError } from './errors';

export class ParamBuilder {
  private _values: unknown[] = [];

  constructor(private readonly offset = 0) {
    // The offset becomes SQL text (`$N`), so it must never be a caller's string.
    if (!Number.isSafeInteger(offset) || offset < 0) {
      throw new ColumnQueryError(`Invalid paramOffset: ${String(offset)}`, 'INVALID_PARAM_OFFSET');
    }
  }

  add(value: unknown): string {
    this._values.push(value);
    return `$${this.offset + this._values.length}`;
  }

  get values(): unknown[] {
    return [...this._values];
  }
}

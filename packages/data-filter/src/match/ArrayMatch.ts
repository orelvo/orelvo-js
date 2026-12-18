import { resolvePath } from '../path/resolve';
import { typeTransfer } from '../filter/matchQuery';
import { assertOperator, operatorsForArrayElement } from './operators';
import { TextMatch } from './TextMatch';
import { NumericMatch } from './NumericMatch';
import { DateMatch } from './DateMatch';
import { BooleanMatch } from './BooleanMatch';
import type { MatchQueryDataType, ObjectData } from '../types';

function toTimestamp(value: unknown): number {
  // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
  const d = typeTransfer(value, 'date');
  return d instanceof Date ? d.getTime() : Number(d);
}

/** Strict, transform-aware per-element equality (∃ uses this for eq/containsall). */
function eqElement(el: unknown, value: unknown, elementType: MatchQueryDataType): boolean {
  if (elementType === 'date') {
    // `new Date(['2026-01-15'])` would read a nested array as a date.
    const a = Array.isArray(el) ? NaN : toTimestamp(el);
    return !Number.isNaN(a) && a === toTimestamp(value);
  }
  // `==`: the value may be a bigint, which equals the number it stands for.
  if (elementType === 'numeric') return typeof el === 'number' && el == typeTransfer(value, 'number');
  if (elementType === 'boolean') return typeof el === 'boolean' && el === typeTransfer(value, 'boolean');
  return typeof el === 'string' && el === typeTransfer(value, 'string');
}

/** Reuse a scalar matcher over the resolved elements for the ∃ comparison ops. */
function scalarElementMatch(
  elementType: MatchQueryDataType,
  operator: string,
  value: unknown,
  elements: unknown[],
): { isMatch: boolean } {
  // One matcher per element: an element that is itself an array is not a scalar.
  const one = (el: unknown): { isMatch: boolean } => {
    const data = { __el__: el } as unknown as ObjectData;
    switch (elementType) {
      case 'string':
        return new TextMatch('__el__', operator as never, value as never, data);
      case 'numeric':
        return new NumericMatch('__el__', operator as never, value as never, data);
      case 'date':
        return new DateMatch('__el__', operator as never, value as never, data);
      case 'boolean':
        return new BooleanMatch('__el__', operator as never, value as never, data);
      default:
        return { isMatch: false };
    }
  };
  return { isMatch: elements.some((el) => one(el).isMatch) };
}

export class ArrayMatch {
  isMatch = false;
  constructor(
    field: string,
    elementType: MatchQueryDataType,
    operator: string,
    value: unknown,
    data: object,
  ) {
    const allowed = operatorsForArrayElement(elementType);
    if (!allowed) {
      // Only reachable from untyped input (JSON off the wire). Previously this
      // indexed the table blind and died with a TypeError inside assertOperator.
      throw new Error(
        `[data-filter] unsupported elementType '${elementType}' for dataType 'array'`,
      );
    }
    assertOperator(`array<${elementType}>`, operator, allowed);
    // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
    const raw = resolvePath(data, field);
    if (operator === 'isnull') {
      this.isMatch = raw === null || raw === undefined;
      return;
    }
    if (operator === 'isnotnull') {
      this.isMatch = raw !== null && raw !== undefined;
      return;
    }
    if (!Array.isArray(raw)) {
      this.isMatch = false; // non-array → empty → no match
      return;
    }
    const elements = raw as unknown[];
    if (operator === 'eq') {
      this.isMatch = elements.some((el) => eqElement(el, value, elementType));
      return;
    }
    if (operator === 'containsall') {
      const wanted = Array.isArray(value) ? value : [value];
      this.isMatch = wanted.every((w) => elements.some((el) => eqElement(el, w, elementType)));
      return;
    }
    this.isMatch = scalarElementMatch(elementType, operator, value, elements).isMatch;
  }
}

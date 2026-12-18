import { resolvePath } from '../path/resolve';
import { typeTransfer } from '../filter/matchQuery';
import { assertOperator, operatorsForArrayElement } from './operators';
import { TextMatch } from './TextMatch';
import { NumericMatch } from './NumericMatch';
import { DateMatch } from './DateMatch';
import { BooleanMatch } from './BooleanMatch';
import { dateValue, storedDate } from './dateShape';
import type { MatchQueryDataType, ObjectData } from '../types';

/** Strict, transform-aware per-element equality (∃ uses this for eq/containsall). */
function eqElement(el: unknown, value: unknown, elementType: MatchQueryDataType): boolean {
  // An element that is not a date (undefined) equals nothing.
  if (elementType === 'date') return dateValue(value, 'eq', 'an array element') === storedDate(el);
  // `==`: the value may be a bigint, which equals the number it stands for.
  // The value is converted first, so that a bad one throws whatever the element is.
  if (elementType === 'numeric') return el == typeTransfer(value, 'number') && typeof el === 'number';
  if (elementType === 'boolean') return el === typeTransfer(value, 'boolean') && typeof el === 'boolean';
  return el === typeTransfer(value, 'string') && typeof el === 'string';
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
    // The value is checked whatever the row holds: a bad one throws for an
    // empty array and for a missing field too, not only once an element turns up.
    if (operator === 'eq') eqElement(undefined, value, elementType);
    else if (operator === 'containsall') (Array.isArray(value) ? value : [value]).forEach((w) => eqElement(undefined, w, elementType));
    else scalarElementMatch(elementType, operator, value, [undefined]);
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

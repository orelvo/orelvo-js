import { describe, it, expect } from 'vitest';
import { buildJsonbQuery } from './build';
import { validateJsonbFilter } from './validate';
import { JsonbQueryError } from './errors';
import type { BuildJsonbOptions, JsonbFilterGroup } from './types';

// validateJsonbFilter and buildJsonbQuery must give the same answer on the same
// filter: what one accepts the other accepts. Every row runs in each mode.
const MODES: Array<[string, BuildJsonbOptions]> = [
  ['legacy, cast', { dialect: 'legacy' }],
  ['jsonpath, cast', { dialect: 'jsonpath' }],
  ['legacy, isoText', { dialect: 'legacy', dateMode: 'isoText' }],
];

type Expected = boolean | { cast: boolean; isoText: boolean };
const scalar = (dataType: string, operator: string, value?: unknown): unknown => ({ field: 'f', dataType, operator, value });
const array = (elementType: string, operator: string, value?: unknown): unknown => ({ field: 'f', dataType: 'array', elementType, operator, value });
const object = (operator: string, value?: unknown): unknown => ({ field: 'f', dataType: 'object', operator, value });
const cyclic: Record<string, unknown> = {};
cyclic.self = cyclic;

const ROWS: Array<[string, unknown, Expected]> = [
  // text PostgreSQL cannot hold, inside an object value
  ['object eq, U+0000 in a key', object('eq', { 'k\u0000': 1 }), false],
  ['object neq, lone surrogate in a nested string', object('neq', { a: { b: ['x\uD800'] } }), false],
  ['object contains, U+0000 in a nested string', object('contains', { a: [{ b: '\u0000' }] }), false],
  ['object contains, lone surrogate in a nested key', object('contains', { a: { '\uDC00': true } }), false],
  ['object eq, U+0000 brought in by toJSON', object('eq', { a: { toJSON: () => '\u0000' } }), false],
  ['object eq, a value that refers to itself', object('eq', cyclic), false],
  ['object contains, clean', object('contains', { a: { b: ['x😀'] } }), true],
  ['haskey with U+0000', object('haskey', 'k\u0000'), false],
  ['hasanykey with a lone surrogate', object('hasanykey', ['k', '\uD800']), false],
  // an operator that reads no value ignores whatever is passed
  ['string isnull with a stray U+0000 value', scalar('string', 'isnull', '\u0000'), true],
  ['numeric isnotnull with a stray text value', scalar('numeric', 'isnotnull', 'x'), true],
  ['date exists with a stray value', scalar('date', 'exists', 'garbage'), true],
  ['object isnull with a stray U+0000 value', object('isnull', '\u0000'), true],
  ['object isnotnull with a stray object holding U+0000', object('isnotnull', { 'k\u0000': 1 }), true],
  ['object exists with a stray number', object('exists', 5), true],
  ['array isempty with a stray value', array('string', 'isempty', ['\u0000', 5]), true],
  ['array isnotempty with a stray value', array('numeric', 'isnotempty', 'x'), true],
  ['array isnull with a stray value', array('boolean', 'isnull', { a: 1n }), true],
  // bigint
  ['numeric eq a bigint', scalar('numeric', 'eq', 12345678901234567891n), true],
  ['numeric containsall with a bigint', array('numeric', 'containsall', [1, 12345678901234567891n]), true],
  ['object contains with a bigint', object('contains', { k: 12345678901234567891n }), true],
  ['object eq with a nested bigint', object('eq', { a: [{ k: -5n }] }), true],
  // a JS number past 2^53 has already lost digits
  ['numeric eq 2^53', scalar('numeric', 'eq', 2 ** 53), false],
  ['numeric eq -2^53', scalar('numeric', 'eq', -(2 ** 53)), false],
  ['numeric eq 1e300', scalar('numeric', 'eq', 1e300), false],
  ['numeric range up to 2^53', scalar('numeric', 'range', [1, 2 ** 53]), false],
  ['numeric terms with 2^53', scalar('numeric', 'terms', [1, 2 ** 53]), false],
  ['numeric element gt 2^53', array('numeric', 'gt', 2 ** 53), false],
  ['numeric containsall with 2^53', array('numeric', 'containsall', [2 ** 53]), false],
  ['numeric eq the largest safe integer', scalar('numeric', 'eq', Number.MAX_SAFE_INTEGER), true],
  ['numeric eq a large fraction', scalar('numeric', 'eq', 1234567.891), true],
  // dates, by dateMode
  ['date eq a Date', scalar('date', 'eq', new Date(0)), { cast: true, isoText: false }],
  ['date range with a Date', scalar('date', 'range', ['2026-01-01', new Date(0)]), { cast: true, isoText: false }],
  ['date element eq a Date', array('date', 'eq', new Date(0)), { cast: true, isoText: false }],
  ['date eq text that is not a date', scalar('date', 'gte', 'garbage'), false],
  ['date eq an empty string', scalar('date', 'eq', ''), false],
  ['date terms with text that is not a date', scalar('date', 'terms', ['2026-01-01', 'x']), false],
  ['date gte a datetime with an offset', scalar('date', 'gte', '2026-01-01T00:00:00+08:00'), { cast: true, isoText: false }],
  ['date range from a date to a datetime', scalar('date', 'range', ['2026-01-01', '2026-01-02T00:00:00.000Z']), { cast: true, isoText: false }],
  ['date eq a date', scalar('date', 'eq', '2026-01-15'), true],
  ['date eq a moment', scalar('date', 'eq', '2026-01-15T08:00:00.000Z'), true],
  ['date eq a number', scalar('date', 'eq', 5), false],
  ['date eq an invalid Date', scalar('date', 'eq', new Date('x')), false],
  // the declared type
  ['numeric eq a numeric string', scalar('numeric', 'eq', '30'), false],
  ['string eq a number', scalar('string', 'eq', 7), false],
  ['boolean eq text', scalar('boolean', 'eq', 'true'), false],
  ['string eq with U+0000', scalar('string', 'eq', 'a\u0000'), false],
  ['string terms with a lone surrogate', scalar('string', 'terms', ['a', '\uD800']), false],
  ['a field with U+0000', { field: 'a\u0000', dataType: 'string', operator: 'eq', value: 'x' }, false],
  ['string eq text', scalar('string', 'eq', 'x'), true],
  ['numeric range', scalar('numeric', 'range', [1, 2n]), true],
  ['boolean terms', scalar('boolean', 'terms', [true, false]), true],
  ['string eq without a value', scalar('string', 'eq'), false],
  ['string terms with an empty list', scalar('string', 'terms', []), false],
  ['numeric range with one value', scalar('numeric', 'range', [1]), false],
  ['object eq without a value', object('eq'), false],
  ['object contains an array', object('contains', ['a']), false],
];

const one = (condition: unknown): JsonbFilterGroup => ({ logic: 'and', filters: [condition as never] });
const inElem = (condition: unknown): JsonbFilterGroup =>
  one({ field: 'items', dataType: 'array', elementType: 'object', operator: 'elemmatch', filters: one(condition) });

function builds(filter: JsonbFilterGroup, options: BuildJsonbOptions): boolean {
  try {
    buildJsonbQuery('data', filter, options);
    return true;
  } catch (error) {
    // Anything but a JsonbQueryError is a bug in the builder, not an answer.
    if (!(error instanceof JsonbQueryError)) throw error;
    return false;
  }
}

describe.each(MODES)('validateJsonbFilter agrees with buildJsonbQuery (%s)', (_mode, options) => {
  it.each(ROWS)('%s', (_name, condition, expected) => {
    const want = typeof expected === 'boolean' ? expected : expected[options.dateMode === 'isoText' ? 'isoText' : 'cast'];
    for (const filter of [one(condition), inElem(condition)]) {
      expect(builds(filter, options), 'buildJsonbQuery').toBe(want);
      expect(validateJsonbFilter(filter, { dateMode: options.dateMode }).ok, 'validateJsonbFilter').toBe(want);
    }
  });
});

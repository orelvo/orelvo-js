import { describe, it, expect } from 'vitest';
import { MongoQueryError } from './errors';
import { EqQuery } from './query';
import { toQuery } from './toQuery';

describe('toQuery', () => {
  it('builds an $eq query', () => {
    expect(toQuery('name', 'string', 'eq', 'test')).toEqual({
      name: { $eq: 'test' },
    });
  });

  it('builds a $in query for terms', () => {
    expect(toQuery('tag', 'string', 'terms', ['a', 'b'])).toEqual({
      tag: { $in: ['a', 'b'] },
    });
  });

  describe('regex', () => {
    it('produces a real RegExp, not a plain string', () => {
      const q = toQuery('name', 'string', 'regex', 'ab.*c') as {
        name: RegExp;
      };
      expect(q.name).toBeInstanceOf(RegExp);
      expect('abXYZc').toMatch(q.name);
    });

    it('passes a RegExp value through unchanged', () => {
      const re = /^foo/i;
      const q = toQuery('name', 'any', 'regex', re) as { name: RegExp };
      expect(q.name).toBeInstanceOf(RegExp);
      expect(q.name.source).toBe('^foo');
    });
  });

  describe('safety and validation', () => {
    it('throws a clear error for an unknown condition', () => {
      expect(() =>
        toQuery('name', 'string', 'bogus' as never, 'x'),
      ).toThrow(/unknown condition/i);
    });

    it('rejects a field name that injects a top-level operator', () => {
      expect(() => toQuery('$where', 'string', 'eq', 'x')).toThrow(
        /invalid field/i,
      );
    });

    it.each(['', '$where', '__proto__', undefined, null, 1])('rejects the field name %s', (field) => {
      expect(() => toQuery(field as never, 'string', 'eq', 'x')).toThrow(MongoQueryError);
    });

    it('rejects __proto__ in the query classes too', () => {
      expect(() => new EqQuery('__proto__', 'x')).toThrow(MongoQueryError);
    });

    it.each(['bogus', 'toString', '__proto__', undefined])('rejects the condition %s', (condition) => {
      expect(() => toQuery('a', 'string', condition as never, 'x')).toThrow(MongoQueryError);
    });

    it.each(['bogus', 'regex', 'toString', undefined])('rejects the dataType %s', (type) => {
      expect(() => toQuery('a', type as never, 'eq', 'x')).toThrow(MongoQueryError);
    });

    it('reports a value that does not convert as a MongoQueryError', () => {
      expect(() => toQuery('a', 'number', 'eq', 'abc')).toThrow(MongoQueryError);
      expect(() => toQuery('a', 'date', 'gt', 'not-a-date')).toThrow(MongoQueryError);
      expect(() => toQuery('a', 'integer', 'eq', 1.5)).toThrow(MongoQueryError);
    });
  });

  describe('conditions', () => {
    it.each([
      ['eq', 1, { $eq: 1 }],
      ['eq', null, { $eq: null }],
      ['neq', 1, { $ne: 1 }],
      ['neq', null, { $ne: null }],
      ['gt', 1, { $gt: 1 }],
      ['gte', 1, { $gte: 1 }],
      ['lt', 1, { $lt: 1 }],
      ['lte', 1, { $lte: 1 }],
      ['range', [1, 2], { $gte: 1, $lte: 2 }],
      ['term', 1, { $in: [1] }],
      ['terms', [1, null], { $in: [1, null] }],
      ['terms', [], { $in: [] }],
      ['nin', [1, 2], { $nin: [1, 2] }],
    ] as const)('%s %j', (condition, value, expected) => {
      expect(toQuery('a', 'number', condition, value as never)).toEqual({ a: expected });
    });

    it.each([
      ['eq', undefined],
      ['eq', []],
      ['eq', [1, 2]],
      ['neq', undefined],
      ['neq', [1, 2]],
      ['gt', undefined],
      ['gt', null],
      ['gt', []],
      ['gte', [1, 2]],
      ['lt', null],
      ['lte', null],
      ['range', 1],
      ['range', [1]],
      ['range', [1, null]],
      ['range', [1, 2, 3]],
      ['terms', undefined],
      ['nin', [1, undefined]],
    ] as const)('rejects %s with the value %j', (condition, value) => {
      expect(() => toQuery('a', 'number', condition, value as never)).toThrow(MongoQueryError);
    });
  });

  describe('regex limits', () => {
    it.each([[undefined], [null], [12], [true], [{ $gt: '' }], [[]], [['a', 'b']]])('rejects the pattern %j', (value) => {
      expect(() => toQuery('a', 'any', 'regex', value as never)).toThrow(MongoQueryError);
    });

    it('reports an invalid pattern as a MongoQueryError', () => {
      expect(() => toQuery('a', 'string', 'regex', '(')).toThrow(MongoQueryError);
    });

    it('limits the pattern length, 1000 by default', () => {
      const long = 'a'.repeat(1001);
      expect(() => toQuery('a', 'string', 'regex', long)).toThrow(MongoQueryError);
      expect(() => toQuery('a', 'any', 'regex', new RegExp(long))).toThrow(MongoQueryError);
      expect(toQuery('a', 'string', 'regex', long, { maxPatternLength: 1001 })).toEqual({ a: new RegExp(long) });
    });

    it('compiles only the allowed conditions', () => {
      const opts = { allowedConditions: ['eq'] as const };
      expect(() => toQuery('a', 'string', 'regex', 'x', opts)).toThrow(MongoQueryError);
      expect(toQuery('a', 'string', 'eq', 'x', opts)).toEqual({ a: { $eq: 'x' } });
    });
  });
});

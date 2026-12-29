import { describe, it, expect } from 'vitest';
import { toClause } from './toClause';
import { UnsupportedClauseError, EsQueryError } from './errors';

const ES = 'elasticsearch' as const;

describe('toClause', () => {
  it('eq on keyword → term', () => {
    expect(toClause({ field: 'status', condition: 'eq', value: 'open' }, ES))
      .toEqual({ term: { status: 'open' } });
  });
  it('eq on text → match', () => {
    expect(toClause({ field: 'body', condition: 'eq', fieldType: 'text', value: 'hi' }, ES))
      .toEqual({ match: { body: 'hi' } });
  });
  it('neq → must_not term', () => {
    expect(toClause({ field: 'status', condition: 'neq', value: 'open' }, ES))
      .toEqual({ bool: { must_not: [{ term: { status: 'open' } }] } });
  });
  it('in → terms', () => {
    expect(toClause({ field: 'tag', condition: 'in', value: ['a', 'b'] }, ES))
      .toEqual({ terms: { tag: ['a', 'b'] } });
  });
  it('between with date coercion → range', () => {
    const r = toClause(
      { field: 'createdAt', condition: 'between', dataType: 'date', value: ['2020-01-01', '2020-12-31'] },
      ES,
    ) as { range: { createdAt: { gte: Date; lte: Date } } };
    expect(r.range.createdAt.gte).toBeInstanceOf(Date);
    expect(r.range.createdAt.lte).toBeInstanceOf(Date);
  });
  it('gt → range', () => {
    expect(toClause({ field: 'age', condition: 'gt', dataType: 'number', value: 18 }, ES))
      .toEqual({ range: { age: { gt: 18 } } });
  });
  it('contains → wildcard', () => {
    expect(toClause({ field: 'name', condition: 'contains', value: 'foo' }, ES))
      .toEqual({ wildcard: { name: { value: '*foo*' } } });
  });
  it('contains/endsWith escape * and ? in the term (not treated as wildcards)', () => {
    expect(toClause({ field: 'name', condition: 'contains', value: 'a*b?c' }, ES))
      .toEqual({ wildcard: { name: { value: '*a\\*b\\?c*' } } });
    expect(toClause({ field: 'name', condition: 'endsWith', value: 'a*b' }, ES))
      .toEqual({ wildcard: { name: { value: '*a\\*b' } } });
    // a literal backslash in the term must itself be escaped
    expect(toClause({ field: 'name', condition: 'contains', value: 'a\\b' }, ES))
      .toEqual({ wildcard: { name: { value: '*a\\\\b*' } } });
  });
  it('startsWith → prefix', () => {
    expect(toClause({ field: 'name', condition: 'startsWith', value: 'fo' }, ES))
      .toEqual({ prefix: { name: 'fo' } });
  });
  it('isNull → must_not exists', () => {
    expect(toClause({ field: 'email', condition: 'isNull', value: null }, ES))
      .toEqual({ bool: { must_not: [{ exists: { field: 'email' } }] } });
  });
  it('multiMatch uses fields', () => {
    expect(toClause({ field: 'q', condition: 'multiMatch', fields: ['a', 'b'], value: 'x' }, ES))
      .toEqual({ multi_match: { query: 'x', fields: ['a', 'b'] } });
  });
  it('combinedFields is ES-only', () => {
    expect(toClause({ field: 'q', condition: 'combinedFields', fields: ['a', 'b'], value: 'x' }, ES))
      .toEqual({ combined_fields: { query: 'x', fields: ['a', 'b'] } });
    expect(() => toClause({ field: 'q', condition: 'combinedFields', fields: ['a'], value: 'x' }, 'opensearch'))
      .toThrow(UnsupportedClauseError);
  });
  it('rejects empty field', () => {
    expect(() => toClause({ field: '', condition: 'eq', value: 'x' }, ES)).toThrow(EsQueryError);
  });

  it.each([
    ['notIn', ['a', 'b'], { bool: { must_not: [{ terms: { f: ['a', 'b'] } }] } }],
    ['in', 'a', { terms: { f: ['a'] } }],
    ['in', [], { terms: { f: [] } }],
    ['lt', 1, { range: { f: { lt: 1 } } }],
    ['lte', 1, { range: { f: { lte: 1 } } }],
    ['gte', 1, { range: { f: { gte: 1 } } }],
    ['between', [1, 2], { range: { f: { gte: 1, lte: 2 } } }],
    ['exists', undefined, { exists: { field: 'f' } }],
    ['isNull', undefined, { bool: { must_not: [{ exists: { field: 'f' } }] } }],
    ['match', 'x', { match: { f: 'x' } }],
    ['matchPhrase', 'x y', { match_phrase: { f: 'x y' } }],
    ['multiMatch', 'x', { multi_match: { query: 'x', fields: ['f'] } }],
    ['fuzzy', 'x', { fuzzy: { f: { value: 'x' } } }],
    ['regex', 'a.*', { regexp: { f: 'a.*' } }],
    ['contains', 5, { wildcard: { f: { value: '*5*' } } }],
  ] as const)('%s %j', (condition, value, expected) => {
    expect(toClause({ field: 'f', condition, value: value as never }, ES)).toEqual(expected);
  });

  it('neq on text → must_not match', () => {
    expect(toClause({ field: 'f', condition: 'neq', fieldType: 'text', value: 'x' }, ES))
      .toEqual({ bool: { must_not: [{ match: { f: 'x' } }] } });
  });

  const VALUE_CONDITIONS = [
    'eq', 'neq', 'in', 'notIn', 'lt', 'lte', 'gt', 'gte', 'between', 'contains', 'startsWith', 'endsWith',
    'match', 'matchPhrase', 'multiMatch', 'combinedFields', 'fuzzy', 'regex',
  ] as const;

  // An object would become the clause body and set options such as max_determinized_states.
  it.each(VALUE_CONDITIONS)('%s rejects values that are not scalars', (condition) => {
    const bad = [{ value: 'x', boost: 99 }, ['x'], null, undefined, NaN, Infinity, new Date(NaN), /x/];
    for (const value of bad) {
      const pair = condition === 'between' ? ['a', value] : [value];
      expect(() => toClause({ field: 'f', condition, value: pair as never }, ES), String(value)).toThrow(EsQueryError);
    }
  });

  it.each([
    ['eq', ['a', 'b']],
    ['eq', []],
    ['gt', [1, 2]],
    ['between', 1],
    ['between', [1]],
    ['between', [1, 2, 3]],
    ['regex', ['a', 'b']],
  ] as const)('%s rejects the wrong number of values: %j', (condition, value) => {
    expect(() => toClause({ field: 'f', condition, value: value as never }, ES)).toThrow(EsQueryError);
  });

  it('reports a value that does not convert as an EsQueryError', () => {
    expect(() => toClause({ field: 'f', condition: 'gt', dataType: 'number', value: 'abc' }, ES)).toThrow(EsQueryError);
    expect(() => toClause({ field: 'f', condition: 'gt', dataType: 'date', value: 'nope' }, ES)).toThrow(EsQueryError);
  });

  it.each(['regex', 'bogus', 'toString'])('rejects the dataType %s', (dataType) => {
    expect(() => toClause({ field: 'f', condition: 'eq', dataType: dataType as never, value: 'x' }, ES)).toThrow(EsQueryError);
  });

  it('rejects an unknown condition, dialect or field name', () => {
    expect(() => toClause({ field: 'f', condition: 'zzz' as never, value: 'x' }, ES)).toThrow(EsQueryError);
    expect(() => toClause({ field: 'f', condition: 'combinedFields', value: 'x' }, 'solr' as never)).toThrow(EsQueryError);
    expect(() => toClause({ field: 1 as never, condition: 'eq', value: 'x' }, ES)).toThrow(EsQueryError);
  });

  it.each([[[]], [['a', '']], [['a', 1]], ['a']])('rejects the fields %j', (fields) => {
    expect(() => toClause({ field: 'q', condition: 'multiMatch', fields: fields as never, value: 'x' }, ES)).toThrow(EsQueryError);
  });

  it.each(['contains', 'startsWith', 'endsWith', 'fuzzy', 'regex'] as const)('%s limits the pattern length, 1000 by default', (condition) => {
    const value = 'a'.repeat(1001);
    expect(() => toClause({ field: 'f', condition, value }, ES)).toThrow(EsQueryError);
    expect(() => toClause({ field: 'f', condition, value }, ES, { maxPatternLength: 1001 })).not.toThrow();
  });

  it('text conditions reject a Date or a boolean', () => {
    expect(() => toClause({ field: 'f', condition: 'contains', value: new Date() }, ES)).toThrow(EsQueryError);
    expect(() => toClause({ field: 'f', condition: 'regex', value: true }, ES)).toThrow(EsQueryError);
  });

  it('compiles only the allowed conditions', () => {
    const opts = { allowedConditions: ['eq'] as const };
    expect(() => toClause({ field: 'f', condition: 'regex', value: 'x' }, ES, opts)).toThrow(EsQueryError);
    expect(toClause({ field: 'f', condition: 'eq', value: 'x' }, ES, opts)).toEqual({ term: { f: 'x' } });
  });
});

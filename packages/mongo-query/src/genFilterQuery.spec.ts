import { describe, it, expect } from 'vitest';
import { type MgoFieldCondition, type MgoFilterMetadata, genFilterQuery } from './genFilterQuery';
import { MongoQueryError } from './errors';
import { EqQuery, GTQuery, LogicalQuery } from './query';

const leaf: MgoFieldCondition = { field: 'a', condition: 'eq', dataType: 'number', value: 1 };

describe('Test Mongo genFilterQuery', () => {
  it('should return a LogicalQuery object', () => {
    const filterQuery: MgoFilterMetadata = {
      logic: 'and',
      filters: [
        {
          field: 'name',
          condition: 'eq',
          dataType: 'string',
          value: 'test'
        }
      ]
    };
    const root = new LogicalQuery();
    const eqName = new EqQuery('name', 'test');
    root.$and = [eqName];
    const result = genFilterQuery(filterQuery);
    expect(result).toBeInstanceOf(LogicalQuery);
    expect(result).toEqual(root);
  });
  it('should return a LogicalQuery object with nested query', () => {
    const filterQuery: MgoFilterMetadata = {
      logic: 'and',
      filters: [
        {
          field: 'name',
          condition: 'eq',
          dataType: 'string',
          value: 'test'
        },
        {
          logic: 'or',
          filters: [
            {
              field: 'age',
              condition: 'gt',
              dataType: 'number',
              value: 18
            },
            {
              field: 'address',
              condition: 'eq',
              dataType: 'string',
              value: null
            }
          ]
        }
      ]
    };
    const root = new LogicalQuery();
    const eqName = new EqQuery('name', 'test');
    const orLogic = new LogicalQuery();
    const orGtAge = new GTQuery('age', 18);
    const orEqAddress = new EqQuery('address', null);
    orLogic.$or = [orGtAge, orEqAddress];
    root.$and = [eqName, orLogic];
    const result = genFilterQuery(filterQuery);
    expect(result).toBeInstanceOf(LogicalQuery);
    expect(result).toEqual(root);
  });

  it('sets only the key of its own logic', () => {
    const query = genFilterQuery({ logic: 'and', filters: [leaf] });
    expect(Object.keys(query)).toEqual(['$and']);
  });

  it.each([
    ['and', '$and'],
    ['or', '$or'],
    ['nor', '$nor'],
  ] as const)('compiles %s to %s', (logic, key) => {
    expect(genFilterQuery({ logic, filters: [leaf] })).toEqual({ [key]: [{ a: { $eq: 1 } }] });
  });

  // Same identities as sql-filter, jsonb-query and pg-filter.
  it.each([
    ['and', {}],
    ['nor', {}],
    ['or', { $nor: [{}] }],
  ] as const)('an empty %s group compiles to its boolean identity', (logic, identity) => {
    expect(genFilterQuery({ logic, filters: [] })).toEqual(identity);
    expect(genFilterQuery({ logic: 'or', filters: [{ logic, filters: [] }, leaf] })).toEqual({
      $or: [identity, { a: { $eq: 1 } }],
    });
  });

  it.each(['xor', 'NOR', 'not', '__proto__', 'toString', undefined, null, 1])('rejects the logic %s', (logic) => {
    const group = { logic, filters: [leaf] } as never;
    expect(() => genFilterQuery(group)).toThrow(MongoQueryError);
    expect(() => genFilterQuery({ logic: 'and', filters: [group] })).toThrow(MongoQueryError);
  });

  it.each([
    ['null', null],
    ['a string', 'x'],
    ['an array', []],
    ['an empty object', {}],
    ['a group without filters', { logic: 'and' }],
    ['a group whose filters is not an array', { logic: 'and', filters: {} }],
    ['a condition without a condition', { field: 'a', dataType: 'string', value: 'x' }],
    ['a node that is both a group and a condition', { ...leaf, logic: 'and', filters: [] }],
  ])('rejects %s as a node', (_name, node) => {
    expect(() => genFilterQuery({ logic: 'and', filters: [node as never] })).toThrow(MongoQueryError);
  });

  it.each([null, undefined, 'x', { logic: 'and' }])('rejects %s as the root', (root) => {
    expect(() => genFilterQuery(root as never)).toThrow(MongoQueryError);
  });

  it('applies the options to nested conditions', () => {
    const tree: MgoFilterMetadata = {
      logic: 'and',
      filters: [{ logic: 'or', filters: [{ field: 'a', condition: 'regex', dataType: 'string', value: 'abc' }] }],
    };
    expect(() => genFilterQuery(tree, { allowedConditions: ['eq'] })).toThrow(MongoQueryError);
    expect(() => genFilterQuery(tree, { maxPatternLength: 2 })).toThrow(MongoQueryError);
    expect(genFilterQuery(tree, { allowedConditions: ['regex'] })).toEqual({ $and: [{ $or: [{ a: /abc/ }] }] });
  });
});

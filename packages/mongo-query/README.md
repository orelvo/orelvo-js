# @orelvo/mongo-query

MongoDB query builder. Generates MongoDB query documents from structured filter metadata.

## Installation

```bash
npm install @orelvo/mongo-query
```

## Usage

### `toQuery(field, type, condition, value, options?)`

Generate a MongoDB query for a single field condition.

```typescript
import { toQuery } from '@orelvo/mongo-query';

toQuery('name', 'string', 'eq', 'Alice');
// { name: { '$eq': 'Alice' } }

toQuery('age', 'number', 'gte', 18);
// { age: { '$gte': 18 } }

toQuery('tags', 'string', 'terms', ['admin', 'active']);
// { tags: { '$in': ['admin', 'active'] } }
```

Conditions: `'eq' | 'neq' | 'nin' | 'terms' | 'term' | 'gt' | 'gte' | 'lt' | 'lte' | 'range' | 'regex'`

### `genFilterQuery(filterMetadata, options?)`

Build a nested MongoDB query from a filter metadata tree.

```typescript
import { genFilterQuery } from '@orelvo/mongo-query';

const result = genFilterQuery({
  logic: 'and',
  filters: [
    { field: 'name', condition: 'eq', dataType: 'string', value: 'test' },
    {
      logic: 'or',
      filters: [
        { field: 'age', condition: 'gt', dataType: 'number', value: 18 },
        { field: 'address', condition: 'eq', dataType: 'string', value: null },
      ],
    },
  ],
});
// { '$and': [ { name: { '$eq': 'test' } }, { '$or': [ { age: { '$gt': 18 } }, { address: { '$eq': null } } ] } ] }
```

### Invalid input and limits

Both functions throw a `MongoQueryError` instead of building a query that means something else:

- a `logic` other than `and`, `or`, `nor` (lower case), a node that is neither a group nor a condition, or one that is both
- an unknown `condition` or `dataType`, or a value that does not convert to the `dataType`
- a field name that is empty, starts with `$` or is `__proto__`
- a missing value, or the wrong number of values: `range` takes two; `terms`, `term` and `nin` take any number; the others take one
- `null` in `gt`, `gte`, `lt`, `lte` or `range` (`eq` and `neq` accept it)
- a `regex` that is not a string or a `RegExp`, does not compile, or is longer than 1000 characters

An empty group compiles to its boolean identity, as in the other query packages: `and` / `nor` match every document, `or` matches none. If an empty filter must not return everything, check for it before you compile.

When the filter comes from outside, pass the conditions you want to support:

```typescript
genFilterQuery(filter, { allowedConditions: ['eq', 'terms', 'range'], maxPatternLength: 100 });
```

`maxPatternLength` limits the length of a `regex`, not its cost: a short pattern such as `^(a+)+$` can still be slow, so leave `regex` out on a public endpoint. The package does not know your schema either: check that the caller may query each `field`.

### Query Classes

Pre-built query classes for common operations:

- `EqQuery`, `NeQuery`, `NinQuery`, `TermsQuery` — equality and membership
- `GTQuery`, `GTEQuery`, `LTQuery`, `LTEQuery`, `RangeQuery` — range comparison
- `RegexQuery` — pattern matching
- `LogicalQuery` — `$and`, `$or`, `$nor` composition

## Types

```typescript
interface MgoFieldCondition {
  field: string;
  condition: MgoConditionType;
  dataType: MgoDataType;
  value: ValueType | ValueType[];
}

interface MgoFilterMetadata {
  logic: 'and' | 'or' | 'nor';
  filters: Array<MgoFieldCondition | MgoFilterMetadata>;
}
```

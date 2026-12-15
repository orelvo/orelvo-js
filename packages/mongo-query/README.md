# @orelvo/mongo-query

MongoDB query builder. Generates MongoDB query documents from structured filter metadata.

## Installation

```bash
npm install @orelvo/mongo-query
```

## Usage

### `toQuery(field, type, condition, value)`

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

### `genFilterQuery(filterMetadata)`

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
  value: ValueType;
}

interface MgoFilterMetadata {
  logic: 'and' | 'or' | 'nor';
  filters: Array<MgoFieldCondition | MgoFilterMetadata>;
}
```

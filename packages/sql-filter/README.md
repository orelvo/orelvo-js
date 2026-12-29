# @orelvo/sql-filter

> 繁體中文 → [README.zh-TW.md](./README.zh-TW.md)

Generic boolean **filter-group → parameterized SQL** builder with **pluggable leaf
renderers**. It owns the tree/logic (`and`/`or`/`nor`/`not`, arbitrary nesting)
and delegates each leaf to a renderer you supply — so it knows *how to combine*
conditions, not *what a condition means*. Ships a built-in **column** renderer for
PostgreSQL `WHERE` / `ORDER BY` over a declared column allowlist. Zero runtime
dependencies.

This is the low-level core that [@orelvo/pg-filter](../pg-filter) builds on for the
column side of its unified trees.

---

## Install

```bash
npm i @orelvo/sql-filter
```

## Two layers

```
 FilterGroup<L>  ──buildFilterGroup(group, renderLeaf, params)──▶  "a=$1 and (b=$2 or c=$3)"
   (tree+logic)         every leaf L handed to YOUR renderLeaf
        │
        └─ built-in column layer: buildColumnQuery(config, group) ──▶ { where, values }
                 leaves are { column, operator, value }, rendered safely
                 against a column allowlist + type map
```

### 1. Generic core — bring your own leaf renderer

```ts
import { buildFilterGroup, ParamBuilder, type FilterGroup } from "@orelvo/sql-filter";

type Leaf = { col: string; val: unknown };
const group: FilterGroup<Leaf> = {
  logic: "and",
  filters: [{ col: "a", val: 1 }, { logic: "or", filters: [{ col: "b", val: 2 }, { col: "c", val: 3 }] }],
};

const params = new ParamBuilder();
const where = buildFilterGroup(group, (leaf, p) => `${leaf.col} = ${p.add(leaf.val)}`, params);
// where  → "a = $1 and (b = $2 or c = $3)"
// params.values → [1, 2, 3]
```

`ParamBuilder.add(value)` returns the next `$N` placeholder and accumulates the
value — so output is always parameterized (no value interpolation).

### 2. Built-in column layer

```ts
import { buildColumnQuery, type ColumnConfig } from "@orelvo/sql-filter";

const config: ColumnConfig = {
  name: { column: "name", type: "text" },
  createdAt: { column: "created_at", type: "timestamp" },
};

const { where, values } = buildColumnQuery(config, {
  logic: "and",
  filters: [
    { column: "name", operator: "contains", value: "sales" },
    { column: "createdAt", operator: "gte", value: "2026-01-01" },
  ],
});
// where  → "\"name\" like '%' || $1 || '%' escape '\\' and \"created_at\" >= $2"
// values → ["sales", "2026-01-01"]
```

`buildColumnOrderBy(config, sorts)` produces a parameterized `ORDER BY` the same way.

## Column operators & types

The column layer is a **scalar** surface, but not limited to single-value
equality: alongside `eq`/`neq`/comparisons it also emits `= ANY` for an IN-list
(`terms`) and `BETWEEN` for a range (`range`) on the types that support them.
Operators are validated against each column's declared `type`:

| `ColumnType` | allowed `ColumnOperator` |
|--------------|--------------------------|
| `text` | `eq` `neq` `isnull` `isnotnull` `contains` `startswith` `endswith` `icontains` `istartswith` `iendswith` `ieq` `ineq` `terms` `gt` `gte` `lt` `lte` |
| `numeric` / `integer` / `timestamp` | `eq` `neq` `isnull` `isnotnull` `gt` `gte` `lt` `lte` `terms` `range` |
| `uuid` | `eq` `neq` `isnull` `isnotnull` `terms` |
| `boolean` | `eq` `neq` `isnull` `isnotnull` |

`contains`/`startswith`/`endswith` are case-**sensitive** substring/prefix/suffix
matches (`LIKE`, with `%`/`_`/`\` escaped so the term matches verbatim, not as
wildcards). For case-insensitive matching use the `iX` family: `icontains`/
`istartswith`/`iendswith` (`ILIKE`, same escaping) and `ieq`/`ineq`
(`lower(column) = lower($n)` / `lower(column) is distinct from lower($n)`).
`neq` renders `is distinct from`, and `not`/`nor` groups render
`not coalesce((…), false)`, so a `NULL` column counts as "not equal" instead
of dropping the row. `terms` takes a non-empty array and renders
`= ANY($n)` — the whole array is bound as **one** parameter, not one per
element. `range` takes a `[lo, hi]` pair and renders `BETWEEN $n AND $n+1`.

### Integer columns

Declare a PostgreSQL `integer` column as `integer`, not `numeric`:

```ts
const config: ColumnConfig = { qty: { column: "qty", type: "integer" } };

buildColumnQuery(config, { logic: "and", filters: [{ column: "qty", operator: "gt", value: 1.5 }] });
// throws ColumnQueryError (INVALID_VALUE)
```

Every value, including each element of `terms` and both ends of `range`, must be
a whole number from -2147483648 to 2147483647, given as a `number`, a `bigint` or
a string of digits with an optional sign. Anything else throws `ColumnQueryError`
(`INVALID_VALUE`) before there is a query. The SQL is the same as for `numeric`.

With `numeric` on an integer column the value is not checked. PostgreSQL reads the
parameter as an `integer` and the query itself fails, with an error such as
`invalid input syntax for type integer: "1.5"` or
`value "2147483648" is out of range for type integer`.

There is no type for `smallint` or `bigint` yet. Keep `numeric` for them and check
the values yourself: `integer` would refuse valid `bigint` values and let through
values too large for `smallint`.

Values are single-value except `terms` (array) and `range` (2-element array);
`isnull`/`isnotnull` take none. An unknown column or a type-disallowed operator
throws `ColumnQueryError`
(`UNKNOWN_COLUMN` / `UNSUPPORTED_OPERATOR`).

A single-value operator handed a **non-scalar** value (array, object, function)
throws `ColumnQueryError` (`NON_SCALAR_VALUE`) instead of coercing it. Scalar
here means `string` / `number` / `boolean` / `bigint` / `Date` / `null`;
`terms` and `range` are the only operators that take an array. This closes a
silent-failure path: `contains` with `['a','b']` used to render `LIKE '%a,b%'`
— valid SQL that runs and matches nothing.

> For the cross-engine operator picture (which engine has `terms`/`range`/etc.),
> see the matrix in [@orelvo/filter-builder](../filter-builder#operator-matrix).

## Public API

- **`engine`** — `buildFilterGroup(group, renderLeaf, params)`
- **`param-builder`** — `ParamBuilder` (`add(value) → "$N"`, `.values`)
- **`column`** — `buildColumnQuery`, `buildColumnOrderBy`, `ColumnConfig`, `ColumnCondition`, `ColumnOperator`, `ColumnType`, `ColumnSortSpec`
- **`types`** — `FilterGroup<L>`, `LogicalOperator`
- **`errors`** — `ColumnQueryError` (`code`: `UNKNOWN_COLUMN` | `UNSUPPORTED_OPERATOR` | `INVALID_VALUE` | `NON_SCALAR_VALUE` | `INVALID_SORT` | `INVALID_PARAM_OFFSET` | `INVALID_GROUP`)

## Related

- **[@orelvo/pg-filter](../pg-filter)** — composes this (columns) with `jsonb-query` (JSONB) into one tree.
- **[@orelvo/filter-builder](../filter-builder)** — canonical tree + cross-engine operator matrix.

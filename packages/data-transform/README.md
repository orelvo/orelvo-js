# @orelvo/data-transform

Data type transformation utilities for converting between string, number, boolean, and date types.

## Installation

```bash
npm install @orelvo/data-transform
```

## Usage

### `typeTransfer(value, type)`

Convert a value to the specified data type.

```typescript
import { typeTransfer } from '@orelvo/data-transform';

typeTransfer('42', 'number');       // 42
typeTransfer('true', 'boolean');    // true
typeTransfer('2024-01-01', 'date'); // Date object
typeTransfer('hello', 'string');    // 'hello'
```

`null` and `undefined` stay as they are. A value that cannot be converted throws: `''` and `'abc'` are not
numbers, `'1.5'` is not an integer, and `true` is not a date.

Supported types: `'string' | 'number' | 'integer' | 'boolean' | 'date' | 'any'`

### `jsonbTransfer(value, type)`

Convert a value for PostgreSQL JSONB query contexts. Supports 16 type variants covering plain, object, and array forms.

```typescript
import { jsonbTransfer } from '@orelvo/data-transform';

jsonbTransfer('42', 'numeric');         // 42
jsonbTransfer('2024-01-01', 'date');    // '2024-01-01T00:00:00...'
jsonbTransfer('true', 'boolean');       // true
jsonbTransfer('42', 'arrayNumeric');    // 42
```

Supported types: `'string' | 'numeric' | 'date' | 'boolean'` and their `object*` / `array*` / `arrayObject*` variants.

### `toBoolean(value)`

Parse boolean values from strings or pass through existing booleans.

```typescript
import { toBoolean } from '@orelvo/data-transform';

toBoolean('true');    // true
toBoolean('false');   // false
toBoolean(true);      // true
toBoolean('No');      // false
toBoolean('maybe');   // throws
```

### `toDateString(value)`

Convert a date string or timestamp to an ISO format string.

```typescript
import { toDateString } from '@orelvo/data-transform';

toDateString('2024-01-15');      // '2024-01-15T00:00:00.000Z'
toDateString(1705276800000);     // '2024-01-15T00:00:00.000Z'
```

`toDateString` goes through `new Date()`, which is lenient: it reads a date
without a time zone in the machine's zone and turns `2026-02-30` into 2 March.
For values that are stored and compared, use the strict functions below.

### `toDateText(text)` / `toDateTimeText(value)`

The stored form of a date and of a moment in time. Both throw on anything else.

```typescript
import { toDateText, toDateTimeText } from '@orelvo/data-transform';

toDateText('2026-12-24');                          // '2026-12-24' (checked, unchanged)
toDateText('2026-02-30');                          // throws: no such date

toDateTimeText('2026-12-24T08:00:00+08:00');       // '2026-12-24T00:00:00.000Z'
toDateTimeText('2026-12-24T00:00:00.1239Z');       // '2026-12-24T00:00:00.123Z' (cut, not rounded)
toDateTimeText(new Date());                        // same 24-character UTC text
toDateTimeText('2026-12-24');                      // throws: a date is not a moment
toDateTimeText('2026-12-24T08:00:00');             // throws: no time zone
toDateTimeText('2026-12-24T08:00:00+16:00');       // throws: an offset is at most ±15:59
toDateTimeText('2026-12-24T00:00:00.1234567890Z'); // throws: at most 9 fraction digits
```

| Kind | Stored as | Length |
|---|---|---|
| date | `YYYY-MM-DD` | 10 |
| moment | `YYYY-MM-DDTHH:mm:ss.sssZ`, always UTC | 24 |

The length is fixed and the zone is always UTC, so text order equals time
order in every language and database. A date has no time zone: keep it as
text and never pass it through `Date`. The rule is pinned by
`contract/date-values.json` (62 cases, shipped with the package), which
servers in other languages run as well.

### `dayRange(from, timeZone, to?)`

A day in a time zone as two moments, for querying a field that stores moments.
`start` is included and `end` is not: use `gte start` and `lt end`.

```typescript
import { dayRange } from '@orelvo/data-transform';

dayRange('2026-12-18', 'Asia/Taipei');
// { start: '2026-12-17T16:00:00.000Z', end: '2026-12-18T16:00:00.000Z' }

dayRange('2026-12-01', 'Asia/Taipei', '2026-12-31');   // the whole month
```

- Time zones are IANA names, and one is required: a missing or empty zone
  throws. Days that are 23 or 25 hours long are handled.
- A few zones skipped a whole day when they moved across the date line
  (`Pacific/Apia` has no 2011-12-30). The day before it ends where the next
  existing day starts; asking for the skipped day itself throws.
- The result must fit between years 0001 and 9999, so `9999-12-31` throws.
- Do not use it on a field that stores a plain date; compare that with the
  date text itself.
- Zone rules come from the runtime (`Intl`), so a zone whose rules changed
  recently can give a different answer on an older runtime.

# @orelvo/retry

Retry helper with configurable delay and max attempts.

## Installation

```bash
npm install @orelvo/retry
```

## Usage

### `retry(job, periodMs, maxRetryTimes)`

Retry an async or sync function on failure.

```typescript
import { retry } from '@orelvo/retry';

async function fetchData() {
  // may throw
}

const result = await retry(fetchData, 100, 5);
// periodMs: 100ms (default), maxRetryTimes: 5 (default)
```

### `RetryHelper`

Create a bound retry instance from a helper class.

```typescript
import { RetryHelper } from '@orelvo/retry';

const helper = new RetryHelper();
const retryFn = helper.createRetry();
const result = await retryFn(fetchData, 200, 3);
```

### `delay(ms)`

Pause execution for a specified number of milliseconds.

```typescript
import { delay } from '@orelvo/retry';

await delay(1000); // wait 1 second
```
